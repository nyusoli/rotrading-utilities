// The pop-up's list of items to leave out of the alerts: a search, then your items, the most valued first, a switch
// each. Your items come from the background (`alertItems`); names and values from the copies the background keeps.

// In detail:
//
// The alerts' "Leave out" rows in the pop-up (src/popup/settings-rows.js's ids kind): which items are left out, by their
// acronyms or names, the dearest first, and Pick items, which opens the list under the row, in its card: a search,
// Select all / Unselect all, then the player's items, the dearest first, a switch each. Typing finds any of Rolimon's
// items too (one not owned can be left out of All items' changes), after the player's own. An item left out that they no
// longer own stays listed, to be switched back.
//
// The player's items come from the background (src/background/value-alerts.js, { type: 'alertItems' }: Roblox's list of
// what they can trade, with this browser's sign-in), the names and values of the rest from the copies
// src/background/roblox-values.js keeps.
//
// RB.alertsPicker.control(s, row): the row's control; .show(s, row, control, off): its state drawn again.
var RB = globalThis.RB || (globalThis.RB = {});

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.alertsPicker = (() => {
  const S = RB.settings;
  const MOST_FOUND = 40; // (lines a search shows at most)
  function make(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }
  const num = (v) => (v > 0 ? Math.round(v).toLocaleString('en-US') : '');
  const norm = (t) => String(t).toLowerCase().replace(/['’‘]/g, '');

  // every item's name, acronym and value: { "<asset id>": [name, acronym, value] } (a head by its old face's id)
  let all = {};
  const allRead = chrome.storage.local.get(['roliname:v1', 'rolival:v1', 'rolifaces:v1', 'rtface:v1']).then((o) => {
    const map = (k) => (o[k] && o[k].map && typeof o[k].map === 'object' ? o[k].map : {});
    const names = map('roliname:v1');
    const values = map('rolival:v1');
    const heads = Object.fromEntries(Object.entries(map('rtface:v1')).map(([bundle, old]) => ['b' + bundle, String(old)]));
    for (const [old, bundle] of Object.entries(map('rolifaces:v1'))) heads['b' + bundle] = old;
    for (const [key, n] of Object.entries(names)) {
      if (!Array.isArray(n)) continue;
      const id = /^\d+$/.test(key) ? key : heads[key];
      if (id) all[id] = [String(n[0] || ''), String(n[1] || ''), Number(values[key]) || 0];
    }
  }, () => {});
  const nameOf = (id) => (all[id] ? all[id][0] : '');
  const short = (id) => (all[id] ? all[id][1] || all[id][0] : 'an item');
  function summary(ids) {
    if (!ids.length) return 'None';
    if (ids.length === 1) return nameOf(ids[0]) || '1 item';
    const worth = (id) => (all[id] ? all[id][2] : 0);
    return `${ids.length} items: ${[...ids].sort((a, b) => worth(b) - worth(a)).map(short).join(', ')}`; // (the dearest first)
  }

  // the player's items, asked once a pop-up: [{ id, name, acr, value }], or null when Roblox couldn't tell
  let mine = null;
  function myItems() {
    if (!mine) {
      mine = chrome.runtime.sendMessage({ type: 'alertItems' }).then((r) => (r && r.ok && Array.isArray(r.items) ? r.items : null), () => null);
    }
    return mine;
  }

  // each Leave out row: its key, the ids as switched here (kept while a write is on its way), the open list
  const open = new Map(); // (key -> the list's state)
  function control(s, row) {
    const box = make('div', 'ids');
    const sum = make('span', 'sum');
    const button = make('button', 'btn', 'Pick items');
    button.type = 'button';
    button.setAttribute('aria-expanded', 'false');
    box.append(sum, button);
    button.addEventListener('click', () => (open.has(s.key) ? close(s) : openList(s, row, button)));
    allRead.then(() => (sum.textContent = summary(S.ids(s.key))));
    return box;
  }
  function show(s, row, control, off) {
    const st = open.get(s.key);
    if (st && !st.writing) st.ids = new Set(S.ids(s.key));
    control.querySelector('.sum').textContent = summary(st ? [...st.ids] : S.ids(s.key));
    const button = control.querySelector('button');
    button.disabled = off;
    if (off && st) close(s);
    else if (st) st.draw();
  }

  function close(s) {
    const st = open.get(s.key);
    if (!st) return;
    open.delete(s.key);
    st.panel.remove();
    st.button.textContent = 'Pick items';
    st.button.setAttribute('aria-expanded', 'false');
  }

  function openList(s, row, button) {
    const panel = make('div', 'pick');
    panel.dataset.for = s.key;
    const search = make('input');
    search.type = 'search';
    search.placeholder = 'Search items';
    search.autocomplete = 'off';
    search.spellcheck = false;
    search.setAttribute('aria-label', 'Search items');
    const bulk = make('div', 'pick-bulk');
    const count = make('span', 'pick-n');
    const selectAll = make('button', 'pick-link', 'Select all');
    const unselectAll = make('button', 'pick-link', 'Unselect all');
    selectAll.type = unselectAll.type = 'button';
    bulk.append(count, selectAll, unselectAll);
    const list = make('div', 'pick-list');
    list.setAttribute('role', 'list');
    const say = make('p', 'pick-say');
    panel.append(search, bulk, say, list);
    row.after(panel);
    button.textContent = 'Done';
    button.setAttribute('aria-expanded', 'true');

    const st = { panel, button, ids: new Set(S.ids(s.key)), writing: 0, items: undefined, draw };
    open.set(s.key, st);
    const save = () => {
      st.writing++;
      S.set(s.key, [...st.ids]).finally(() => st.writing--);
      row.querySelector('.ids .sum').textContent = summary([...st.ids]);
      draw();
    };
    const toggle = (id) => {
      if (st.ids.has(id)) st.ids.delete(id);
      else if (st.ids.size < s.ids.max) st.ids.add(id);
      save();
    };
    selectAll.addEventListener('click', () => {
      for (const it of st.items || []) if (st.ids.size < s.ids.max) st.ids.add(it.id);
      save();
    });
    unselectAll.addEventListener('click', () => {
      for (const it of st.items || []) st.ids.delete(it.id);
      save();
    });
    search.addEventListener('input', draw);
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && search.value) {
        e.preventDefault();
        e.stopPropagation();
        search.value = '';
        draw();
      }
    });

    // the lines: their items (the dearest first), then items left out they don't own; typing: those matching, then any
    // other item of Rolimon's matching
    function lines() {
      const own = st.items || [];
      const ownIds = new Set(own.map((it) => it.id));
      const out = own.map((it) => ({ id: it.id, name: it.name, acr: it.acr, value: it.value }));
      for (const id of st.ids) {
        if (!ownIds.has(id)) out.push({ id, name: nameOf(id) || 'Item ' + id, acr: all[id] ? all[id][1] : '', value: all[id] ? all[id][2] : 0, gone: true });
      }
      const words = norm(search.value).split(/\s+/).filter(Boolean);
      if (!words.length) return out;
      const has = (l) => words.every((w) => norm(l.name).includes(w) || norm(l.acr) === w || norm(l.acr).startsWith(w));
      const found = out.filter(has);
      const seen = new Set(found.map((l) => l.id));
      const more = [];
      for (const [id, [name, acr, value]] of Object.entries(all)) {
        if (!seen.has(id) && has({ name, acr })) more.push({ id, name, acr, value, other: true });
      }
      more.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
      return found.concat(more).slice(0, MOST_FOUND);
    }
    function draw() {
      const own = st.items || [];
      const left = [...st.ids];
      count.textContent = left.length ? `${left.length} left out` : 'None left out';
      selectAll.disabled = !own.length || own.every((it) => st.ids.has(it.id));
      unselectAll.disabled = !own.some((it) => st.ids.has(it.id));
      say.textContent = st.items === undefined ? 'Loading your items…' : st.items === null ? "Couldn't load your items. Sign in on roblox.com." : '';
      say.hidden = !say.textContent;
      list.textContent = '';
      for (const l of lines()) {
        const line = make('button', 'pick-item');
        line.type = 'button';
        line.setAttribute('role', 'switch');
        line.setAttribute('aria-checked', String(st.ids.has(l.id)));
        line.dataset.id = l.id;
        const name = make('span', 'pick-name', l.name);
        if (l.acr) name.append(make('span', 'pick-acr', l.acr));
        line.append(name, make('span', 'pick-value', num(l.value)), make('span', 'pick-switch'));
        line.addEventListener('click', () => toggle(l.id));
        list.append(line);
      }
      if (search.value.trim() && !list.children.length) list.append(make('p', 'pick-say', 'No items match'));
    }
    draw();
    allRead.then(myItems).then((items) => {
      st.items = items;
      if (open.get(s.key) === st) draw();
    });
    search.focus();
  }

  return { control, show };
})();
});
