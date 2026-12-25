// The switch between Rolimon's values and RoUtility's, in Rolimon's top bar. One choice for every page and tab
// (chrome.storage.local `values:source`). The chosen values are written on <html data-rb-rt-values>, and
// src/rolimons/page-world/page-ads-and-values.js puts them into Rolimon's own tables, so its totals, sorting and
// filters follow.

// In detail:
//
// Rolimon's values or RoUtility's: a switch.
//
// What it changes is only the Value (RAP and USD stay as they are), everywhere the extension can do it:
// src/rolimons/page-world/page-ads-and-values.js puts RoUtility's into Rolimon's own tables (so its totals, sorting and
// Value filters follow), and Ad History's cards (src/rolimons/trade-ads/ad-history.js) use them too.
//
// RoUtility's values come with their USD (src/background/service-worker.js: the same read of their catalog), so without
// that copy there are none, and no switch; nor with a copy over a day old (the data server down or refusing that long:
// src/rolimons/values/usd.js MAX_AGE), Rolimon's values then. While RoUtility's are the ones shown, a copy over FRESH
// old is asked for again (with the USD on, src/rolimons/values/usd.js asks too; the background reads it once for both).
//
// The settings: "RoUtility on Rolimon's" off, Rolimon's values on Rolimon's even when RoUtility's are chosen
// (RB.settings.source('roli'); the choice stays as stored, for Roblox's pages), no switch, and RoUtility's catalog never
// asked for here.

