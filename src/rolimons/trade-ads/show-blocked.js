// The "Show blocked" button in Rolimon's Offer Filters. While it's on, blocked players' ads show faded, with Unblock.
// Built from Rolimon's own classes, as the other filter buttons here. It lasts until the tab is closed
// (sessionStorage).

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.filter = (function () {
  const KEY = 'rb_show_blocked';
  let show = false;
  try {
    show = sessionStorage.getItem(KEY) === '1';
  } catch (e) {}
  let button = null;
  let chip = null;

  function set(on) {
    show = on;
    try {
      if (on) sessionStorage.setItem(KEY, '1');
      else sessionStorage.removeItem(KEY);
    } catch (e) {}
    RB.schedule();
  }

  function update(hidden, noButton) { // (hidden: blocked players' ads left out of this list)
    // (Offer Filters' row; where there's none, Request Filters', or the last row of filter buttons. Last in it: the Robux
    // and duplicates buttons go right after the value button)
    const offer = document.querySelector(RB.SEL.offerValueButton);
    const tag = document.querySelector(RB.SEL.filterTagButton);
    const rows = document.querySelectorAll(RB.SEL.filterButtonRow);
    const row = offer ? offer.parentElement : tag ? tag.parentElement : rows[rows.length - 1];
    if (!row || !RB.store.account() || noButton || !RB.isOn('roli-show-blocked')) {
      if (button && button.isConnected) button.remove();
      if (chip && chip.isConnected) chip.remove();
      return;
    }
    if (!button) {
      button = RB.el('button', {
        type: 'button',
        class: 'trade_ads_filter_button btn btn-flat-light-blue rb-filter-btn',
        html: '<div>' + RB.ICON_BLOCKED.replace('<svg ', '<svg width="1.75em" height="1.75em" ') + '</div>',
        onclick: () => set(!show),
      });
    }
    if (button.parentElement !== row) row.append(button);
    if (button.classList.contains('rb-on') !== show) button.classList.toggle('rb-on', show);
    RB.tip(button, show ? "Hide blocked players' ads" : "Show blocked players' ads" + (hidden ? ` (${hidden.toLocaleString('en-US')} hidden)` : ''));
    if (button.getAttribute('aria-pressed') !== String(show)) button.setAttribute('aria-pressed', String(show));

    // (Offer Filters' row of filters that are on, as the Robux and duplicates chips; Request Filters' where there's none)
    const offerItem = document.querySelector(RB.SEL.offerShownItem);
    const shownRow = offerItem ? offerItem.parentElement : document.querySelector(RB.SEL.filterShownRow);
    if (show && shownRow) {
      chip =
        chip ||
        RB.el('div', { class: 'filter_display_value_container mr-3 rb-chip rb-blocked-chip', onclick: () => set(false) }, [
          RB.el('div', { class: 'small', text: 'Blocked' }),
          RB.el('div', { class: 'enabled_value_filter_text', text: 'Shown' }),
          RB.el('button', { class: 'btn btn-danger btn-sm filter-remove-button', type: 'button', 'aria-label': "Hide blocked players' ads again", text: '×' }),
        ]);
      if (chip.parentElement !== shownRow) shownRow.append(chip);
    } else if (chip && chip.isConnected) {
      chip.remove();
    }
  }

  // Rolimon's own filter buttons (Offer and Request Filters' Value Filter, the Request Tag Filter) white while that
  // filter is on, as the extension's Robux and Show blocked buttons are. On: one of its chips shows in Rolimon's row of
  // filters that are on. Rolimon's shows and hides them by their class, which the page's watcher doesn't see, so the
  // chips are watched here too.
  const watched = new WeakSet();
  const watcher = new MutationObserver(() => RB.schedule());
  function lights() {
    for (const [buttonSel, chipsSel] of RB.SEL.filterLights) {
      const btn = document.querySelector(buttonSel);
      if (!btn) continue;
      let on = false;
      for (const c of document.querySelectorAll(chipsSel)) {
        if (!watched.has(c)) {
          watched.add(c);
          watcher.observe(c, { attributes: true, attributeFilter: ['class'] });
        }
        if (!c.classList.contains('d-none')) on = true;
      }
      if (btn.classList.contains('rb-on') !== on) btn.classList.toggle('rb-on', on);
    }
  }

  return { showing: () => show && RB.store.account() !== null && RB.isOn('roli-show-blocked'), update, set, lights };
})();
});
