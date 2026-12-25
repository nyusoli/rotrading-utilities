// Reads what's in your trades from Roblox (trades.roblox.com/v2/trades/<id>, with your login, read only) for the
// trades list and its preview, and keeps each one, so it's read once.
//
//   RBX.trade(id, { hurry, later })   a trade's items and Robux, both sides
//   RBX.thumbs(items)                 the items' pictures
//   RBX.decline(id)                   declines or cancels a trade
//
// One request at a time and at most 45 a minute, of the 50 Roblox allows, counted over every tab; after a "too many"
// (429) all of them wait. RBX.decline is the only request on Roblox that changes anything:
// src/roblox/trades/trades-list.js calls it after your two own clicks.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(function () {
  'use strict';
  const RBX = globalThis.RBX;
  if (!RBX || typeof RBX.trade === 'function') return;

  const TRADES_API = 'https://trades.roblox.com';
  const THUMBS_API = 'https://thumbnails.roblox.com';
  const GAP = 200; // (between two trades asked: the end of one, the start of the next)
  const MOST = { ahead: 30, view: 40, hover: 45 }; // (trades asked in any MINUTE, by what for, of the 50 Roblox allows)
  const MINUTE = 61e3; // (a second over: an ask may reach Roblox later than the one before it did)
  const PAUSE = 30e3; // (after a 429)
  const SLOW_FOR = 5 * 60e3; // (after a 429, for this long: the gaps twice as long, half as many a minute, each 429 again...)
  const SLOW_MOST = 8; // (...up to so many times; and the asks for rows not in view held back)
  const STEP_DOWN = 60e3; // (then half of that at once and again each STEP_DOWN, back to their own)
  const FAILED_FOR = 60e3; // (a trade or picture that failed: null this long)
  const TIMEOUT = 20e3;
  const KEEP = 5000;
  const MAX_ITEMS = 4; // (Roblox's trades hold at most 4 items a side: more is not its answer, nor a trade it read)
  const SAVE_EVERY = 5e3; // (the copy kept written at most this often while trades are being read)
  const SAVE_END = 1e3; // (and this long after the last one)
  const K_ONE = 'rbtrade:t:'; // (+ the trade's id: { t, trade })
  const K_INDEX = 'rbtrade:ix'; // ({ [id]: t } of the trades kept)

  const digits = (v) => (v != null && /^\d{1,20}$/.test(String(v)) ? String(v) : null);
  // text from Roblox's answer, as text: trimmed, no control characters, at most `max` long (null when there's none)
  function clean(v, max) {
    if (typeof v !== 'string') return null;
    const s = v.replace(/[\u0000-\u001f\u007f]/g, '').trim();
    return s ? s.slice(0, max) : null;
  }
  function me() {
    const meta = document.querySelector('meta[name="user-data"]');
    return meta ? digits(meta.getAttribute('data-userid')) : null;
  }
  let wake = null; // (cuts the wait short: a new ask while waiting, nudge())
  const sleep = (ms) =>
    new Promise((ok) => {
      const t = setTimeout(ok, ms);
      wake = () => {
        clearTimeout(t);
        ok();
      };
    });

  // --- the waits after a 429, shared by every tab (so no tab has to find out by a 429 of its own): what one tab writes, the others take at once, and a page opened later as it loads. Each in its own key of
  // chrome.storage.local, "rbwait:<name>": { by (the tab's own mark), ... }, only times and counts. `take` gets another
  // tab's (or an earlier page's) and checks it; ready: once the one kept has been read. (Roblox's pages aren't shown how
  // long a refusal asks for, its Retry-After: src/background/quick-trade-reads.js; so the times are the extension's own.)
  RBX.sharedWait = (name, take) => {
    const K = 'rbwait:' + name;
    const by = Math.random().toString(36).slice(2);
    const read = (v) => {
      if (v && typeof v === 'object' && v.by !== by) take(v);
    };
    let ready = Promise.resolve();
    try {
      ready = chrome.storage.local.get(K).then((o) => read(o[K])).catch(() => {});
      chrome.storage.onChanged.addListener((changes, area) => area === 'local' && changes[K] && read(changes[K].newValue));
    } catch (e) {} // (the extension was reloaded under the page: this tab's own waits only)
    return {
      ready,
      put(v) {
        try {
          chrome.storage.local.set({ [K]: { by, ...v } }).catch(() => {});
        } catch (e) {}
      },
    };
  };
  // a time of another tab's, when it's later than `mine` and no further ahead than `most` (else a clock set back since)
  RBX.laterOf = (mine, t, most) => (Number.isFinite(t) && t > mine && t <= Date.now() + most ? t : mine);

  // --- Roblox's answer, checked: everything in it is data (numbers and words, never HTML) ---
  function item(x) {
    if (!x || typeof x !== 'object' || !x.itemTarget || typeof x.itemTarget !== 'object') return null;
    const id = digits(x.itemTarget.targetId);
    if (!id) return null;
    const bundle = x.itemTarget.itemType === 'Bundle'; // (a dynamic head: its bundle, as src/roblox/page-world/page-trade-data.js)
    const ci = typeof x.collectibleItemInstanceId === 'string' && /^[\w-]{1,64}$/.test(x.collectibleItemInstanceId) ? x.collectibleItemInstanceId : null;
    const rap = Number(x.recentAveragePrice);
    const serial = x.serialNumber != null && /^\d{1,9}$/.test(String(x.serialNumber)) ? Number(x.serialNumber) : null;
    return {
      id,
      kind: bundle ? 'b' : 'a',
      rap: Number.isFinite(rap) && rap > 0 && rap < 1e12 ? Math.round(rap) : 0,
      ci,
      serial,
      name: clean(x.itemName, 120) || '',
      thumb: { type: bundle ? 'Bundle' : 'Asset', id },
    };
  }
  // an offer: { user: { id, name, displayName } | null (a moderated player: Roblox's answer has none), items, robux }
  function offer(o) {
    if (!o || typeof o !== 'object' || !Array.isArray(o.items) || o.items.length > MAX_ITEMS) return null;
    const items = [];
    for (const x of o.items) {
      const it = item(x);
      if (!it) return null; // (one item not as it should be: the whole trade refused, never a total missing one)
      items.push(it);
    }
    const robux = o.robux == null ? 0 : Number(o.robux);
    if (!Number.isFinite(robux) || robux < 0 || robux > 1e10) return null;
    const u = o.user && typeof o.user === 'object' ? o.user : null;
    const user =
      u && digits(u.id)
        ? { id: digits(u.id), name: typeof u.name === 'string' && /^\w{1,20}$/.test(u.name) ? u.name : null, displayName: clean(u.displayName, 64) }
        : null;
    return { user, items, robux: Math.round(robux) };
  }
  // a trade as kept: { id, status, offers: [participantAOffer, participantBOffer] }, both players' offers with their user
  // ids, so which side is the signed-in player's is read each time it's answered (another account in the same browser:
  // the same trade, the other way round)
  function parse(id, body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    if (body.id != null && digits(body.id) !== id) return null;
    const a = offer(body.participantAOffer);
    const b = offer(body.participantBOffer);
    if (!a || !b) return null;
    if (a.user && b.user && a.user.id === b.user.id) return null; // (one player on both sides: not a trade)
    const status = typeof body.status === 'string' && /^\w{1,40}$/.test(body.status) ? body.status : null;
    return { id, status, offers: [a, b] };
  }
  // a kept copy, as this file writes them
  function keptOk(id, rec) {
    const okOffer = (o) =>
      o && typeof o === 'object' && Array.isArray(o.items) && o.items.length <= MAX_ITEMS && Number.isFinite(o.robux) &&
      (o.user === null || (o.user && typeof o.user === 'object' && digits(o.user.id))) &&
      o.items.every((it) => it && typeof it === 'object' && digits(it.id) && (it.kind === 'a' || it.kind === 'b'));
    return !!(rec && typeof rec === 'object' && rec.id === id && Array.isArray(rec.offers) && rec.offers.length === 2 && rec.offers.every(okOffer));
  }
  // a trade as written to the copy kept: its items without their picture's type and id (their kind's and their own) and
  // without the serial and the copy's id they don't have; and back, as parse() gives it
  const each = (rec, one) => ({ id: rec.id, status: rec.status, offers: rec.offers.map((o) => ({ user: o.user, items: o.items.map(one), robux: o.robux })) });
  const slim = (rec) =>
    each(rec, (it) => {
      const s = { id: it.id, kind: it.kind, rap: it.rap, name: it.name };
      if (it.ci != null) s.ci = it.ci;
      if (it.serial != null) s.serial = it.serial;
      return s;
    });
  const whole = (rec) =>
    each(rec, (it) => ({
      id: it.id, kind: it.kind, rap: it.rap, ci: it.ci == null ? null : it.ci, serial: it.serial == null ? null : it.serial, name: it.name,
      thumb: { type: it.kind === 'b' ? 'Bundle' : 'Asset', id: it.id },
    }));
  // the trade as the signed-in player sees it (give: their offer, get: the partner's), or null when neither offer is
  // theirs (or the page says no one is signed in); the same object each time while the player is the same
  const views = new Map(); // id: { self, rec, info }
  function view(rec) {
    const self = me();
    if (!self || !rec) return null;
    const v = views.get(rec.id);
    if (v && v.self === self && v.rec === rec) return v.info;
    const [a, b] = rec.offers;
    const pair = a.user && a.user.id === self ? [a, b] : b.user && b.user.id === self ? [b, a] : null;
    const info = pair && {
      id: rec.id,
      status: rec.status,
      partner: pair[1].user ? Object.assign({}, pair[1].user) : null,
      give: { items: pair[0].items, robux: pair[0].robux },
      get: { items: pair[1].items, robux: pair[1].robux },
    };
    views.set(rec.id, { self, rec, info });
    return info;
  }

  // --- the trades known: memory, and the copy kept ---
  const known = new Map(); // id: the trade as kept (for good)
  const dirty = new Map(); // id: when it was read from Roblox, of each one not written to the copy kept yet
  // one trade kept ({ t, trade }) into memory: true when taken
  function take(id, v) {
    if (!digits(id) || known.has(id) || !v || typeof v !== 'object' || !keptOk(id, v.trade)) return false;
    known.set(id, whole(v.trade));
    return true;
  }
  // the index as kept: { [id]: t }, only ids and numbers
  function index(v) {
    const out = {};
    if (v && typeof v === 'object' && !Array.isArray(v)) for (const [id, t] of Object.entries(v)) if (digits(id) && Number.isFinite(t)) out[id] = t;
    return out;
  }
  let loaded;
  try {
    const store = chrome.storage.local;
    loaded = store
      .get(K_INDEX)
      .then(async (o) => {
        const ix = index(o[K_INDEX]);
        const ids = Object.keys(ix);
        if (ids.length) {
          const got = await store.get(ids.map((id) => K_ONE + id));
          for (const id of ids) take(id, got[K_ONE + id]);
        }
      })
      .catch(() => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      // (another tab's trades, as it writes them)
      for (const [k, c] of Object.entries(changes)) if (k.startsWith(K_ONE) && c && c.newValue) take(k.slice(K_ONE.length), c.newValue);
    });
  } catch (e) {
    loaded = Promise.resolve(); // (the extension was reloaded under the page: memory only)
  }
  // Written together, not after each trade read: while trades are being read, at most every SAVE_EVERY; when the line is
  // done, once, SAVE_END later (a hover's trade, or the last of a list). Each time only the trades new since, with the
  // index (one set), and the oldest beyond KEEP dropped (one remove).
  let saveTimer = 0;
  let saving = Promise.resolve();
  function keep(id) {
    dirty.set(id, Date.now());
    if (!saveTimer) saveTimer = setTimeout(save, SAVE_EVERY);
  }
  function saveSoon() {
    if (!dirty.size) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, SAVE_END);
  }
  function save() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    const fresh = [...dirty];
    dirty.clear();
    if (!fresh.length) return saving;
    saving = saving.then(async () => {
      try {
        const store = chrome.storage.local;
        const [o, keys] = await Promise.all([store.get(K_INDEX), typeof store.getKeys === 'function' ? store.getKeys().catch(() => null) : null]);
        const ix = index(o[K_INDEX]); // (as written last, by any tab)
        // (a trade another tab wrote while this one was writing its index, so left out of it: in it again, as the oldest)
        if (Array.isArray(keys)) {
          for (const k of keys) {
            const id = k.startsWith(K_ONE) ? digits(k.slice(K_ONE.length)) : null;
            if (id && ix[id] === undefined) ix[id] = 0;
          }
        }
        const put = {};
        for (const [id, t] of fresh) {
          if (!known.has(id) || ix[id] >= t) continue; // (already kept, read as late or later: another tab's)
          ix[id] = t;
          put[K_ONE + id] = { t, trade: slim(known.get(id)) };
        }
        const drop = (most) => {
          const gone = [];
          const ids = Object.keys(ix);
          if (ids.length > most) {
            ids.sort((x, y) => ix[y] - ix[x]);
            for (const old of ids.slice(most)) {
              delete ix[old];
              delete put[K_ONE + old];
              gone.push(K_ONE + old); // (dropped from the copy kept; still known in this page)
            }
          }
          return gone;
        };
        const gone = drop(KEEP);
        put[K_INDEX] = ix;
        try {
          await store.set(put);
        } catch (e) {
          gone.push(...drop(Math.floor(Object.keys(ix).length / 2))); // (no room left: the oldest half out first)
          await store.remove(gone);
          await store.set(put);
        }
        if (gone.length) await store.remove(gone);
      } catch (e) {} // (the extension was reloaded under the page)
    });
    return saving;
  }
  addEventListener('pagehide', () => {
    if (dirty.size) save(); // (leaving the page: what's read kept, if the browser lets it finish)
  });

  // --- asking Roblox for trades: one at a time, the line's first next ---
  const failedAt = new Map(); // id: when it failed
  const asking = new Map(); // id: { promise, done, hurry, later, seq } of each trade waiting or being asked
  const line = []; // ids waiting, the next first
  let running = false;
  let lastAt = 0; // when the last request finished
  let pausedUntil = 0; // (after a 429)
  let refusedAt = 0; // (the last 429)
  let slow = 1; // (how many times as long the last 429 left the gaps: until slowUntil, then halved each STEP_DOWN, back to 1)
  let slowUntil = 0;
  const tradeWait = RBX.sharedWait('trades', (v) => {
    pausedUntil = RBX.laterOf(pausedUntil, v.until, PAUSE);
    refusedAt = RBX.laterOf(refusedAt, v.at, 0);
    const later = RBX.laterOf(slowUntil, v.slowUntil, SLOW_FOR);
    if (later === slowUntil || ![2, 4, 8].includes(v.slow)) return;
    [slowUntil, slow] = [later, v.slow];
    if (typeof RBX.schedule === 'function') RBX.schedule(); // (a search under way stops, as after a 429 of its own)
  });
  // when each trade of the last MINUTE was asked, the oldest first: every tab's (written at each ask, "rbwait:asked"), so
  // two tabs together keep to one count, and a page loaded again goes on with it
  let asked = [];
  const askedNow = (now) => (asked = asked.filter((t) => t > now - MINUTE && t <= now));
  const askWait = RBX.sharedWait('asked', (v) => {
    if (!Array.isArray(v.at)) return;
    asked = [...new Set(asked.concat(v.at.filter(Number.isFinite)))].sort((a, b) => a - b);
    askedNow(Date.now());
  });
  function count() {
    const now = Date.now();
    askedNow(now).push(now);
    askWait.put({ at: asked });
  }
  // a trade opened in Roblox's trade window: its page asked for it itself, one of the same 50 (src/roblox/trades/trades-list.js says so)
  let openId = null;
  RBX.tradeOpened = (id) => {
    if (id === openId) return;
    openId = id;
    count();
  };
  loaded = Promise.all([loaded, tradeWait.ready, askWait.ready]);
  const BUSY = {};
  let lastSeq = 0; // (each trade asked for numbered, in order: seq)
  // a trade into the line: a hover's (hurry) first; the others in the order put in, but the list's asks for rows not in
  // view (later) after every one that isn't, in the order they were first asked for (the list asks from the top down)
  function place(key) {
    const w = asking.get(key);
    if (!w) return;
    if (w.hurry) return void line.unshift(key);
    const at = line.findIndex((k) => {
      const x = asking.get(k);
      return !!(x && x.later) && (!w.later || x.seq > w.seq);
    });
    if (at < 0) line.push(key);
    else line.splice(at, 0, key);
  }

  // how many times as slow as usual at `now` (1, or more after a 429), the gap before the next request, and how long until
  // one more ask for `w` (asking's) keeps to its MOST in any MINUTE (0: now)
  const slowAt = (now) => (now < slowUntil ? slow : Math.max(1, slow / 2 ** (1 + Math.floor((now - slowUntil) / STEP_DOWN))));
  const gapAt = (now) => Math.round(GAP * slowAt(now));
  function fullAt(now, w) {
    const most = Math.max(1, Math.floor(MOST[w && w.hurry ? 'hover' : w && w.later ? 'ahead' : 'view'] / slowAt(now)));
    const n = askedNow(now).length;
    return n < most ? 0 : asked[n - most] + MINUTE - now;
  }
  const isLater = (k) => !!(asking.get(k) && asking.get(k).later);
  // a new ask, or one moved up: the line looked at again now (it may be waiting for the slow-down to end)
  function nudge() {
    if (running && wake) wake();
  }

  // the trade's answer to whoever waits for it: as the signed-in player sees it, or null
  function finish(id) {
    const w = asking.get(id);
    asking.delete(id);
    if (w) w.done(known.has(id) ? view(known.get(id)) : null);
  }
  // an ask still wanted, looked at just before it's made (see the top: the settings): a hover's while the preview is on,
  // the list's while the list wants that trade, any other caller's always
  function wanted(key) {
    const w = asking.get(key);
    if (!w) return false;
    const S = globalThis.RB && globalThis.RB.settings;
    if (w.hurry && (!S || S.on('rbx-preview'))) return true;
    if (w.list) return typeof RBX.listWants !== 'function' || !!RBX.listWants(key);
    return !w.hurry;
  }
  // one no longer wanted: out of the line, never asked, answered undefined
  function drop(key) {
    const w = asking.get(key);
    asking.delete(key);
    if (w) w.done(undefined);
  }
  function sweep() {
    for (const key of line.slice()) {
      if (wanted(key)) continue;
      line.splice(line.indexOf(key), 1);
      drop(key);
    }
  }
  async function ask(id) {
    let res;
    try {
      res = await fetch(TRADES_API + '/v2/trades/' + id, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
    } catch (e) {
      return null;
    }
    if (res.status === 429) return BUSY;
    if (res.status !== 200) return null;
    try {
      return parse(id, await res.json());
    } catch (e) {
      return null; // (not Roblox's JSON: a challenge page, say)
    }
  }
  async function run() {
    if (running) return;
    running = true;
    try {
      while (line.length) {
        const now = Date.now();
        // (while slowed after a 429, the first that isn't a `later`: those held back until the slow-down is over, a new
        // ask wakes it)
        const at = now < slowUntil ? line.findIndex((k) => !isLater(k)) : 0;
        if (at < 0) {
          await sleep(slowUntil - now);
          continue;
        }
        if (known.has(line[at])) {
          finish(line.splice(at, 1)[0]); // (known meanwhile: the trade window's, or another tab's)
          continue;
        }
        if (!wanted(line[at])) {
          drop(line.splice(at, 1)[0]); // (its feature switched off meanwhile: never asked)
          continue;
        }
        const wait = Math.max(lastAt + gapAt(now) - now, pausedUntil - now, fullAt(now, asking.get(line[at])));
        if (wait > 0) {
          await sleep(wait); // (then looked at again: a hover, or a row in view now, may have come to the front meanwhile)
          continue;
        }
        const id = line.splice(at, 1)[0];
        if (!me()) {
          finish(id); // (no one signed in on the page now: null, nothing asked)
          continue;
        }
        count();
        const got = await ask(id);
        lastAt = Date.now();
        if (got === BUSY) {
          refusedAt = lastAt;
          pausedUntil = lastAt + PAUSE;
          slow = Math.min(SLOW_MOST, slowAt(lastAt) * 2);
          slowUntil = lastAt + SLOW_FOR;
          tradeWait.put({ at: refusedAt, until: pausedUntil, slow, slowUntil }); // (every tab's)
          line.unshift(id); // (asked again after the pause, if still wanted; whoever waits for it goes on waiting)
          if (typeof RBX.schedule === 'function') RBX.schedule(); // (the search stops)
          continue;
        }
        if (got) {
          known.set(id, got);
          keep(id);
        } else failedAt.set(id, lastAt);
        finish(id);
      }
    } catch (e) {
      console.warn('RoTrading Utilities (Roblox trades, reading trades):', e);
    } finally {
      running = false;
      saveSoon();
    }
  }

  RBX.trade = (id, opts) => {
    try {
      const key = digits(id);
      // (without the page's signed-in player, whose side is whose can't be told: null, nothing asked)
      if (!key || !me()) return Promise.resolve(null);
      const hurry = !!(opts && opts.hurry);
      const later = !hurry && !!(opts && opts.later);
      const list = !!(opts && opts.list);
      if (known.has(key)) return Promise.resolve(view(known.get(key)));
      const w = asking.get(key);
      if (w) {
        if (list) w.list = true;
        if (hurry) {
          w.hurry = true;
          w.later = false;
          const at = line.indexOf(key);
          if (at > 0) line.unshift(...line.splice(at, 1));
          nudge();
        } else if (!w.hurry && later !== !!w.later) {
          // (the list's row in view now, not when it was asked: moved up, ahead of those for rows not in view; or the other
          // way round, scrolled away from: moved back among those)
          w.later = later;
          const at = line.indexOf(key);
          if (at >= 0) {
            line.splice(at, 1);
            place(key);
          }
          nudge();
        }
        return w.promise;
      }
      if (Date.now() - (failedAt.get(key) || -Infinity) < FAILED_FOR) return Promise.resolve(null);
      const entry = { hurry, later, list, seq: ++lastSeq };
      entry.promise = new Promise((ok) => (entry.done = ok));
      asking.set(key, entry);
      loaded.then(() => {
        if (known.has(key)) return finish(key); // (kept from before: never asked again)
        place(key);
        run();
        nudge();
      });
      return entry.promise;
    } catch (e) {
      return Promise.resolve(null);
    }
  };
  // whether these asks are held back by a 429 now (src/roblox/trades/not-owned.js then asks nothing for the list's rows either)
  RBX.tradesHeld = () => Date.now() < Math.max(pausedUntil, slowUntil);
  // when Roblox last said "too many" (0: not in this page's life), and for how long from now nothing is asked (ms)
  RBX.tradesRefused = () => refusedAt;
  RBX.tradesPaused = () => Math.max(0, pausedUntil - Date.now());
  // the asks waiting that are no longer wanted taken out now: after each of the list's passes, and at each
  // change of the settings
  RBX.tradeSweep = () => {
    try {
      sweep();
    } catch (e) {}
  };
  try {
    globalThis.RB.settings.watch(RBX.tradeSweep);
  } catch (e) {} // (no settings: every ask wanted, as before them)
  RBX.tradeCached = (id) => {
    const key = digits(id);
    return key && known.has(key) ? view(known.get(key)) : undefined;
  };
  RBX.tradesReady = loaded.then(
    () => true,
    () => true
  );
  RBX.tradeKeep = (id, body) => {
    try {
      const key = digits(id);
      const self = me();
      if (!key || !self || known.has(key)) return false;
      const rec = parse(key, body);
      // (only a trade of the signed-in player's: one where neither offer is theirs would only leave its row blank)
      if (!rec || !rec.offers.some((o) => o.user && o.user.id === self)) return false;
      known.set(key, rec); // (in memory only, for this page's life: never written to the copy kept)
      failedAt.delete(key);
      // (waiting in the line: answered now; one being asked this moment is answered when Roblox answers, the same)
      const at = line.indexOf(key);
      if (at >= 0) {
        line.splice(at, 1);
        finish(key);
      }
      return true;
    } catch (e) {
      return false;
    }
  };

  // --- pictures (Roblox's thumbnails API) ---
  const thumbKnown = new Map(); // "Asset:123": the picture's address, or null when Roblox has none
  const thumbFailedAt = new Map();
  let thumbPausedUntil = 0; // (after a 429: no picture asked of Roblox until then, any picture)
  const thumbWait = RBX.sharedWait('pictures', (v) => (thumbPausedUntil = RBX.laterOf(thumbPausedUntil, v.until, PAUSE)));
  const thumbWant = new Map(); // "Asset:123": the asks waiting for it (in the order asked)
  let thumbRunning = false;
  function picture(u) {
    try {
      const x = new URL(u);
      return x.protocol === 'https:' && (x.hostname === 'rbxcdn.com' || x.hostname.endsWith('.rbxcdn.com')) ? x.href : null;
    } catch (e) {
      return null;
    }
  }
  // { id: address, or null (none for good), or undefined (not drawn yet: asked again next time) }, or null (no answer), or
  // BUSY (429: too many asks)
  async function thumbAsk(type, ids) {
    const url = THUMBS_API + (type === 'Bundle' ? '/v1/bundles/thumbnails?bundleIds=' : '/v1/assets?assetIds=') + ids.join(',') + '&size=150x150&format=webp&isCircular=false';
    try {
      const res = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT) });
      if (res.status === 429) return BUSY;
      if (res.status !== 200) return null;
      const body = await res.json();
      if (!body || !Array.isArray(body.data)) return null;
      const out = new Map();
      for (const d of body.data) {
        const id = d && typeof d === 'object' ? digits(d.targetId) : null;
        if (!id || !ids.includes(id)) continue;
        if (d.state === 'Completed') out.set(id, picture(d.imageUrl));
        else if (d.state !== 'Pending') out.set(id, null); // (Blocked, Error, …)
      }
      return out;
    } catch (e) {
      return null;
    }
  }
  async function thumbRun() {
    if (thumbRunning) return;
    thumbRunning = true;
    try {
      await new Promise((ok) => setTimeout(ok, 0)); // (the asks made together: one request)
      while (thumbWant.size) {
        const type = thumbWant.keys().next().value.split(':')[0];
        const keys = [...thumbWant.keys()].filter((k) => k.startsWith(type + ':')).slice(0, 100);
        const got = await thumbAsk(type, keys.map((k) => k.slice(type.length + 1)));
        const now = Date.now();
        if (got === BUSY) {
          // (too many asks: none for any picture for PAUSE, every one waiting answered none now, asked again after it)
          thumbPausedUntil = now + PAUSE;
          thumbWait.put({ until: thumbPausedUntil }); // (every tab's)
          for (const waiting of thumbWant.values()) for (const done of waiting) done(null);
          thumbWant.clear();
          break;
        }
        for (const k of keys) {
          const v = got ? got.get(k.slice(type.length + 1)) : undefined;
          if (got && v !== undefined) thumbKnown.set(k, v);
          else if (!got) thumbFailedAt.set(k, now);
          const waiting = thumbWant.get(k) || [];
          thumbWant.delete(k);
          for (const done of waiting) done(v || null);
        }
      }
    } catch (e) {
      console.warn('RoTrading Utilities (Roblox trades, pictures):', e);
    } finally {
      thumbRunning = false;
    }
  }
  RBX.thumbs = async (list) => {
    const out = new Map();
    try {
      await thumbWait.ready;
      const waits = [];
      for (const x of Array.isArray(list) ? list : []) {
        const type = x && (x.type === 'Asset' || x.type === 'Bundle') ? x.type : null;
        const id = x && digits(x.id);
        if (!type || !id) continue;
        const key = type + ':' + id;
        if (out.has(key)) continue;
        if (thumbKnown.has(key)) {
          out.set(key, thumbKnown.get(key));
          continue;
        }
        out.set(key, null);
        if (Date.now() - (thumbFailedAt.get(key) || -Infinity) < FAILED_FOR || Date.now() < thumbPausedUntil) continue;
        waits.push(
          new Promise((ok) => {
            const w = thumbWant.get(key);
            if (w) w.push(ok);
            else thumbWant.set(key, [ok]);
          }).then((u) => out.set(key, u))
        );
      }
      if (waits.length) {
        thumbRun();
        await Promise.all(waits);
      }
    } catch (e) {
      console.warn('RoTrading Utilities (Roblox trades, pictures):', e);
    }
    return out;
  };

  // --- declining ---
  let csrf = null; // (Roblox's token, from its last 403)
  const declining = new Map(); // id: its answer, while it's out
  async function why(res) {
    try {
      const body = await res.json();
      const e = body && Array.isArray(body.errors) && body.errors[0];
      const m = e && clean(e.message, 200);
      if (m) return m;
    } catch (e) {} // (not Roblox's JSON)
    return 'HTTP ' + res.status;
  }
  async function declineNow(id) {
    try {
      for (let i = 0; i < 2; i++) {
        const sent = csrf;
        const res = await fetch(TRADES_API + '/v1/trades/' + id + '/decline', {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: sent ? { 'x-csrf-token': sent } : {},
          signal: AbortSignal.timeout(TIMEOUT),
        });
        const fresh = res.headers.get('x-csrf-token');
        if (res.status === 403 && i === 0 && fresh && fresh !== sent && /^[\w+/=.-]{1,200}$/.test(fresh)) {
          csrf = fresh; // (Roblox's fresh token: sent once more with it)
          continue;
        }
        if (res.ok) return { ok: true };
        return { ok: false, status: res.status, why: await why(res) };
      }
    } catch (e) {} // (no answer)
    return { ok: false, status: 0, why: 'no answer' };
  }
  RBX.decline = (id) => {
    try {
      const key = digits(id);
      if (!key) return Promise.resolve({ ok: false, status: 0, why: 'not a trade id' });
      if (declining.has(key)) return declining.get(key);
      const p = declineNow(key).finally(() => declining.delete(key));
      declining.set(key, p);
      return p;
    } catch (e) {
      return Promise.resolve({ ok: false, status: 0, why: 'no answer' });
    }
  };

})();
});
