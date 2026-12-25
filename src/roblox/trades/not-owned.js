// Warns when an item in an open trade is no longer owned by the side that offers it: a red line in the trade window,
// and a sign in the list. By copy, not by item: a player can own another copy of the same item. Read from Roblox with
// your login, read only, one request at a time, and said only when two different lists of Roblox's agree
// (for a private inventory there's just one, the items they can trade).

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(function () {
  'use strict';
  const RBX = globalThis.RBX;
  if (!RBX || typeof RBX.notOwned === 'function') return;

  // --- the switch (src/shared/settings.js): off until the stored switches are read, a pass on each change ---
  const SETTINGS = globalThis.RB && globalThis.RB.settings;
  let settingsRead = !SETTINGS;
  const enabled = () => settingsRead && (!SETTINGS || SETTINGS.on('rbx-owned'));
  if (SETTINGS) {
    SETTINGS.ready.then(() => {
      settingsRead = true;
      RBX.schedule();
    });
    SETTINGS.watch((keys) => keys.has('rbx-owned') && RBX.schedule());
  }

  const TRADES_API = 'https://trades.roblox.com';
  const INVENTORY_API = 'https://inventory.roblox.com';
  const T = {
    GAP: 400, // (between two asks: the end of one, the start of the next...)
    LIST_GAP: 1100,
    A_MINUTE: 40, // (...and at most this many in any minute: inventory.roblox.com allows 60)
    PAUSE: 60e3, // (after a 429; twice as long after each more within PAUSE_MAX...)
    PAUSE_MAX: 10 * 60e3, // (...up to this)
    FRESH_OPEN: 3 * 60e3, // (an answer older than this is asked again: the trade open...
    FRESH_ROW: 15 * 60e3, // ...a row of the list...
    FRESH_GONE: 30 * 60e3, // ...a copy traded off, or one that couldn't be told, either: seldom another answer soon)
    FRESH_BIG: 6 * 3600e3, // (a player whose list is too long to read, over MAX_PAGES: left alone this long, every trade of theirs)
    FAILED_FOR: 5 * 60e3, // (a player whose list couldn't be read: left alone this long)
    MAX_PAGES: 60, // (3,000 different items: a longer list is left unread, nothing said)
  };
  const TIMEOUT = 20e3;
  const K_OWN = 'rbown:v1'; // { "<player>|<copy>": [when, 1 owned | 0 not any more | -1 can't tell] }
  const K_BIG = 'rbown:big'; // { "<player>": when their list was found too long to read }
  const KEEP = 1500;
  const KEEP_FOR = 24 * 3600e3;
  const SAVE_AFTER = 1500;
  const LOG = 'RoTrading Utilities (items no longer owned):';

  const DIGITS = /^\d{1,20}$/;
  const COPY = /^[\w-]{1,64}$/;
  const keyOf = (player, it) => player + '|' + it.ci.toLowerCase();
  const itemKey = (it) => it.kind + it.id; // ("a123", "b456")
  function me() {
    const meta = document.querySelector('meta[name="user-data"]');
    const id = meta && meta.getAttribute('data-userid');
    return id && DIGITS.test(id) ? id : null;
  }

  // --- the answers: "<player>|<copy>": { t, own } ---
  const answers = new Map();
  function take(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return;
    const now = Date.now();
    for (const [k, v] of Object.entries(o)) {
      if (!/^\d{1,20}\|[\w-]{1,64}$/.test(k) || !Array.isArray(v) || !Number.isFinite(v[0]) || ![1, 0, -1].includes(v[1])) continue;
      if (v[0] > now || now - v[0] > KEEP_FOR) continue;
      const a = answers.get(k);
      if (!a || a.t < v[0]) answers.set(k, { t: v[0], own: v[1] });
    }
  }
  // the players whose list is too long to read (MAX_PAGES): "<player>": when found so, kept T.FRESH_BIG
  const big = new Map();
  function takeBig(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return;
    const now = Date.now();
    for (const [p, t] of Object.entries(o)) {
      if (!DIGITS.test(p) || !Number.isFinite(t) || t > now || now - t > T.FRESH_BIG) continue;
      if (!(big.get(p) >= t)) big.set(p, t);
    }
  }
  const isBig = (player) => Date.now() - (big.get(player) || -Infinity) < T.FRESH_BIG;
  let ready = false;
  function loaded(o) {
    take(o && o[K_OWN]);
    takeBig(o && o[K_BIG]);
    ready = true;
    RBX.schedule();
  }
  // the pause after a 429, every tab's (src/roblox/trades/trade-reader.js): another tab's taken, this one's written (pause())
  const others = (v) => {
    pausedUntil = RBX.laterOf(pausedUntil, v.until, T.PAUSE_MAX);
    rowsUntil = RBX.laterOf(rowsUntil, v.rows, 2 * T.PAUSE_MAX);
    if (!(v.at > pausedAt && v.at <= Date.now()) || !Number.isInteger(v.pauses) || v.pauses < 1) return;
    [pausedAt, pauses] = [v.at, Math.min(v.pauses, 9)];
  };
  const shared = RBX.sharedWait ? RBX.sharedWait('owned', others) : { ready: Promise.resolve(), put() {} };
  try {
    shared.ready.then(() => chrome.storage.local.get([K_OWN, K_BIG])).then(loaded, () => loaded(null));
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !((changes[K_OWN] && changes[K_OWN].newValue) || (changes[K_BIG] && changes[K_BIG].newValue))) return;
      if (changes[K_OWN]) take(changes[K_OWN].newValue); // (another tab's)
      if (changes[K_BIG]) takeBig(changes[K_BIG].newValue);
      RBX.schedule();
    });
  } catch (e) {
    loaded(null); // (the extension was reloaded under the page: memory only)
  }
  let saveTimer = 0;
  function save() {
    saveTimer = 0;
    try {
      chrome.storage.local
        .get([K_OWN, K_BIG])
        .then((o) => {
          take(o && o[K_OWN]); // (as written last, by any tab)
          takeBig(o && o[K_BIG]);
          const now = Date.now();
          const all = [...answers].filter(([, a]) => now - a.t <= KEEP_FOR).sort((x, y) => y[1].t - x[1].t);
          const out = {};
          for (const [k, a] of all.slice(0, KEEP)) out[k] = [a.t, a.own];
          const bigOut = {};
          for (const [p, t] of big) if (now - t < T.FRESH_BIG) bigOut[p] = t;
          return chrome.storage.local.set({ [K_OWN]: out, [K_BIG]: bigOut });
        })
        .catch(() => {});
    } catch (e) {}
  }
  function answer(player, it, own) {
    answers.set(keyOf(player, it), { t: Date.now(), own });
    if (!saveTimer) saveTimer = setTimeout(save, SAVE_AFTER);
  }
  function tooBig(player) {
    if (isBig(player)) return;
    big.set(player, Date.now());
    if (!saveTimer) saveTimer = setTimeout(save, SAVE_AFTER);
  }

  // --- what's looked for: the open trade's (first), the rows' in view ---
  let open = []; // [{ player, items, age }], age: how old an answer may be
  let rows = [];
  let coming = []; // (the rows' of the pass under way: src/roblox/trades/trades-list.js's pass is before this file's)
  const sidesOf = (info) => [
    { mine: true, player: me(), items: info.give.items },
    { mine: false, player: info.partner && DIGITS.test(String(info.partner.id)) ? String(info.partner.id) : null, items: info.get.items },
  ];
  const known = (it) => !!(it && it.id && typeof it.ci === 'string' && COPY.test(it.ci));
  function look(info, age, into) {
    const out = { mine: [], theirs: [] };
    if (!info || !info.give || !info.get) return out;
    for (const s of sidesOf(info)) {
      if (!s.player) continue;
      const items = s.items.filter(known);
      if (into && items.length) into.push({ player: s.player, items, age });
      for (const it of items) {
        const a = answers.get(keyOf(s.player, it));
        if (a && a.own === 0) (s.mine ? out.mine : out.theirs).push(it);
      }
    }
    return out;
  }
  // the copies of a trade (RBX.trade's) its players no longer own, as far as known: { mine: [item], theirs: [item] };
  // `ask`: those not known yet, or not lately, asked about (a row in view)
  RBX.notOwned = (info, ask) => (enabled() ? look(info, T.FRESH_ROW, ask ? coming : null) : { mine: [], theirs: [] });

  // --- asking Roblox, one at a time ---
  const lists = new Map(); // player: { at, last, seen, serials, count, blind, totals, cursor, pages, end, over }
  const failed = new Map(); // player: until when they're left alone
  const BUSY = {};
  let running = false;
  let pausedUntil = 0;
  let pauses = 0; // (429s in a row)
  let pausedAt = 0;
  let rowsUntil = 0; // (and the rows' asks held back as long again)
  let timer = 0;
  let listAt = 0; // (when the last ask for a player's list was answered)
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

  const askedAt = []; // (when, of the last minute's asks)
  // how long until one more ask keeps to A_MINUTE
  function full() {
    const now = Date.now();
    while (askedAt.length && now - askedAt[0] >= 60e3) askedAt.shift();
    return askedAt.length < T.A_MINUTE ? 0 : askedAt[askedAt.length - T.A_MINUTE] + 60e3 - now;
  }
  async function get(url) {
    askedAt.push(Date.now());
    let res;
    try {
      res = await fetch(url, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
    } catch (e) {
      return { status: 0 };
    }
    if (res.status === 429) return BUSY;
    let body = null;
    if (res.ok) {
      try {
        body = await res.json();
      } catch (e) {}
    }
    return { status: res.status, body };
  }
  function pause() {
    const now = Date.now();
    pauses = now - pausedAt < T.PAUSE_MAX * 2 ? pauses + 1 : 1;
    pausedAt = now;
    const wait = Math.min(T.PAUSE_MAX, T.PAUSE * 2 ** (pauses - 1));
    pausedUntil = now + wait;
    rowsUntil = now + 2 * wait;
    shared.put({ at: now, until: pausedUntil, rows: rowsUntil, pauses }); // (every tab's)
  }

  const targetOf = (t) => (t && typeof t === 'object' && DIGITS.test(String(t.targetId)) ? (t.itemType === 'Bundle' ? 'b' : 'a') + t.targetId : null);
  // a page of what a player can trade into what's read of it; false: not Roblox's answer
  function add(list, body) {
    if (!body || typeof body !== 'object' || !Array.isArray(body.items)) return false;
    for (const g of body.items) {
      const gk = targetOf(g && g.itemTarget);
      const copies = g && Array.isArray(g.instances) ? g.instances : null;
      if (!copies && !gk) return false;
      if (!copies || !copies.length) {
        list.blind.add(gk); // (an item without its copies: nothing is said of it)
        continue;
      }
      for (const c of copies) {
        const k = targetOf(c && c.itemTarget) || gk;
        const ci = c && typeof c.collectibleItemInstanceId === 'string' ? c.collectibleItemInstanceId.toLowerCase() : null;
        if (!k) return false;
        if (!ci) list.blind.add(k);
        else if (!list.seen.has(ci)) {
          list.seen.add(ci);
          list.count.set(k, (list.count.get(k) || 0) + 1);
        }
        if (c.serialNumber != null) list.serials.add(k + '#' + c.serialNumber);
      }
    }
    const next = typeof body.nextPageCursor === 'string' && body.nextPageCursor ? body.nextPageCursor : null;
    list.pages++;
    list.end = !next;
    list.over = !!next && (next === list.cursor || list.pages >= T.MAX_PAGES);
    list.cursor = next;
    return true;
  }

  // the copies of `w` not known, or not lately: owned, after w.age; not owned any more, or not to be told (a copy the list
  // leaves out, a private inventory…), after FRESH_GONE at least; none of a player whose list is too long to read, for
  // FRESH_BIG (were every 3 minutes, 60 pages each time, while such a trade was open)
  function due(w) {
    const now = Date.now();
    if (failed.get(w.player) > now || isBig(w.player)) return [];
    return w.items.filter((it) => {
      const a = answers.get(keyOf(w.player, it));
      return !a || now - a.t > (a.own !== 1 ? Math.max(w.age, T.FRESH_GONE) : w.age);
    });
  }
  function next() {
    for (const w of open) if (due(w).length) return w;
    if (Date.now() < rowsUntil || (typeof RBX.tradesHeld === 'function' && RBX.tradesHeld())) return null;
    for (const w of rows) if (due(w).length) return w;
    return null;
  }
  // one ask for `w`, or none when what's read already tells: whether one was made
  async function step(w) {
    const { player } = w;
    let list = lists.get(player);
    const now = Date.now();
    if (!list || now - (list.end || list.over ? list.at : list.last) > w.age) {
      list = { at: now, last: now, seen: new Set(), serials: new Set(), count: new Map(), blind: new Set(), totals: new Map(), cursor: null, pages: 0, end: false, over: false };
      lists.set(player, list);
    }
    const left = [];
    for (const it of due(w)) {
      const k = itemKey(it);
      if (list.seen.has(it.ci.toLowerCase()) || (it.serial != null && list.serials.has(k + '#' + it.serial))) answer(player, it, 1);
      else if (list.over) {
        answer(player, it, -1);
        tooBig(player);
      } else if (list.end && list.blind.has(k)) answer(player, it, -1);
      else if (list.end && list.totals.has(k)) {
        // (more copies owned than the list has: one it leaves out. A private inventory: the list alone, unless it's empty.
        // A bundle's answer is one line whatever the copies)
        const total = list.totals.get(k);
        const have = list.count.get(k) || 0;
        answer(player, it, total === 'private' ? (list.seen.size ? 0 : -1) : total > have ? -1 : 0);
      } else left.push(it);
    }
    if (!left.length) return false;
    if (!list.end) {
      const early = listAt + T.LIST_GAP - Date.now();
      if (early > 0) {
        await sleep(early);
        return false; // (then what's first by then, and whether it's still wanted: run()'s next turn)
      }
      const q = new URLSearchParams({ sortBy: 'CreationTime', sortOrder: 'Desc', limit: '50' });
      if (list.cursor) q.set('cursor', list.cursor);
      const r = await get(TRADES_API + '/v2/users/' + player + '/tradableItems?' + q);
      listAt = Date.now();
      if (r === BUSY) pause();
      else if (r.status !== 200 || !add(list, r.body)) {
        failed.set(player, Date.now() + T.FAILED_FOR);
        lists.delete(player);
      }
      list.last = Date.now();
      return true;
    }
    const it = left[0];
    const r = await get(INVENTORY_API + '/v1/users/' + player + '/items/' + (it.kind === 'b' ? 'Bundle' : 'Asset') + '/' + it.id + '?limit=100');
    if (r === BUSY) pause();
    else if (r.status === 403) list.totals.set(itemKey(it), 'private');
    else if (r.status === 200 && r.body && Array.isArray(r.body.data)) list.totals.set(itemKey(it), r.body.nextPageCursor ? Infinity : r.body.data.length);
    else {
      failed.set(player, Date.now() + T.FAILED_FOR);
      lists.delete(player);
    }
    return true;
  }
  async function run() {
    if (running || !ready || !enabled()) return;
    running = true;
    try {
      for (;;) {
        if (document.hidden) break; // (another tab in front: on when the page is seen again, a pass)
        if (!enabled()) break; // (switched off meanwhile: the ask under way was the last)
        const wait = Math.max(pausedUntil - Date.now(), full());
        if (wait > 0) {
          clearTimeout(timer);
          timer = setTimeout(run, wait + 50); // (then what's first by then: another trade may be open)
          break;
        }
        const w = next();
        if (!w) break;
        const asked = await step(w);
        RBX.schedule();
        if (asked) await sleep(T.GAP);
      }
    } catch (e) {
      console.warn(LOG, e);
    }
    running = false;
  }

  // --- the trade window ---
  // "TNS, CTE x2": Rolimon's acronyms, else the names
  function words(items) {
    const n = new Map();
    for (const it of items) {
      const name = typeof RBX.itemName === 'function' ? RBX.itemName(it) : it.name || it.id;
      n.set(name, (n.get(name) || 0) + 1);
    }
    return [...n].map(([name, k]) => (k > 1 ? name + ' x' + k : name)).join(', ');
  }
  function line(box, cls, label, items) {
    let p = box.querySelector(':scope > .' + cls);
    if (!items.length) {
      if (p) p.remove();
      return;
    }
    if (!p) p = RBX.h('div', cls);
    if (cls === 'rb-ow-mine' ? box.firstChild !== p : box.lastChild !== p) box[cls === 'rb-ow-mine' ? 'prepend' : 'append'](p);
    RBX.setText(p, label + ' ' + words(items));
  }
  const NONE = { mine: [], theirs: [] };
  function windowOf(root) {
    open = [];
    const id = root && root.getAttribute('data-rb-trade');
    const offer = root && root.querySelector('.trade-list-detail-offer');
    const info = enabled() && id && DIGITS.test(id) && offer && root.getAttribute('data-rb-trade-status') === 'Open' && RBX.tradeCached ? RBX.tradeCached(id) : null;
    const off = info ? look(info, T.FRESH_OPEN, open) : NONE;
    open.reverse(); // (theirs first: the likelier)
    const gone = new Set([...off.mine, ...off.theirs].map((it) => it.ci));
    for (const card of document.querySelectorAll('.trades-list-detail li.trade-item-card')) {
      const on = gone.has(card.getAttribute('data-rb-ci'));
      if (card.classList.contains('rb-ow-gone') !== on) card.classList.toggle('rb-ow-gone', on);
    }
    const boxes = [...document.querySelectorAll('.rb-ow-note')];
    let box = boxes.find((b) => offer && offer.parentElement && b.nextElementSibling === offer.parentElement);
    for (const b of boxes) if (b !== box || !gone.size) b.remove();
    if (!gone.size) return;
    if (!box) box = RBX.h('div', 'rb-ow-note');
    line(box, 'rb-ow-mine', 'You no longer own:', off.mine);
    line(box, 'rb-ow-theirs', 'They no longer own:', off.theirs);
    if (!box.isConnected) offer.parentElement.before(box);
  }

  RBX.onPass(() => {
    rows = enabled() ? coming : []; // (off: nothing looked for, so nothing asked)
    coming = [];
    try {
      windowOf(document.querySelector('.trades-list-detail')); // (off: no red lines, nothing faded)
    } catch (e) {
      console.warn(LOG, e);
    }
    if (!enabled()) clearTimeout(timer);
    run();
  });
  document.addEventListener('visibilitychange', () => RBX.schedule());
  RBX.schedule();

})();
});
