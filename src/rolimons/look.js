// Small shared pieces for Rolimon's pages: RB.el (makes elements), RB.toast (the message at the bottom right), RB.tip
// (tooltips, drawn by Rolimon's own), RB.formatDate, RB.commas and RB.isOn (a setting, once they're read).

// In detail:
//
// The message at the bottom right is built from the classes of Rolimon's own "Trade ad removed!" one, so it looks the
// same.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.el = function (tag, props, children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v; // (only for the extension's own icons, never for names from the page)
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of children || []) if (c) e.append(c);
  return e;
};

// An attribute set only when it isn't that already (a pass changes only what isn't right, so its own changes don't
// start another: start.js)
RB.setAttr = function (el, name, value) {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
};

// A number as Rolimon's writes it: 7,312
RB.commas = (n) => Number(n).toLocaleString('en-US');

// Rolimon's own page arrows (its trade ads' page buttons): the Blocked list's (src/rolimons/blocked-list/blocked-window.js) and Ad History's
// (src/rolimons/trade-ads/ad-history.js)
RB.ARROW_LEFT =
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 2 25 25" aria-hidden="true"><path fill="currentColor" d="m4.431 12.822 13 9A1 1 0 0 0 19 21V3a1 1 0 0 0-1.569-.823l-13 9a1.003 1.003 0 0 0 0 1.645z"/></svg>';
RB.ARROW_RIGHT =
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 2 25 25" aria-hidden="true"><path fill="currentColor" d="M5.536 21.886a1.004 1.004 0 0 0 1.033-.064l13-9a1 1 0 0 0 0-1.644l-13-9A1 1 0 0 0 5 3v18a1 1 0 0 0 .536.886z"/></svg>';

// A tooltip drawn by Rolimon's own tooltips (Bootstrap's, as on its "Value Filter" button: black, above, with an arrow):
// the words go in data-rb-tip and src/rolimons/page-world/page-ads-and-values.js, which can reach Rolimon's scripts,
// switches Rolimon's tooltip on for the element (<html data-rb-tips> says it can). Where it can't, the browser's own
// (title).
RB.tip = function (el, text) {
  if (el.getAttribute('data-rb-tip') !== text) el.setAttribute('data-rb-tip', text);
  if (document.documentElement.hasAttribute(RB.SEL.tipsAttr)) {
    if (el.hasAttribute('title')) el.removeAttribute('title');
  } else if (el.getAttribute('title') !== text) {
    el.setAttribute('title', text);
  }
};

// A person with a "no" sign: the top-bar item, the filter button and the list's placeholder picture. (The viewBox
// starts at y 1 so the drawing, y 4 to 22.3, sits in the middle of its box.)
RB.ICON_BLOCKED =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 1 24 24" aria-hidden="true" class="rb-icon">' +
  '<path fill="currentColor" d="M9 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8m0 10c1.2 0 2.33.13 3.35.37A6.5 6.5 0 0 0 11.1 20H1v-2c0-2.21 3.58-4 8-4z"/>' +
  '<circle cx="17.5" cy="17" r="4.3" fill="none" stroke="currentColor" stroke-width="1.9"/>' +
  '<path d="M14.5 20l6-6" stroke="currentColor" stroke-width="1.9"/></svg>';

// A person with a tick, for the list's Unblock buttons (on Rolimon's 20x20 grid, like its "Trade Ads" button's pin).
RB.ICON_UNBLOCK =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" aria-hidden="true">' +
  '<path fill="currentColor" d="M8 2.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM1.5 17.5v-1.8c0-2.6 2.9-4.7 6.5-4.7 1.3 0 2.5.3 3.5.7a5.5 5.5 0 0 0-1.3 5.8z"/>' +
  '<path d="M12.6 14.9l2 2 3.9-4.1" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';

RB.formatDate = function (unixSeconds) {
  if (!unixSeconds) return '';
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

// The message at the bottom right, with an optional action ("Undo"). One at a time; it goes after a few seconds.
RB.toast = (function () {
  let box = null;
  let timer = 0;
  return function (title, text, action, ms) {
    if (box) box.remove();
    clearTimeout(timer);
    const close = () => {
      if (!box) return;
      const b = box;
      box = null;
      b.classList.remove('show');
      setTimeout(() => b.remove(), 200);
    };
    box = RB.el('div', { class: 'toast fade text-white bg-primary shadow_md_35 rb-toast', role: 'status', 'aria-live': 'polite' }, [
      RB.el('div', { class: 'toast-header text-dark rb-toast-head' }, [
        RB.el('div', { class: 'mr-auto' }, [RB.el('span', { class: 'rb-toast-title', text: title })]),
        RB.el('button', { class: 'ml-2 close rb-toast-close', type: 'button', 'aria-label': 'Close', text: '×', onclick: close }),
      ]),
      RB.el('div', { class: 'toast-body rb-toast-body' }, [
        RB.el('span', { text: text }),
        action &&
          RB.el('button', {
            class: 'btn btn-flat-light-blue-sm shadow-none rb-pill',
            type: 'button',
            text: action.label,
            onclick: (ev) => {
              if (!ev.isTrusted) return; // (Undo blocks or unblocks: a person's own click only, src/rolimons/trade-ads/ad-buttons.js onClick)
              close();
              action.run();
            },
          }),
      ]),
    ]);
    (document.body || document.documentElement).append(box);
    void box.offsetWidth; // (drawn once without "show", so it fades in like Rolimon's)
    box.classList.add('show');
    timer = setTimeout(close, ms || (action ? 6000 : 3500));
  };
})();

RB.settingsRead = false;
RB.settings.ready.then(() => (RB.settingsRead = true));
RB.isOn = (key) => RB.settingsRead && RB.settings.on(key);

// What to say when saving fails: Chrome's own reason, or the reload hint when the extension was updated under the page.
RB.saveError = function (err) {
  const msg = String((err && err.message) || err || 'unknown error');
  if (/context invalidated/i.test(msg)) return 'The extension was updated or reloaded. Reload this page to keep using it.';
  if (/full|yourself|logged in/.test(msg)) return msg; // (the extension's own messages, as they are)
  return 'Chrome could not save the list: ' + msg;
};
});
