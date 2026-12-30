// The search box in both inventories while you make a trade: by name, acronym or initials. What you type is put into
// Roblox's own search as a name it knows (Roblox searches the whole inventory, not only the cards shown); then the
// cards that don't match are hidden here, since Roblox's search answers loosely. Enter picks the best match.
// Roblox's word filter blanks some items' own names ("batty"), and its search then finds nothing: asked again a letter shorter.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(function () {
  'use strict';
  if (window.__rbRobloxSearch) return;
  window.__rbRobloxSearch = true;

  // --- the switch (src/shared/settings.js): off until the stored switches are read, a pass on each change ---
  const SETTINGS = globalThis.RB && globalThis.RB.settings;
  let settingsRead = !SETTINGS;
  const enabled = () => settingsRead && (!SETTINGS || SETTINGS.on('rbx-search'));
  let schedulePass = null; // (without src/roblox/trades/trade-values.js: this file's own, below)
  function again() {
    if (globalThis.RBX && globalThis.RBX.schedule) globalThis.RBX.schedule();
    else if (schedulePass) schedulePass();
  }
  if (SETTINGS) {
    SETTINGS.ready.then(() => {
      settingsRead = true;
      again();
    });
    SETTINGS.watch((keys) => keys.has('rbx-search') && again());
  }

  const K_NAMES = 'roliname:v1';
  const K_RT = 'rtacr:v1'; // (RoUtility's acronyms, src/background/service-worker.js: { t, map: { id: [name, acronym] } })
  const MAX = 100; // (what Roblox's box takes at most: its inventorySearchMaxLength)
  const OPEN_WAIT = 1000; // (Roblox's box asked to open at most once a second while it doesn't, OPEN_TRIES times at most)
  const OPEN_TRIES = 3;
  const SETTLE = 750; // (Roblox's answer can't be on the page sooner after its box gets new words: its 500 ms wait, then the request)
  const ENTER_WAIT = 5000; // (how long an Enter waits for that answer at most)
  const HIDE = 'data-rb-sr-hide'; // (on a card that doesn't match what's typed: src/roblox/send-trade/inventory-search.css hides it)
  const ICON_X = 'icon-regular-x';
  const ICON_SEARCH = 'icon-regular-magnifying-glass';

  // --- Rolimon's names and acronyms, and RoUtility's acronyms ---
  let names = null; // { t, map: { id: [name, acronym] } }
  let rt = null; // RoUtility's: { t, map: { id: [name, acronym] } }, only the items it gives one
  let index = null; // { acr: Map(acronym: items), ini: Map(initials: items), lower: [every name in lower case], whole: Set of them, words: [every word of them], nameWords: [each name's words], few: Map(word: how many names have a word starting with it), acrOf: Map(name in lower case: its acronyms), byKey: Map(id: its acronyms) }
  // words as typed or shown, spaces tidied (what's typed: also cut to what Roblox's box takes)
  const words = (s) => s.trim().replace(/\s+/g, ' ');
  const typedText = (box) => words(box.querySelector('.rb-sr-input').value).slice(0, MAX);
  // an item's initials: the first letter or digit of each word, in lower case ("8-Bit Royal Crown": "8brc")
  const initials = (name) => (name.replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) || []).map((w) => w[0]).join('').toLowerCase();
  // a name's words as Roblox's search sees them, each a run of letters or digits ("Red Erikson's Lament": red, erikson, s,
  // lament), in lower case
  const wordsOf = (name) => name.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  function indexNames() {
    index = null;
    if (!names && !rt) return;
    const acr = new Map();
    const ini = new Map();
    const acrOf = new Map();
    const byKey = new Map();
    const lower = [];
    const nameWords = [];
    const allWords = new Set();
    const add = (m, k, it) => (m.has(k) ? m.get(k).push(it) : m.set(k, [it]));
    const one = (v) => (Array.isArray(v) && typeof v[0] === 'string' && v[0] ? v : null);
    const acrIn = (v) => (v && typeof v[1] === 'string' ? v[1].trim().toLowerCase() : '');
    // each item of Rolimon's list with its acronyms on both sites, then those only RoUtility gives an acronym for
    const items = [];
    for (const [id, v] of Object.entries(names ? names.map : {})) {
      if (one(v)) items.push([id, v[0], [acrIn(v), acrIn(rt && one(rt.map[id]))]]);
    }
    for (const [id, v] of Object.entries(rt ? rt.map : {})) {
      if (one(v) && !(names && one(names.map[id])) && acrIn(v)) items.push([id, v[0], [acrIn(v)]]);
    }
    for (const [id, name, both] of items) {
      const it = { id, name };
      lower.push(name.toLowerCase());
      const ws = wordsOf(name);
      nameWords.push(ws);
      for (const w of ws) allWords.add(w);
      const acrs = [...new Set(both.filter(Boolean))];
      byKey.set(id, acrs);
      for (const a of acrs) {
        add(acr, a, it);
        add(acrOf, words(name).toLowerCase(), a);
      }
      const i = initials(name);
      if (i.length >= 3) add(ini, i, it);
    }
    index = { acr, ini, lower, whole: new Set(lower), words: [...allWords], nameWords, few: new Map(), acrOf, byKey };
  }
  // of items with one acronym, the one Rolimon's values most
  function best(items) {
    if (!items || items.length < 2) return items ? items[0] : null;
    const roli = globalThis.RBX && globalThis.RBX.st && globalThis.RBX.st.roli;
    const value = (it) => (roli && typeof roli.map[it.id] === 'number' ? roli.map[it.id] : 0);
    return items.reduce((a, b) => (value(b) > value(a) ? b : a));
  }
  // the items whose acronym (Rolimon's or RoUtility's) or initials start with k, the most valued first
  function guesses(k) {
    const found = new Set();
    for (const m of [index.acr, index.ini]) for (const [a, items] of m) if (a.startsWith(k)) for (const it of items) found.add(it);
    const roli = globalThis.RBX && globalThis.RBX.st && globalThis.RBX.st.roli;
    const value = (it) => (roli && typeof roli.map[it.id] === 'number' ? roli.map[it.id] : 0);
    return [...found].sort((a, b) => value(b) - value(a));
  }
  // how many of the names have a word starting with w (Roblox's search finds them all by it)
  function fewness(w) {
    let n = index.few.get(w);
    if (n === undefined) {
      n = 0;
      for (const ws of index.nameWords) if (ws.some((x) => x.startsWith(w))) n++;
      index.few.set(w, n);
    }
    return n;
  }
  // for several items: one word of each name, the one the fewest other names have (the longest of equals), the first
  // items first, none for an item a word already taken finds (start: words taken already), as many as Roblox's box takes
  function tellingWords(items, start) {
    const taken = [...start];
    for (const it of items) {
      const ws = wordsOf(it.name);
      if (!ws.length || ws.some((w) => taken.some((t) => w.startsWith(t)))) continue;
      const w = ws.reduce((a, b) => (fewness(b) < fewness(a) || (fewness(b) === fewness(a) && b.length > a.length) ? b : a));
      if ([...taken, w].join(' ').length > MAX) break;
      taken.push(w);
    }
    return taken.join(' ');
  }
  // what Roblox's box gets for what's typed: { term, item, several } (item: the one an acronym or initials stand for;
  // several: the items whose acronym or initials start with what's typed, when there are more than one, most valued
  // first)
  function resolve(typed) {
    const q = words(typed).slice(0, MAX);
    if (!q || !index) return { term: q, item: null };
    const k = q.toLowerCase();
    let item = best(index.acr.get(k));
    if (!item && k.length >= 3 && /^[\p{L}\p{N}]+$/u.test(k) && !index.lower.some((n) => n.includes(k))) {
      const same = index.ini.get(k);
      if (same && same.length === 1) item = same[0];
    }
    if (!item && k.length >= 2 && /^[\p{L}\p{N}]+$/u.test(k)) {
      // (the start of an acronym, which Roblox's search doesn't know: what Roblox's box gets finds those items too. When
      // no name has a word starting with what's typed, one item's full name, or the telling words of several; when some
      // do, what's typed as well, then the telling words of the items it doesn't find by name)
      const found = guesses(k);
      const asName = index.words.some((w) => w.startsWith(k));
      if (found.length === 1 && !asName) return { term: found[0].name.slice(0, MAX), item: found[0], several: null };
      const rest = asName ? found.filter((it) => !wordsOf(it.name).some((w) => w.startsWith(k))) : found;
      if (rest.length) return { term: tellingWords(rest, asName ? [k] : []), item: found[0], several: found };
    }
    if (!item) return { term: q, item: null };
    // (the full name only for letters Roblox's search wouldn't find the item by: not when they're part of its name, or
    // another item's whole name)
    const asTyped = item.name.toLowerCase().includes(k) || index.whole.has(k);
    return { term: asTyped ? q : item.name.slice(0, MAX), item };
  }
  // the same words, each a letter shorter (4 letters at least; a word of one letter only when there's no other), for when
  // Roblox's word filter blanks one of them; '' when that changes nothing
  function shorter(term) {
    const all = wordsOf(term);
    const ws = all.some((w) => w.length > 1) ? all.filter((w) => w.length > 1) : all;
    const long = (w) => w.length >= 4 && !/^\d+$/.test(w);
    return ws.some(long) ? [...new Set(ws.map((w) => (long(w) ? w.slice(0, -1) : w)))].join(' ') : '';
  }
  const isMap = (v) => (v && typeof v === 'object' && v.map && typeof v.map === 'object' ? v : null);
  function takeNames(v, theirs) {
    if (v !== undefined) names = isMap(v);
    if (theirs !== undefined) rt = isMap(theirs);
    indexNames();
    for (const box of document.querySelectorAll('.rb-sr')) typed(box);
  }
  try {
    chrome.storage.local.get([K_NAMES, K_RT]).then((o) => takeNames((o && o[K_NAMES]) || null, (o && o[K_RT]) || null), () => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !(changes[K_NAMES] || changes[K_RT])) return;
      takeNames(changes[K_NAMES] ? changes[K_NAMES].newValue || null : undefined, changes[K_RT] ? changes[K_RT].newValue || null : undefined);
    });
  } catch (e) {} // (the extension was reloaded under the page)
  // a newer copy asked of the background (src/background/roblox-values.js: Rolimon's list, read with the values) while a box is shown,
  // at most once a minute
  let askedAt = 0;
  function refresh() {
    if ((names && Date.now() - names.t < 10 * 60e3) || Date.now() - askedAt < 60e3) return;
    askedAt = Date.now();
    try {
      chrome.runtime.sendMessage({ type: 'roliValues' }).catch(() => {});
    } catch (e) {}
  }

  // --- the box ---
  const state = new WeakMap(); // our box: { asked, term, spare, item, several, openedAt, tries, givenAt, enter, enterTimer, spareTimer }
  const gaveUp = new WeakSet(); // filter rows where Roblox's box didn't open: Roblox's own search left there
  function el(tag, cls, attrs, kids) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
    for (const k of kids || []) e.append(k);
    return e;
  }
  // in Roblox's look: its own search box's classes as it draws it open (Foundation's SearchInput, size Medium), with
  // Foundation's small round × (IconButton, XSmall, Utility) as Roblox's clear
  const LAYER = 'absolute inset-[0] transition-colors group-hover/interactable:bg-[var(--color-state-hover)] group-active/interactable:bg-[var(--color-state-press)] group-disabled/interactable:bg-none';
  function makeBox() {
    const input = el('input', 'rb-sr-input width-full min-width-0 padding-none bg-none stroke-none outline-none content-emphasis placeholder:content-muted [appearance:none] text-body-medium placeholder:text-body-medium [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden', {
      type: 'search', placeholder: 'Search by name or acronym', maxlength: String(MAX), autocomplete: 'off', spellcheck: 'false',
      'aria-label': "Search this inventory by name or acronym (Rolimon's or RoUtility's)",
    });
    const hint = el('span', 'rb-sr-hint text-body-medium content-muted', { 'aria-live': 'polite' });
    hint.hidden = true;
    const clear = el('button', 'rb-sr-clear foundation-web-icon-button relative clip group/interactable focus-visible:outline-focus disabled:outline-none cursor-pointer flex items-center justify-center padding-none stroke-none select-none size-600 radius-circle bg-action-link', { type: 'button', 'aria-label': 'Clear the search' }, [
      el('div', LAYER, { 'aria-hidden': 'true' }),
      el('span', 'icon ' + ICON_X + ' size-400 content-emphasis', { 'aria-hidden': 'true' }),
    ]);
    const end = el('div', 'rb-sr-end flex shrink-0 items-center', {}, [clear]);
    end.hidden = true;
    const box = el('div', 'rb-sr', {}, [
      el('div', 'rb-sr-field foundation-web-input flex items-center width-full relative clip group/interactable stroke-standard bg-none height-1000 radius-medium padding-x-medium gap-x-small stroke-contrast-alpha focus-within:stroke-system-emphasis', {}, [
        el('div', LAYER + ' pointer-events-none', { 'aria-hidden': 'true' }),
        el('div', 'flex shrink-0 items-center', {}, [el('span', 'grow-0 shrink-0 basis-auto icon ' + ICON_SEARCH + ' size-[var(--icon-size-medium)] content-emphasis', { 'aria-hidden': 'true' })]),
        input,
        hint,
        end,
      ]),
    ]);
    // (asked: the words for what's typed; term: what Roblox's box gets, those or, once they found nothing, spare: the same
    // a letter shorter, '' when used; givenAt: when Roblox's box last got new words; enter: an Enter waiting for Roblox's
    // answer, { q, at })
    state.set(box, { asked: '', term: '', spare: '', item: null, several: null, openedAt: 0, tries: 0, givenAt: 0, enter: null, enterTimer: 0, spareTimer: 0 });
    input.addEventListener('input', () => typed(box));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && input.value) {
        e.preventDefault();
        empty(box);
      } else if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        // (a real key only, pressed, not held: never a script's, never a key's repeats)
        if (e.isTrusted && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) enter(box);
      }
    });
    clear.addEventListener('click', () => {
      empty(box);
      input.focus();
    });
    return box;
  }
  function empty(box) {
    box.querySelector('.rb-sr-input').value = '';
    typed(box);
  }
  // what's typed: what Roblox's box gets, the full name at the end, the ×; then Roblox's box given it
  function typed(box) {
    const st = state.get(box);
    if (!st) return;
    const text = box.querySelector('.rb-sr-input').value;
    const r = resolve(text);
    if (r.term !== st.asked) { // (the lists read anew under the same words: Roblox's box keeps what it has)
      st.asked = st.term = r.term;
      st.spare = shorter(r.term);
    }
    st.item = r.item;
    st.several = r.several ? new Map(r.several.map((it, i) => [it.id, i])) : null;
    showHint(box, null);
    const end = box.querySelector('.rb-sr-end');
    if (end.hidden === !!text) end.hidden = !text;
    const q = typedText(box).toLowerCase();
    if (st.enter && st.enter.q !== q) st.enter = null; // (an Enter is for the words it was pressed on)
    const panel = box.closest('.trade-inventory-panel');
    if (!panel) return;
    give(panel, box);
    if (box.isConnected) {
      filterCards(panel, q);
      showHint(box, panel);
      askShorter(panel, box);
    }
  }
  // the faint name at the box's end: the item an acronym stands for; of several, the first of them among the cards
  // shown (the most valued), else the first of all until Roblox's answer is in, then none
  function showHint(box, panel) {
    const st = state.get(box);
    const card = panel && st.several ? firstOf(panel, st.several) : null;
    const none = !card && panel && st.several && answered(panel, box);
    const shown = card ? nameOf(card) : st.item && !none ? st.item.name : '';
    const hint = box.querySelector('.rb-sr-hint');
    if (hint.textContent !== shown) hint.textContent = shown;
    if (hint.title !== shown) hint.title = shown;
    if (hint.hidden === !!shown) hint.hidden = !shown;
  }
  // whether the cards are Roblox's answer for what its box has now: given it SETTLE ago, no spinner under the cards
  function answered(panel, box) {
    const st = state.get(box);
    const theirs = panel.querySelector('.inventory-search input');
    const loading = [...panel.querySelectorAll('[role="progressbar"]')].some((p) => !p.closest('li.trade-item-card'));
    return !!theirs && theirs.value === st.term && Date.now() - st.givenAt >= SETTLE && !loading;
  }
  // nothing at all came back for words a known item has: Roblox's box gets them a letter shorter, once (its word filter, above)
  function askShorter(panel, box) {
    const st = state.get(box);
    clearTimeout(st.spareTimer);
    if (!st.spare || !st.givenAt) return;
    const early = SETTLE - (Date.now() - st.givenAt);
    if (early > 0) { // (an answer quicker than that changes nothing on the page later: looked at again then)
      st.spareTimer = setTimeout(() => box.isConnected && askShorter(panel, box), early + 20);
      return;
    }
    if (!answered(panel, box)) return;
    if (panel.querySelector('li.trade-item-card')) {
      st.spare = ''; // (they find something: not blanked, also in a category that has none of it)
      return;
    }
    const q = typedText(box).toLowerCase();
    if (!st.item && !st.several && index && !index.lower.some((n) => n.includes(q))) return;
    st.term = st.spare;
    st.spare = '';
    give(panel, box);
  }
  // a card's item, as the lists key it ("b" + the bundle id for a bundle)
  const keyOf = (li) => (li.getAttribute('data-rb-id') ? (li.getAttribute('data-rb-kind') === 'b' ? 'b' : '') + li.getAttribute('data-rb-id') : null);
  function nameOf(li) {
    const label = li.querySelector('.item-card-name');
    return words(label ? label.getAttribute('title') || label.textContent || '' : '');
  }
  // of the cards shown, the one whose item comes first in order (Map(key: its place)); null when none is there
  function firstOf(panel, order) {
    let first = null;
    let at = Infinity;
    for (const li of panel.querySelectorAll('li.trade-item-card:not([' + HIDE + '])')) {
      const i = order.get(keyOf(li));
      if (i !== undefined && i < at) {
        first = li;
        at = i;
      }
    }
    return first;
  }
  // Roblox's box gets the words (opened first when it's shut: its round button clicked; it draws its box after the
  // click, and the next pass gives it the words; looked at again a second later, and after OPEN_TRIES clicks that
  // opened nothing, ours goes)
  function give(panel, box) {
    const st = state.get(box);
    const theirs = panel.querySelector('.inventory-search input');
    if (theirs) {
      st.tries = 0;
      if (theirs.value !== st.term) {
        put(theirs, st.term);
        st.givenAt = Date.now();
      }
      return;
    }
    if (!st.term || Date.now() - st.openedAt < OPEN_WAIT) return;
    if (st.tries >= OPEN_TRIES) {
      const row = box.parentElement;
      if (row) gaveUp.add(row);
      box.remove(); // (the stylesheet shows Roblox's own search again)
      filterCards(panel, ''); // (and every card)
      console.warn("RoTrading Utilities (inventory search): Roblox's search box didn't open, its own search is back");
      return;
    }
    st.tries++;
    st.openedAt = Date.now();
    const open = panel.querySelector('.inventory-search .inventory-search-toggle') || panel.querySelector('.inventory-search button');
    if (open) open.click();
    setTimeout(() => {
      if (box.isConnected) give(panel, box);
    }, OPEN_WAIT + 50);
  }
  // as a key would: Roblox's page (React) keeps its own note of the box's value on the element, in the page's world, and
  // sees an input event as typing when the value differs from that note; from this script's world the note isn't
  // touched, so the event is seen
  function put(input, value) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // --- the cards Roblox shows (each li.trade-item-card of the inventory: the item's name on it, its id and kind from
  // src/roblox/page-world/page-trade-data.js) ---
  // how well a card matches what's typed (q: in lower case, spaces tidied): 0 its Rolimon's acronym, 1 its initials, 2 a
  // name that starts with it, 3 an acronym or initials that start with it (2 letters or digits at least), 4 a name that
  // holds it; -1 none
  function rank(li, q) {
    const label = li.querySelector('.item-card-name');
    const shown = label ? label.getAttribute('title') || label.textContent || '' : '';
    const name = words(shown).toLowerCase();
    if (acronymsOf(li, name).includes(q)) return 0;
    if (q.length >= 2 && initials(shown) === q) return 1;
    if (name.startsWith(q)) return 2;
    if (q.length >= 2 && /^[\p{L}\p{N}]+$/u.test(q) && (acronymsOf(li, name).some((a) => a.startsWith(q)) || initials(shown).startsWith(q))) return 3;
    return name.includes(q) ? 4 : -1;
  }
  // a card's item's acronyms (Rolimon's and RoUtility's), by its id (or, before src/roblox/page-world/page-trade-data.js has marked the card,
  // or for an item neither list has under that id, by its name)
  function acronymsOf(li, name) {
    if (!index) return [];
    const id = li.getAttribute('data-rb-id');
    if (id) {
      const acrs = index.byKey.get((li.getAttribute('data-rb-kind') === 'b' ? 'b' : '') + id);
      if (acrs) return acrs;
    }
    return index.acrOf.get(name) || [];
  }
  // the cards that don't match hidden; all shown when nothing's typed
  function filterCards(panel, q) {
    for (const li of panel.querySelectorAll(q ? 'li.trade-item-card' : 'li.trade-item-card[' + HIDE + ']')) {
      const hide = !!q && rank(li, q) < 0;
      if (li.hasAttribute(HIDE) !== hide) li.toggleAttribute(HIDE, hide);
    }
  }
  // Enter: the best card picked, now or, while Roblox's answer for what's typed is still to come, once it's on the page
  function enter(box) {
    const st = state.get(box);
    const q = typedText(box).toLowerCase();
    st.enter = q ? { q, at: Date.now() } : null;
    settleEnter(box);
  }
  function settleEnter(box) {
    const st = state.get(box);
    const e = st && st.enter;
    if (!e) return;
    clearTimeout(st.enterTimer);
    const panel = box.closest('.trade-inventory-panel');
    if (!panel || !box.isConnected || Date.now() - e.at > ENTER_WAIT) {
      st.enter = null;
      return;
    }
    askShorter(panel, box); // (nothing found: the shorter words' answer waited for)
    const theirs = panel.querySelector('.inventory-search input');
    const early = SETTLE - (Date.now() - st.givenAt);
    const loading = [...panel.querySelectorAll('[role="progressbar"]')].some((p) => !p.closest('li.trade-item-card')); // (Roblox's spinner under the cards)
    if (!theirs || theirs.value !== st.term || early > 0 || loading) {
      // (Roblox's box not given the words yet, its wait not over, or its spinner shown: looked at again, and on each pass)
      st.enterTimer = setTimeout(() => settleEnter(box), Math.max(early, 150));
      return;
    }
    st.enter = null;
    pickBest(panel, e.q, st.several);
  }
  // (several items' acronyms starting with what's typed: of the cards whose acronym starts with it, the one the faint
  // name shows, the most valued)
  function pickBest(panel, q, several) {
    let best = null;
    let top = 5;
    for (const li of panel.querySelectorAll('li.trade-item-card')) {
      const r = rank(li, q);
      if (r >= 0 && r < top) {
        best = li;
        top = r;
      }
    }
    if (top === 3 && several) best = firstOf(panel, several) || best;
    const card = best && best.querySelector('.trade-inventory-card');
    const pic = card && card.querySelector('.item-card-thumb-container');
    // (a click on a card already in the offer takes it out, in Roblox's code: never sent here)
    if (!pic || card.getAttribute('aria-pressed') === 'true' || card.classList.contains('is-unavailable')) return;
    // as Roblox's own code picks it: a click on the card's picture (its onClickCapture). The picture is inside the card's
    // link to the item's page, which Roblox's handler stops; stopped here too, should Roblox's not run, so the page is
    // never left mid-trade
    const stay = (ev) => ev.preventDefault();
    pic.addEventListener('click', stay);
    try {
      pic.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    } finally {
      pic.removeEventListener('click', stay);
    }
  }

  // --- the switch off: our box taken away, Roblox's search as it is with nothing typed ---
  // Roblox's own box was opened by ours (it's hidden while ours is there: no one else could have) and holds what was typed:
  // emptied, as typing would (its search over the whole inventory again), then closed with its own close button (Roblox's
  // round button back). Then every card shown.
  function turnOff(panel, box) {
    const st = state.get(box);
    if (st) {
      clearTimeout(st.enterTimer);
      clearTimeout(st.spareTimer);
      st.enter = null;
    }
    box.remove(); // (the stylesheet shows Roblox's own search again)
    const theirs = panel.querySelector('.inventory-search input');
    if (theirs) {
      if (theirs.value) put(theirs, '');
      const close =
        panel.querySelector('.inventory-search .inventory-search-clear') ||
        panel.querySelector('.inventory-search [data-testid="search-input-trailing-accessory"] button') ||
        panel.querySelector('.inventory-search button[aria-label="Close"]');
      if (close) close.click();
    }
    filterCards(panel, '');
  }

  // --- the passes: each inventory's filter row gets a box, and Roblox's box is kept in step with it ---
  function pass() {
    const on = enabled();
    for (const panel of document.querySelectorAll('.trade-inventory-panel')) {
      if (!on) {
        for (const box of panel.querySelectorAll('.inventory-filter-row > .rb-sr')) turnOff(panel, box);
        filterCards(panel, '');
        continue;
      }
      const row = panel.querySelector('.inventory-filter-row');
      if (!row || gaveUp.has(row) || !row.querySelector(':scope > .inventory-search')) {
        filterCards(panel, ''); // (not Roblox's search as known: left alone, every card shown)
        continue;
      }
      let box = row.querySelector(':scope > .rb-sr');
      if (!box) {
        box = makeBox();
        row.append(box); // (after Roblox's own, which the stylesheet hides while ours is there)
      }
      refresh();
      give(panel, box);
      if (!box.isConnected) continue;
      filterCards(panel, typedText(box).toLowerCase());
      showHint(box, panel);
      askShorter(panel, box);
      settleEnter(box);
    }
  }
  function safePass() {
    try {
      pass();
    } catch (e) {
      console.warn('RoTrading Utilities (inventory search):', e);
    }
  }
  if (globalThis.RBX && globalThis.RBX.onPass) {
    globalThis.RBX.onPass(safePass); // (after each of src/roblox/trades/trade-values.js's passes: on every change to the page)
    globalThis.RBX.schedule();
  } else {
    let queued = false;
    const schedule = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        safePass();
      });
    };
    schedulePass = schedule;
    new MutationObserver(schedule).observe(document, { childList: true, subtree: true });
    schedule();
  }
})();
});
