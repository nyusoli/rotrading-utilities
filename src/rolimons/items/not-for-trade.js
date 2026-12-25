// Not For Trade and asking tags on the items in Rolimon's trade calculator and ad creator. They're read from the
// player's public page on Rolimon's (/player/<id>), as a signed-out visitor sees it, and kept for 10 minutes. Drawn
// with Rolimon's own signs.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.nft = (function () {
  const CALC = /^\/tradecalculator\/?$/;
  const K = 'rbnft:v1';
  const KEEP = 30; // (players kept)
  const FRESH = 10 * 60e3;
  const PAGE_FRESH = 60e3; // (a page newly opened reads a copy older than this again)
  const RETRY = 2 * 60e3;
  const K_WAIT = 'rbnft:wait';
  const WAIT_MOST = 6 * 3600e3; // (a Retry-After is followed up to here)
  const MOST = 2000; // (items kept a player, at most)
  const TAG = 'rb-nft';
  const ASK = 'rb-ask';
  const ID = /^\d{1,20}$/;
  // the asking tags: Rolimon's name in the list, its tooltip's words, in the order Rolimon's draws them (after the value)
  const KINDS = [
    ['equal', 'Asking for equal value'],
    ['overpay', 'Asking for overpay'],
    ['lowball', 'Lowballing'],
    ['upgrade', 'Upgrading'],
    ['downgrade', 'Downgrading'],
  ];
  const WORDS = new Map(KINDS);
  let kept = null; // (Chrome's storage's copy, once read: { "<player id>": { t, ids, ask } })
  let sets = new Map(); // (a player's ids as a Set, made once a copy)
  const reading = new Set(); // (players being read now)
  const readHere = new Set(); // (players read since this page was opened)
  let waits = { all: 0, players: {} }; // (until when no page is read, and until when not a player's: K_WAIT)
  // the waits kept, checked: only times still ahead, and no further than one can be (else a clock set back since)
  function waitsOf(v) {
    const now = Date.now();
    const ahead = (t) => (Number.isFinite(t) && t > now && t <= now + WAIT_MOST ? t : 0);
    const players = {};
    if (v && v.players && typeof v.players === 'object') for (const [p, t] of Object.entries(v.players)) if (ID.test(p) && ahead(t)) players[p] = t;
    return { all: ahead(v && v.all), players };
  }
  // how long a refusal asks for (its Retry-After: seconds or a date), in ms; 0 when it doesn't say
  function asked(res) {
    const h = res.headers.get('Retry-After');
    const ms = !h ? 0 : /^\d+$/.test(h) ? Number(h) * 1000 : Date.parse(h) - Date.now();
    return ms > 0 ? Math.min(ms, WAIT_MOST) : 0; // (a date it can't read: none)
  }
  // a read that failed (res: the answer, if any): this tab's wait at once, every tab's as it's written
  async function failed(player, res) {
    const until = Date.now() + Math.max(RETRY, res ? asked(res) : 0);
    const add = (w) => {
      if (res && (res.status === 429 || res.status === 503)) w.all = Math.max(w.all, until);
      w.players[player] = until;
      return w;
    };
    add(waits);
    try {
      const o = await chrome.storage.local.get(K_WAIT);
      await chrome.storage.local.set({ [K_WAIT]: add(waitsOf(o && o[K_WAIT])) });
    } catch (e) {} // (the extension was reloaded under the page: this tab's only)
  }
  try {
    chrome.storage.local.get([K, K_WAIT]).then((o) => {
      waits = waitsOf(o && o[K_WAIT]);
      kept = o && o[K] && typeof o[K] === 'object' ? o[K] : {};
      sets = new Map();
      RB.schedule();
    }, () => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[K_WAIT]) waits = waitsOf(changes[K_WAIT].newValue);
      if (area !== 'local' || !changes[K]) return;
      const v = changes[K].newValue;
      kept = v && typeof v === 'object' ? v : {};
      sets = new Map();
      RB.schedule();
    });
  } catch (e) {} // (the extension was reloaded under the page)

  // the list of the player's page, or null when it isn't there as expected: { ids: their Not For Trade items' asset ids,
  // ask: { "<asset id>": [value asked for or 0, kind, ...] } }
  function fromPage(html, player) {
    const m = /^var player_details_data\s*=\s*(\{.*\});\s*$/m.exec(html);
    if (!m) return null;
    let d;
    try {
      d = JSON.parse(m[1]);
    } catch (e) {
      return null;
    }
    if (!d || String(d.player_id) !== player) return null;
    const ids = new Set();
    const ask = {};
    let n = 0;
    const list = d.asking_list && Array.isArray(d.asking_list.assets) ? d.asking_list.assets : [];
    for (const a of list) {
      if (!a || !ID.test(String(a.id))) continue;
      const id = String(a.id);
      if (a.nft === true) ids.add(id);
      const value = Number.isFinite(a.value) && a.value >= 100 && a.value < 1e13 ? Math.round(a.value) : 0;
      const kinds = KINDS.filter(([k]) => a[k] === true).map(([k]) => k);
      if ((value || kinds.length) && n++ < MOST) ask[id] = [value, ...kinds];
    }
    if (Array.isArray(d.nft_list)) for (const id of d.nft_list) if (ID.test(String(id))) ids.add(String(id));
    return { ids: [...ids].slice(0, MOST), ask };
  }

  async function read(player) {
    reading.add(player);
    try {
      const res = await fetch('/player/' + player, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(20000) });
      const got = res.ok ? fromPage(await res.text(), player) : null;
      if (!got) return void (await failed(player, res));
      const o = await chrome.storage.local.get(K);
      const all = o && o[K] && typeof o[K] === 'object' ? o[K] : {};
      all[player] = { t: Date.now(), ids: got.ids, ask: got.ask };
      const old = Object.keys(all).sort((a, b) => (all[b].t || 0) - (all[a].t || 0)).slice(KEEP);
      for (const k of old) delete all[k];
      await chrome.storage.local.set({ [K]: all });
      readHere.add(player);
    } catch (e) {
      await failed(player, null);
    } finally {
      reading.delete(player);
    }
  }

  // a player's list ({ ids: a Set, ask }; empty until read), their page read when there's no fresh copy: one under 10
  // minutes old, or under a minute when this page has just been opened, so a change made on Rolimon's shows on the next
  // calculator or creator opened; a copy from before the asking tags, without "ask", is read again
  function listOf(player) {
    const rec = kept && kept[player];
    const age = rec ? Date.now() - rec.t : Infinity;
    const fresh = rec && rec.ask && age < FRESH && (readHere.has(player) || age < PAGE_FRESH);
    if (kept && !fresh && !reading.has(player) && Date.now() >= Math.max(waits.all, waits.players[player] || 0)) read(player);
    if (!rec || !Array.isArray(rec.ids)) return { ids: new Set(), ask: {} };
    if (!sets.has(player)) sets.set(player, new Set(rec.ids));
    return { ids: sets.get(player), ask: rec.ask && typeof rec.ask === 'object' ? rec.ask : {} };
  }

  // the value asked for as Rolimon's writes it on the tag (its process_raw_asking_value: 1,250,000 is "1.25M", 45,600
  // "45.6K", 999 "900"; under 100 none)
  function short(v) {
    const [unit, step, per] = v >= 1e7 ? ['M', 1e5, 1e6] : v >= 1e6 ? ['M', 1e4, 1e6] : v >= 1e5 ? ['K', 1e3, 1e3] : v >= 1e3 ? ['K', 100, 1e3] : ['', 100, 0];
    const pruned = v - (v % step);
    return String(per > 0 ? pruned / per : pruned) + unit;
  }

  // the cards of the inventory shown, and whose it is ({ player, cards }), or null where there's none
  function shown() {
    const path = location.pathname;
    if (RB.SEL.createPage.test(path)) {
      const me = RB.account && RB.account.id;
      return { player: me ? String(me) : '', cards: document.querySelectorAll('#inventory_mix_container [data-ref="item"]') };
    }
    if (CALC.test(path)) {
      const p = document.documentElement.getAttribute(RB.SEL.invPlayerAttr) || '';
      return { player: ID.test(p) ? p : '', cards: document.querySelectorAll('[data-ref="item"][data-item-key]') };
    }
    return null;
  }

  const KEY = /^([12]):(\d{1,20})$/;
  const CLICK = /mixer_item_click_handler\('([^']+)'/;
  let headsText = null;
  let heads = new Map(); // (bundle id: old asset id)
  function itemOf(card) {
    const key = card.getAttribute('data-item-key') || (CLICK.exec(card.getAttribute('onclick') || '') || [])[1] || '';
    const m = KEY.exec(key);
    if (!m) return '';
    if (m[1] === '1') return m[2];
    const text = document.documentElement.getAttribute(RB.SEL.headAssetsAttr) || '';
    if (text !== headsText) {
      headsText = text;
      heads = new Map(text.split(',').map((p) => p.split(':')).filter((p) => p.length === 2 && ID.test(p[0]) && ID.test(p[1])));
    }
    return heads.get(m[2]) || '';
  }

  // the Not For Trade sign of a card: in Rolimon's top left row, last
  function nftTag(card, want) {
    const box = card.querySelector('.hold_item_tag_container');
    let tag = card.querySelector('.' + TAG);
    if (!want || !box) {
      if (tag) tag.remove();
      return;
    }
    if (!tag) {
      tag = RB.el('div', { class: 'hold_item_tag_icon ' + TAG }); // (its sign: src/rolimons/rolimons.css)
      RB.tip(tag, 'Not For Trade');
    }
    if (tag.parentElement !== box || tag !== box.lastElementChild) box.append(tag);
  }

  // the asking tags of a card ([value, kind, ...] or null): a row of our own at the top right of its picture, made again
  // only when what it shows changes
  function askTags(card, entry) {
    const pic = card.querySelector('.std_item_card_img_bkgnd_gradient');
    let row = card.querySelector('.' + ASK);
    const text = entry && pic ? entry.join(',') : '';
    if (!text) {
      if (row) row.remove();
      return;
    }
    if (row && row.getAttribute('data-rb-ask') === text && row.parentElement === pic) return;
    if (row) row.remove();
    row = RB.el('div', { class: ASK, 'data-rb-ask': text });
    const [value, ...kinds] = entry;
    if (value) {
      const v = short(value);
      const el = RB.el('div', { class: 'rb-ask-value', text: v });
      RB.tip(el, 'Asking for ' + v + ' value');
      row.append(el);
    }
    for (const k of kinds) {
      if (!WORDS.has(k)) continue;
      const el = RB.el('div', { class: 'rb-ask-icon rb-ask-' + k });
      RB.tip(el, WORDS.get(k));
      row.append(el);
    }
    pic.append(row);
  }

  function update() {
    const where = shown();
    if (!where) return;
    const nft = RB.isOn('roli-nft') && !!where.player;
    const ask = RB.isOn('roli-ask-tags') && !!where.player;
    const list = nft || ask ? listOf(where.player) : null;
    for (const card of where.cards) {
      const id = itemOf(card);
      nftTag(card, nft && list.ids.has(id));
      askTags(card, ask && id && Array.isArray(list.ask[id]) ? list.ask[id] : null);
    }
  }

  return { update, fromPage, short };
})();
});
