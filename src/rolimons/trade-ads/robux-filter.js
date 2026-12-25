// The Robux filter in Rolimon's Offer Filters: a box with a minimum and a maximum. It only writes the limits on <html
// data-rb-robux="min,max">. src/rolimons/page-world/page-ads-and-values.js leaves out the ads outside them.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
// The button's picture: Rolimon's own Robux sign, the one by "Best Price" on its item pages.
RB.ROBUX_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" class="rb-icon" fill-rule="evenodd" clip-rule="evenodd">' +
  '<path fill="currentColor" d="M19.6656 5.2204c1.3099.7457 2.1183 2.1261 2.1183 3.62v6.3192c0 1.4938-.8084 2.873-2.1183 3.62l-5.5487 3.1601c-1.3098.747-2.9254.747-4.2352 0L4.333 18.7795c-1.3098-.7469-2.117-2.126-2.117-3.62V8.8405c0-1.4939.8072-2.8743 2.117-3.62l5.5487-3.1602c1.3098-.747 2.9254-.747 4.2352 0l5.5487 3.1602ZM10.6241 3.495l-5.4032 3.077c-.8512.485-1.3746 1.3804-1.3746 2.3505v6.1551c0 .969.5234 1.8655 1.3746 2.3506l5.4032 3.077a2.7813 2.7813 0 0 0 2.7505 0l5.4032-3.077c.8512-.485 1.3758-1.3816 1.3758-2.3506v-6.155c0-.9702-.5246-1.8656-1.3758-2.3506l-5.4032-3.077a2.7813 2.7813 0 0 0-2.7505 0Zm2.5047 1.7195 4.2633 2.4278c.6996.3981 1.13 1.1342 1.13 1.9318v4.8556c0 .7963-.4304 1.5324-1.13 1.9306l-4.2633 2.429a2.285 2.285 0 0 1-2.2589 0l-4.2633-2.429c-.6984-.3982-1.1289-1.1343-1.1289-1.9306V9.574c0-.7976.4305-1.5337 1.1289-1.9318l4.2633-2.4278a2.285 2.285 0 0 1 2.2589 0ZM9.554 14.415h4.892V9.5885H9.554v4.8266Z"/></svg>';

