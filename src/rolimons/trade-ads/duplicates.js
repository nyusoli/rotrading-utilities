// The button in Rolimon's Offer Filters that leaves out trade ads posted twice; on from the start.
// It only says on or off, on <html data-rb-dupes>. What counts as a copy, and taking them out, is in
// src/rolimons/page-world/page-ads-and-values.js.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.dupes = (function () {
  // The button's picture: two cards, the Blocked icon's "no" sign cut into them.
  const DUPES_ICON =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 1 24 24" aria-hidden="true">' +
    '<mask id="rb-dupes-cut"><rect x="0" y="0" width="24" height="26" fill="#fff"/><circle cx="17.5" cy="17" r="6.3" fill="#000"/></mask>' +
    '<g mask="url(#rb-dupes-cut)"><rect x="7.6" y="2.6" width="11" height="12.6" rx="2" fill="none" stroke="currentColor" stroke-width="1.9"/>' +
    '<rect x="2.4" y="6.6" width="11" height="13.4" rx="2" fill="currentColor"/></g>' +
    '<circle cx="17.5" cy="17" r="4.3" fill="none" stroke="currentColor" stroke-width="1.9"/>' +
    '<path d="M14.5 20l6-6" stroke="currentColor" stroke-width="1.9"/></svg>';

  const KEY = 'rb_no_dupes';
  let on = true; // (on by default: only a "0" kept from a click in this tab turns it off)
  try {
    on = sessionStorage.getItem(KEY) !== '0';
  } catch (e) {}
  let button = null;
  let chip = null;

  function set(value) {
    on = value;
    try {
      sessionStorage.setItem(KEY, on ? '1' : '0');
    } catch (e) {}
    RB.schedule();
  }

  const setAttr = RB.setAttr;

  function update() {
    const html = document.documentElement;
    const adsPage = RB.SEL.adsPage.test(location.pathname);
    const enabled = RB.isOn('roli-dupes-filter');
    if (adsPage && on && enabled) setAttr(html, RB.SEL.dupesAttr, '1');
    else if (html.hasAttribute(RB.SEL.dupesAttr)) html.removeAttribute(RB.SEL.dupesAttr);
    const valueButton = document.querySelector(RB.SEL.offerValueButton);
    if (!adsPage || !enabled || !valueButton || !html.hasAttribute(RB.SEL.worldAttr)) {
      if (button && button.isConnected) button.remove();
      if (chip && chip.isConnected) chip.remove();
      return;
    }
    const copies = Number(html.getAttribute(RB.SEL.dupesCountAttr)) || 0;
    if (!button) {
      button = RB.el('button', {
        type: 'button',
        class: 'trade_ads_filter_button btn btn-flat-light-blue rb-filter-btn rb-dupes-btn',
        html: '<div>' + DUPES_ICON.replace('<svg ', '<svg width="1.75em" height="1.75em" ') + '</div>',
        onclick: () => set(!on),
      });
    }
    // (after the Robux filter's button when it's there: value, Robux, duplicates; src/rolimons/trade-ads/robux-filter.js puts its own after the
    // value button, and runs first)
    const robuxButton = document.querySelector('.rb-robux-btn');
    const anchor = robuxButton && robuxButton.previousElementSibling === valueButton ? robuxButton : valueButton;
    if (button.previousElementSibling !== anchor) anchor.after(button);
    if (button.classList.contains('rb-on') !== on) button.classList.toggle('rb-on', on);
    const many = copies.toLocaleString('en-US');
    RB.tip(button, on ? `Show duplicated ads${copies ? ` (${many} excluded)` : ''}` : 'Exclude duplicated ads' + (copies ? ` (${many} here)` : ''));
    setAttr(button, 'aria-pressed', String(on));

    const shownItem = document.querySelector(RB.SEL.offerShownItem);
    const shownRow = shownItem ? shownItem.parentElement : null;
    if (on && shownRow) {
      if (!chip) {
        chip = RB.el('div', { class: 'filter_display_value_container mr-3 rb-chip', onclick: () => set(false) }, [
          RB.el('div', { class: 'small', text: 'Duplicates' }),
          RB.el('div', { class: 'enabled_value_filter_text' }),
          RB.el('button', { class: 'btn btn-danger btn-sm filter-remove-button', type: 'button', 'aria-label': 'Show duplicated ads again', text: '×' }),
        ]);
      }
      const words = copies ? `${many} excluded` : 'Excluded';
      const value = chip.children[1];
      if (value.textContent !== words) value.textContent = words;
      if (chip.parentElement !== shownRow) {
        const blocked = shownRow.querySelector(':scope > .rb-blocked-chip'); // (before Show blocked's, as the buttons are)
        if (blocked) blocked.before(chip);
        else shownRow.append(chip);
      }
    } else if (chip && chip.isConnected) {
      chip.remove();
    }
  }

  return { update };
})();
});
