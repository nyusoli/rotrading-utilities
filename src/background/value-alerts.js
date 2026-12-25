// Alerts when an item's value changes on Rolimon's or RoUtility, and when a copy of one of your items is sold.
//
// The changes come from tradedata.soliviolet.link, without a login: one short list that's the same for everyone, about
// once a minute. Which of them concern you is decided here, in your browser. For alerts on your own items it reads the
// items you can trade from Roblox, with your login, read only, and only when a change needs them. What it has already
// told is kept in chrome.storage.local `alerts:v1`, and more than a few at once are put together in one notification.

(function () {
  'use strict';
  const PI = 'https://tradedata.soliviolet.link';
  const ROBLOX = 'https://trades.roblox.com';
  const ALARM = 'alerts';
  const KEY = 'alerts:v1';
  const ITEMS_KEY = 'alerts:items:v1';
  const NOW_KEY = 'alerts:now';
  const MIN = 60e3;
  const EVERY = 1; // (minutes between two looks)
  const LIMIT = 50; // (rows asked for)
  const MORE = { roli: 500, rt: 300 }; // (...when every row was new)
  const FRESH = 10 * MIN; // (a row first seen this long after it happened isn't told)
  const RT_WAIT = 30 * MIN; // (a RoUtility "usd" row waits this long for its Robux values)
  const SEEN_FOR = 3 * 60 * MIN; // (rows remembered at least this long)
  const FEW = 3;
  const GAP = 1000; // (between two of Roblox's pages)
  const PAGES = 40; // (2,000 different items at most)
  const ITEMS_FRESH = 10 * MIN;
  const ITEMS_KEEP = 24 * 60 * MIN;
  const WAIT = [MIN, 30 * MIN]; // (the first wait after a failure, the longest)
  const AFTER_MOST_HERE = 6 * 60 * MIN;
  const TIMEOUT = 20e3;
  const SITE = { roli: "Rolimon's", rt: 'RoUtility' };

  const S = RB.settings;
  const store = chrome.storage.local;
  const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  const digits = (v) => (v != null && /^\d{1,20}$/.test(String(v)) ? String(v) : null);
  const whole = (v) => Number.isSafeInteger(v) && v > 0;
  const num = (n) => Math.round(n).toLocaleString('en-US');
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const text = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60) : '');

  // --- what's wanted now ---
  function wants() {
    const value = S.on('alert-roli');
    const projected = value && S.on('alert-roli-projected');
    const sales = S.on('alert-sales');
    const fields = [value && 'value', projected && 'projected', sales && 'rap'].filter(Boolean);
    return { roli: fields.length ? fields : null, rt: S.on('alert-rt'), value, projected, sales };
  }
  const anyOn = () => S.on('alert-roli') || S.on('alert-rt') || S.on('alert-sales');
  let piKey = async () => true;

  // --- the words ---
  function pct(old, now) {
    const p = ((now - old) / old) * 100;
    const a = Math.abs(p);
    return (p > 0 ? '+' : p < 0 ? '-' : '') + a.toLocaleString('en-US', a > 0 && a < 0.1 ? { maximumSignificantDigits: 1 } : { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  }
  function valueWords(site, name, old, now) {
    const title = `${SITE[site]} Value Change`;
    if (!(old > 0)) return [title, `${name}: none → ${num(now)} (newly valued)`];
    if (!(now > 0)) return [title, `${name}: ${num(old)} → none (no longer valued)`];
    const d = now - old;
    return [title, `${name}: ${num(old)} → ${num(now)} (${d > 0 ? '+' : d < 0 ? '-' : ''}${num(Math.abs(d))} (${pct(old, now)}))`];
  }
  const projectedWords = (name, value) => [`${name}, now projected`, "Rolimon's" + (value > 0 ? `, value ${num(value)}` : '')];
  const saleWords = (name, price, old, now) => [`${name} sold, ${num(price)}`, `RAP ${num(old)} to ${num(now)}`];
  function sumWords(kind, site, rows, mine) {
    const n = rows.length;
    const title = {
      value: `${SITE[site]} Value Changes`,
      projected: mine ? `${n} of your items now projected` : `${n} items now projected`,
      sale: `${n} of your items sold`,
    }[kind];
    const names = [...new Set(rows.map((r) => r.name))];
    const list = names.length <= 2 ? names.join(' and ') : `${names[0]}, ${names[1]} and ${names.length - 2} more`;
    if (kind === 'value') return [title, `${n} ${mine ? 'of your items' : 'items'}: ${list}`];
    return [title, kind === 'sale' ? list : `${SITE[site]}: ${list}`];
  }

  // --- the waits after a failure, and the turns: kept over the background's naps ---
  let now = null; // ({ roli: { until, fails, at }, rt, items, turn })
  async function nowReady() {
    if (!now) {
      const kept = (await chrome.storage.session.get(NOW_KEY).catch(() => ({})))[NOW_KEY];
      now = now || (isObj(kept) ? kept : {});
      for (const k of ['roli', 'rt', 'items']) {
        const w = isObj(now[k]) ? now[k] : (now[k] = {});
        if (!(w.until - Date.now() <= AFTER_MOST_HERE)) w.until = 0; // (the clock set back since)
        if (!(w.at <= Date.now())) w.at = 0;
      }
    }
    return now;
  }
  const saveNow = () => chrome.storage.session.set({ [NOW_KEY]: now }).catch(() => {});
  const held = (k) => w(k).badKey === true || Date.now() < (w(k).until || 0);
  const w = (k) => now[k] || (now[k] = {});
  function failed(k, wait, forGood) {
    const x = w(k);
    x.fails = (x.fails || 0) + 1;
    if (forGood) x.badKey = true;
    x.until = Date.now() + Math.max(Math.min(WAIT[0] * 2 ** (x.fails - 1), WAIT[1]), Math.min(wait || 0, AFTER_MOST_HERE));
  }
  const fine = (k) => Object.assign(w(k), { fails: 0, until: 0, badKey: false });

  // --- asking the data server: the answer's JSON, or null (and the wait set) ---
  async function askPi(feed, path, key) {
    w(feed).at = Date.now();
    let headers = {};
    let res;
    try {
      res = await fetch(PI + path, { headers, cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT) });
    } catch (e) {
      failed(feed);
      return null;
    }
    if (!RB.PUBLIC && res.status === 401) {
      failed(feed, 0, true); // (left alone: x.badKey above)
      return null;
    }
    if (res.status !== 200) {
      failed(feed, askedWait(res));
      return null;
    }
    const body = await res.json().catch(() => null);
    if (!isObj(body) || body.ok !== true || !Array.isArray(body.changes)) {
      failed(feed);
      return null;
    }
    fine(feed);
    return body;
  }

  // --- the rows, as one shape: { key, t (ms), id, name, field: 'value' | 'projected' | 'rap', old, new, ready } ---
  function roliRows(body) {
    const out = [];
    for (const c of body.changes) {
      if (!isObj(c) || !Number.isFinite(c.time)) continue;
      const id = digits(c.itemId);
      if (!id || !['value', 'projected', 'rap'].includes(c.field)) continue;
      out.push({ key: ['r', c.time, id, c.field, c.old, c.new].join('|'), t: c.time * 1000, id, name: text(c.name), field: c.field, old: c.old, new: c.new, ready: true });
    }
    return out;
  }
  function rtRows(body) {
    const out = [];
    for (const c of body.changes) {
      if (!isObj(c) || !Number.isFinite(c.ts)) continue;
      const id = digits(c.asset_id);
      if (!id || (c.kind !== 'ru' && c.kind !== 'usd')) continue;
      const row = { key: ['t', c.ts, id, c.kind].join('|'), t: c.ts * 1000, id, name: text(c.name), field: 'value', ready: true };
      if (c.kind === 'ru') [row.old, row.new] = [whole(c.old_value) ? c.old_value : -1, whole(c.new_value) ? c.new_value : -1];
      else if (whole(c.seen_old) && whole(c.seen_new)) [row.old, row.new] = [c.seen_old, c.seen_new];
      else row.ready = false;
      out.push(row);
    }
    return out;
  }
  // the rows not told yet and new enough to be (they're noted as seen in `st`); `answered`: the data server's own time,
  // ms
  function newRows(st, rows, answered, fields) {
    const out = [];
    for (const r of rows) {
      if (r.key in st.seen) continue;
      const primed = fields ? st.primed[r.field] : st.primed.value;
      if (!primed || answered - r.t >= (r.ready ? FRESH : RT_WAIT)) {
        st.seen[r.key] = r.t; // (there already, or too old)
        delete st.wait[r.key];
        continue;
      }
      if (!r.ready) {
        if (!(r.key in st.wait)) st.wait[r.key] = answered;
        if (answered - st.wait[r.key] >= RT_WAIT) {
          st.seen[r.key] = r.t;
          delete st.wait[r.key];
        }
        continue;
      }
      st.seen[r.key] = r.t;
      delete st.wait[r.key];
      if (r.old !== r.new) out.push(r);
    }
    return out;
  }
  function stateOf(all, feed) {
    const st = isObj(all[feed]) ? all[feed] : {};
    return { seen: isObj(st.seen) ? st.seen : {}, wait: isObj(st.wait) ? st.wait : {}, primed: isObj(st.primed) ? st.primed : {} };
  }
  function prune(st, rows, answered) {
    const here = new Set(rows.map((r) => r.key));
    for (const [k, t] of Object.entries(st.seen)) if (!here.has(k) && !(t >= answered - SEEN_FOR)) delete st.seen[k];
    for (const [k, t] of Object.entries(st.wait)) if (!here.has(k) && !(t >= answered - SEEN_FOR)) delete st.wait[k];
  }

  // --- the player's items: { who, map: { "<asset id>": name } } or null ---
  class Refused extends Error {
    constructor(status, wait) {
      super('refused ' + status);
      this.status = status;
      this.wait = wait || 0;
    }
  }
  let robloxAt = 0;
  async function roblox(path) {
    const gap = robloxAt + GAP - Date.now();
    if (gap > 0) await sleep(gap);
    let res;
    try {
      res = await fetch(ROBLOX + path, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
    } catch (e) {
      throw new Refused(0);
    } finally {
      robloxAt = Date.now();
    }
    if (res.status !== 200) throw new Refused(res.status, askedWait(res));
    const body = await res.json().catch(() => null);
    if (!isObj(body)) throw new Refused(0);
    return body;
  }
  async function readItems() {
    const who = digits((await roblox('/v2/users/me/can-trade')).userId);
    if (!who || who === '0') throw new Refused(0);
    const found = []; // ([kind, id, name])
    let cursor = '';
    for (let page = 0; page < PAGES; page++) {
      const body = await roblox(`/v2/users/${who}/tradableItems?sortBy=CreationTime&sortOrder=Desc&limit=50` + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
      if (!Array.isArray(body.items)) throw new Refused(0);
      for (const it of body.items) {
        const target = isObj(it) && isObj(it.itemTarget) ? it.itemTarget : {};
        const id = digits(target.targetId);
        if (id) found.push([target.itemType === 'Bundle' ? 'b' : 'a', id, text(it.itemName)]);
      }
      cursor = typeof body.nextPageCursor === 'string' ? body.nextPageCursor : '';
      if (!cursor) break;
      if (page === PAGES - 1) throw new Refused(0); // (a list too long to read: as no answer)
    }
    // (a dynamic head by its old face's id, as both sites list it; one the faces don't know stays its bundle, "b<id>")
    const faces = found.some((x) => x[0] === 'b') ? await facesOf() : {};
    const bundles = Object.fromEntries(Object.entries(faces).map(([old, bundle]) => [bundle, old]));
    const map = {};
    const heads = {}; // ({ "<old face id>": "<bundle id>" }: the values keep a head under its bundle)
    for (const [kind, id, name] of found) {
      const key = kind === 'b' ? bundles[id] || 'b' + id : id;
      map[key] = name || 'An item';
      if (kind === 'b' && bundles[id]) heads[key] = id;
    }
    return { who, t: Date.now(), map, heads };
  }
  // { "<old face id>": "<bundle id>" }: src/background/roblox-values.js's (which may ask the data server for them; else
  // the copies kept)
  const facesOf = () => playerFaces().catch(() => ({}));
  // `need`: read again when over ITEMS_FRESH old (else any copy up to ITEMS_KEEP old)
  let itemsReading = null;
  async function myItems(need) {
    await nowReady();
    const kept = (await store.get(ITEMS_KEY))[ITEMS_KEY];
    const copy = isObj(kept) && isObj(kept.map) && Date.now() - kept.t < ITEMS_KEEP ? kept : null;
    if (!need || (copy && Date.now() - copy.t < ITEMS_FRESH) || held('items')) return copy;
    if (!itemsReading) {
      itemsReading = readItems()
        .then(async (got) => {
          fine('items');
          await store.set({ [ITEMS_KEY]: got });
          return got;
        }, (e) => {
          if (!(e instanceof Refused)) throw e;
          failed('items', e.wait);
          return copy;
        })
        .finally(() => {
          itemsReading = null;
          saveNow();
        });
    }
    return itemsReading;
  }

  // an item's value in a copy of the values ({ "<asset id>" | "b<bundle id>": value }), a head by its bundle too
  const valueIn = (map, id, items) => Number(map[id]) || (items && isObj(items.heads) && items.heads[id] ? Number(map['b' + items.heads[id]]) || 0 : 0);

  // --- judging the rows by the settings ---
  async function valuesKept() {
    const got = await store.get(['rolival:v1', 'rtval:v1']);
    const map = (o) => (isObj(o) && isObj(o.map) ? o.map : {});
    return { roli: map(got['rolival:v1']), rt: map(got['rtval:v1']) };
  }
  // [{ kind: 'value' | 'projected' | 'sale', site, rows: [{ id, name, words, worth, t }], mine }]
  async function judge(feed, rows, want) {
    const groups = [];
    const of = (kind) => rows.filter((r) => (kind === 'sale' ? r.field === 'rap' : r.field === kind));
    const value = feed === 'rt' ? want.rt : want.value;
    const prefix = feed === 'rt' ? 'alert-rt' : 'alert-roli';
    const cand = {
      value: value ? of('value') : [],
      projected: feed === 'roli' && want.projected ? of('projected').filter((r) => r.new === true && r.old !== true) : [],
      sale: feed === 'roli' && want.sales ? of('sale').filter((r) => whole(r.old) && whole(r.new)) : [],
    };
    const mineValue = S.pick(prefix + '-items') === 'mine';
    const needItems = ((cand.value.length || cand.projected.length) && mineValue) || cand.sale.length > 0;
    if (!cand.value.length && !cand.projected.length && !cand.sale.length) return groups;
    const items = needItems ? await myItems(true) : null;
    const owned = (id) => !!(items && items.map[id] != null);
    const values = await valuesKept();
    const skip = (key) => new Set(S.ids(key));
    if (cand.value.length || cand.projected.length) {
      const left = skip(prefix + '-skip');
      const least = S.amount(prefix + '-min');
      const which = S.pick(prefix + '-changes');
      const ok = (r) => !left.has(r.id) && (!mineValue || owned(r.id));
      const named = (r) => r.name || (items && items.map[r.id]) || 'An item';
      const vals = [];
      for (const r of cand.value.filter(ok)) {
        const old = Number(r.old);
        const now = Number(r.new);
        const up = !(old > 0) ? true : !(now > 0) ? false : now >= old;
        if ((up && which === 'drops') || (!up && which === 'rises')) continue;
        const worth = Math.max(old > 0 ? old : 0, now > 0 ? now : 0);
        if (worth < least) continue;
        vals.push({ id: r.id, name: named(r), t: r.t, worth, words: valueWords(feed, named(r), old, now) });
      }
      if (vals.length) groups.push({ kind: 'value', site: feed, rows: vals, mine: mineValue });
      const proj = [];
      for (const r of cand.projected.filter(ok)) {
        const worth = valueIn(values.roli, r.id, items);
        if (worth < least) continue;
        proj.push({ id: r.id, name: named(r), t: r.t, worth, words: projectedWords(named(r), worth) });
      }
      if (proj.length) groups.push({ kind: 'projected', site: 'roli', rows: proj, mine: mineValue });
    }
    if (cand.sale.length) {
      const left = skip('alert-sales-skip');
      const least = S.amount('alert-sales-min');
      const map = S.values === 'routility' ? values.rt : values.roli;
      const sales = [];
      for (const r of cand.sale) {
        if (left.has(r.id) || !owned(r.id)) continue;
        const worth = valueIn(map, r.id, items) || valueIn(values.roli, r.id, items) || r.new;
        if (worth < least) continue;
        const price = Math.max(Math.round(r.old + 10 * (r.new - r.old)), 0);
        const name = r.name || items.map[r.id];
        sales.push({ id: r.id, name, t: r.t, worth, words: saleWords(name, price, r.old, r.new) });
      }
      if (sales.length) groups.push({ kind: 'sale', site: 'roli', rows: sales, mine: true });
    }
    for (const g of groups) g.rows.sort((a, b) => b.worth - a.worth || b.t - a.t);
    return groups;
  }

  // --- telling: one by one, or summed up past FEW; after what's seen is kept (a background stopped in between tells
  // nothing twice) ---
  function show(groups) {
    const total = groups.reduce((n, g) => n + g.rows.length, 0);
    for (const g of groups) {
      if (!(g.kind === 'sale' ? S.on('alert-sales') : g.site === 'rt' ? S.on('alert-rt') : S.on('alert-roli'))) continue; // (switched off meanwhile)
      const notes = g.rows.length > 1 && total > FEW
        ? [{ id: `${ALARM}:sum:${g.kind}:${g.site}:${g.rows[0].id}`, words: sumWords(g.kind, g.site, g.rows, g.mine) }]
        : g.rows.map((r) => ({ id: `${ALARM}:${g.kind}:${g.site}:${r.id}:${r.t}`, words: r.words }));
      for (const { id, words: [title, message] } of notes) {
        chrome.notifications.create(id, { type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon128.png'), title, message }, () => void chrome.runtime.lastError);
      }
    }
  }

  // --- a look: one feed's turn ---
  async function lookNow() {
    await S.ready;
    await nowReady();
    const want = wants();
    const key = await piKey();
    if (!key || !(want.roli || want.rt)) return;
    // (both wanted: the one asked longest ago; one held after a failure: the other)
    const feeds = ['roli', 'rt'].filter((f) => want[f] && !held(f)).sort((a, b) => (w(a).at || 0) - (w(b).at || 0));
    const feed = feeds[0];
    if (!feed) return;
    try {
      const asked = want.sales ? 'value,projected,rap' : 'value,projected';
      let path = (limit) => (feed === 'roli' ? `/v1/public/changes?fields=${asked}&limit=${limit}` : `/v1/public/rt/changes?limit=${limit}`);
      let body = await askPi(feed, path(LIMIT), key);
      if (!body) return;
      const all = (await store.get(KEY))[KEY] || {};
      const st = stateOf(all, feed);
      const rowsOf = feed === 'roli' ? roliRows : rtRows;
      let rows = rowsOf(body);
      // (every row new: more came than the answer holds, so the bigger one at once)
      const primedAny = feed === 'roli' ? want.roli.some((f) => st.primed[f]) : st.primed.value;
      if (primedAny && rows.length >= LIMIT && rows.every((r) => !(r.key in st.seen) && !(r.key in st.wait))) {
        await sleep(GAP);
        const more = await askPi(feed, path(MORE[feed]), key);
        if (more) [body, rows] = [more, rowsOf(more)];
      }
      const answered = Number.isFinite(body.now) ? body.now * 1000 : Date.now();
      const fresh = newRows(st, rows, answered, feed === 'roli');
      prune(st, rows, answered);
      // (a field asked for now is noted from here on; one not asked, forgotten: noted afresh when it's asked again)
      st.primed = feed === 'roli' ? Object.fromEntries(want.roli.map((f) => [f, true])) : { value: true };
      const groups = await judge(feed, fresh, want);
      const latest = (await store.get(KEY))[KEY] || {};
      latest[feed] = st;
      await store.set({ [KEY]: latest });
      show(groups);
    } finally {
      await saveNow();
    }
  }

  // one look at a time; asked for again while one waits to start, still one
  let line = Promise.resolve();
  let waiting = null;
  function look() {
    if (!waiting) {
      waiting = line.then(() => {
        waiting = null;
        return lookNow();
      });
      line = waiting.catch((e) => console.warn('RoTrading Utilities (alerts):', e));
    }
    return waiting;
  }

  // the alarm there while an alert is on (and the data server can be asked), gone otherwise; a feed switched off
  // forgotten (on again later: from what's there then)
  async function setup() {
    await S.ready;
    const on = anyOn() && !!(await piKey());
    if (!on) await chrome.alarms.clear(ALARM);
    else if (!(await chrome.alarms.get(ALARM))) await chrome.alarms.create(ALARM, { periodInMinutes: EVERY });
    const want = wants();
    const all = (await store.get(KEY))[KEY];
    if (isObj(all) && ((!want.roli && all.roli) || (!want.rt && all.rt))) {
      if (!want.roli) delete all.roli;
      if (!want.rt) delete all.rt;
      await store.set({ [KEY]: all });
    }
  }

  RB.hear(chrome.alarms.onAlarm, (a) => {
    if (a.name === ALARM) look();
  });
  RB.hear(chrome.storage.onChanged, (changes, area) => {
    if (area !== 'local') return;
    if (changes['settings:v1']) setup();
  });
  RB.whenAgreed(() => setup());

  // the pop-up's picker: the player's items, the dearest first ({ ok, items: [{ id, name, acr, value }] } or { ok: false })
  RB.hear(chrome.runtime.onMessage, (msg, sender, reply) => {
    if (!mayAsk(msg, sender) || msg.type !== 'alertItems') return; // (src/background/service-worker.js MAY_ASK: the pop-up only)
    (async () => {
      const items = await myItems(true);
      if (!items) return { ok: false };
      const got = await store.get(['rolival:v1', 'roliname:v1']);
      const values = isObj(got['rolival:v1']) && isObj(got['rolival:v1'].map) ? got['rolival:v1'].map : {};
      const names = isObj(got['roliname:v1']) && isObj(got['roliname:v1'].map) ? got['roliname:v1'].map : {};
      const list = Object.entries(items.map).map(([id, name]) => {
        const n = names[id] || (isObj(items.heads) && items.heads[id] ? names['b' + items.heads[id]] : null); // (a head: by its bundle)
        return { id, name: (Array.isArray(n) && n[0]) || name, acr: (Array.isArray(n) && n[1]) || '', value: valueIn(values, id, items) };
      });
      list.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
      return { ok: true, items: list };
    })().then(reply, () => reply({ ok: false }));
    return true;
  });

  // a click: the item's page (Rolimon's; RoUtility's for its changes), a face's on Rolimon's by its bundle when known
  RB.hear(chrome.notifications.onClicked, (id) => {
    if (!id.startsWith(ALARM + ':')) return;
    chrome.notifications.clear(id);
    const parts = id.split(':');
    const [site, item] = parts[1] === 'sum' ? [parts[3], parts[4]] : [parts[2], parts[3]];
    if (!digits(item)) return;
    facesKept().then((faces) => {
      const url = site === 'rt' ? 'https://routility.io/items/' + item
        : faces[item] ? 'https://www.rolimons.com/bundle/' + faces[item] : 'https://www.rolimons.com/item/' + item;
      return chrome.tabs.create({ url }).then(
        (t) => chrome.windows.update(t.windowId, { focused: true }),
        () => chrome.windows.create({ url })
      );
    }).catch(() => {});
  });
})();
