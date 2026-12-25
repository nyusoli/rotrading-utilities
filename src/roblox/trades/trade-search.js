// The search in Roblox's list of trades: by items (names, acronyms, initials) or players, separated by commas.
//
// The list holds no items, so trades are read as needed: quickly first (src/roblox/trades/quick-reads.js), and the
// full way only for a word that may be a dynamic head. The number of reads is limited, then a button offers older
// trades. After a "too many" it stops until you ask again. Roblox's page would load its whole list while most rows are
// hidden, so its end is kept from it until the search wants more (holdEnd in
// src/roblox/page-world/page-trade-data.js).

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(function () {
  'use strict';
  const RBX = globalThis.RBX;
  if (!RBX || typeof RBX.onPass !== 'function' || window.__rbRobloxTradeFilter) return;
  window.__rbRobloxTradeFilter = true;

  const KEY = 'rbx-list-search';
  const K_NAMES = 'roliname:v1';
  const K_RT = 'rtacr:v1';
  const MAX = 200; // (letters typed at most)
  const ASKS = 3; // (trades asked for and waiting at a time: src/roblox/trades/trade-reader.js asks them one after another)
  const ASKS_QUICK = 4; // (the same, of quick reads: src/background/quick-trade-reads.js asks them one after another)
  const FAILED_WAIT = 61e3; // (a trade that couldn't be read: asked again after this; its own minute in src/roblox/trades/trade-reader.js over)
  const FAILED_TRIES = 3;
  const READS = 40; // (trades read the full way by the search itself in a tab, then by each press of the button)
  const QUICK_READS = 1000; // (the same, read quickly: src/roblox/trades/quick-reads.js)
  const OLDER = 100; // (older trades loaded by the search itself, then by each press of the button)
  const PAGE_GAP = 3e3; // (between two pages asked for)
  const PAGE_GAP_HELD = 10e3; // (the same for a while after a 429)
  const PAGE_WAIT = 2500; // (a page asked for and nothing new this long: the end of the list)
  const EYE_AFTER = 1000; // (nothing new this long after the scroll event: the list's end shown for two frames, for a page that waits to see it)
  const END_AGAIN = 30e3;
  const END_TRIES = 3;
  const TYPING = 400; // (nothing asked of Roblox until nothing's been typed for this long)
  const BUSY_AFTER = 5e3; // (no trade read for this long: "Roblox is busy")
  const BLANK_WAIT = 3e3; // (rows Roblox drew that src/roblox/page-world/page-trade-data.js still can't read after this: not waited for)
  const SHOW = 'data-rb-tf-show'; // (on a row that matches: the trade's id it was marked for)
  const ON = 'data-rb-tf'; // (on <html> while something is typed)
  const FREE = 'data-rb-tf-free'; // (and this while Roblox's page may find the list's end)
  const LAST = 'data-rb-tf-last'; // (and this on the list's last row then)
  const BOX = 'trade-row-scroll-container';
  const DIGITS = /^\d{1,20}$/;
  const LOG = 'RoTrading Utilities (Roblox trades search):';

  // --- the setting ---
  const S = globalThis.RB && globalThis.RB.settings;
  let settingsRead = !S;
  const enabled = () => !S || S.on(KEY);
  if (S) {
    const read = () => {
      settingsRead = true;
      RBX.schedule();
    };
    Promise.resolve(S.ready).then(read, read);
    S.watch((keys) => keys.has(KEY) && RBX.schedule());
  }

  // --- what's typed, and what an item is called ---
  const tidy = (s) => String(s == null ? '' : s).replace(/[’‘]/g, "'").trim().replace(/\s+/g, ' ').toLowerCase();
  // each thing between the commas once, the empty ones out
  const one = (s) => {
    const t = tidy(s);
    const name = t.replace(/^@[@\s]*/, '');
    return name && name !== t ? '@' + name : name;
  };
  const split = (text) => [...new Set(String(text).slice(0, MAX).split(',').map(one).filter(Boolean))];
  // an item's initials, as src/roblox/send-trade/inventory-search.js's: the first letter or digit of each word ("8-Bit Royal Crown": "8brc")
  const initials = (name) => (name.replace(/'/g, '').match(/[\p{L}\p{N}]+/gu) || []).map((w) => w[0]).join('').toLowerCase();

  let names = null; // Rolimon's: { t, map: { id or "b" + bundle id: [name, acronym] } }
  let rt = null; // RoUtility's acronyms (src/background/service-worker.js "rtacr:v1"): { t, map: { id or "b" + bundle id: [name, acronym] } }
  let merged = null; // (by id or "b" + bundle id: { name, acronyms }, Rolimon's items and RoUtility's acronyms together)
  let byName = null; // (name: its acronyms, for an item Rolimon's lists under another number)
  let called = new WeakMap(); // a trade's info: its items, each { names, acronyms, initials }
  let listed = null; // (every item of Rolimon's list, as those)
  let inList = new Map(); // (what's typed: whether an item of the list has it)
  let bundles = null; // (Rolimon's bundles, as those: dynamic heads)
  let inBundles = new Map(); // (what's typed: whether one of them has it)
  const isMap = (v) => (v && typeof v === 'object' && v.map && typeof v.map === 'object' ? v : null);
  function forget() {
    merged = null;
    byName = null;
    called = new WeakMap();
    listed = null;
    inList = new Map();
    bundles = null;
    inBundles = new Map();
    RBX.schedule();
  }
  const takeNames = (v) => ((names = isMap(v)), forget());
  const takeRt = (v) => ((rt = isMap(v)), forget());
  try {
    chrome.storage.local.get([K_NAMES, K_RT]).then((o) => {
      takeNames(o && o[K_NAMES]);
      takeRt(o && o[K_RT]);
    }, () => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes[K_NAMES]) takeNames(changes[K_NAMES].newValue);
      if (changes[K_RT]) takeRt(changes[K_RT].newValue);
    });
  } catch (e) {} // (the extension was reloaded under the page)
  // a newer copy asked of the background while the search is open, as src/roblox/send-trade/inventory-search.js does: at most once a minute
  let askedNames = 0;
  function refreshNames() {
    if ((names && Date.now() - names.t < 10 * 60e3) || Date.now() - askedNames < 60e3) return;
    askedNames = Date.now();
    try {
      chrome.runtime.sendMessage({ type: 'roliValues' }).catch(() => {});
    } catch (e) {}
  }
  // every item known by name: Rolimon's, each with its acronym on Rolimon's and on RoUtility, and the items RoUtility
  // has an acronym for that Rolimon's list doesn't
  function catalog() {
    if (merged) return merged;
    merged = new Map();
    const one = (v) => (Array.isArray(v) && typeof v[0] === 'string' && v[0] ? v : null);
    const acr = (v) => (typeof v[1] === 'string' ? tidy(v[1]) : '');
    if (names) {
      for (const [k, v] of Object.entries(names.map)) {
        const r = one(v);
        if (!r) continue;
        const theirs = rt && one(rt.map[k]);
        merged.set(k, { name: tidy(r[0]), acronyms: [...new Set([acr(r), theirs ? acr(theirs) : ''].filter(Boolean))] });
      }
    }
    if (rt) {
      for (const [k, v] of Object.entries(rt.map)) {
        const r = one(v);
        if (r && !merged.has(k) && acr(r)) merged.set(k, { name: tidy(r[0]), acronyms: [acr(r)] });
      }
    }
    return merged;
  }
  const asItem = (e) => ({ names: [e.name], acronyms: e.acronyms, initials: [initials(e.name)] });
  function itemCalled(it) {
    const own = tidy(it.name);
    const k = catalog().get((it.kind === 'b' ? 'b' : '') + it.id);
    const theirs = k ? k.name : '';
    if (!byName) {
      byName = new Map();
      for (const e of catalog().values()) if (e.acronyms.length && !byName.has(e.name)) byName.set(e.name, e.acronyms);
    }
    const all = [...new Set([own, theirs].filter(Boolean))];
    return { names: all, acronyms: k ? k.acronyms : byName.get(own) || [], initials: all.map(initials) };
  }
  const has = (item, t) =>
    item.acronyms.includes(t) || item.names.some((n) => n.includes(t)) || (t.length >= 2 && item.initials.includes(t)) ||
    (t.length >= 2 && /^[\p{L}\p{N}]+$/u.test(t) && [...item.acronyms, ...item.initials].some((a) => a.startsWith(t)));
  function matches(info, words) {
    let items = called.get(info);
    if (!items) called.set(info, (items = [...info.give.items, ...info.get.items].map(itemCalled)));
    return words.every((t) => items.some((it) => has(it, t)));
  }
  // whether what's typed is, or may be, an item: one of Rolimon's list has it (by its name, either acronym or its
  // initials), or one RoUtility has an acronym for, or there's no Rolimon's list to tell
  function maybeItem(t) {
    if (!names) return true;
    if (!inList.has(t)) {
      if (!listed) listed = [...catalog().values()].map(asItem);
      inList.set(t, listed.some((it) => has(it, t)));
    }
    return inList.get(t);
  }
  // whether what's typed may be a dynamic head (a bundle of Rolimon's list has it, or there's no list to tell): a quick
  // read may not list those (src/roblox/trades/quick-reads.js), so the trade is read the full way for it
  function mayBundle(t) {
    if (!names) return true;
    if (!inBundles.has(t)) {
      if (!bundles) bundles = [...catalog()].filter(([k]) => k[0] === 'b').map(([, e]) => asItem(e));
      inBundles.set(t, bundles.some((it) => has(it, t)));
    }
    return inBundles.get(t);
  }
  // whether a quick answer's "not in this trade" counts for these words: none may be a dynamic head, and the quick
  // answers were never seen to lack anything else (src/roblox/trades/quick-reads.js)
  const quickSure = (words) => typeof RBX.quickTrusted === 'function' && RBX.quickTrusted() && !words.some((q) => !q.name && mayBundle(q.t));
  // whether the trades not known yet are read quickly for what's typed, or the full way (src/roblox/trades/trade-reader.js)
  const quickFor = (typedNow) => typeof RBX.quick === 'function' && RBX.quickOn() && quickSure(typedNow);
  const isQuick = (id) => {
    const info = typeof RBX.quickCached === 'function' ? RBX.quickCached(id) : undefined;
    return !!(info && info.quick);
  };
  // the other player of a row: their username and display name, those of the two it has
  const playerOf = (row) => [row.getAttribute('data-rb-row-partner-name'), row.getAttribute('data-rb-row-partner-display')].map(tidy).filter(Boolean);
  const isCalled = (player, t) => player.some((n) => n.includes(t));
  // what's typed, each { t, at: with an @, name: a player's name, no trade read for it }: one with an @, or one that's in no
  // item Rolimon's knows
  const asTyped = () => terms.map((s) => (s[0] === '@' ? { t: s.slice(1), at: true, name: true } : { t: s, at: false, name: !maybeItem(s) }));
  // whether a trade has everything typed: true or false; undefined, its items decide and it's to be read; null, they do
  // and it's not to be had for now
  function judge(id, player, typedNow) {
    let left = typedNow.filter((q) => !isCalled(player, q.t));
    if (!left.length) return true;
    const info = infoOf(id);
    if (!info) return left.some((q) => q.name) ? false : info;
    const them = info.partner ? [info.partner.name, info.partner.displayName].map(tidy).filter(Boolean) : [];
    left = left.filter((q) => !isCalled(them, q.t)); // (a username the list's summary didn't have)
    if (left.some((q) => q.at)) return false;
    if (matches(info, left.map((q) => q.t))) return true;
    // (a quick answer's "no" for a word that may be a dynamic head: to be read the full way)
    return info.quick && !quickSure(left) ? undefined : false;
  }

  // --- the state ---
  let open = false; // the bar is open
  let terms = []; // what's typed, as split()
  let button = null; // ours in Roblox's row of buttons
  let bar = null; // the bar (made once: what's typed is in its input)
  let input = null;
  let line = null; // ours at the list's end
  let top = null; // { tab, top, chosen }: how far the list was scrolled when something was first typed, and the trade open then
  let list = null; // the tab searched now, one of `lists`
  const lists = new Map(); // tab: { tab, from (its rows when the search came to it), rows (at the last look), own (of them, those the search has got to), allowed, reads (left), due (a page asked for, not come yet), page: { at, quiet } | null, ended, endedAt, endTries }
  let refused = false; // (Roblox said "too many": nothing read by itself any more)
  let goAt = 0; // (since when a 429 counts: the search opened, or the button pressed)

  // --- the trades asked ---
  let ready = false; // (the trades kept from before known)
  const known = () => {
    ready = true;
    RBX.schedule();
  };
  Promise.resolve(RBX.tradesReady).then(known, known);
  const asking = new Map(); // id: whether it's asked quickly
  const failed = new Map(); // id: { at, tries }
  let wants = new Set(); // (the trades of the list to be read for what's typed)
  let typedAt = 0; // (when what's typed last changed)
  let readAt = 0; // (when a trade was last read, or the waiting began)
  const listWants = RBX.listWants;
  RBX.listWants = (id) => wants.has(String(id)) || typeof listWants !== 'function' || !!listWants(id);
  const isInfo = (info) => !!(info && typeof info === 'object' && info.give && Array.isArray(info.give.items) && info.get && Array.isArray(info.get.items));
  // a trade's items now: the info; undefined, to be read (or asked again); null, not to be had for now
  function infoOf(id) {
    const info = typeof RBX.quickCached === 'function' ? RBX.quickCached(id) : typeof RBX.tradeCached === 'function' ? RBX.tradeCached(id) : null;
    if (isInfo(info)) return info;
    if (info === null || typeof RBX.trade !== 'function') return null; // (neither side is the signed-in player's)
    const f = failed.get(id);
    return f && (f.tries >= FAILED_TRIES || Date.now() - f.at < FAILED_WAIT) ? null : undefined;
  }
  // ids: those to be read, from the top down; quick: those of them read quickly
  function ask(ids, quick) {
    if (!ready || document.hidden) return; // (another tab in front: when it's seen again)
    // (src/roblox/trades/trades-list.js may have asked one since as a row not in view of its own: moved up again)
    let waiting = 0;
    let waitingQuick = 0;
    for (const [id, q] of asking) {
      if (!wants.has(id)) continue; // (no longer this search's: left to whoever else wants it)
      if (q) waitingQuick++;
      else {
        waiting++;
        RBX.trade(id, { list: true });
      }
    }
    for (const id of ids) {
      if (asking.has(id)) continue;
      const q = quick.has(id);
      if (q ? ++waitingQuick > ASKS_QUICK : ++waiting > ASKS) continue;
      asking.set(id, q);
      const here = list;
      Promise.resolve(q ? RBX.quick(id) : RBX.trade(id, { list: true }))
        .then((info) => info, () => null)
        .then((info) => {
          asking.delete(id);
          if (isInfo(info)) failed.delete(id);
          else if (info !== undefined) {
            const f = failed.get(id) || { at: 0, tries: 0 };
            failed.set(id, { at: Date.now(), tries: f.tries + 1 });
            setTimeout(() => RBX.schedule(), FAILED_WAIT + 100);
          }
          if (info !== undefined && here) here[q ? 'quick' : 'reads']--; // (undefined: taken back, never asked)
          readAt = Date.now();
          if (open) RBX.schedule();
        });
    }
  }

  // --- the button and the bar ---
  const FOUNDATION = 'foundation-web-icon-button relative clip group/interactable focus-visible:outline-focus disabled:outline-none cursor-pointer flex items-center justify-center padding-none stroke-none select-none radius-circle bg-action-link';
  const LAYER = 'absolute inset-[0] transition-colors group-hover/interactable:bg-[var(--color-state-hover)] group-active/interactable:bg-[var(--color-state-press)] group-disabled/interactable:bg-none';
  const FIND = 'icon-regular-magnifying-glass';
  function iconButton(cls, icon, size, label) {
    const layer = RBX.h('div', LAYER);
    layer.setAttribute('aria-hidden', 'true');
    const i = RBX.h('span', 'icon ' + icon + ' ' + size + ' content-emphasis');
    i.setAttribute('aria-hidden', 'true');
    const b = RBX.h('button', cls, [layer, i]);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    return b;
  }
  // the magnifier as Roblox's settings gear is drawn now: its classes and its icon's, only the icon another; else (the
  // gear not drawn as known) as Foundation's round button of that size
  function dress(b, gear) {
    const icon = gear && gear.querySelector('.icon[class*="icon-regular-"]');
    const cls = icon ? gear.className : FOUNDATION + ' size-1000 trades-header-action';
    const drawn = icon ? icon.getAttribute('class').replace(/icon-regular-[\w-]+/, FIND) : 'icon ' + FIND + ' size-600 content-emphasis';
    RBX.setAttr(b, 'class', cls + ' rb-tf-btn');
    RBX.setAttr(b.querySelector('.icon'), 'class', drawn);
  }
  function makeButton() {
    const b = iconButton('', FIND, 'size-600', 'Search trades by items or names');
    b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      openBar();
    });
    return b;
  }
  function makeBar() {
    input = RBX.h('input', 'rb-tf-input content-emphasis placeholder:content-muted');
    for (const [k, v] of Object.entries({
      type: 'text', placeholder: 'Items, names', maxlength: String(MAX), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      'aria-label': 'Search trades by items or names, with commas between them',
    })) input.setAttribute(k, v);
    input.addEventListener('input', typed);
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeBar(true);
      } else if (e.key === 'Enter') e.preventDefault();
    });
    const lead = RBX.h('span', 'rb-tf-lead icon ' + FIND + ' content-emphasis');
    lead.setAttribute('aria-hidden', 'true');
    const x = iconButton(FOUNDATION + ' rb-tf-x', 'icon-regular-x', 'rb-tf-x-icon', 'Close the search');
    // (detail 0: pressed with a key)
    x.addEventListener('click', (e) => {
      e.stopPropagation();
      closeBar(e.detail === 0);
    });
    const b = RBX.h('div', 'rb-tf', [lead, input, x]);
    b.setAttribute('role', 'search');
    // (a press on the bar beside its words: the keyboard stays in them)
    b.addEventListener('mousedown', (e) => {
      if (e.target === input || x.contains(e.target)) return;
      e.preventDefault();
      input.focus();
    });
    return b;
  }
  // Escape with the keyboard on the list, its header or nowhere (after a click on a row, say): the search closed as from
  // the bar; not while it's in anything else (one of Roblox's windows, another box)
  document.addEventListener('keydown', (e) => {
    if (!open || e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
    const at = document.activeElement;
    if (at && at !== document.body && !at.closest('.trade-row-list')) return;
    e.preventDefault();
    closeBar(true);
  });
  function openBar() {
    open = true;
    goAt = Date.now();
    if (refused && !held()) refused = false; // (long over)
    safePass();
    if (input) input.focus();
  }
  function closeBar(byKey) {
    open = false;
    if (input) input.value = '';
    terms = [];
    safePass();
    if (byKey && button && button.isConnected) button.focus(); // (the keyboard where it was)
  }
  function typed() {
    const now = split(input.value);
    if (now.join(',') === terms.join(',')) return; // (a space or a comma more: the same search)
    const box = document.getElementById(BOX);
    if (box && !terms.length) top = { tab: tabNow(), top: box.scrollTop, chosen: tradeOf(chosenOf(rowsNow())) };
    terms = now;
    typedAt = Date.now();
    setTimeout(() => RBX.schedule(), TYPING + 20);
    safePass();
    if (box && terms.length) box.scrollTop = 0; // (from the first match)
  }
  // Roblox's header with its buttons; the gear, the last of its own
  function header() {
    const actions = document.querySelector('.trades-header > .trades-header-actions');
    if (!actions) return null;
    const own = [...actions.children].filter((e) => e !== button && !e.classList.contains('rb-tf-btn'));
    const gear = own.find((e) => e.querySelector('[class*="icon-regular-gear"]')) || own[own.length - 1];
    return gear ? { row: actions.parentElement, actions, gear } : null;
  }
  // both in their places (Roblox may have drawn its header again)
  function draw(head) {
    if (!button) button = makeButton();
    for (const b of head.actions.querySelectorAll('.rb-tf-btn')) if (b !== button) b.remove();
    const gear = head.gear.matches('button') ? head.gear : head.gear.querySelector('button');
    dress(button, gear);
    if (head.actions.lastElementChild !== button) head.actions.append(button);
    RBX.setAttr(button, 'aria-expanded', String(open));
    if (!open) {
      if (bar && bar.isConnected) bar.remove();
      return;
    }
    if (!bar) bar = makeBar();
    if (head.actions.nextElementSibling !== bar) {
      const had = document.activeElement === input || document.activeElement === document.body;
      head.actions.after(bar);
      if (had) input.focus({ preventScroll: true });
    }
    fit();
  }
  // The hint whole: in a narrow header a wide font's "Items, names" can outgrow its box: then the bar's two gaps go from
  // 8 to 4 (src/roblox/trades/trade-search.css, data-rb-tf-tight). Measured as the box would be without it, so it never
  // flips back and forth; again at each pass (a resize, a font loaded: src/roblox/trades/trade-values.js).
  const TIGHT_GAIN = 8;
  let ruler = null;
  function fit() {
    if (!bar || !bar.isConnected || !input) return;
    const tight = bar.hasAttribute('data-rb-tf-tight');
    const room = input.clientWidth - (tight ? TIGHT_GAIN : 0);
    if (!(input.clientWidth > 0)) return; // (not laid out yet)
    const st = getComputedStyle(input);
    ruler = ruler || document.createElement('canvas').getContext('2d');
    ruler.font = st.fontStyle + ' ' + st.fontWeight + ' ' + st.fontSize + ' ' + st.fontFamily;
    const want = ruler.measureText(input.placeholder).width > room;
    if (want !== tight) bar.toggleAttribute('data-rb-tf-tight', want);
  }

  // --- the list ---
  const rowsNow = () => [...document.querySelectorAll('#trade-row-scroll-container div.trade-row')];
  const chosenOf = (rows) => rows.find((r) => r.classList.contains('selected')); // (the trade open in Roblox's window)
  const tradeOf = (row) => (row ? row.getAttribute('data-rb-row-trade') : null);
  // the tab shown: Roblox's chip pressed
  function tabNow() {
    const i = [...document.querySelectorAll('.trade-filter-chips-scroll > button')].findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    return i < 0 ? '' : String(i);
  }
  const atEnd = (box) => box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
  // the tab searched, `n` rows of it loaded; began: the search begins, or comes to this tab
  function listOf(tab, n, began) {
    let l = lists.get(tab);
    if (!l || l.fresh || n < l.from || n < l.rows - 10) {
      // (new, or loaded again from its first page; what's been read for it still counts)
      l = { tab, from: n, rows: n, own: n, allowed: OLDER, reads: l ? l.reads : READS, quick: l ? l.quick : QUICK_READS, due: false, page: null, ended: false, endedAt: 0, endTries: 0, fresh: false };
      lists.set(tab, l);
    } else if (began) {
      l.from += Math.max(0, n - l.rows);
      l.own = n;
      l.due = false;
      l.page = null;
    } else if (n > l.rows && l.due) {
      l.own = n; // (there they are, late ones too)
      l.due = false;
      l.page = null;
      l.ended = false;
      l.endTries = 0;
    }
    l.rows = n;
    return l;
  }
  const held = () => typeof RBX.tradesHeld === 'function' && RBX.tradesHeld();
  // (how long from now nothing is asked, after a 429: the full way's or the quick one's)
  const pausedFor = () => Math.max(typeof RBX.tradesPaused === 'function' ? RBX.tradesPaused() : 0, typeof RBX.quickPaused === 'function' ? RBX.quickPaused() : 0);
  const refusedAt = () => Math.max(typeof RBX.tradesRefused === 'function' ? RBX.tradesRefused() : 0, typeof RBX.quickRefused === 'function' ? RBX.quickRefused() : 0);
  // Roblox's page hears of the list's scrolling only when the search wants a page, not while something's typed (see the
  // top). The first to hear a scroll is the window, on its way down to the box; the hover preview, which closes on one
  // (src/roblox/trades/trade-preview.js), is told from the bar
  let turning = false;
  addEventListener(
    'scroll',
    (e) => {
      if (turning || !document.documentElement.hasAttribute(ON) || !(e.target instanceof Element) || e.target.id !== BOX) return;
      e.stopImmediatePropagation();
      if (bar) bar.dispatchEvent(new Event('scroll'));
      if (atEnd(e.target)) RBX.schedule(); // (scrolled to the last match: older() decides)
    },
    true
  );
  // one page of Roblox's: its handler told to look at the list's real end (a scroll event on its box, as
  // src/roblox/trades/trades-list.js's more() does), and nothing after that; a page that loads when it sees the list's end instead is
  // shown it for two frames
  function turn(box, l) {
    const html = document.documentElement;
    l.due = true;
    const page = l.page;
    html.setAttribute(FREE, '');
    turning = true;
    try {
      box.dispatchEvent(new Event('scroll'));
    } finally {
      turning = false;
      html.removeAttribute(FREE);
    }
    setTimeout(() => {
      if (!l.due || l.page !== page || l !== list || document.hidden) return;
      const last = rowsNow().pop();
      if (last) last.setAttribute(LAST, '');
      html.setAttribute(FREE, '');
      const done = () => {
        html.removeAttribute(FREE);
        if (last) last.removeAttribute(LAST);
      };
      requestAnimationFrame(() => requestAnimationFrame(done));
      setTimeout(done, 200); // (the page gone to the back meanwhile: no frames)
    }, EYE_AFTER);
  }
  // (see the top: older trades)
  let pageAt = 0; // (when a page was last asked for)
  let pageTimer = 0;
  function older(box, l) {
    const now = Date.now();
    if (l.page) {
      if (now - l.page.at < PAGE_WAIT) return l.page.quiet ? '' : 'looking';
      l.page = null;
      l.ended = true;
      l.endedAt = now;
      l.endTries++;
      if (l.endTries < END_TRIES) setTimeout(() => RBX.schedule(), END_AGAIN + 50);
    }
    if (document.hidden || !atEnd(box)) return '';
    const more = l.own < l.rows || !l.ended; // (is there more, as far as known)
    if (l.own - l.from >= l.allowed) return more ? 'more' : '';
    if (l.own < l.rows) {
      l.own = Math.min(l.rows, l.from + l.allowed); // (rows that came without being asked for: theirs now, no page needed)
      RBX.schedule();
      return 'looking';
    }
    if (l.ended && (l.endTries >= END_TRIES || now - l.endedAt < END_AGAIN)) return '';
    const early = Math.max(typedAt + TYPING, pageAt + (held() ? PAGE_GAP_HELD : PAGE_GAP), now + pausedFor()) - now;
    if (early > 0) {
      clearTimeout(pageTimer);
      pageTimer = setTimeout(() => RBX.schedule(), early + 20);
      return l.ended ? '' : 'looking';
    }
    pageAt = now;
    l.page = { at: now, quiet: l.ended };
    setTimeout(() => RBX.schedule(), PAGE_WAIT + 50);
    turn(box, l);
    return l.page.quiet ? '' : 'looking';
  }
  // the button: as many more trades read, and as many more loaded once those loaded have all been looked at
  function further() {
    if (!list) return;
    list.reads = READS;
    list.quick = QUICK_READS;
    if (list.own - list.from >= list.allowed) list.allowed = list.own - list.from + OLDER;
    refused = false;
    goAt = readAt = Date.now();
    RBX.schedule();
  }

  // the line at the list's end: { words, spin, more } or null
  function drawLine(box, want) {
    if (!want || !box) {
      if (line && line.isConnected) line.remove();
      return;
    }
    if (!line) {
      const spin = RBX.h('span', 'rb-tf-spin spinner spinner-sm');
      const words = RBX.h('span', 'rb-tf-words');
      words.setAttribute('role', 'status');
      const more = RBX.h('button', 'rb-tf-more foundation-web-chip relative clip group/interactable focus-visible:outline-focus cursor-pointer flex items-center justify-center select-none radius-circle stroke-none height-800 padding-x-medium text-label-medium bg-shift-300 content-emphasis', ['Search older trades']);
      more.type = 'button';
      more.addEventListener('click', (e) => {
        e.stopPropagation();
        further();
      });
      line = RBX.h('div', 'rb-tf-end', [RBX.h('div', 'rb-tf-say', [spin, words]), more]);
    }
    if (line.parentElement !== box || line !== box.lastElementChild) box.append(line); // (after Roblox's rows; only ever ours moved)
    RBX.show(line.querySelector('.rb-tf-spin'), !!want.spin);
    RBX.show(line.querySelector('.rb-tf-say'), !!want.words);
    RBX.setText(line.querySelector('.rb-tf-words'), want.words || '');
    RBX.show(line.querySelector('.rb-tf-more'), !!want.more);
  }

  // everything shown again: the marks gone, the list where it was when something was first typed, or where the trade shown
  // in the window is
  function showAll(rows) {
    const html = document.documentElement;
    const was = html.hasAttribute(ON);
    if (was) html.removeAttribute(ON);
    html.removeAttribute(FREE);
    for (const row of rows) RBX.setAttr(row, SHOW, null);
    drawLine(null, null);
    list = null;
    if (!was) return;
    const box = document.getElementById(BOX);
    if (box && top && top.tab === tabNow()) {
      box.scrollTop = top.top;
      const chosen = chosenOf(rows);
      if (chosen && tradeOf(chosen) !== top.chosen) { // (one opened from the search: in sight)
        const a = chosen.getBoundingClientRect();
        const b = box.getBoundingClientRect();
        if (a.height && (a.top < b.top || a.bottom > b.bottom)) box.scrollTop += a.top - b.top - (b.height - a.height) / 2;
      }
    }
    top = null;
  }

  // --- the passes (after each of src/roblox/trades/trade-values.js's) ---
  let busyTimer = 0;
  let blankAt = 0; // (since when the list has rows not stamped with their trade)
  // the asks of this search's still waiting that it no longer wants, out of the line (src/roblox/trades/trade-reader.js)
  function sweep() {
    for (const id of asking.keys()) if (!wants.has(id)) return typeof RBX.tradeSweep === 'function' ? RBX.tradeSweep() : undefined;
  }
  function pass() {
    if (!settingsRead) return;
    if (!enabled()) {
      if (open) closeState();
      for (const e of [button, bar]) if (e && e.isConnected) e.remove();
    }
    const head = enabled() ? header() : null;
    if (head) draw(head);
    const rows = rowsNow();
    if (open && head) refreshNames();
    if (!open || !head || !terms.length) {
      wants = new Set();
      sweep(); // (those not asked yet: taken back)
      showAll(rows);
      return;
    }

    const html = document.documentElement;
    const turned = !html.hasAttribute(ON);
    if (turned) html.setAttribute(ON, '');
    const box = document.getElementById(BOX);
    const tab = tabNow();
    if (!box || !rows.length) {
      // (the tab loading, or empty: Roblox's own words there)
      if (lists.has(tab)) lists.get(tab).fresh = true;
      list = null;
      wants = new Set();
      sweep();
      return drawLine(null, null);
    }
    list = listOf(tab, rows.length, !list || list.tab !== tab);

    // each trade of the list by what's typed; those to be read for it, from the top down, as many as may be
    const paused = pausedFor();
    if (!refused && (paused || refusedAt() > goAt)) refused = true;
    const most = refused ? 0 : Math.max(0, list.reads);
    const mostQuick = refused ? 0 : Math.max(0, list.quick);
    const typedNow = asTyped();
    const useQuick = quickFor(typedNow);
    const wait = [];
    const quick = new Set(); // (of those, the ones read quickly)
    let full = 0;
    let total = 0; // (the trades looked at: those the search has got to, less those left for the button)
    let left = 0; // (...left for the button)
    let blank = 0; // (rows just drawn, not stamped with their trade yet)
    let shown = 0;
    let lost = 0;
    let changed = turned;
    rows.forEach((row, i) => {
      const raw = row.getAttribute('data-rb-row-trade');
      const id = raw && DIGITS.test(raw) ? raw : null;
      const gone = row.hasAttribute('data-rb-gone'); // (declined here: src/roblox/trades/trades-list.js's; fading out in its place)
      const yes = id ? judge(id, playerOf(row), typedNow) : false;
      if (yes && !gone) shown++;
      if (i < list.own) {
        if (!id) blank++;
        else if (!gone) {
          total++;
          if (yes === null) lost++;
          else if (yes === undefined) {
            // (quickly, unless a quick answer is known and couldn't decide, or a word may be a dynamic head)
            const q = useQuick && !isQuick(id);
            if (q ? quick.size < mostQuick : full < most) {
              wait.push(id);
              if (q) quick.add(id);
              else full++;
            } else left++;
          }
        }
      }
      const mark = yes ? id : null;
      if (row.getAttribute(SHOW) !== mark) {
        changed = true;
        RBX.setAttr(row, SHOW, mark);
      }
    });
    total -= left;
    if (wait.length && !wants.size) readAt = Date.now(); // (the waiting begins)
    wants = new Set(wait);
    sweep();
    if (wait.length && Date.now() - typedAt >= TYPING) ask(wait, quick);
    // (the hover preview of a row that moved or went from under the mouse: src/roblox/trades/trade-preview.js closes it on a scroll)
    if (changed && document.querySelector('.rb-pv:not([hidden])')) bar.dispatchEvent(new Event('scroll'));

    if (!blank) blankAt = 0;
    else if (!blankAt) {
      blankAt = Date.now();
      setTimeout(() => RBX.schedule(), BLANK_WAIT + 50);
    }
    if (blank && Date.now() - blankAt >= BLANK_WAIT) {
      if (!total && !left) return showAll(rows); // (Roblox's rows no longer read: its list left whole)
      blank = 0;
    }

    clearTimeout(busyTimer);
    const say = (more) =>
      drawLine(box, { words: [shown ? '' : more ? 'No matches yet' : 'No matching trades', lost ? RBX.num(lost) + " couldn't be read" : ''].filter(Boolean).join(', '), more });
    const looking = () => drawLine(box, { spin: true, words: 'Looking further back' });
    // (the page loaded read whole before the next: a row not stamped yet too)
    if (wait.length || blank) {
      if (!wait.length) readAt = Date.now();
      const still = Date.now() - readAt;
      if (!wait.length && list.own > list.from) return looking();
      if (still < BUSY_AFTER) busyTimer = setTimeout(() => RBX.schedule(), BUSY_AFTER - still + 50);
      const busy = still >= BUSY_AFTER && (held() || paused > 0);
      return drawLine(box, { spin: true, words: (busy ? 'Roblox is busy, ' : 'Reading trades, ') + RBX.num(total - wait.length) + ' of ' + RBX.num(total + blank) });
    }
    // (no more by itself: the button; after a 429 for older trades too, once the wait is over)
    if (left || (refused && atEnd(box) && (list.own < list.rows || !list.ended))) {
      if (!paused) return say(true);
      busyTimer = setTimeout(() => RBX.schedule(), paused + 50);
      return drawLine(box, { words: 'Roblox is busy' });
    }
    const next = older(box, list);
    // (with matches shown, only once older ones have come: a list that's all there isn't said to be looked through)
    if (next === 'looking' && (!shown || list.own > list.from)) return looking();
    if (shown && !lost && next !== 'more') return drawLine(box, null);
    say(next === 'more');
  }
  function closeState() {
    open = false;
    terms = [];
    if (input) input.value = '';
  }
  function safePass() {
    try {
      pass();
    } catch (e) {
      document.documentElement.removeAttribute(ON); // (never a list left hidden)
      console.warn(LOG, e);
    }
  }
  RBX.onPass(safePass);
  RBX.schedule();
})();
});
