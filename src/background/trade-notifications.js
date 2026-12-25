// Trade notifications: received, sent, completed and declined trades, with or without a Roblox tab open.
//
// About once a minute (chrome.alarms) it reads your lists of trades from Roblox with your login, read only: only the
// lists that the kinds switched on need, and none with all of them off. A trade that wasn't there at the last look is
// new. The first look for a kind only notes what's there, so nothing old is told. What it has seen is kept per player
// in chrome.storage.local `tradenotify:v1`. A trade you decline or cancel yourself isn't told: the page says so in
// time (src/roblox/trades/own-answers.js). After a failure it waits, twice as long each time.

(function () {
  'use strict';
  const API = 'https://trades.roblox.com';
  const PAGE = 'https://www.roblox.com/trades';
  const ALARM = 'tradenotify';
  const KEY = 'tradenotify:v1';
  const OWN_KEY = 'tradenotify:own';
  const NOW_KEY = 'tradenotify:now';
  const MIN = 60e3;
  const EVERY = 1; // (minutes between two looks)
  const GAP = 1000; // (between two requests)
  const TIMEOUT = 20e3;
  const WHO_EVERY = 10 * MIN;
  const WAITS = { out: [MIN, 10 * MIN], busy: [MIN, 30 * MIN], down: [MIN, 30 * MIN] }; // (the first, the longest)
  const SOON = 5000; // (after a trade sent from a Roblox page: Sent's list read, so it's told, and one declined within the minute was seen open)
  const APART = 15e3; // (looks made between the alarm's at least this far apart)
  const FEW = 3; // (new ones told one by one, at most)
  const SEEN = 400; // (ids kept of each list)
  const OWN = 300;
  const PLAYERS = 5;
  const GONE_TRIES = 3;
  const VALUES_FOR = 24 * 60 * MIN; // (a copy of the values older than this isn't used: the line says RAP)
  const KINDS = { received: 'Inbound', sent: 'Outbound', completed: 'Completed', declined: 'Outbound' }; // (the list each is read from)
  const TABS = { ...KINDS, declined: 'Inactive' }; // (the tab a click opens)

  const S = RB.settings;
  // a time of Roblox's trade API, in milliseconds, or NaN: no zone means UTC, any length of fraction
  function utc(v) {
    const m = typeof v === 'string' && v.length <= 40 ? /^(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?)(?:\.(\d{1,9}))?(Z|[+-]\d\d:?\d\d)?$/i.exec(v.trim()) : null;
    return m ? Date.parse(m[1] + (m[2] ? '.' + (m[2] + '00').slice(0, 3) : '') + (m[3] ? m[3].toUpperCase() : 'Z')) : NaN;
  }
  const store = chrome.storage.local;
  const on = (kind) => S.on('notify-' + kind);
  const kindsOn = () => Object.keys(KINDS).filter(on);
  const digits = (v) => (v != null && /^\d{1,20}$/.test(String(v)) ? String(v) : null);
  const num = (n) => Math.round(n).toLocaleString('en-US');
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

  function words(kind, name, v) {
    const title = 'Trade ' + kind;
    const who = { received: 'From', sent: 'To', completed: 'With', declined: 'By' }[kind] + ' ' + name;
    if (!v) return [title, who];
    const unit = v.unit ? ' ' + v.unit : '';
    return [`${title}, ${v.diff}${unit}${v.pct ? ` (${v.pct})` : ''}`, `${who}, ${v.gives} for ${v.gets}${unit}`];
  }
  function sumWords(kind, rows, more) {
    const n = rows.length + (more ? '+' : '');
    const title = { received: `${n} trades received`, sent: `${n} trades sent`, completed: `${n} trades completed`, declined: `${n} sent trades declined` }[kind];
    const names = [...new Set(rows.map((r) => r.name))];
    const rest = names.length - 2;
    return [title, names.length <= 2 ? names.join(' and ') : `${names[0]}, ${names[1]} and ${rest} more`];
  }

  // --- asking Roblox ---
  class Refused extends Error {
    constructor(why, wait) {
      super(why);
      this.why = why; // ('out', 'busy' or 'down': WAITS)
      this.wait = wait || 0;
    }
  }
  let askedAt = 0;
  async function get(path) {
    const gap = askedAt + GAP - Date.now();
    if (gap > 0) await sleep(gap);
    let res;
    try {
      res = await fetch(API + path, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
    } catch (e) {
      throw new Refused('down');
    } finally {
      askedAt = Date.now();
    }
    if (res.status === 401) throw new Refused('out');
    if (res.status === 429) throw new Refused('busy', askedWait(res));
    if (res.status !== 200) throw new Refused('down', askedWait(res));
    const body = await res.json().catch(() => null);
    if (!isObj(body)) throw new Refused('down');
    return body;
  }
  // a list: { rows: [{ id, name, created, status }], more: Roblox has older ones, low: when the oldest of these was sent }
  async function list(tab) {
    const body = await get(`/v1/trades/${tab}?limit=100&sortOrder=Desc`);
    if (!Array.isArray(body.data)) throw new Refused('down');
    const rows = [];
    for (const r of body.data) {
      const id = isObj(r) ? digits(r.id) : null;
      if (!id || rows.some((x) => x.id === id)) continue;
      const u = isObj(r.user) ? r.user : {};
      const text = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40) : '');
      rows.push({ id, name: text(u.displayName) || text(u.name) || 'a player', created: utc(r.created) || 0, status: r.status });
    }
    const more = !!body.nextPageCursor;
    const times = rows.map((r) => r.created).filter((t) => t > 0);
    return { rows, more, low: more && times.length ? Math.min(...times) : 0 };
  }
  async function whoNow() {
    const id = digits((await get('/v2/users/me/can-trade')).userId);
    if (!id || id === '0') throw new Refused('down');
    return id;
  }

  // --- a trade's two sides in Value ---
  // its offers, [{ user, items: [{ key, rap }], robux }]: the copy kept by Roblox's trades list, else asked for once
  async function offersOf(id) {
    const key = 'rbtrade:t:' + id;
    const kept = (await store.get(key))[key];
    if (kept && kept.trade && Array.isArray(kept.trade.offers)) {
      return kept.trade.offers.map((o) => ({
        user: o.user && digits(o.user.id),
        robux: o.robux || 0,
        items: o.items.map((x) => ({ key: (x.kind === 'b' ? 'b' : '') + x.id, rap: x.rap || 0 })),
      }));
    }
    const body = await get('/v2/trades/' + id);
    return [body.participantAOffer, body.participantBOffer].map((o) => ({
      user: o.user && digits(o.user.id),
      robux: Math.max(0, Number(o.robux) || 0),
      items: o.items.map((x) => ({
        key: (x.itemTarget.itemType === 'Bundle' ? 'b' : '') + digits(x.itemTarget.targetId),
        rap: Math.max(0, Number(x.recentAveragePrice) || 0),
      })),
    }));
  }
  // the values kept, of the "Values" choice (RoUtility's not there: Rolimon's, as the trade window); null: none, or too old
  async function valuesKept() {
    const got = await store.get(['rolival:v1', 'rtval:v1']);
    const fine = (o) => (isObj(o) && isObj(o.map) && Date.now() - o.t < VALUES_FOR ? o.map : null);
    return (S.source('rbx') === 'routility' && fine(got['rtval:v1'])) || fine(got['rolival:v1']);
  }
  async function numbers(id, me, values) {
    const offers = await offersOf(id);
    const mine = offers.findIndex((o) => o.user === me);
    if (mine < 0) return null;
    const total = (o, robux) => o.items.reduce((sum, x) => sum + ((values && values[x.key]) || x.rap), robux);
    const their = offers[1 - mine].robux;
    const give = total(offers[mine], offers[mine].robux);
    const gets = total(offers[1 - mine], S.on('robux-before-tax') ? their : their - Math.ceil(0.3 * their));
    if (!Number.isFinite(give) || !Number.isFinite(gets)) return null;
    const p = give > 0 ? ((gets - give) / give) * 100 : null;
    const digit = (x) => x.toLocaleString('en-US', x > 0 && x < 0.1 ? { maximumSignificantDigits: 1 } : { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const sign = (n) => (n > 0 ? '+' : n < 0 ? '-' : '');
    const diff = sign(gets - give) + num(Math.abs(gets - give));
    return { gives: num(give), gets: num(gets), diff, pct: p == null ? '' : sign(p) + digit(Math.abs(p)) + '%', unit: values ? '' : 'RAP' };
  }

  // --- what's kept between naps: who is signed in, and the wait after a failure ---
  let now = null; // ({ who, whoAt, lookedAt, until, fails, why })
  async function nowReady() {
    if (!now) {
      const kept = (await chrome.storage.session.get(NOW_KEY).catch(() => ({})))[NOW_KEY];
      now = now || (isObj(kept) ? kept : {});
      // (the clock set back since: a wait or a look that would lie too far ahead counts as none)
      if (!(now.until - Date.now() <= AFTER_MOST)) now.until = 0;
      if (!(now.lookedAt <= Date.now())) now.lookedAt = 0;
      if (!(now.whoAt <= Date.now())) now.whoAt = 0;
    }
    return now;
  }
  const saveNow = () => chrome.storage.session.set({ [NOW_KEY]: now }).catch(() => {});
  function refused(e) {
    const [first, most] = WAITS[e.why];
    now.fails = now.why === e.why ? (now.fails || 0) + 1 : 1;
    now.why = e.why;
    now.until = Date.now() + Math.max(Math.min(first * 2 ** (now.fails - 1), most), e.wait);
    if (e.why === 'out') now.who = null;
    chrome.alarms.create(ALARM, { when: now.until, periodInMinutes: EVERY });
  }

  // --- comparing ---
  const seenOf = (page, was) => ({ seen: [...new Set([...page.rows.map((r) => r.id), ...(was ? was.seen : [])])].slice(0, SEEN), floor: page.low });
  const newIn = (page, was) => page.rows.filter((r) => !was.seen.includes(r.id) && (!was.floor || r.created > was.floor));
  const rowsFor = (kind, page) =>
    kind === 'completed' ? { ...page, rows: page.rows.filter((r) => r.status == null || r.status === 'Completed') } : page; // (one still being processed: once it's done)
  const openOf = (page) => Object.fromEntries(page.rows.map((r) => [r.id, r.created]));

  // One look's answer against what was kept of this player (`was`, or undefined): { changed, next, news: [{ kind, rows,
  // more }], gone: ids of sent trades that ended, to find in Inactive }
  function compare(kinds, pages, was) {
    const out = { changed: false, next: {}, news: [], gone: [] };
    for (const kind of kinds) {
      const page = rowsFor(kind, pages[KINDS[kind]]);
      const had = was && was[kind];
      if (kind === 'declined') {
        const open = openOf(page);
        out.next.declined = { open, gone: {} };
        if (!had) {
          out.changed = true;
          continue;
        }
        for (const id of Object.keys(had.open)) {
          if (id in open) continue;
          if (page.more && had.open[id] <= page.low) open[id] = had.open[id]; // (older than this answer reaches: not known)
          else out.gone.push(id);
        }
        for (const id of Object.keys(had.gone || {})) if (!(id in open)) out.gone.push(id);
        const done = pages.Completed ? pages.Completed.rows : [];
        out.gone = out.gone.filter((id) => !done.some((r) => r.id === id));
        if (Object.keys(open).sort().join() !== Object.keys(had.open).sort().join() || out.gone.length) out.changed = true;
        continue;
      }
      const rows = had ? newIn(page, had) : [];
      if (had && !rows.length) {
        out.next[kind] = had;
        continue;
      }
      out.changed = true;
      out.next[kind] = seenOf(page, had);
      if (rows.length) out.news.push({ kind, rows, more: page.more && rows.length === page.rows.length });
    }
    return out;
  }
  // the sent trades that ended, as Roblox lists them in Inactive: those the other player declined
  async function declinedOf(gone, next, was) {
    const page = await list('Inactive');
    const rows = [];
    for (const id of gone) {
      const r = page.rows.find((x) => x.id === id);
      if (r && r.status === 'Declined') rows.push(r);
      else if (!r) {
        // (not listed yet, or completed: looked for again a few times)
        const tries = ((was.gone && was.gone[id]) || 0) + 1;
        if (tries < GONE_TRIES) next.gone[id] = tries;
      }
    }
    const own = rows.length ? (await store.get(OWN_KEY))[OWN_KEY] || {} : {}; // (read last: a Cancel of a moment ago)
    return rows.filter((r) => !(r.id in own));
  }

  // --- a look ---
  async function players() {
    const kept = (await store.get(KEY))[KEY];
    return isObj(kept) && isObj(kept.players) ? kept.players : {};
  }
  // `sent`: a trade was just sent from a page here: only the kinds read from Sent's list (Outbound), and a wait after a
  // sign-out or a failure doesn't hold it
  async function lookNow(sent) {
    await S.ready;
    await nowReady();
    const kinds = kindsOn().filter((k) => !sent || KINDS[k] === 'Outbound');
    const held = Date.now() < (now.until || 0);
    if (!kinds.length || (held && !(sent && now.why !== 'busy'))) return;
    now.lookedAt = Date.now();
    let asked = false;
    const askWho = async () => {
      const id = await whoNow();
      const same = id === now.who;
      [now.who, now.whoAt, asked] = [id, Date.now(), true];
      return same;
    };
    try {
      for (let round = 0; round < 2; round++) {
        if (!now.who || Date.now() - now.whoAt >= WHO_EVERY) await askWho();
        const pages = {};
        for (const tab of new Set(kinds.map((k) => KINDS[k]))) pages[tab] = await list(tab);
        const all = await players();
        const got = compare(kinds, pages, all[now.who]);
        if (got.changed) {
          // (another player signed in since: these lists are theirs, so looked at again as theirs)
          if (!asked && !(await askWho())) continue;
          if (got.gone.length) {
            const rows = await declinedOf(got.gone, got.next.declined, all[now.who].declined);
            if (rows.length) got.news.push({ kind: 'declined', rows, more: false });
          }
          await tell(got.news, now.who, () => keep(got.next));
        }
        break;
      }
      [now.fails, now.why, now.until] = [0, '', 0];
      if (held) chrome.alarms.create(ALARM, { periodInMinutes: EVERY }); // (the wait's alarm, ahead: the minute's again)
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      refused(e);
    } finally {
      await saveNow();
    }
  }
  async function keep(next) {
    const all = await players();
    const was = all[now.who] || {};
    const mine = { t: Date.now() };
    // (one switched off meanwhile: forgotten; one not looked at, Sent's list alone read: as it was)
    for (const kind of kindsOn()) if (next[kind] || was[kind]) mine[kind] = next[kind] || was[kind];
    all[now.who] = mine;
    const ids = Object.keys(all).sort((a, b) => (all[b].t || 0) - (all[a].t || 0));
    for (const old of ids.slice(PLAYERS)) delete all[old];
    await store.set({ [KEY]: { players: all } });
  }
  // the numbers read first, then what's seen is kept (`kept`), then told: a background stopped in between tells it at the
  // next look instead of twice
  async function tell(news, me, kept) {
    const total = news.reduce((n, x) => n + x.rows.length, 0);
    const out = [];
    const values = total ? await valuesKept() : null;
    let refusal = null;
    for (const { kind, rows, more } of news) {
      if (rows.length > 1 && total > FEW) {
        out.push({ kind, id: ALARM + ':' + kind, words: sumWords(kind, rows, more) });
        continue;
      }
      for (const r of rows.slice().reverse()) {
        let v = null;
        if (!refusal) {
          try {
            v = await numbers(r.id, me, values);
          } catch (e) {
            if (e instanceof Refused && e.why !== 'down') refusal = e; // (told without numbers; nothing more asked)
          }
        }
        out.push({ kind, id: ALARM + ':' + kind + ':' + r.id, words: words(kind, r.name, v) });
      }
    }
    await kept();
    for (const { kind, id, words: [title, message] } of out) {
      if (!on(kind)) continue; // (switched off meanwhile)
      chrome.notifications.create(id, { type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon128.png'), title, message }, () => void chrome.runtime.lastError);
    }
    if (refusal) throw refusal;
  }

  // one thing at a time: a look, or the kept lists of kinds switched off let go
  let line = Promise.resolve();
  let waiting = null; // (a look not started yet: two asks for one make one)
  function inLine(f) {
    const run = line.then(f);
    line = run.catch((e) => console.warn('RoTrading Utilities (trade notifications):', e));
    return line;
  }
  function look() {
    if (!waiting) {
      waiting = inLine(() => {
        waiting = null;
        return lookNow();
      });
    }
    return waiting;
  }
  // a look before the alarm's: `after` ms from now, APART after the last one; asked for again meanwhile, still one
  let between = null;
  function lookBetween(after) {
    if (!between) {
      between = nowReady()
        .then(() => sleep(Math.max(after, (now.lookedAt || 0) + APART - Date.now())))
        .then(() => {
          between = null;
          return look();
        });
    }
    return between;
  }

  // a trade just sent from a page here: Sent's list read SOON after (APART after the last look), unless a look began
  // meanwhile; asked for again meanwhile, still one
  let sending = null;
  function lookSent() {
    if (!sending) {
      const at = Date.now();
      sending = nowReady()
        .then(() => sleep(Math.max(SOON, (now.lookedAt || 0) + APART - Date.now())))
        .then(() => {
          sending = null;
          return inLine(() => ((now.lookedAt || 0) >= at ? null : lookNow(true)));
        });
    }
    return sending;
  }

  // the alarm there while a kind is on (an update of the extension clears it), gone with all off; `changed`: the settings did
  async function setup(changed) {
    await S.ready;
    const kinds = kindsOn();
    if (!kinds.length) await chrome.alarms.clear(ALARM);
    else if (!(await chrome.alarms.get(ALARM))) await chrome.alarms.create(ALARM, { periodInMinutes: EVERY });
    if (!changed) return;
    let fresh = false;
    await inLine(async () => {
      const all = await players();
      let gone = false;
      for (const p of Object.values(all)) {
        for (const kind of Object.keys(KINDS)) if (p[kind] && !kinds.includes(kind)) gone = delete p[kind]; // (on again later: from what's there then)
        if (kinds.some((k) => !p[k])) fresh = true;
      }
      if (gone) await store.set({ [KEY]: { players: all } });
    });
    if (kinds.length && (fresh || !Object.keys(await players()).length)) await lookBetween(0);
  }

  RB.hear(chrome.alarms.onAlarm, (a) => {
    if (a.name === ALARM) look();
  });
  RB.hear(chrome.runtime.onStartup, () => {}); // (the background wakes with the browser, so the alarm is looked after below)
  RB.hear(chrome.storage.onChanged, (changes, area) => {
    if (area === 'local' && changes['settings:v1']) setup(true);
  });
  RB.whenAgreed(() => setup(false));

  // what the player did on a Roblox page here (src/roblox/trades/own-answers.js)
  let owning = Promise.resolve();
  RB.hear(chrome.runtime.onMessage, (msg, sender) => {
    if (!mayAsk(msg, sender) || msg.type !== 'tradeDid') return; // (src/background/service-worker.js MAY_ASK: Roblox's pages only)
    if (msg.did === 'sent') lookSent();
    const id = msg.did === 'declined' ? digits(msg.id) : null;
    if (!id) return;
    owning = owning
      .then(async () => {
        const own = (await store.get(OWN_KEY))[OWN_KEY] || {};
        own[id] = Date.now();
        const ids = Object.keys(own).sort((a, b) => own[b] - own[a]);
        for (const old of ids.slice(OWN)) delete own[old];
        await store.set({ [OWN_KEY]: own });
      })
      .catch(() => {});
  });

  RB.hear(chrome.notifications.onClicked, (id) => {
    if (!id.startsWith(ALARM + ':')) return;
    chrome.notifications.clear(id);
    const tab = TABS[id.split(':')[1]];
    const url = PAGE + (tab ? '?tab=' + tab : '');
    chrome.tabs.create({ url }).then(
      (t) => chrome.windows.update(t.windowId, { focused: true }),
      () => chrome.windows.create({ url }) // (no window open)
    ).catch(() => {});
  });
})();