RB.robux = (function () {
  const MOST = 100000000; // (Rolimon's value boxes' own limit)
  const KEYS = { min: 'rb_robux_min', max: 'rb_robux_max' };
  const WORDS = { min: ['Minimum Robux', 'Min Robux'], max: ['Maximum Robux', 'Max Robux'] };
  const limits = { min: stored('min'), max: stored('max') };
  let button = null;
  let modal = null;
  let backdrop = null;
  const inputs = {};
  const chips = {};

  function stored(which) {
    try {
      const v = sessionStorage.getItem(KEYS[which]);
      return v !== null && /^\d+$/.test(v) && Number(v) <= MOST ? Number(v) : null;
    } catch (e) {
      return null;
    }
  }

  function set(which, value) {
    if (limits[which] === value) return;
    limits[which] = value;
    try {
      if (value === null) sessionStorage.removeItem(KEYS[which]);
      else sessionStorage.setItem(KEYS[which], String(value));
    } catch (e) {}
    RB.schedule();
  }

  // A box's number by Rolimon's rules for its value boxes: empty or not a number is no limit; below 0 empties the box;
  // over 100,000,000 becomes 100,000,000
  function read(input) {
    const text = input.value.trim();
    const n = parseInt(text, 10);
    if (text === '' || isNaN(n)) return null;
    if (n < 0) {
      input.value = '';
      return null;
    }
    if (n > MOST) {
      input.value = String(MOST);
      return MOST;
    }
    return n;
  }

  const setAttr = RB.setAttr;

  // --- the box ---

  function field(which) {
    const id = 'rb_filter_offer_robux_' + which;
    const input = RB.el('input', { class: 'form-control border-0 rb-robux-input', id, type: 'number', min: '0', max: String(MOST), inputmode: 'numeric' });
    const take = () => set(which, read(input));
    input.addEventListener('keyup', take);
    input.addEventListener('change', take);
    input.addEventListener('input', take);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') close();
    });
    inputs[which] = input;
    const clear = RB.el(
      'button',
      {
        class: 'close text-light',
        type: 'button',
        'aria-label': 'Clear',
        style: 'margin-top: 22px; margin-left: 8px;',
        onclick: () => {
          input.value = '';
          set(which, null);
        },
      },
      [RB.el('span', { class: 'text-light', 'aria-hidden': 'true', text: '×' })]
    );
    return RB.el('div', { class: which === 'max' ? 'mt-2 d-flex' : 'd-flex' }, [
      RB.el('div', {}, [RB.el('label', { class: 'mb-1 small', for: id, text: WORDS[which][0] }), input]),
      clear,
    ]);
  }

  function build() {
    const title = 'rb_offer_robux_filter_title';
    modal = RB.el(
      'div',
      { class: 'modal rb-robux-modal', id: 'rb_offer_robux_filter_modal', tabindex: '-1', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': title },
      [
        RB.el('div', { class: 'modal-dialog', role: 'document' }, [
          RB.el('div', { class: 'modal-content' }, [
            RB.el('div', { class: 'modal-header modal_header_blue_gradient' }, [
              RB.el('h5', { class: 'modal-title', id: title, text: 'Offer Robux Filter' }),
              RB.el('button', { class: 'close', type: 'button', 'aria-label': 'Close', onclick: close }, [
                RB.el('span', { class: 'text-white', 'aria-hidden': 'true', text: '×' }),
              ]),
            ]),
            RB.el('div', { class: 'modal-body' }, [field('min'), field('max')]),
          ]),
        ]),
      ]
    );
    // (a click beside the box closes it, as on Rolimon's)
    modal.addEventListener('mousedown', (e) => {
      if (e.target === modal) close();
    });
  }

  function onKey(e) {
    if (e.key === 'Escape') close();
  }

  function isOpen() {
    return !!modal && modal.classList.contains('rb-open');
  }

  function open() {
    if (!modal) build();
    if (!modal.isConnected) document.body.append(modal);
    for (const which of ['min', 'max']) inputs[which].value = limits[which] === null ? '' : String(limits[which]);
    modal.classList.add('show', 'rb-open');
    backdrop = backdrop || RB.el('div', { class: 'modal-backdrop show rb-robux-backdrop' });
    document.body.append(backdrop);
    document.body.classList.add('modal-open');
    document.addEventListener('keydown', onKey, true);
    inputs.min.focus();
  }

  function close() {
    if (!isOpen()) return;
    modal.classList.remove('show', 'rb-open');
    if (backdrop) backdrop.remove();
    // (Rolimon's own boxes may be open too: keep the page's scroll lock while one is)
    if (!document.querySelector('.modal.show:not(.rb-robux-modal)')) document.body.classList.remove('modal-open');
    document.removeEventListener('keydown', onKey, true);
    if (button && button.isConnected) button.focus();
  }

  // --- the button and the chips, on every pass ---

  function chip(which) {
    if (!chips[which]) {
      chips[which] = RB.el(
        'div',
        {
          class: 'filter_display_value_container mr-3 rb-chip rb-robux-chip',
          onclick: () => {
            if (inputs[which]) inputs[which].value = '';
            set(which, null);
          },
        },
        [
          RB.el('div', { class: 'small', text: WORDS[which][1] }),
          RB.el('div', { class: 'enabled_value_filter_text' }),
          RB.el('button', { class: 'btn btn-danger btn-sm filter-remove-button', type: 'button', 'aria-label': 'Remove', text: '×' }),
        ]
      );
    }
    return chips[which];
  }

  function update() {
    const html = document.documentElement;
    const adsPage = RB.SEL.adsPage.test(location.pathname);
    const on = limits.min !== null || limits.max !== null;
    const enabled = RB.isOn('roli-robux-filter');
    if (adsPage && on && enabled) setAttr(html, RB.SEL.robuxAttr, (limits.min ?? '') + ',' + (limits.max ?? ''));
    else if (html.hasAttribute(RB.SEL.robuxAttr)) html.removeAttribute(RB.SEL.robuxAttr);
    const valueButton = document.querySelector(RB.SEL.offerValueButton);
    if (!adsPage || !enabled || !valueButton || !html.hasAttribute(RB.SEL.worldAttr)) {
      if (button && button.isConnected) button.remove();
      for (const c of Object.values(chips)) if (c.isConnected) c.remove();
      close();
      return;
    }
    if (!button) {
      const icon = RB.ROBUX_ICON;
      button = RB.el('button', {
        type: 'button',
        class: 'trade_ads_filter_button btn btn-flat-light-blue rb-filter-btn rb-robux-btn',
        html: '<div>' + icon.replace('<svg ', '<svg width="1.75em" height="1.75em" ') + '</div>',
        onclick: open,
      });
    }
    if (button.previousElementSibling !== valueButton) valueButton.after(button);
    if (button.classList.contains('rb-on') !== on) button.classList.toggle('rb-on', on);
    const n = (v) => v.toLocaleString('en-US');
    const range =
      limits.min !== null && limits.max !== null
        ? `${n(limits.min)} to ${n(limits.max)}`
        : limits.min !== null
          ? `at least ${n(limits.min)}`
          : limits.max !== null
            ? `up to ${n(limits.max)}`
            : '';
    RB.tip(button, on ? `Robux Filter: ${range}` : 'Robux Filter'); // (as Rolimon's "Value Filter")
    setAttr(button, 'aria-haspopup', 'dialog');

    const shownItem = document.querySelector(RB.SEL.offerShownItem);
    const shownRow = shownItem ? shownItem.parentElement : null;
    for (const which of ['min', 'max']) {
      if (limits[which] !== null && shownRow) {
        const c = chip(which);
        const value = c.children[1];
        const words = n(limits[which]);
        if (value.textContent !== words) value.textContent = words;
        if (c.parentElement !== shownRow) {
          // (after Rolimon's own chips: Min before Max, both before the duplicates and Show blocked chips)
          const other = chips[which === 'min' ? 'max' : 'min'];
          const dupes = shownRow.querySelector('.rb-chip:not(.rb-robux-chip)');
          if (other && other.parentElement === shownRow) {
            if (which === 'min') other.before(c);
            else other.after(c);
          } else if (dupes) dupes.before(c);
          else shownRow.append(c);
        }
      } else if (chips[which] && chips[which].isConnected) {
        chips[which].remove();
      }
    }
  }

  return { update, set, open };
})();
});
