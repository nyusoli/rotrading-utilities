// An item's or a dynamic head's page on Rolimon's: its boxes in a clearer order, with a USD box.
// It starts as the page starts loading and moves each part the moment it's there, so the old order never shows.
// src/rolimons/items/item-page.css keeps a part hidden until then, and shows Rolimon's own layout if this script fails.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.itemPage = (function () {
  const m = /^\/(item|bundle)\/(\d{1,20})(?:\/|$)/.exec(location.pathname);
  if (!m) return { update() {} };
  const usdKey = m[1] === 'bundle' ? 'b' + m[2] : m[2]; // (the item's key in the USD copy: src/rolimons/values/usd.js get)
  const DONE = 'data-rb-done'; // (on each part once it's in its new order: src/rolimons/items/item-page.css shows it then)
  const LEFT = ['Trend', 'Demand', 'RAP After Sale', 'Avg Daily Sales'];
  const RIGHT = ['Total Copies', 'Available Copies', 'Premium Copies', 'Hoarded'];
  const KEPT = ['Trend', 'RAP After Sale', 'Avg Daily Sales', 'Available Copies', 'Premium Copies', 'Hoarded']; // (Rolimon's rows used)
  // Total Copies' icon: Rolimon's pie of Available Copies (a ring, three quarters filled) and Premium Copies (one
  // quarter), full
  const FULL_PIE = 'M12 2c5.5 0 10 4.5 10 10s-4.5 10-10 10S2 17.5 2 12 6.5 2 12 2zm0 2c-4.4 0-8 3.6-8 8s3.6 8 8 8 8-3.6 8-8-3.6-8-8-8zm0 1a7 7 0 1 1 0 14 7 7 0 1 1 0-14z';
  const NBSP = '\u00a0';
  document.documentElement.setAttribute('data-rb-item-page', ''); // (src/rolimons/items/item-page.css: only on these pages)

  let demand = null; // { text, tip, svg } from Rolimon's Demand box, once read
  let copies = null; // { text, tip } from Rolimon's Total Copies, once read
  let made = null; // { Demand, 'Total Copies' }: the Overview's two new rows, once the Overview is in its new order
  let type = null; // { text, tip } of the Overview's Type, for More Info

  // Whether the page has been read past el, so all of it is there: something comes after it (or the page is read).
  // Not what comes after the page's own big parts, at the end of <body>: other scripts put things there while the page
  // is still being read (the cookie banner's does, at any moment), so that says nothing about how far it's been read.
  function whole(el) {
    if (document.readyState !== 'loading') return true;
    for (let n = el; n && n.parentNode && n.parentNode !== document.body; n = n.parentNode) if (n.nextSibling) return true;
    return false;
  }
  const words = (el) => (el ? el.textContent.trim() : '');
  const tipOf = (el) => (el && (el.getAttribute('title') || el.getAttribute('data-original-title'))) || '';
  const grid = () => document.querySelector('.value-stats-grid');
  const boxNamed = (g, name) => [...g.children].find((b) => words(b.querySelector('.value-stat-header')) === name);

  // --- what the Overview needs from further down the page: Demand (its box) and Total Copies ---
  function read() {
    const g = grid();
    if (!demand && g) {
      const box = boxNamed(g, 'Demand');
      if (box && whole(box)) {
        const svg = box.querySelector('.value_svg svg');
        demand = { text: words(box.querySelector('.value-stat-data')) || '-', tip: tipOf(box), svg: svg && svg.cloneNode(true) };
      } else if (!box && whole(g)) demand = { text: '-', tip: '', svg: null };
    }
    if (!copies) {
      const box = [...document.querySelectorAll('.ownership-stat-box')].find((b) => words(b.querySelector('.value-stat-header')) === 'Total Copies');
      if (box && whole(box)) copies = { text: words(box.querySelector('.value-stat-data')) || '-', tip: tipOf(box) };
      else if (!box && document.readyState !== 'loading') {
        // (not there: Rolimon's own number of it, in the page's item_details_data, a bundle's in bundle_details_data)
        let n = null;
        for (const s of document.scripts) {
          const found = /(?:item|bundle)_details_data\s*=\s*\{[^\n]*?"copies":(\d+)/.exec(s.textContent);
          if (found) n = Number(found[1]);
        }
        copies = { text: n == null ? '-' : n.toLocaleString('en-US'), tip: '' };
      }
    }
  }

  function overview() {
    const pane = document.getElementById('stats-pane-overview');
    if (!pane) return;
    if (!layout) {
      if (!pane.hasAttribute(DONE)) pane.setAttribute(DONE, ''); // (Rolimon's own: made stays null, Demand stays a box)
      return;
    }
    if (!made) {
      if (pane.hasAttribute(DONE) || !whole(pane)) return;
      const box = pane.querySelector(':scope > .d-flex');
      const columns = box ? [...box.children] : [];
      const rows = new Map();
      for (const col of columns) for (const row of col.children) rows.set(words(row.querySelector('h6')), row);
      const shape = columns.length === 2 && columns.every((c) => c.children.length === 4 && [...c.children].every((r) => r.children.length === 2));
      if (!shape || KEPT.some((n) => !rows.has(n))) {
        pane.setAttribute(DONE, '');
        return;
      }
      // each place's spacing (Rolimon's first row is spaced a little differently from the others): kept by the place
      const places = columns.map((c) => [...c.children].map((r) => [r.children[0].className, r.children[1].className]));
      const rowType = rows.get('Type');
      if (rowType) type = { text: words(rowType.querySelector('h5')), tip: tipOf(rowType.children[0]) };
      made = { Demand: newRow(rows.get('Avg Daily Sales'), 'Demand'), 'Total Copies': newRow(rows.get('Available Copies'), 'Total Copies') };
      const pie = made['Total Copies'].querySelector('svg');
      if (pie) pie.querySelectorAll('path').forEach((p, i) => (i ? p.remove() : p.setAttribute('d', FULL_PIE)));
      const stand = made.Demand.querySelector('svg'); // (Avg Daily Sales' icon, unseen, keeps the place of Demand's)
      if (stand) stand.style.visibility = 'hidden';
      [LEFT, RIGHT].forEach((names, c) => {
        columns[c].replaceChildren(
          ...names.map((name, i) => {
            const row = made[name] || rows.get(name);
            row.children[0].className = places[c][i][0];
            row.children[1].className = places[c][i][1];
            return row;
          }),
        );
      });
      level(pane);
      pane.setAttribute(DONE, '');
    }
    if (demand && !made.Demand.hasAttribute('data-rb-filled')) {
      fill(made.Demand, demand.text, demand.tip);
      if (demand.svg) {
        const svg = demand.svg.cloneNode(true);
        const like = made['Total Copies'].querySelector('svg'); // (the size of the Overview's icons: 2em)
        svg.setAttribute('width', (like && like.getAttribute('width')) || '2em');
        svg.setAttribute('height', (like && like.getAttribute('height')) || '2em');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        made.Demand.children[0].replaceChildren(svg);
        level(pane);
      }
    }
    if (copies && !made['Total Copies'].hasAttribute('data-rb-filled')) fill(made['Total Copies'], copies.text, copies.tip);
  }

  // Every icon of the Overview set the same way on its line: Rolimon's own are set two ways (most 0.125em lower), which
  // under 768 px wide makes some rows 2 to 5 px taller than the one beside them; all like most of Rolimon's, the two
  // columns' rows are level at every width (above 768 px nothing changes: the words set the rows' height there)
  function level(pane) {
    for (const svg of pane.querySelectorAll(':scope > .d-flex svg')) {
      if (svg.style.verticalAlign !== '-0.125em') svg.style.verticalAlign = '-0.125em';
    }
  }

  // a row like `like` (one of Rolimon's), with its label; its icon, tooltip and number come later (fill)
  function newRow(like, label) {
    const row = RB.usd.strip(like.cloneNode(true), ['id', 'title', 'data-original-title', 'aria-describedby']);
    row.querySelector('h6').textContent = label;
    const value = row.querySelector('h5');
    value.removeAttribute('data-toggle'); // (Hoarded's number has a tooltip of its own)
    value.textContent = NBSP;
    return row;
  }

  function fill(row, text, tip) {
    row.querySelector('h5').textContent = text;
    const icon = row.children[0]; // (Rolimon's tooltips are on the Overview's icons)
    if (tip) {
      icon.setAttribute('title', tip);
      icon.setAttribute('data-toggle', 'tooltip');
    } else icon.removeAttribute('data-toggle');
    row.setAttribute('data-rb-filled', '');
  }

  // --- More Info: the item's Type, in Rolimon's empty row under Date Discovered (it shows a Bundle ID there for items
  // moved to a bundle, and a bundle's page its Former Asset ID: then Type goes after it, above "More details") ---
  function moreInfo() {
    const pane = document.getElementById('stats-pane-more-info');
    if (!pane || pane.hasAttribute(DONE)) return;
    if (!layout) return void pane.setAttribute(DONE, ''); // (Rolimon's own: Type stays in the Overview)
    const over = document.getElementById('stats-pane-overview');
    if (!whole(pane) || (over && !over.hasAttribute(DONE))) return; // (Type comes from the Overview, read before it)
    const box = pane.querySelector(':scope > .d-flex');
    const right = box && box.lastElementChild;
    if (type && right && right.children.length) {
      let row = right.querySelector(':scope > .d-flex.invisible');
      if (row) {
        row.classList.remove('invisible');
        row.removeAttribute('aria-hidden');
      } else {
        const last = right.lastElementChild; // ("More details")
        const like = last.previousElementSibling || last;
        row = RB.usd.strip(like.cloneNode(true), ['id', 'aria-describedby']);
        last.before(row);
      }
      const label = row.querySelector('h6');
      const value = row.querySelector('h5');
      if (label && value) {
        label.textContent = 'Type';
        for (const a of ['title', 'data-original-title', 'data-toggle']) label.removeAttribute(a);
        if (type.tip) {
          label.setAttribute('title', type.tip); // (More Info's tooltips are on its labels)
          label.setAttribute('data-toggle', 'tooltip');
        }
        value.textContent = type.text;
      }
    }
    pane.setAttribute(DONE, '');
  }

  // --- the row of boxes: USD after Value (there from the start, its amount when Chrome's storage has given it), and
  // no Demand box ---
  function boxes() {
    const g = grid();
    if (!g) return;
    let usd = g.querySelector(':scope > .rb-usd-stat');
    if (!usd) {
      const value = boxNamed(g, 'Value');
      if (value && whole(value)) {
        usd = RB.usd.strip(value.cloneNode(true), RB.usd.COPIED);
        usd.classList.add('rb-usd-stat');
        const icon = usd.querySelector('.value_svg');
        if (icon) icon.innerHTML = RB.usd.DOLLAR_ICON.replace(' width="2em" height="2em"', '');
        usd.querySelector('.value-stat-header').textContent = 'USD'; // (its number white, as the others')
        RB.tip(usd, "RoUtility's value of this item in US dollars");
        value.after(usd);
      }
    }
    if (usd) {
      const v = RB.usd.get(usdKey); // (undefined until Chrome's storage has the copy: a space keeps the line meanwhile)
      const text = v === undefined && !RB.usd.loaded() ? NBSP : RB.usd.fmt(v);
      const data = usd.querySelector('.value-stat-data');
      if (data && data.textContent !== text) data.textContent = text;
    }
    if (g.hasAttribute(DONE) || !whole(g) || !demand) return;
    const box = boxNamed(g, 'Demand');
    if (box && made) box.remove(); // (in the Overview now)
    else if (box) g.classList.add('rb-usd-grid'); // (the Overview not as known, so Demand stays here: five boxes in a row, src/rolimons/rolimons.css)
    g.setAttribute(DONE, '');
  }

  let observer = null;
  let usdKnown = false; // (the USD switch read: src/rolimons/values/usd.js)
  let plain = false; // (the USD off: Rolimon's own page)
  let layout = true; // (the settings' "Item pages rearranged", as the page was first drawn)
  function update() {
    if (!usdKnown || plain) return;
    try {
      read();
      overview();
      moreInfo();
      boxes();
    } catch (e) {
      console.error('[RoTrading Utilities]', e);
      for (const el of [document.getElementById('stats-pane-overview'), document.getElementById('stats-pane-more-info'), grid()]) {
        if (el) el.setAttribute(DONE, ''); // (Rolimon's own layout, or as far as it got, rather than nothing)
      }
    }
    const all = ['stats-pane-overview', 'stats-pane-more-info'].map((i) => document.getElementById(i)).concat(grid());
    const filled = !made || Object.values(made).every((row) => row.hasAttribute('data-rb-filled'));
    if (observer && document.readyState !== 'loading' && filled && all.every((el) => !el || el.hasAttribute(DONE))) {
      observer.disconnect(); // (all done: the USD amount is kept up to date by src/rolimons/start.js's passes)
      observer = null;
    }
  }

  observer = new MutationObserver(update);
  observer.observe(document, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', update);
  RB.usd.ready.then(() => {
    usdKnown = true; // (and the settings: RB.usd.ready comes after them)
    layout = RB.settings.on('roli-item-layout');
    if (RB.usd.shown()) {
      RB.settings.reloadOn(['roli-item-layout']); // (with the USD off it changes nothing here: not loaded again for it)
      return update();
    }
    plain = true;
    document.documentElement.removeAttribute('data-rb-item-page'); // (src/rolimons/items/item-page.css: nothing kept hidden)
    if (observer) observer.disconnect();
    observer = null;
  });
  return { update };
})();
});
