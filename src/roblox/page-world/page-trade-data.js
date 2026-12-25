// Runs in Roblox's own page (world: MAIN), because only there can the data React keeps on its elements be read.
//
// It writes what it reads on Roblox's elements as data-rb-* attributes: each card's item (id, copy, RAP, serial), each
// side's player and Robux, the trade shown, and each row of the list. The scripts in the extension's own world use
// only those. It asks nothing of any server. Two parts do more than write what they read:
//
// - holdEnd() overrides `scrollHeight` on the trades list's scroll box while a search is on, so Roblox doesn't load the whole
//   list page after page because the rows that don't match are hidden.
// - foreign() marks another extension's red Cancel or Decline pill in a row (data-rb-foreign), for our styles to hide.

(function (start) {
  // (The public copy: only once the person has agreed, which src/agree/gate.js says after reading their answer; this world can't
  // read it itself. A page that says so in its place gains nothing: what runs in the page's own world can do only what the
  // page's own scripts can, and the extension's own part still waits for the answer in the browser's storage.)
  if (document.documentElement && document.documentElement.hasAttribute('data-rb-agreed')) return start();
  document.addEventListener('rb-agreed', () => start(), { once: true });
})(function () {
  if (window.__rbRobloxData) return;
  window.__rbRobloxData = true;

  // the name React keeps its fiber under on an element (__reactFiber$ and a name of its own; React 16:
  // __reactInternalInstance$…), or null
  function fiberKey(el) {
    for (const k of Object.keys(el)) if (k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')) return k;
    return null;
  }
  function fiber(el) {
    const k = fiberKey(el);
    return k ? el[k] : null;
  }
  // React keeps two fibers for each element and swaps them at each drawing, while the one on the page's element stays
  // the first one made: what it holds is the last drawing's only every other time. So each fiber is read as drawn last:
  // the one of its pair among the children of its parent as drawn last, from React's root down (the root's
  // stateNode.current). Found once a pass each (`drawn`); one not found so stays as it is
  let drawn = new Map();
  function current(f) {
    const known = drawn.get(f);
    if (known) return known;
    let c;
    if (f.return) {
      c = current(f.return).child;
      while (c && c !== f && c !== f.alternate) c = c.sibling;
    } else c = f.stateNode && f.stateNode.current;
    if (c !== f && (!c || c !== f.alternate)) c = f;
    drawn.set(f, c);
    return c;
  }
  // the props of el's own fiber or the nearest up the tree (at most `up` steps) that pass test
  function propsUp(el, test, up) {
    let f = fiber(el);
    for (let i = 0; f && i <= up; i++, f = f.return) {
      f = current(f);
      const p = f.memoizedProps;
      if (p && typeof p === 'object' && test(p)) return p;
    }
    return null;
  }
  const isItem = (it) => !!(it && typeof it === 'object' && it.itemTarget && it.itemTarget.targetId != null);
  const digits = (v) => (v != null && /^\d{1,20}$/.test(String(v)) ? String(v) : null);
  // a display name as text (Roblox's allow spaces and other alphabets): trimmed, 1 to 64 characters, no control characters
  const shownName = (v) => {
    const s = typeof v === 'string' ? v.trim() : '';
    return s && s.length <= 64 && !/[\u0000-\u001f\u007f]/.test(s) ? s : null;
  };
  const TABS = ['Inbound', 'Outbound', 'Completed', 'Inactive']; // (Roblox's tradeStatusType: Received, Sent, Completed, Closed)
  // a date as Roblox's API gives it (an ISO 8601 date and time, "2026-12-18T10:00:00.517Z", its fraction of a second
  // any length, or an offset in place of the Z) as a plain ISO date (Date's own toISOString), or null
  const isoDate = (v) => {
    if (typeof v !== 'string' || v.length > 40) return null;
    // (no zone: UTC, as Roblox's times are; its trade API doesn't always say so: src/roblox/send-trade/already-traded.js's utc())
    const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?)(?:\.(\d{1,9}))?(Z|[+-]\d\d:?\d\d)?$/i.exec(v.trim());
    if (!m) return null;
    const ms = Date.parse(m[1] + (m[2] ? '.' + (m[2] + '00').slice(0, 3) : '') + (m[3] ? m[3].toUpperCase() : 'Z'));
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  };

  function set(el, name, value) {
    if (value == null) {
      if (el.hasAttribute(name)) el.removeAttribute(name);
    } else if (el.getAttribute(name) !== String(value)) el.setAttribute(name, String(value));
  }
  function stampItem(el, it) {
    const ci = it && typeof it.collectibleItemInstanceId === 'string' && /^[\w-]{1,64}$/.test(it.collectibleItemInstanceId) ? it.collectibleItemInstanceId : null;
    const rap = it ? Number(it.recentAveragePrice) : NaN;
    set(el, 'data-rb-ci', ci);
    set(el, 'data-rb-id', it ? digits(it.itemTarget.targetId) : null);
    set(el, 'data-rb-kind', it ? (it.itemTarget.itemType === 'Bundle' ? 'b' : 'a') : null);
    set(el, 'data-rb-rap', it ? (Number.isFinite(rap) && rap > 0 ? Math.round(rap) : 0) : null);
    set(el, 'data-rb-serial', it && it.serialNumber != null ? digits(it.serialNumber) : null);
  }
  function me() {
    const meta = document.querySelector('meta[name="user-data"]');
    return meta ? digits(meta.getAttribute('data-userid')) : null;
  }
  // the trade shown's two offers, as data-rb-trade-offers, or null: Roblox's answer's participantAOffer and
  // participantBOffer (its page also keeps them as offers, A then B; while it loads a trade the shown one has none)
  function offersJson(t) {
    const id = digits(t.id);
    const pair = t.participantAOffer && t.participantBOffer ? [t.participantAOffer, t.participantBOffer] : Array.isArray(t.offers) && t.offers.length === 2 ? t.offers : null;
    if (!id || !pair) return null;
    const user = (u) => (u && typeof u === 'object' ? { id: u.id, name: u.name, displayName: u.displayName } : null);
    const item = (x) =>
      x && typeof x === 'object' && x.itemTarget && typeof x.itemTarget === 'object'
        ? {
            collectibleItemInstanceId: x.collectibleItemInstanceId,
            itemTarget: { itemType: x.itemTarget.itemType, targetId: x.itemTarget.targetId },
            recentAveragePrice: x.recentAveragePrice,
            serialNumber: x.serialNumber,
            itemName: x.itemName,
          }
        : null;
    const offer = (o) => (o && typeof o === 'object' && Array.isArray(o.items) && o.items.length <= 30 ? { user: user(o.user), robux: o.robux, items: o.items.map(item) } : null);
    const a = offer(pair[0]);
    const b = offer(pair[1]);
    if (!a || !b) return null;
    const json = JSON.stringify({ id, status: t.status, participantAOffer: a, participantBOffer: b });
    return json.length <= 30000 ? json : null;
  }
  function stampOffer(el, offer, mine) {
    const robux = Number(offer.robux);
    set(el, 'data-rb-user', offer.user ? digits(offer.user.id) : null);
    set(el, 'data-rb-robux', Number.isFinite(robux) && robux > 0 ? Math.round(robux) : 0);
    set(el, 'data-rb-mine', mine ? '1' : '0');
  }

  function pass() {
    lookAgain = false;
    try {
      stamp();
    } finally {
      drawn = new Map(); // (another drawing may come before the next pass)
      if (lookAgain && !againTimer) {
        againTimer = setTimeout(() => {
          againTimer = 0;
          schedule();
        }, RECHECK_EVERY);
      }
    }
  }
  function stamp() {
    const self = me();
    // item cards: the li's child is the card, with the item in its props
    for (const li of document.querySelectorAll('li.trade-item-card')) {
      const p = propsUp(li, (q) => !!(q.children && q.children.props && isItem(q.children.props.item)), 0);
      stampItem(li, p ? p.children.props.item : null);
    }
    // the trade window's offers (Roblox's lc: { offer: { user, items, robux }, label })
    for (const el of document.querySelectorAll('.trade-list-detail-offer')) {
      const p = propsUp(el, (q) => !!(q.offer && Array.isArray(q.offer.items)), 3);
      if (p) stampOffer(el, p.offer, self != null && p.offer.user && String(p.offer.user.id) === self);
    }
    // the trade shown (Roblox's lA: { trade: { id, user: { id, name, displayName }, offers, status, ... } })
    for (const el of document.querySelectorAll('.trades-list-detail')) {
      const p = el.firstElementChild && propsUp(el.firstElementChild, (q) => 'trade' in q && 'detailLoading' in q, 3);
      const t = p && p.trade;
      const user = t && t.user;
      set(el, 'data-rb-trade', t ? digits(t.id) : null);
      set(el, 'data-rb-partner', user ? digits(user.id) : null);
      set(el, 'data-rb-partner-name', user && typeof user.name === 'string' && /^\w{1,20}$/.test(user.name) ? user.name : null);
      set(el, 'data-rb-trade-status', t && typeof t.status === 'string' && /^\w{1,40}$/.test(t.status) ? t.status : null);
      set(el, 'data-rb-trade-created', t ? isoDate(t.created) : null);
      let offers = null;
      try {
        offers = t && typeof t === 'object' ? offersJson(t) : null;
      } catch (e) {} // (not as Roblox's page keeps it: none)
      set(el, 'data-rb-trade-offers', offers);
    }
    // the trades list's rows (Roblox's nP: { trade, isSelected, onClick, onProfileClick }, on the row's parent fiber)
    for (const row of document.querySelectorAll('div.trade-row')) {
      const p = propsUp(row, (q) => !!(q.trade && typeof q.trade === 'object' && q.trade.id != null) && 'isSelected' in q, 3);
      const t = p && p.trade;
      const user = t && t.user && typeof t.user === 'object' ? t.user : null;
      set(row, 'data-rb-row-trade', t ? digits(t.id) : null);
      set(row, 'data-rb-row-partner', user ? digits(user.id) : null);
      set(row, 'data-rb-row-partner-name', user && typeof user.name === 'string' && /^\w{1,20}$/.test(user.name) ? user.name : null);
      set(row, 'data-rb-row-partner-display', user ? shownName(user.displayName) : null);
      set(row, 'data-rb-row-status', t && typeof t.status === 'string' && /^\w{1,40}$/.test(t.status) ? t.status : null);
      set(row, 'data-rb-row-tab', t && TABS.includes(t.tradeStatusType) ? t.tradeStatusType : null);
      set(row, 'data-rb-row-created', t ? isoDate(t.created) : null);
      try {
        foreign(row);
      } catch (e) {} // (the stamps above stand whatever happens here)
    }
    // the send page's offers (Roblox's dN: { offer: { user, isMyOffer, slots: [{ type, tradableItem }], robux } }) and
    // each chosen item's row (its slot keyed by the item's id, the copy's)
    for (const el of document.querySelectorAll('.trade-request-window-offer')) {
      const p = propsUp(el, (q) => !!(q.offer && Array.isArray(q.offer.slots)), 3);
      if (!p) continue;
      stampOffer(el, p.offer, !!p.offer.isMyOffer);
      const byId = new Map();
      for (const s of p.offer.slots) if (s && s.type === 'item' && isItem(s.tradableItem)) byId.set(String(s.tradableItem.id != null ? s.tradableItem.id : s.tradableItem.collectibleItemInstanceId), s.tradableItem);
      for (const slot of el.children) {
        const row = slot.querySelector(':scope > .trade-request-item');
        if (!row) continue;
        const f = fiber(slot);
        stampItem(row, f && f.key != null ? byId.get(String(f.key)) || null : null);
      }
    }
  }

  const PILL_WORDS = ['cancel', 'decline'];
  // Only a pill drawn red is hidden (RoUtility's: red-pink words on dark red), so another extension's own Decline button, in its own
  // colours, stays: a colour with some red in it (150 or more of 255), 60 more than its green and its blue, not
  // see-through. Its look may come after it's put in the row (a stylesheet loading): one with a pill's words not red yet
  // is looked at again every RECHECK_EVERY for RECHECK_FOR after it was first seen.
  const RECHECK_EVERY = 500;
  const RECHECK_FOR = 15e3;
  function reddish(c) {
    const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(c || '');
    if (!m) return false;
    const r = +m[1];
    const a = m[4] == null ? 1 : m[5] ? +m[4] / 100 : +m[4];
    return a > 0 && r >= 150 && r > +m[2] + 60 && r > +m[3] + 60;
  }
  function drawnRed(el) {
    for (const e of [el, ...el.querySelectorAll('*')]) {
      const cs = getComputedStyle(e);
      if (reddish(cs.color) || reddish(cs.backgroundColor)) return true;
    }
    return false;
  }
  const firstSeen = new WeakMap(); // a foreign element with a pill's words, not red: when first seen
  let lookAgain = false; // (one such seen this pass, seen for less than RECHECK_FOR)
  let againTimer = 0;
  // Never anything of Roblox's own: only in a row whose own parts (its container, details, the line with the name, the
  // name, the status and the date) all carry the row's React's fiber (so this is Roblox's React list as read); never in
  // the avatar (Roblox's picture comes from a library of its own); never ours (a class starting rb-) or what's in it;
  // never Roblox's own HTML (dangerouslySetInnerHTML: what React put in that way carries no fiber); and an element of
  // someone else's that holds something of Roblox's isn't hidden (only the foreign pills in it are); one with other words
  // stays (only a pill in it is hidden). The fiber's own
  // name, not any React's: a pill another extension draws with a React of its own carries a fiber under another name.
  const own = (el, key) => Object.prototype.hasOwnProperty.call(el, key);
  const ours = (el) => [...el.classList].some((c) => c.startsWith('rb-'));
  function foreign(row) {
    const key = fiberKey(row);
    const inner = row.querySelector(':scope > .trade-row-container > .trade-row-details > div');
    const kids = inner ? [...inner.children] : [];
    const parts = inner && [
      inner.parentElement.parentElement,
      inner.parentElement,
      inner,
      kids.find((e) => e.classList.contains('text-lead')),
      kids.find((e) => e.classList.contains('text-date-hint') && !e.classList.contains('trade-sent-date')),
      kids.find((e) => e.classList.contains('trade-sent-date')),
    ];
    if (!key || !parts || !parts.every((e) => e && own(e, key)) || !hidePills()) {
      for (const e of row.querySelectorAll('[data-rb-foreign]')) e.removeAttribute('data-rb-foreign');
      return;
    }
    markIn(row, key);
  }
  // The switch is followed as it changes (the observer at the end)
  function hidePills() {
    const html = document.documentElement;
    if (!html || !html.hasAttribute('data-rb-settings')) return false;
    return !(html.getAttribute('data-rb-off') || '').split(/\s+/).includes('rbx-hide-rt-pill');
  }
  function markIn(el, key) {
    const f = own(el, key) ? el[key] : null;
    if (f && f.memoizedProps && typeof f.memoizedProps === 'object' && f.memoizedProps.dangerouslySetInnerHTML) return;
    for (const c of el.children) {
      if (ours(c) || (own(c, key) && c.classList.contains('avatar'))) {
        set(c, 'data-rb-foreign', null);
        continue;
      }
      if (own(c, key)) {
        set(c, 'data-rb-foreign', null);
        markIn(c, key);
        continue;
      }
      // (someone else's: hidden whole when its words are a pill's, it's red and nothing of Roblox's is in it; else looked
      // into)
      const pill = PILL_WORDS.includes((c.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase())
        && ![...c.querySelectorAll('*')].some((e) => own(e, key));
      const hide = pill && drawnRed(c);
      if (pill && !hide) {
        const now = Date.now();
        if (!firstSeen.has(c)) firstSeen.set(c, now);
        if (now - firstSeen.get(c) < RECHECK_FOR) lookAgain = true;
      }
      set(c, 'data-rb-foreign', hide ? '1' : null);
      if (!hide) markIn(c, key);
    }
  }

  // --- the trades list's end, while the search is on (src/roblox/trades/trade-search.js) ---
  // Roblox's page loads the list's next page when the list's box is at its end: it compares the box's scrollHeight with
  // where it's scrolled to. With the rows that don't match hidden the box is nearly always at its end, and each page
  // loaded, hidden too, leaves it there: the whole list, page after page. So while something is typed (<html data-rb-tf>)
  // that box tells the page's own scripts it goes on for FAR more, whenever they ask (on a scroll, after a drawing);
  // only while the search wants one more page (data-rb-tf-free, a moment) the truth. Nothing drawn changes, and the
  // extension's own files (another world) always read the real height. Roblox's element at the list's end, should it watch
  // one come into view instead, is hidden meanwhile (src/roblox/trades/trade-search.css)
  const LIST = 'trade-row-scroll-container';
  const FAR = 1e5;
  const heightOf = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight');
  function holdEnd() {
    const box = document.getElementById(LIST);
    if (!box || !heightOf || !heightOf.get || Object.prototype.hasOwnProperty.call(box, 'scrollHeight')) return;
    Object.defineProperty(box, 'scrollHeight', {
      configurable: true,
      enumerable: true,
      get() {
        const html = document.documentElement;
        const held = html.hasAttribute('data-rb-tf') && !html.hasAttribute('data-rb-tf-free');
        return heightOf.get.call(this) + (held ? FAR : 0);
      },
    });
  }
  new MutationObserver(() => {
    try {
      holdEnd(); // (a new box at once, not with the next frame's pass)
    } catch (e) {}
  }).observe(document, { childList: true, subtree: true });

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      try {
        pass();
      } catch (e) {} // (Roblox changed its page: the drawing goes on with what the page itself shows)
    });
  }
  new MutationObserver(schedule).observe(document, { childList: true, subtree: true, characterData: true });
  // (the switches on <html>, hidePills(): the page's root element, there from the start, never replaced)
  if (document.documentElement) {
    new MutationObserver(schedule).observe(document.documentElement, { attributes: true, attributeFilter: ['data-rb-off', 'data-rb-settings'] });
  }
  schedule();
});
