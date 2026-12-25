// Draws the settings' rows from the list in src/shared/settings.js, and stores each one the moment it's switched. A
// row that needs a switch that's off is faded. RB.settingsUI.draw(root) draws them all and returns a function that
// draws their state again.

// In detail:
//
// The settings' rows, drawn from src/shared/settings.js's list for the pop-up (src/popup/popup.html,
// src/popup/popup.js): a section a site (data-site, its name in an h2), a section a group (data-group, its name in an h3
// over its card when it has one), each row stored the moment it's switched; a row whose needs are off is faded and can't
// be switched (its tooltip names them). A row that needs a switch of its own group is that switch's sub-option: .sub,
// with data-parent its key; the switch's own row (.parent) stands over the card as its title, its sub-options in the
// card. They follow a change made elsewhere (Rolimon's top bar's values switch).
//
// RB.settingsUI.draw(root): a typed rate is saved as it's typed too (a pop-up closed by a click elsewhere never sends
// the box's change), each key at once (src/shared/settings.js writes them one after another, in order). Returns show,
// which draws every row's state again.
var RB = globalThis.RB || (globalThis.RB = {});

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.settingsUI = (() => {
  const S = RB.settings;
  const VALUE_ICONS = { rolimons: ["Rolimon's", RB.ICON_ROLIMONS], routility: ['RoUtility', RB.ICON_ROUTILITY] };
  const NAMES = new Map(S.LIST.map((s) => [s.key, s.words]));
  // (a group's first switch turns the rest of the group off with it: theirs are set in a little)
  const MASTER_TIP = {
    'roli-routility': "Off: no USD, USD lines or RoUtility values on Rolimon's. RoUtility USD values (Rolimon's and Roblox) turns the USD off on both sites.",
    'rbx-routility': "Off: no USD, item tags, RoUtility values or RoUtility links on Roblox's pages. RoUtility USD values (Rolimon's and Roblox) turns the USD off on both sites.",
  };
  function make(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function draw(root) {
    const rows = [];
    for (const [site, siteWords] of S.SITES) {
      const mine = S.LIST.filter((s) => s.site === site);
      if (!mine.length) continue;
      const section = make('section', 'site-sec');
      section.dataset.site = site;
      section.append(make('h2', 'site', siteWords));
      const groups = [...new Set(mine.map((s) => s.group))];
      for (const g of groups) {
        const group = make('section', 'group');
        group.dataset.group = g;
        const card = make('div', 'card');
        // (no heading that would only repeat the site's name or the switch under it: "RoUtility on Rolimon's", Profiles)
        if (groups.length > 1 && g !== mine.find((x) => x.group === g).words) group.append(make('h3', '', g));
        group.append(card);
        const own = mine.filter((x) => x.group === g);
        for (const s of own) {
          const row = make('div', 'opt');
          row.dataset.key = s.key;
          const parent = (s.needs || []).find((k) => own.some((x) => x.key === k));
          if (parent) {
            row.classList.add('sub');
            row.dataset.parent = parent;
          }
          const title = own.some((x) => (x.needs || []).includes(s.key));
          if (title) row.classList.add('parent');
          if (MASTER_TIP[s.key]) row.title = MASTER_TIP[s.key];
          row.append(make('span', 'label', s.words));
          let control = moreControl(s, row); // (the alerts' kinds: their own functions, below draw)
          if (control) row.classList.add('more');
          else if (s.choice) {
            control = make('div', 'seg');
            control.setAttribute('role', 'radiogroup');
            control.setAttribute('aria-label', s.words);
            for (const c of s.choice) {
              const half = make('button');
              half.type = 'button';
              half.setAttribute('role', 'radio');
              half.dataset.value = c;
              half.setAttribute('aria-label', VALUE_ICONS[c][0]);
              half.title = VALUE_ICONS[c][0];
              half.innerHTML = VALUE_ICONS[c][1];
              half.append(make('span', 'seg-name', VALUE_ICONS[c][0]));
              half.addEventListener('click', () => S.set(s.key, c));
              control.append(half);
            }
          } else if (s.num) {
            // (a number: the Robux rates, $ a thousand; kept when it's a number in range, else put back as it was)
            control = make('label', 'num');
            const input = make('input');
            input.type = 'number';
            input.min = String(s.num.min);
            input.max = String(s.num.max);
            input.step = String(s.num.step);
            input.inputMode = 'decimal';
            input.setAttribute('aria-label', s.words);
            const fine = () => {
              const v = Number(input.value);
              return input.value.trim() !== '' && Number.isFinite(v) && v >= s.num.min && v <= s.num.max ? Math.round(v * 1000) / 1000 : null;
            };
            const keep = () => {
              const v = fine();
              if (v != null) S.set(s.key, v);
              else input.value = String(S.num(s.key));
            };
            input.addEventListener('change', keep);
            // (left empty or wrong without a change event, as after typing that was saved as it went: the kept rate back)
            input.addEventListener('blur', () => fine() == null && (input.value = String(S.num(s.key))));
            input.addEventListener('keydown', (e) => e.key === 'Enter' && input.blur());
            input.addEventListener('input', () => {
              const v = fine();
              if (v != null) S.set(s.key, v); // (each one as it's typed: one closed at once keeps the last)
            });
            control.append(make('span', 'cur', '$'), input);
          } else {
            control = make('button', 'switch');
            control.type = 'button';
            control.setAttribute('role', 'switch');
            control.setAttribute('aria-label', s.words);
            control.addEventListener('click', () => {
              if (!control.disabled) S.set(s.key, control.getAttribute('aria-checked') !== 'true');
            });
            // (the whole row is the tick's: a click on its words ticks it too)
            row.addEventListener('click', (e) => {
              if (e.target !== control && !e.target.closest('a, button, input, label, select, textarea')) control.click();
            });
          }
          row.append(control);
          if (title) card.before(row);
          else card.append(row);
          rows.push({ s, row, control });
        }
        section.append(group);
      }
      root.append(section);
    }
    function show() {
      for (const { s, row, control } of rows) {
        if (moreShow(s, row, control)) continue;
        if (s.choice) {
          for (const half of control.children) {
            const chosen = half.dataset.value === S.values;
            half.classList.toggle('on', chosen);
            half.setAttribute('aria-checked', String(chosen));
          }
          continue;
        }
        const missing = (s.needs || []).filter((k) => !S.on(k));
        if (s.num) {
          const input = control.querySelector('input');
          if (document.activeElement !== input) input.value = String(S.num(s.key));
          input.disabled = missing.length > 0;
        } else {
          control.setAttribute('aria-checked', String(S.raw(s.key)));
          control.disabled = missing.length > 0;
        }
        row.classList.toggle('needs', missing.length > 0);
        if (!MASTER_TIP[s.key]) row.title = missing.length ? 'Needs ' + missing.map((k) => NAMES.get(k)).join(' and ') + ' on' : '';
      }
      piShow(rows);
    }
    S.ready.then(() => {
      show();
      requestAnimationFrame(() => document.body.classList.add('ready')); // (no sliding on opening: only when switched)
    });
    S.watch(show);
    // (S.watch tells of changes to on(): a switch turned while its needs are off changes only raw(), so this asks too)
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && (changes['settings:v1'] || changes['usd:off'] || changes['values:source'])) setTimeout(show, 0);
    });
    return show;
  }

  // ---- the alerts' rows ---- pick: its words side by side, the chosen one on Rolimon's blue (as Values' halves). A row
  // of the data server's (pi) is faded while piKey is false (never in the public copy).
  let piKey = null;
  let needsKey = '';
  const SHORT = { k: 1e3, m: 1e6, b: 1e9 };
  function amountOf(text) {
    const m = /^(\d*\.?\d+)([kmb]?)$/.exec(String(text).toLowerCase().replace(/[,\s_]/g, ''));
    return m ? Math.round(Number(m[1]) * (SHORT[m[2]] || 1)) : null;
  }
  const amountText = (v) => (v > 0 ? v.toLocaleString('en-US') : '');
  function moreControl(s, row) {
    if (s.pick) {
      const control = make('div', 'seg words');
      control.setAttribute('role', 'radiogroup');
      control.setAttribute('aria-label', s.words);
      for (const [v, words] of s.pick) {
        const half = make('button', '', words);
        half.type = 'button';
        half.setAttribute('role', 'radio');
        half.dataset.value = v;
        half.addEventListener('click', () => !half.disabled && S.set(s.key, v));
        control.append(half);
      }
      return control;
    }
    if (s.amount) {
      const control = make('label', 'amount');
      const input = make('input');
      input.type = 'text';
      input.inputMode = 'decimal';
      input.placeholder = 'None';
      input.spellcheck = false;
      input.autocomplete = 'off';
      input.setAttribute('aria-label', s.words);
      const fine = () => {
        const v = input.value.trim() === '' ? 0 : amountOf(input.value);
        return v != null && v <= s.amount.max ? v : null;
      };
      const keep = () => {
        const v = fine();
        if (v != null) S.set(s.key, v); // (each one as it's typed, as the rates: one closed at once keeps the last)
      };
      input.addEventListener('input', keep);
      input.addEventListener('change', keep);
      input.addEventListener('blur', () => (input.value = amountText(S.amount(s.key))));
      input.addEventListener('keydown', (e) => e.key === 'Enter' && input.blur());
      control.append(input);
      return control;
    }
    if (s.ids) return RB.alertsPicker ? RB.alertsPicker.control(s, row) : make('span');
    return null;
  }
  function moreShow(s, row, control) {
    if (!s.pick && !s.amount && !s.ids) return false;
    const missing = (s.needs || []).filter((k) => !S.on(k));
    const off = missing.length > 0 || (s.pi && piKey === false);
    if (s.pick) {
      for (const half of control.children) {
        const chosen = half.dataset.value === S.pick(s.key);
        half.classList.toggle('on', chosen);
        half.setAttribute('aria-checked', String(chosen));
        half.disabled = off;
      }
    } else if (s.amount) {
      const input = control.querySelector('input');
      if (document.activeElement !== input) input.value = amountText(S.amount(s.key));
      input.disabled = off;
    } else if (RB.alertsPicker) RB.alertsPicker.show(s, row, control, off);
    row.classList.toggle('needs', off);
    row.title = s.pi && piKey === false ? needsKey : missing.length ? 'Needs ' + missing.map((k) => NAMES.get(k)).join(' and ') + ' on' : '';
    return true;
  }
  // (the data server's own switches: faded as their rows; the rest of their state as every switch's)
  function piShow(rows) {
    for (const { s, row, control } of rows) {
      if (!s.pi || s.pick || s.amount || s.ids || piKey !== false) continue;
      control.disabled = true;
      row.classList.add('needs');
      row.title = needsKey;
    }
  }

  return { draw };
})();
});
