// RoUtility's tags on the items' pictures: rare, projected, hyped, and the value's status. Rolimon's projected mark
// too. From the background's copies (`rttag:v1`, `roliproj:v1`): it asks nothing of its own.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(function () {
  'use strict';
  const RBX = globalThis.RBX;
  if (!RBX || typeof RBX.onPass !== 'function' || window.__rbRobloxTags) return;
  window.__rbRobloxTags = true;

  // --- the switch (src/shared/settings.js): off until the stored switches are read, a pass on each change ---
  const SETTINGS = globalThis.RB && globalThis.RB.settings;
  let settingsRead = !SETTINGS;
  const enabled = () => settingsRead && (!SETTINGS || SETTINGS.on('rbx-tags'));
  if (SETTINGS) {
    SETTINGS.ready.then(() => {
      settingsRead = true;
      RBX.schedule();
    });
    SETTINGS.watch((keys) => keys.has('rbx-tags') && RBX.schedule());
  }

  // --- the marks: RoUtility's own drawings, as its site serves them. Their colours are in the drawings, the gems', the
  // triangle's and the flame's in src/roblox/trades/item-tags.css. __ID__: each drawing's own gradient or mask, named
  // anew for each tag drawn (the same name twice on a page, one of them hidden, would leave a mark blank) ---
  const SVG = (inner, size) =>
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true">' + inner + '</svg>';
  const GEM = SVG(
    '<path fill="currentColor" d="M6.8 3.6h10.4l4.6 5.4L12 21.4 2.2 9z"/><path fill="#fff" opacity=".3" d="M2.2 9 6.8 3.6h2.6L7.9 9z"/>' +
      '<path fill="#fff" opacity=".55" d="M9.4 3.6h5.2l1.5 5.4H7.9z"/><path fill="#fff" opacity=".12" d="M14.6 3.6h2.6l4.6 5.4h-5.7z"/>' +
      '<path fill="#fff" opacity=".18" d="M2.2 9h5.7L12 21.4z"/><path fill="#000" opacity=".22" d="M16.1 9h5.7L12 21.4z"/>',
    24
  );
  const WARN = SVG(
    '<mask id="__ID__" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/>' +
      '<rect x="10.85" y="8.4" width="2.3" height="6.4" rx="1.15" fill="#000"/><circle cx="12" cy="17.3" r="1.35" fill="#000"/></mask>' +
      '<path mask="url(#__ID__)" fill="currentColor" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" d="M12 3.4 21.2 19.6H2.8z"/>' +
      '<path fill="#fff" opacity=".18" d="M12 3.4 16.6 11.5H7.4z"/>',
    24
  );
  const FLAME = SVG(
    '<path fill="currentColor" d="M12.6 2.2c.4 2.6 1.9 4.2 3.4 5.8 1.7 1.9 3 3.9 3 6.7A7.2 7.2 0 0 1 11.8 22 7 7 0 0 1 5 14.9c0-2.6 1.2-4.6 2.8-6.2.2 1.6.9 2.7 2.1 3.3-.3-3.9.7-7.2 2.7-9.8z"/>' +
      '<path fill="#fff" opacity=".5" d="M12.1 11.6c1.3 1.4 2.9 2.9 2.9 5a3.1 3.1 0 0 1-6.2 0c0-1.4.6-2.4 1.5-3.3.2.7.6 1.1 1.1 1.3-.2-1.1 0-2.1.7-3z"/>',
    24
  );
  // (the status marks: a tile in their amber, a white drawing on it)
  const TILE = (inner) =>
    SVG(
      '<defs><linearGradient id="__ID__" x2="0" y2="1"><stop offset="0" stop-color="#fcce64"/><stop offset="1" stop-color="#f1970f"/></linearGradient></defs>' +
        '<rect width="62.5" height="62.5" x=".75" y=".75" fill="url(#__ID__)" rx="15"/>' + inner,
      64
    );
  const LINE = (colour, width, d) =>
    '<path fill="none" stroke="' + colour + '" stroke-linecap="round" stroke-linejoin="round" stroke-width="' + width + '" d="' + d + '"/>';
  // Low Data's question mark: whole, or smaller with an arrow under it (Likely Lower, red) or over it (Likely Higher, green)
  const ASK = (y, scale) =>
    '<g transform="translate(32 ' + y + ') scale(' + scale + ') translate(-32 -33.5)">' +
    LINE('#fff', '8.5', 'M21.5 22.5A10.5 10.5 0 1 1 37 31.7c-3 1.7-5 3.6-5 7.3v1.5') + '<circle cx="32" cy="50.5" r="5.2" fill="#fff"/></g>';
  const LOW_DATA = TILE(ASK('33.5', '0.9'));
  const LOWER = TILE(LINE('#e5262b', '6.5', 'M21 45 L32 55 L43 45') + ASK('23.5', '0.64'));
  const HIGHER = TILE(LINE('#3ddc6c', '6.5', 'M21 19 L32 9 L43 19') + ASK('40.5', '0.64'));
  const ESTIMATED = TILE(LINE('#fff', '6.5', 'M13 26c6-6 12-6 19-1.5s13 5.5 19-1m-38 19c6-6 12-6 19-1.5s13 5.5 19-1'));
  const VOLATILE = TILE(LINE('#fff', '5.8', 'M8 33h10l5-9 7 22 6-30 6 23 4-6h10'));
  const MANIPULATED = TILE(
    '<g transform="translate(3.5 -3.5) rotate(13 41 36) scale(1.06) translate(-2.3 -2.1)">' +
      '<path fill="#9c9fad" stroke="#4b4d56" stroke-width="1.6" d="M30.5 22.5Q41 19 51.5 22.5L50.5 37Q49 48.5 41 50.5Q33 48.5 31.5 37Z"/>' +
      '<g fill="none" stroke="#4b4d56" stroke-linecap="round" stroke-width="2"><path d="M34.6 31.5q2.6 2.4 5.2 0M42.2 31.5q2.6 2.4 5.2 0M37 43.5q4-3.4 8 0"/></g></g>' +
      '<g transform="rotate(-12 24 31)"><path fill="#fff" stroke="#4b4d56" stroke-width="1.9" paint-order="stroke" d="M11.5 15Q24 10.5 36.5 15L35.5 32Q34 45.5 24 48Q14 45.5 12.5 32Z"/>' +
      '<g fill="none" stroke="#4b4d56" stroke-linecap="round" stroke-width="2.4"><path d="M15.6 25.5q3-3.4 6 0M26.4 25.5q3-3.4 6 0"/></g>' +
      '<path fill="#4b4d56" d="M16.5 32.5Q24 34 31.5 32.5Q30.5 41 24 41.5Q17.5 41 16.5 32.5Z"/></g>'
  );

  // each tag: its letter in "rttag:v1" (src/background/service-worker.js), its name, its class (colours), its mark; in the order drawn
  const TAGS = [
    { k: 'u', name: 'Ultra Rare', cls: 'ultra', svg: GEM },
    { k: 'r', name: 'Rare', cls: 'rare', svg: GEM, not: 'u' },
    { k: 'p', name: 'Projected', cls: 'proj', svg: WARN },
    { k: 'y', name: 'Hyped', cls: 'hyped', svg: FLAME },
    { k: 'e', name: 'Estimated', cls: 'status', svg: ESTIMATED },
    { k: 'l', name: 'Low Data', cls: 'status', svg: LOW_DATA },
    { k: 'd', name: 'Low Data ↓', cls: 'status', svg: LOWER, label: 'Low Data: Likely Lower' },
    { k: 'i', name: 'Low Data ↑', cls: 'status', svg: HIGHER, label: 'Low Data: Likely Higher' },
    { k: 'v', name: 'Volatile', cls: 'status', svg: VOLATILE },
    { k: 'm', name: 'Manipulated', cls: 'status', svg: MANIPULATED },
  ];
  const LETTERS = /^[a-z]{1,12}$/;

  // Projected from either site: its name says which, and data-rb-proj on it (roli, rt or both)
  const PROJ = TAGS.find((t) => t.k === 'p');
  const PROJ_WHERE = {
    both: Object.assign({}, PROJ, { where: 'both', label: "Projected on Rolimon's and RoUtility" }),
    roli: Object.assign({}, PROJ, { where: 'roli', label: "Projected on Rolimon's" }),
    rt: Object.assign({}, PROJ, { where: 'rt', label: 'Projected on RoUtility' }),
  };
  function tagsOf(it) {
    if (!enabled() || !it || !it.id || !/^\d{1,20}$/.test(it.id)) return [];
    const key = (it.kind === 'b' ? 'b' : '') + it.id;
    const m = RBX.st.tag;
    let s = m && m.map[key];
    if (typeof s !== 'string' || !LETTERS.test(s)) s = '';
    const r = RBX.st.rproj;
    const rt = s.includes('p');
    const roli = !!r && r.map[key] === 1;
    const where = rt && roli ? 'both' : roli ? 'roli' : rt ? 'rt' : null;
    return TAGS.filter((t) => (t.k === 'p' ? where : s.includes(t.k) && !(t.not && s.includes(t.not)))).map((t) => (t.k === 'p' ? PROJ_WHERE[where] : t));
  }

  // the box: .rb-tg (rb-tg-mini on the small pictures), a .rb-tg-tag each (rb-tg-<class>) with its mark. Made again only
  // when its tags change (data-rb-tags). On a card the send page shows ticked (an item chosen: Roblox's tick in the top
  // right corner) only the room left of the tick is ours: the marks on as many lines as they need (rb-tg-ticked, its width
  // measured from the tick each pass)
  let drawn = 0; // (the marks drawn so far: each one's __ID__)
  function draw(host, tags, mini) {
    let box = host.querySelector(':scope > .rb-tg');
    if (!tags.length) {
      if (box) box.remove();
      return;
    }
    const tick = mini ? null : tickOf(host);
    const kind = mini ? ' rb-tg-mini' : tick ? ' rb-tg-ticked' : '';
    const sig = kind + ':' + tags.map((t) => t.k + (t.where ? '/' + t.where : '')).join(''); // (Projected's site)
    if (!box) {
      box = RBX.h('div', 'rb-tg');
      box.setAttribute('role', 'list');
    }
    if (box.parentElement !== host || box !== host.lastElementChild) host.append(box); // (last: over the picture and the serial's pill)
    if (box.getAttribute('data-rb-tags') !== sig) {
      box.setAttribute('data-rb-tags', sig);
      box.className = 'rb-tg' + kind;
      box.replaceChildren(
        ...tags.map((t) => {
          const tag = RBX.h('span', 'rb-tg-tag rb-tg-' + t.cls);
          tag.setAttribute('role', 'listitem');
          tag.setAttribute('aria-label', t.label || t.name);
          tag.setAttribute('data-rb-tag', t.k);
          if (t.where) tag.setAttribute('data-rb-proj', t.where);
          const ic = RBX.h('span', 'rb-tg-ic');
          ic.innerHTML = t.svg.replaceAll('__ID__', 'rb-tg-g' + ++drawn); // (the constants above only)
          tag.append(ic);
          return tag;
        })
      );
    }
    // (left of the tick, TICK_GAP px from it)
    let most = '';
    if (tick) {
      const room = tick.getBoundingClientRect().left - box.getBoundingClientRect().left - TICK_GAP;
      if (room > 0) most = Math.floor(room * 100) / 100 + 'px';
    }
    if (box.style.maxWidth !== most) box.style.maxWidth = most;
  }
  const TICK_GAP = 4;
  // Roblox's tick on a chosen item's card (the send page's inventories), when it's drawn
  function tickOf(host) {
    const t = host.querySelector('.item-card-equipped .icon-check-selection') || host.querySelector('.item-card-equipped');
    return t && t.getClientRects().length && t.getBoundingClientRect().width < host.getBoundingClientRect().width / 2 ? t : null;
  }

  // the picture's box on a card (the trade window's and the send page's inventories): where Roblox puts the serial's pill
  function cardHost(card) {
    return card.querySelector('.item-card-thumb-container-inner') || card.querySelector('.item-card-thumb-container');
  }

  function pass() {
    // (switched off: every box taken away, wherever it is, and the chosen items' pictures as Roblox draws them)
    if (!enabled()) {
      for (const box of document.querySelectorAll('.rb-tg')) box.remove();
      for (const pic of document.querySelectorAll('.rb-tg-host')) pic.classList.remove('rb-tg-host');
      return;
    }
    // the trade window's cards and the send page's inventories' (li.trade-item-card both)
    for (const card of document.querySelectorAll('.trades-list-detail li.trade-item-card, .trade-request-window li.trade-item-card')) {
      const host = cardHost(card);
      if (host) draw(host, tagsOf(RBX.itemOf(card)), false);
    }
    // the send page's chosen items: on their small picture
    for (const row of document.querySelectorAll('.trade-request-window .trade-request-item')) {
      if (row.classList.contains('blank-item') || row.classList.contains('draggable-border')) continue;
      const pic = row.querySelector(':scope > .thumbnail-2d-container');
      if (!pic) continue;
      // (its corner: position relative, src/roblox/trades/item-tags.css; only while something of ours is on it, else Roblox's as it was)
      const tags = tagsOf(RBX.itemOf(row));
      if (!!tags.length !== pic.classList.contains('rb-tg-host')) pic.classList.toggle('rb-tg-host', !!tags.length);
      draw(pic, tags, true);
    }
    // the preview's pictures (src/roblox/trades/trade-preview.js: data-rb-key, "a123" or "b456")
    for (const pic of document.querySelectorAll('.rb-pv-pic[data-rb-key]')) {
      const m = /^([ab])(\d{1,20})$/.exec(pic.getAttribute('data-rb-key'));
      draw(pic, m ? tagsOf({ kind: m[1], id: m[2] }) : [], true);
    }
  }

  // --- a tag's name while the mouse is on it ---
  let tip = null; // the label (made on first use, on <body>)
  let on = null; // the tag it's shown for
  let at = null; // where the mouse is ([x, y])
  function tagAt(target) {
    const card = target instanceof Element && target.closest('li.trade-item-card, .trade-request-item');
    if (!card) return null;
    for (const t of card.querySelectorAll('.rb-tg-tag')) {
      const r = t.getBoundingClientRect(); // (1 px more around each: no gap between two side by side)
      if (at[0] >= r.left - 1 && at[0] <= r.right + 1 && at[1] >= r.top - 1 && at[1] <= r.bottom + 1) return t;
    }
    return null;
  }
  function hideName() {
    on = null;
    if (tip && !tip.hidden) tip.hidden = true;
  }
  function showName(tag) {
    if (!tag) return hideName();
    if (tag === on) return;
    on = tag;
    if (!tip) {
      tip = RBX.h('div', 'rb-tg-tip');
      tip.setAttribute('aria-hidden', 'true'); // (the tag's aria-label says it)
    }
    if (tip.parentElement !== document.body) document.body.append(tip);
    tip.textContent = tag.getAttribute('aria-label');
    tip.hidden = false;
    // over the tag's middle, under it where there's no room above; inside the window
    const r = tag.getBoundingClientRect();
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const vh = document.documentElement.clientHeight;
    const left = Math.max(4, Math.min((r.left + r.right - w) / 2, document.documentElement.clientWidth - w - 4));
    const top = Math.max(4, Math.min(r.top - h - 6 >= 4 ? r.top - h - 6 : r.bottom + 6, vh - h - 4));
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }
  document.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch') return;
      at = [e.clientX, e.clientY];
      showName(tagAt(e.target));
    },
    { capture: true, passive: true }
  );
  document.addEventListener('pointerout', (e) => !e.relatedTarget && hideName(), true); // (out of the window)
  document.addEventListener('pointerdown', hideName, true);
  document.addEventListener('scroll', hideName, true);
  window.addEventListener('blur', hideName);
  // (the cards drawn again, the trade closed or the tags moved under a still mouse: the label goes, never left behind)
  const nameStays = () => on && !(on.isConnected && tagAt(document.elementFromPoint(at[0], at[1])) === on) && hideName();

  RBX.tagsOf = tagsOf; // (given out so it can be checked by itself)
  RBX.onPass(() => {
    pass();
    nameStays();
  });
  RBX.schedule();
})();
});