// (the two logos, RB.ICON_ROLIMONS and RB.ICON_ROUTILITY: src/shared/logos.js)

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.values = (function () {
  const PREF = 'values:source';
  const DATA = 'rtval:v1'; // (src/background/service-worker.js)
  const RETRY = 60e3; // ms between two asks for RoUtility's catalog
  const FRESH = 10 * 60e3; // ms before a newer copy is asked for, while RoUtility's values are shown
  const MAX_AGE = 24 * 3600e3; // ms: an older copy isn't used (src/rolimons/values/usd.js)
  const usable = (c) => !!c && !!c.map && Date.now() - c.t < MAX_AGE;
  let source = 'rolimons';
  let data = null; // { t, map: { assetId or "b<bundle id>": value } }
  let read = false;
  let askedAt = 0;
  let json = '';
  let jsonFor = -1;
  let navItem = null; // the top bar's "Values"

  try {
    // (the settings first: whose values are shown hangs on them; src/shared/settings.js, loaded before this)
    // (the copy too: in the public copy it came with the person's yes, src/agree/gate.js)
    Promise.all([RB.settings.ready, RB.firstSwitches() || chrome.storage.local.get(DATA)]).then(
      ([, o]) => {
        read = true;
        source = RB.settings.source('roli');
        if (usable(o[DATA]) && !(data && data.t > o[DATA].t)) data = o[DATA];
        attr(); // (as early as can be: src/rolimons/page-world/page-ads-and-values.js puts them in before Rolimon's draws, nothing drawn twice)
        RB.schedule();
      },
      () => {
        read = true;
      }
    );
    window.addEventListener('resize', () => RB.schedule()); // (the top bar's room: below)
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[DATA] || !usable(changes[DATA].newValue)) return;
      data = changes[DATA].newValue;
      attr();
      RB.schedule();
    });
    // the choice, "RoUtility on Rolimon's" or the top bar's switch changed (here, in another tab, in the pop-up)
    RB.settings.watch(() => {
      if (!read) return;
      source = RB.settings.source('roli');
      attr();
      RB.schedule();
    });
  } catch (e) {
    read = true; // (the extension was reloaded under the page)
  }

  const routility = () => read && source === 'routility' && !!data;

  // <html data-rb-rt-values>: RoUtility's values while they're the ones shown (src/rolimons/page-world/page-ads-and-values.js)
  function attr() {
    const html = document.documentElement;
    if (!html) return;
    const name = RB.SEL.rtValuesAttr;
    if (routility()) {
      if (jsonFor !== data.t) {
        json = JSON.stringify(data.map);
        jsonFor = data.t;
      }
      if (html.getAttribute(name) !== json) html.setAttribute(name, json);
    } else if (html.hasAttribute(name)) {
      html.removeAttribute(name);
    }
  }

  function set(next) {
    source = next;
    try {
      chrome.storage.local.set({ [PREF]: next }).catch(() => {});
    } catch (e) {}
    attr();
    RB.schedule();
  }

  // An item's Value as shown (asset id; own: Rolimon's): RoUtility's while they're the ones shown (null: they don't value it)
  function of(id, own) {
    if (!routility()) return own;
    const v = data.map[String(id)];
    return typeof v === 'number' && v > 0 ? v : null;
  }

  // what the values shown depend on (src/rolimons/trade-ads/ad-history.js draws its cards again when it changes)
  const stamp = () => (routility() ? 'rt' + data.t : 'roli');

  // A click on a logo picks its values; anywhere else on it, the other ones.
  function made() {
    if (navItem) return navItem;
    const half = (src, icon) => RB.el('span', { class: 'rb-values-half', 'data-src': src, html: icon });
    const link = RB.el(
      'a',
      {
        class: 'nav-link navbar_menu_item_inner',
        href: '#',
        role: 'button',
        onclick: (e) => {
          e.preventDefault();
          const h = e.target.closest && e.target.closest('.rb-values-half');
          set(h ? h.getAttribute('data-src') : source === 'routility' ? 'rolimons' : 'routility');
        },
      },
      [
        RB.el('div', { class: 'site_navbar_menu_icon_svg rb-values-seg-box' }, [RB.el('div', { class: 'rb-values-seg' }, [half('rolimons', RB.ICON_ROLIMONS), half('routility', RB.ICON_ROUTILITY)])]),
        RB.el('div', { class: 'navbar_menu_item_title', text: 'Values' }),
      ]
    );
    navItem = RB.el('div', { class: 'nav-item navbar_menu_item_outer rb-values-nav' }, [link]);
    return navItem;
  }

  function paint() {
    const link = navItem.firstElementChild;
    if (link.getAttribute('data-rb-source') !== source) {
      link.setAttribute('data-rb-source', source);
      for (const h of link.querySelectorAll('.rb-values-half')) h.classList.toggle('rb-on', h.getAttribute('data-src') === source);
      link.setAttribute('aria-label', source === 'routility' ? "Values: RoUtility's (click for Rolimon's)" : "Values: Rolimon's (click for RoUtility's)");
    }
  }

  function update() {
    attr();
    const shown = read && RB.settings.on('roli-values-switch');
    const want = !data ? shown || source === 'routility' : source === 'routility' && Date.now() - data.t > FRESH;
    if (read && want && Date.now() - askedAt > RETRY) {
      askedAt = Date.now();
      try {
        chrome.runtime.sendMessage({ type: 'usd' }).catch(() => {}); // (src/background/service-worker.js reads RoUtility's catalog, values and all)
      } catch (e) {}
    }

    // the top bar, on every page (once src/rolimons/blocked-list/blocked-window.js has put "Blocked" in, before the account)
    const row = data && shown ? document.querySelector(RB.SEL.navbarRow) : null;
    const blocked = row && row.querySelector(':scope > .rb-nav-item');
    const bar = row && row.closest(RB.SEL.navbar);
    if (blocked && bar) {
      made();
      paint();
      place(row, bar);
    } else {
      if (navItem && navItem.isConnected) navItem.remove();
      if (corner && corner.isConnected) corner.remove();
    }
  }

  // Where it goes: in the top bar's top-right corner, on its own, so Rolimon's centred row stays exactly as it is. Where
  // the window is too narrow for the corner to be clear of Rolimon's items, last in Rolimon's row, after More, if the
  // row has room for it on its one line (its items then spread a little closer, as with Blocked); if not, it's left off
  // rather than push one of Rolimon's own items onto a second line. Folded away behind Rolimon's menu button (narrow
  // windows), last among its items.
  const CORNER_RIGHT = 16; // px from the bar's right edge
  const CORNER_GAP = 16; // px clear of Rolimon's last item, at least
  let corner = null; // the corner's box (in the bar, over its right end)
  let width = 72; // the item's width (measured once shown)

  function place(row, bar) {
    if (!corner) corner = RB.el('div', { class: 'navbar-nav rb-values-corner' }); // (navbar-nav: Rolimon's item rules, its links' padding, colours and hover)
    if (corner.parentElement !== bar) bar.append(corner);
    const toggler = document.querySelector(RB.SEL.navbarToggler);
    const folded = !row.getClientRects().length || (toggler && toggler.getClientRects().length);
    let where = 'row';
    if (!folded) {
      // Rolimon's row without "Values": its items' right end
      const inRow = navItem.parentElement === row;
      if (inRow) navItem.style.setProperty('display', 'none', 'important');
      let end = -Infinity;
      for (const e of row.children) if (e !== navItem && e.getClientRects().length) end = Math.max(end, e.getBoundingClientRect().right);
      if (inRow) navItem.style.removeProperty('display');
      const b = bar.getBoundingClientRect();
      where = end + CORNER_GAP <= b.right - CORNER_RIGHT - width ? 'corner' : roomFor(row) ? 'row' : 'off';
      if (where === 'corner') {
        const r = row.getBoundingClientRect();
        const top = `${(r.top - b.top).toFixed(2)}px`; // (on the row's line; as tall as its items by itself)
        if (corner.style.top !== top) corner.style.top = top;
      }
    }
    if (where === 'corner') {
      if (navItem.parentElement !== corner) corner.append(navItem);
    } else if (row.lastElementChild !== navItem) row.append(navItem);
    const off = where === 'off';
    if (navItem.classList.contains('rb-values-nav-off') !== off) navItem.classList.toggle('rb-values-nav-off', off);
    if (!off && navItem.getClientRects().length) width = navItem.getBoundingClientRect().width || width;
  }

  // Room on the row's one line for "Values" too: Rolimon's row wraps an item that doesn't fit onto a second line
  function roomFor(row) {
    const outer = (e) => {
      const c = getComputedStyle(e);
      return e.getBoundingClientRect().width + (parseFloat(c.marginLeft) || 0) + (parseFloat(c.marginRight) || 0);
    };
    let used = width;
    for (const e of row.children) if (e !== navItem && e.getClientRects().length) used += outer(e);
    const c = getComputedStyle(row);
    return used <= row.clientWidth - (parseFloat(c.paddingLeft) || 0) - (parseFloat(c.paddingRight) || 0) + 0.5;
  }

  return { update, of, stamp };
})();
});
