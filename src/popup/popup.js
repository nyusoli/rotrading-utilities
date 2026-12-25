// The pop-up behind the toolbar's icon: the settings. On the left a search, the sites and Reset; on the right the
// chosen site's switches, drawn by src/popup/settings-rows.js. Until the person has agreed it shows the agree screen
// instead (src/agree/screen.js).

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(() => {
  const S = RB.settings;
  const NS = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" aria-hidden="true"';
  const LINE = 'fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"';
  // Roblox's own Trade icon, from its left menu (its icon-regular-hand-two-arrows-horizontal, as its page draws it)
  const ICON_TRADE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M22.2929 4.70711C21.9024 4.31658 21.9024 3.68342 22.2929 3.29289C22.6834 2.90237 23.3166 2.90237 23.7071 3.29289L26.7071 6.29289C27.0976 6.68342 27.0976 7.31658 26.7071 7.70711L23.7071 10.7071C23.3166 11.0976 22.6834 11.0976 22.2929 10.7071C21.9024 10.3166 21.9024 9.68342 22.2929 9.29289L23.5858 8H14C13.4477 8 13 7.55228 13 7C13 6.44772 13.4477 6 14 6H23.5858L22.2929 4.70711Z"/><path fill="currentColor" d="M9.70711 7.29289C10.0976 7.68342 10.0976 8.31658 9.70711 8.70711L8.41421 10H18C18.5523 10 19 10.4477 19 11C19 11.5523 18.5523 12 18 12H8.41421L9.70711 13.2929C10.0976 13.6834 10.0976 14.3166 9.70711 14.7071C9.31658 15.0976 8.68342 15.0976 8.29289 14.7071L5.29289 11.7071C4.90237 11.3166 4.90237 10.6834 5.29289 10.2929L8.29289 7.29289C8.68342 6.90237 9.31658 6.90237 9.70711 7.29289Z"/><path fill="currentColor" d="M21.994 19.1918C21.998 19.1284 22 19.0644 22 19C22 17.3431 20.6569 16 19 16H12.3693C12.0423 16 11.7165 16.0401 11.3992 16.1194L8.11575 16.9403C7.95711 16.9799 7.79421 17 7.63068 17H4C2.89543 17 2 17.8954 2 19V24C2 25.1046 2.89543 26 4 26H8.72949C8.84947 26 8.96921 26.0108 9.08726 26.0323L18.6287 27.7671C19.6486 27.9525 20.7006 27.7348 21.5631 27.1598L28.7109 22.3946C29.5163 21.8577 30 20.9538 30 19.9859C30 17.8639 27.7925 16.463 25.8725 17.3666L21.994 19.1918ZM12.3693 18H19C19.5523 18 20 18.4477 20 19C20 19.5523 19.5523 20 19 20H17C16.4477 20 16 20.4477 16 21C16 21.5523 16.4477 22 17 22H19.8294C20.4182 22 20.9998 21.87 21.5326 21.6193L26.7241 19.1762C27.3176 18.8969 28 19.3299 28 19.9859C28 20.2851 27.8505 20.5645 27.6015 20.7305L20.4537 25.4957C20.0224 25.7832 19.4964 25.892 18.9865 25.7993L9.44503 24.0645C9.20894 24.0216 8.96946 24 8.72949 24H4V19H7.63068C7.95773 19 8.28354 18.9599 8.60083 18.8806L11.8842 18.0597C12.0429 18.0201 12.2058 18 12.3693 18Z"/></svg>';
  // the two sites as layers, one over the other (Rolimon's and Roblox)
  const ICON_BOTH = `<svg ${NS}><path fill="currentColor" d="M32 6 58 20 32 34 6 20z"/><path ${LINE} d="M9 32l23 12.4L55 32M9 44l23 12.4L55 44"/></svg>`;
  // a person (Roblox profiles), the shape of the extension's own icon
  const ICON_PERSON = `<svg ${NS}><circle cx="32" cy="19" r="13" fill="currentColor"/><path fill="currentColor" d="M8 58c0-14 10.7-22 24-22s24 8 24 22z"/></svg>`;
  const ICON_RESET = `<svg ${NS}><path ${LINE} d="M14 32a18 18 0 1 0 5.3-12.7"/><path fill="currentColor" d="M8 10v19h19z"/></svg>`;
  const ICON_SEARCH = `<svg ${NS}><circle cx="27" cy="27" r="16" ${LINE}/><path ${LINE} d="M39 39l15 15"/></svg>`;
  // rows of a list (All settings)
  const ICON_ALL = `<svg ${NS}><path ${LINE} d="M24 14h32M24 32h32M24 50h32"/><path fill="currentColor" d="M7 9h10v10H7zM7 27h10v10H7zM7 45h10v10H7z"/></svg>`;
  const ICON_TAG = `<svg ${NS}><path fill="currentColor" fill-rule="evenodd" d="M30.6 6H52a6 6 0 0 1 6 6v21.4a6 6 0 0 1-1.76 4.24L35.66 58.24a6 6 0 0 1-8.49 0L5.76 36.83a6 6 0 0 1 0-8.49L26.36 7.76A6 6 0 0 1 30.6 6zM45 14a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/></svg>`;
  const ICONS = { both: ICON_BOTH, roli: RB.ICON_ROLIMONS, rbx: ICON_TRADE, pf: ICON_PERSON, item: ICON_TAG };
  ICONS.alerts = `<svg ${NS}><path fill="currentColor" d="M32 5a5 5 0 0 0-5 5v1.6C18.3 13.8 13 21.4 13 30v11.5L7.5 48.6A2.5 2.5 0 0 0 9.5 52.5h45a2.5 2.5 0 0 0 2-3.9L51 41.5V30c0-8.6-5.3-16.2-14-18.4V10a5 5 0 0 0-5-5z"/><path fill="currentColor" d="M24.5 56.5a7.5 7.5 0 0 0 15 0z"/></svg>`;
  const KEPT = 'rb-popup-site';

  function el(tag, attrs, kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else e.setAttribute(k, v);
    }
    for (const k of kids || []) if (k) e.append(k);
    return e;
  }
  const icon = (svg) => el('span', { class: 'ic', html: svg });

  // ---- the right: every site's rows in one frame, and Reset ----
  const frame = el('div', { class: 'frame' });
  RB.settingsUI.draw(frame);
  const views = [...frame.querySelectorAll('.site-sec')].map((section) => ({
    id: section.dataset.site,
    words: section.querySelector('.site').textContent,
    icon: ICONS[section.dataset.site] || ICON_BOTH,
    section,
    site: true,
  }));
  // (each site's name with its logo, as on its tab: over its rows in All settings and the search's finds)
  for (const v of views) v.section.querySelector('.site').prepend(icon(v.icon));
  const sites = views.slice();
  views.unshift({ id: 'all', words: 'All settings', icon: ICON_ALL, all: true });

  const ends = [];

  // Reset: every switch and rate as at first (src/shared/settings.js reset(); whose values stay as chosen)
  const reset = el('button', { type: 'button', id: 'reset', class: 'btn', text: 'Reset' });
  const resetSaid = el('p', { id: 'reset-status', role: 'status', 'aria-live': 'polite' });
  const resetPanel = el('section', { class: 'panel', 'data-panel': 'reset' }, [
    el('h2', { class: 'site' }, [icon(ICON_RESET), 'Reset']),
    el('section', { class: 'group' }, [el('div', { class: 'card' }, [el('div', { class: 'opt' }, [el('span', { class: 'label', text: 'All switches and rates' }), reset])]), resetSaid]),
  ]);
  let resetGone = 0;
  reset.addEventListener('click', async () => {
    await S.reset();
    resetSaid.textContent = 'Every switch and rate is back as it was at first. Values stay as you chose.';
    resetSaid.className = 'good';
    clearTimeout(resetGone);
    resetGone = setTimeout(() => (resetSaid.textContent = ''), 4000);
  });

  views.push(...ends, { id: 'reset', words: 'Reset', icon: ICON_RESET, section: resetPanel });
  const none = el('p', { class: 'none', hidden: '' });
  frame.append(...ends.map((v) => v.section), resetPanel, none);

  const title = el('h1', { class: 'title' });
  const wrap = el('div', { class: 'wrap' }, [frame]);
  const main = el('main', { class: 'main' }, [title, wrap]);

  // ---- the left: the name, the search, the sites, then Reset ----
  const search = el('input', { type: 'search', id: 'search', placeholder: 'Search settings', 'aria-label': 'Search settings', autocomplete: 'off', spellcheck: 'false' });
  const tabs = el('div', { class: 'tabs', role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': 'Settings' });
  for (const v of views) {
    v.tab = el('button', { type: 'button', class: 'tab' + (v.site || v.all ? '' : ' end'), role: 'tab', id: 'tab-' + v.id, 'aria-selected': 'false', tabindex: '-1' },
      [icon(v.icon), el('span', { class: 'words', text: v.words })]);
    v.tab.addEventListener('click', () => pick(v));
    tabs.append(v.tab);
  }
  const side = el('nav', { class: 'side' }, [
    el('div', { class: 'brand' }, [
      el('img', { src: '../../icons/icon48.png', alt: '' }),
      el('div', { class: 'names' }, [el('span', { class: 'name', text: 'RoTrading Utilities' }), el('span', { class: 'ver', text: chrome.runtime.getManifest().version })]),
    ]),
    el('label', { class: 'search' }, [icon(ICON_SEARCH), search]),
    tabs,
  ]);

  // ---- what's shown: the chosen one, or the search's finds ----
  let chosen = views[0];
  const scrolls = new Map(); // (each one's place in the frame, kept while another is shown)
  // (small letters, no apostrophes: "rolimons" finds Rolimon's)
  const norm = (t) => t.toLowerCase().replace(/['’‘]/g, '').replace(/↗/g, ' ');
  const query = () => norm(search.value).split(/\s+/).filter(Boolean);

  // the words found, in Rolimon's blue (the words themselves kept in data-text, put back as they were)
  function mark(e, words) {
    if (e.dataset.text == null) e.dataset.text = e.textContent;
    const text = e.dataset.text;
    let low = '';
    const at = []; // (where each letter of low stands in the text: norm() drops some)
    for (let i = 0; i < text.length; i++) for (const c of norm(text[i])) {
      low += c;
      at.push(i);
    }
    const hit = new Array(text.length).fill(false);
    for (const w of words) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + 1)) hit.fill(true, at[i], at[i + w.length - 1] + 1);
    if (!hit.includes(true)) {
      e.textContent = text;
      return;
    }
    e.textContent = '';
    for (let i = 0; i < text.length; ) {
      let j = i;
      while (j < text.length && hit[j] === hit[i]) j++;
      e.append(hit[i] ? el('mark', { text: text.slice(i, j) }) : text.slice(i, j));
      i = j;
    }
  }

  // every site's rows whose words or group's name hold every word typed, a sub-option with its parent; with none, those
  // whose site's name helps too ("roblox profiles"); and the bottom ones by their names
  const wordsOf = (r) => r.querySelector('.label').dataset.text || r.querySelector('.label').textContent;
  function find(words) {
    const has = (hay) => words.every((w) => norm(hay).includes(w));
    const rowsFound = (bySite) => {
      const hits = new Set();
      for (const v of sites) for (const r of v.section.querySelectorAll('.opt')) {
        if (has([wordsOf(r), r.closest('.group').dataset.group, bySite ? v.words : ''].join(' '))) hits.add(r);
      }
      return hits;
    };
    let hits = rowsFound(false);
    const panels = views.filter((v) => !v.site && !v.all && has(v.words));
    if (!hits.size && !panels.length) hits = rowsFound(true);
    for (const v of views) {
      if (v.all) continue;
      if (!v.site) {
        v.section.hidden = !panels.includes(v);
        continue;
      }
      let any = false;
      for (const group of v.section.querySelectorAll('.group')) {
        const rows = [...group.querySelectorAll('.opt')];
        const head = group.querySelector('h3');
        const shown = new Set(rows.filter((r) => hits.has(r)));
        for (const r of [...shown]) {
          const parent = r.dataset.parent && rows.find((x) => x.dataset.key === r.dataset.parent);
          if (parent) shown.add(parent);
        }
        for (const r of rows) {
          r.hidden = !shown.has(r);
          mark(r.querySelector('.label'), words);
        }
        if (head) mark(head, words);
        group.hidden = !shown.size;
        group.querySelector('.card').hidden = ![...group.querySelectorAll('.card .opt')].some((r) => !r.hidden);
        any = any || shown.size > 0;
      }
      v.section.hidden = !any;
    }
    const found = hits.size + panels.length;
    none.hidden = found > 0;
    none.textContent = found ? '' : `No settings match “${search.value.trim()}”.`;
    title.textContent = 'Search results';
  }
  function unfind() {
    for (const e of frame.querySelectorAll('[data-text]')) e.textContent = e.dataset.text;
    for (const e of frame.querySelectorAll('.group[hidden], .card[hidden], .opt[hidden]')) e.hidden = false;
    none.hidden = true;
  }

  let searching = false;
  function render() {
    const words = query();
    const now = words.length > 0;
    if (now && !searching) scrolls.set(chosen.id, frame.scrollTop);
    document.body.classList.toggle('named', now || !!chosen.all); // (each site's name over its rows)
    for (const v of views) {
      v.tab.setAttribute('aria-selected', String(!now && v === chosen));
      v.tab.tabIndex = v === chosen ? 0 : -1;
    }
    if (now) {
      find(words);
      frame.scrollTop = 0;
    } else {
      if (searching) unfind();
      for (const v of views) if (v.section) v.section.hidden = !(v === chosen || (chosen.all && v.site));
      title.textContent = chosen.words;
      frame.scrollTop = scrolls.get(chosen.id) || 0;
    }
    searching = now;
  }

  function pick(v, focus) {
    if (!searching) scrolls.set(chosen.id, frame.scrollTop);
    chosen = v;
    if (search.value) search.value = '';
    render();
    if (focus) v.tab.focus();
    if (v.site || v.all) {
      try {
        localStorage.setItem(KEPT, v.id);
      } catch (e) {}
    }
  }

  search.addEventListener('input', render);
  search.addEventListener('keydown', (e) => {
    // (Escape empties the search first; the pop-up closes on the next)
    if (e.key === 'Escape' && search.value) {
      e.preventDefault();
      search.value = '';
      render();
    }
  });
  // (up and down, Home and End move between the tabs, as in any list of tabs)
  tabs.addEventListener('keydown', (e) => {
    const i = views.findIndex((o) => o.tab === document.activeElement);
    if (i < 0) return;
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: views.length - 1 }[e.key];
    if (to == null) return;
    e.preventDefault();
    pick(views[(to + views.length) % views.length], true);
  });

  document.body.prepend(side, main);
  try {
    chosen = views.find((o) => (o.site || o.all) && o.id === localStorage.getItem(KEPT)) || chosen;
  } catch (e) {}
  render();
  search.focus(); // (typing searches at once)
})();
});
