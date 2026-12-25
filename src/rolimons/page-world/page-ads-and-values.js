// Runs in Rolimon's own page (world: MAIN), because only there can its list of ads and its item tables be reached.
//
// Just before Rolimon's draws a page of ads, a new list is made for it: without the ads outside the Robux limits,
// without copies, and without blocked players' ads. So every page stays full. Rolimon's own copy of the ads is never
// changed. It also puts the chosen values into Rolimon's tables, and shows the extension's tooltips with Rolimon's
// own. It can't use the extension's storage or messages: it's told what to do by attributes on <html> (listed in
// src/rolimons/selectors.js), and answers the same way. It asks nothing of any server.

(function (start) {
  // (The public copy: only once the person has agreed, which src/agree/gate.js says after reading their answer; this world can't
  // read it itself. A page that says so in its place gains nothing: what runs in the page's own world can do only what the
  // page's own scripts can, and the extension's own part still waits for the answer in the browser's storage.)
  if (document.documentElement && document.documentElement.hasAttribute('data-rb-agreed')) return start();
  document.addEventListener('rb-agreed', () => start(), { once: true });
})(function () {
  const COUNTS = 'data-rb-ad-counts';
  const HIDE = 'data-rb-hide';
  const DUPES = 'data-rb-dupes';
  const DUPES_COUNT = 'data-rb-dupes-count';
  const WORLD = 'data-rb-world';
  const ROBUX_RANGE = 'data-rb-robux';
  const TIP = 'data-rb-tip';
  const TIPS = 'data-rb-tips';
  const TRADE_ITEMS = 'data-rb-trade-items';
  const PLAYER_ITEMS = 'data-rb-player-items';
  const INV_PLAYER = 'data-rb-inv-player';
  const HEAD_ASSETS = 'data-rb-head-assets';
  const HISTORY_ITEMS = 'data-rb-history-items';
  const HISTORY_PAGE = /^\/history\/\d{1,20}(?:\/|$)/.test(location.pathname);
  const RT_VALUES = 'data-rb-rt-values';
  const VALUES_OK = 'data-rb-values-ok';
  const OFF = 'data-rb-off'; // (src/shared/settings.js: the switches that are off, and once they're read, data-rb-settings)
  const SETTINGS = 'data-rb-settings';
  const CREATE_PAGE = /^\/tradeadcreate\/?$/.test(location.pathname);
  const CALC_PAGE = /^\/tradecalculator\/?$/.test(location.pathname);
  const DEALS_PAGE = /^\/deals\/?$/.test(location.pathname);
  const RARES = 2; // (Rolimon's request tags: filter_request_tag("rares", "2"), filter_request_tag("robux", "3"); the
  const ROBUX = 3; //  others, 1 and 4-10, don't make an ad different)
  let full = null; // Rolimon's list as its filters last left it, before any ads were taken out
  let base = null; // full in the Robux limits, less the copies while they're excluded (the counts are made from it)
  let shown = null; // the list as last given to Rolimon's to draw (base less the hidden players' ads)
  let hideText = null;
  let hide = new Set();
  let dupesOn = false;
  let dupesAllowed = false;
  let robuxText = '';
  let robuxMin = null; // (null: no limit)
  let robuxMax = null;
  let wrapped = false;
  let counted = null;
  let countedLength = -1;
  let queued = false;
  const tipped = new Map(); // element -> the words its tooltip last showed

  // Rolimon's tooltip on each element with words for one
  function tips() {
    let $ = null;
    try {
      $ = typeof jQuery === 'function' && jQuery.fn && typeof jQuery.fn.tooltip === 'function' ? jQuery : null; // eslint-disable-line no-undef
    } catch (e) {}
    if (!$ || !document.documentElement) return;
    if (!document.documentElement.hasAttribute(TIPS)) {
      document.documentElement.setAttribute(TIPS, '1');
      // (a pop-up opening hides any tooltip, as Rolimon's item_select_handler does: Ad History's item pictures open one)
      $(document).on('show.bs.modal', () => {
        for (const el of tipped.keys()) {
          try {
            $(el).tooltip('hide');
          } catch (e) {}
        }
      });
    }
    for (const [el, words] of tipped) {
      if (!el.isConnected) {
        tipped.delete(el);
        try {
          $(el).tooltip('dispose');
        } catch (e) {}
      } else if (el.getAttribute(TIP) !== words && el.hasAttribute('aria-describedby')) {
        tipped.set(el, el.getAttribute(TIP));
        try {
          $(el).tooltip('show'); // (showing now: its words again)
        } catch (e) {}
      }
    }
    for (const el of document.querySelectorAll('[' + TIP + ']')) {
      if (tipped.has(el)) continue;
      el.removeAttribute('title');
      tipped.set(el, el.getAttribute(TIP));
      const lines = el.hasAttribute('data-rb-tip-lines');
      const robux = el.hasAttribute('data-rb-tip-robux');
      try {
        $(el).tooltip({
          trigger: 'hover', // (Rolimon's put theirs on the icon inside the button, so a click leaves none behind)
          html: lines || robux,
          delay: lines ? 150 : 0, // (its items' own)
          title() {
            const words = this.getAttribute(TIP) || '';
            tipped.set(this, words);
            if (robux) return robuxTip(words);
            // (a "USD" line's amount golden, the line a little higher, as everywhere: src/rolimons/values/usd.js)
            if (lines) {
              const all = words.split('\n');
              const usd = all.find((l) => l.startsWith('USD '));
              const tint = (l, i) => {
                const m = i > 0 && /^(Value|VAL|RAP) (.*)$/.exec(l);
                return m ? `${m[1]} <span class="rb-${m[1] === 'RAP' ? 'rap' : 'val'}-tip">${escape(m[2])}</span>` : escape(l);
              };
              const rest = all.filter((l) => l !== usd).map(tint).join('<br>');
              return usd == null ? rest : rest + '<div class="rb-usd-line">USD <span class="rb-usd-tip">' + escape(usd.slice(4)) + '</span></div>';
            }
            return words;
          },
        });
      } catch (e) {}
    }
  }

  // A previous names button by a player's name (src/rolimons/values/usd.js) without Rolimon's popover yet: given it, as Rolimon's own
  // $('[data-toggle="popover"]').popover() does as the page loads (Bootstrap sets up an element once: a second call
  // changes nothing)
  function popovers() {
    const btns = document.querySelectorAll('a.rb-names-btn[data-toggle="popover"]');
    if (!btns.length) return;
    let $ = null;
    try {
      $ = typeof jQuery === 'function' && jQuery.fn && typeof jQuery.fn.popover === 'function' ? jQuery : null; // eslint-disable-line no-undef
    } catch (e) {}
    if (!$) return;
    for (const el of btns) {
      try {
        if (!$(el).data('bs.popover')) $(el).popover();
      } catch (e) {}
    }
  }

  function escape(text) {
    return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  // Rolimon's own tooltip on an ad's Robux (its trade ads pages' words), for "<sent>\n<received>"
  function robuxTip(words) {
    const [sent, got] = words.split('\n').map(escape);
    return (
      '<div>The trade receiver will get 70% of the amount sent due to the 30% tax Roblox applies to Robux in trades.</div><br>' +
      "<div class='d-flex flex-nowrap text-left'><div class='mr-3 ml-auto text-nowrap'><strong>Robux</strong><em><br>Sent<br>Received</em></div>" +
      "<div class='ml-3 mr-auto text-nowrap'><strong>Amount</strong><br>" + sent + '<br>' + got + '</div></div>'
    );
  }

  function pageList() {
    try {
      return typeof displayable_trade_ads !== 'undefined' ? displayable_trade_ads : null; // eslint-disable-line no-undef
    } catch (e) {
      return null;
    }
  }

  function limit(text) {
    const n = Number(text);
    return text !== '' && text !== undefined && Number.isFinite(n) && n >= 0 ? n : null;
  }

  // The players to take out (data-rb-hide), while full pages are on: none until the settings are read, none while it's
  // switched off
  function hideNow() {
    const html = document.documentElement;
    if (!html || !html.hasAttribute(SETTINGS) || (html.getAttribute(OFF) || '').split(' ').includes('roli-full-pages')) return '';
    return html.getAttribute(HIDE) || '';
  }

  function dupesNow() {
    const html = document.documentElement;
    return !!html && html.hasAttribute(SETTINGS) && !(html.getAttribute(OFF) || '').split(' ').includes('roli-dupes-filter');
  }

  // Reads the attributes: { changed, filtersChanged } (filtersChanged: the duplicates button or the Robux limits; the
  // duplicates setting is a change, not a filter's: the page stays)
  function readMarks() {
    const html = document.documentElement;
    const text = hideNow();
    const on = !!html && html.getAttribute(DUPES) === '1';
    const allowed = dupesNow();
    const range = (html && html.getAttribute(ROBUX_RANGE)) || '';
    const filtersChanged = on !== dupesOn || range !== robuxText;
    const out = { changed: text !== hideText || filtersChanged || allowed !== dupesAllowed, filtersChanged };
    if (text !== hideText) hide = new Set(text.split(',').filter(Boolean).map(Number));
    if (range !== robuxText) {
      const [min, max] = range.split(',');
      robuxMin = limit(min);
      robuxMax = limit(max);
    }
    hideText = text;
    dupesOn = on;
    dupesAllowed = allowed;
    robuxText = range;
    return out;
  }

  // Whether an ad offers Robux within the limits
  function inRobuxRange(ad) {
    const robux = Number(ad && ad.offer_robux) || 0;
    return robux > 0 && (robuxMin === null || robux >= robuxMin) && (robuxMax === null || robux <= robuxMax);
  }

  // What makes two ads of one player the same ad
  const slotKey = (s) => String(s.item_id_string || s.item_id);
  function adKey(ad) {
    const offer = (ad.offer_slots || []).map(slotKey).sort();
    const ask = [];
    let rares = 0;
    let robux = 0;
    for (const s of ad.request_slots || []) {
      if (s.is_tag === true || s.item_id < 1000) {
        if (s.item_id === RARES) rares = 1;
        else if (s.item_id === ROBUX) robux = 1;
      } else {
        ask.push(slotKey(s));
      }
    }
    ask.sort();
    return ad.player_id + '|' + offer.join(',') + '|' + (ad.offer_robux || 0) + '|' + ask.join(',') + '|' + rares + robux;
  }

  function newer(a, b) {
    return a.timestamp !== b.timestamp ? a.timestamp > b.timestamp : a.ad_id > b.ad_id;
  }

  // The list without each player's older copies, in the list's own order, and how many copies it held
  function withoutCopies(list) {
    const newest = new Map();
    const keys = new Array(list.length);
    for (let i = 0; i < list.length; i++) {
      const ad = list[i];
      if (!ad) continue;
      const k = (keys[i] = adKey(ad));
      const kept = newest.get(k);
      if (!kept || newer(ad, kept)) newest.set(k, ad);
    }
    const out = list.filter((ad, i) => !ad || newest.get(keys[i]) === ad);
    return { list: out, copies: list.length - out.length };
  }

  function publishCounts(list) {
    if (!Array.isArray(list)) return; // (not a page with trade ads, or not loaded yet)
    if (list === counted && list.length === countedLength) return; // (unchanged: Rolimon's swaps the list on each filter)
    counted = list;
    countedLength = list.length;
    const counts = new Map();
    for (const ad of list) {
      const id = ad && ad.player_id;
      if (Number.isSafeInteger(id) && id > 0) counts.set(id, (counts.get(id) || 0) + 1);
    }
    let text = '';
    for (const [id, n] of counts) text += id + ':' + n + ',';
    document.documentElement.setAttribute(COUNTS, text);
  }

  // Just before Rolimon's draws a page: the list in the Robux limits, less the copies and the hidden players' ads (a new
  // list), and its page buttons counting those
  function prune() {
    const list = pageList();
    if (!Array.isArray(list)) return;
    const marks = readMarks();
    if (list !== shown) full = list; // (a list Rolimon's filters just built)
    else if (!marks.changed) return; // (a page turn: the list is right already)
    const ranged = robuxMin !== null || robuxMax !== null ? full.filter(inRobuxRange) : full;
    if (dupesAllowed) {
      const once = withoutCopies(ranged);
      document.documentElement.setAttribute(DUPES_COUNT, String(once.copies));
      base = dupesOn ? once.list : ranged;
    } else {
      document.documentElement.removeAttribute(DUPES_COUNT);
      base = ranged;
    }
    shown = hide.size ? base.filter((ad) => !(ad && hide.has(ad.player_id))) : base;
    /* eslint-disable no-undef */
    displayable_trade_ads = shown;
    const pages = Math.max(1, Math.ceil(shown.length / item_display_count));
    if (marks.filtersChanged || page_number > pages) page_number = marks.filtersChanged ? 1 : pages;
    for (const sel of ['#pagination_control_top', '#pagination_control_bottom']) {
      const pager = jQuery(sel);
      if (!pager.length || !pager.data('pagination')) continue;
      pager.pagination('updateItems', shown.length);
      pager.pagination('drawPage', page_number);
    }
    /* eslint-enable no-undef */
    publishCounts(base);
  }

  function wrap() {
    if (wrapped) return;
    let render;
    try {
      render = typeof render_current_trade_ad_page === 'function' ? render_current_trade_ad_page : null; // eslint-disable-line no-undef
    } catch (e) {}
    if (!render) return;
    wrapped = true;
    document.documentElement.setAttribute(WORLD, '1');
    // (Rolimon's calls it by its global name, from its filters and its page buttons: they all come here now)
    window.render_current_trade_ad_page = function () {
      try {
        prune();
      } catch (e) {
        console.error('[RoTrading Utilities]', e);
      }
      return render.apply(this, arguments);
    };
  }

  // Whether Rolimon's can be asked to draw the page again: its list of ads is set up (mixer, made just before its first
  // page is drawn)
  function canDraw() {
    try {
      return typeof mixer !== 'undefined' && !!mixer; // eslint-disable-line no-undef
    } catch (e) {
      return false;
    }
  }

  function marksChanged() {
    const html = document.documentElement;
    return (
      hideNow() !== hideText ||
      (!!html && html.getAttribute(DUPES) === '1') !== dupesOn ||
      dupesNow() !== dupesAllowed ||
      ((html && html.getAttribute(ROBUX_RANGE)) || '') !== robuxText
    );
  }

  // the items for the USD, each attribute written only when it changes
  function usdItems() {
    const html = document.documentElement;
    if (!html) return;
    const put = (name, text) => {
      if (html.getAttribute(name) !== text) html.setAttribute(name, text);
    };
    let t = null;
    try {
      t = typeof trade_object !== 'undefined' ? trade_object : null; // eslint-disable-line no-undef
    } catch (e) {}
    if (t && Array.isArray(t.item_slots) && typeof t.num_offers === 'number') {
      const keys = (list) => list.filter((k) => typeof k === 'string' && /^\d+:\d+$/.test(k)).join(',');
      put(TRADE_ITEMS, keys(t.item_slots.slice(0, t.num_offers)) + '|' + keys(t.item_slots.slice(t.num_offers)));
    }
    // the player whose inventory the trade calculator shows (My Inventory or Other Player: Rolimon's live_player_assets,
    // while it hides the items they don't own; '' on All Items), for the Not For Trade tags (src/rolimons/items/not-for-trade.js)
    if (CALC_PAGE) {
      let p = '';
      try {
        if (hide_unowned_items && live_player_assets && Number.isInteger(live_player_assets.playerId)) p = String(live_player_assets.playerId); // eslint-disable-line no-undef
      } catch (e) {}
      put(INV_PLAYER, p);
    }
    // the dynamic heads of the inventory the calculator or the creator shows: each one's bundle and the old asset id
    // Rolimon's lists it under in a player's asking list (Super Super Happy Face: bundle 158380697314856, asset 494291269;
    // the cards are by bundle, "2:<bundle id>"), from Rolimon's own maps (the calculator's asset_id_item_key_map, the
    // creator's inventory_asset_item_key_map), for the Not For Trade and asking tags (src/rolimons/items/not-for-trade.js)
    if (CALC_PAGE || CREATE_PAGE) {
      const heads = [];
      try {
        const map = CALC_PAGE ? asset_id_item_key_map : inventory_asset_item_key_map; // eslint-disable-line no-undef
        const assets = live_player_assets && live_player_assets.playerAssets; // eslint-disable-line no-undef
        if (map && assets) {
          for (const id in assets) {
            const key = /^\d{1,20}$/.test(id) ? map[id] : null;
            if (typeof key === 'string' && /^2:\d{1,20}$/.test(key)) heads.push(key.slice(2) + ':' + id);
          }
        }
      } catch (e) {}
      put(HEAD_ASSETS, heads.join(','));
    }
    let owned = null;
    try {
      owned = typeof live_player_assets !== 'undefined' && live_player_assets ? live_player_assets.playerAssets : null; // eslint-disable-line no-undef
    } catch (e) {}
    if (owned && typeof owned === 'object') {
      const list = [];
      for (const id in owned) if (/^\d{1,20}$/.test(id)) list.push(id + ':' + (Array.isArray(owned[id]) ? owned[id].length : 1));
      put(PLAYER_ITEMS, list.join(','));
    }
    // a player's Inventory History: the day shown and that day's items, each with its copies (player_assets: an asset id
    // -> one entry a copy; asset_snapshot_timestamp: the day's 00:00 UTC in s)
    if (HISTORY_PAGE) {
      let snap = null;
      let when = null;
      try {
        snap = typeof player_assets !== 'undefined' ? player_assets : null; // eslint-disable-line no-undef
        when = typeof asset_snapshot_timestamp !== 'undefined' ? asset_snapshot_timestamp : null; // eslint-disable-line no-undef
      } catch (e) {}
      if (snap && typeof snap === 'object' && Number.isFinite(when)) {
        const list = [];
        for (const id in snap) if (/^\d{1,20}$/.test(id)) list.push(id + ':' + (Array.isArray(snap[id]) ? snap[id].length : 1));
        put(HISTORY_ITEMS, Math.floor(when / 86400) * 86400000 + '|' + list.join(','));
      }
    }
  }

  // ---------- the values: Rolimon's or RoUtility's ----------
  let valuesKind = null; // 'ads', 'create', 'calc', 'deals', 'player', 'history', 'catalog', 'itemtable', 'projected', 'item'
  //                        or 'sales' once its tables (or its numbers) are there
  let valuesText = ''; // the attribute as last put into the tables ('' = Rolimon's own)
  let readText = null; // the attribute valuesMap was read from
  let valuesMap = null; // RoUtility's values while they're the ones shown (null: Rolimon's)
  let searchText = null; // the attribute as last put into the site's search
  const kept = new Map(); // a table's key -> [Rolimon's Value, Rolimon's Value or RAP]
  const ownText = new Map(); // a number drawn in the page's own HTML -> [Rolimon's words, its classes]
  const CATALOG_PAGE = /^\/catalog\/?$/.test(location.pathname);
  const ITEMTABLE_PAGE = /^\/itemtable\/?$/.test(location.pathname);
  const PROJECTED_PAGE = /^\/projecteditems\/?$/.test(location.pathname);
  const ITEM_PAGE = /^\/(item|bundle)\/(\d{1,20})(?:\/|$)/.exec(location.pathname);
  const SALES_PAGE = /^\/itemsales\/(\d{1,20})(?:\/|$)/.exec(location.pathname);

  /* eslint-disable no-undef */
  function kindOf() {
    try {
      // (Inventory History: its item_list as a player's, only that day's items)
      if (HISTORY_PAGE) return typeof build_mixer_asset_list === 'function' && typeof get_value_and_rap_now === 'function' && typeof item_list === 'object' && item_list ? 'history' : null;
      if (CATALOG_PAGE && typeof filter_control_handler === 'function' && Array.isArray(item_array) && item_details && typeof item_details === 'object') return 'catalog';
      if (ITEMTABLE_PAGE && typeof render_value_changers_note === 'function' && item_details && typeof item_details === 'object') return 'itemtable';
      if (PROJECTED_PAGE && typeof filter_control_handler === 'function' && Array.isArray(item_array) && item_details && typeof item_details === 'object') return 'projected';
      if (ITEM_PAGE && ((typeof item_details_data === 'object' && item_details_data) || (typeof bundle_details_data === 'object' && bundle_details_data))) return 'item';
      if (SALES_PAGE && salesBox()) return 'sales';
      if (typeof generate_full_trade_ads === 'function' && item_details && typeof item_details === 'object') return 'ads';
      if (CREATE_PAGE && typeof calculate_trade_object_totals === 'function' && item_details && typeof item_details === 'object') return 'create';
      // (the trade calculator has calculate_trade_object_totals too, and its own columns: told apart by its page and its
      // own function)
      if (CALC_PAGE && typeof trade_calculator_item_key_from_asset_id === 'function' && item_details && typeof item_details === 'object') return 'calc';
      if (DEALS_PAGE && typeof generate_item_array_from_item_activity === 'function' && typeof recalculate_and_draw_item_grid === 'function' && item_details && typeof item_details === 'object' && item_activity && typeof item_activity === 'object') return 'deals';
      if (typeof calculate_player_stats_from_assets === 'function' && typeof item_list === 'object' && item_list) return 'player';
    } catch (e) {}
    return null;
  }

  // Each row's Value (and, with def, its Value or else its RAP) from RoUtility's (map), or Rolimon's own (no map)
  function patchRows(table, map, slot, def, rap, find) {
    for (const k in table) {
      const row = table[k];
      if (!Array.isArray(row)) continue;
      let own = kept.get(k);
      if (!own) kept.set(k, (own = [row[slot], def >= 0 ? row[def] : undefined]));
      let value = own[0];
      let either = own[1];
      if (map) {
        const v = find(k, row, map);
        value = Number.isFinite(v) && v > 0 ? v : null;
        if (def >= 0) either = value != null ? value : own[0] == null ? own[1] : row[rap];
      }
      if (row[slot] !== value) row[slot] = value;
      if (def >= 0 && row[def] !== either) row[def] = either;
    }
  }
  // a player's item_list (their page, their Inventory History): by asset id; a dynamic head ([11] 2, [12] its bundle's
  // id) by its bundle, else by its old face's id, as on every other page
  const byId = (k, row, map) => {
    if (row[11] === 2 && row[12] != null && map['b' + row[12]] != null) return map['b' + row[12]];
    return map[k];
  };
  // the trade ads pages' table (by asset id: [9] 2 for a dynamic head, [10] its bundle's id): the same rule
  const byAd = (k, row, map) => {
    if (row[9] === 2 && row[10] != null && map['b' + row[10]] != null) return map['b' + row[10]];
    const m = /^(\d):(\d{1,20})$/.exec(k);
    if (m) return m[1] === '1' ? map[m[2]] : m[1] === '2' ? map['b' + m[2]] : undefined;
    return map[k];
  };
  // keys "<type>:<id>" with nothing else known of a dynamic head than its bundle (the catalog, the item table, the
  // projected items: their row's [11] is something else)
  const byBundle = (k, row, map) => {
    const m = /^(\d):(\d{1,20})$/.exec(k);
    return m ? map[(m[1] === '2' ? 'b' : '') + m[2]] : undefined;
  };
  // the creator's keys: "1:<asset id>", "2:<bundle id>" (a dynamic head: RoUtility lists it under its old face, with its
  // bundle's id; [11] is that face's asset id)
  const byKey = (k, row, map) => {
    const m = /^(\d):(\d{1,20})$/.exec(k);
    if (!m) return undefined;
    if (m[1] !== '2') return map[m[2]];
    const v = map['b' + m[2]];
    return v != null ? v : map[String(row[11])];
  };
  // the calculator's keys, the same, but its row has no old asset id: Rolimon's asset_id_item_key_map has it (that old
  // face's asset id -> "2:<bundle id>"), turned round once
  let formerIds = null;
  const byCalcKey = (k, row, map) => {
    const m = /^(\d):(\d{1,20})$/.exec(k);
    if (!m) return undefined;
    if (m[1] !== '2') return map[m[2]];
    const v = map['b' + m[2]];
    if (v != null) return v;
    if (!formerIds) {
      formerIds = {};
      try {
        const ids = typeof asset_id_item_key_map === 'object' && asset_id_item_key_map ? asset_id_item_key_map : {};
        for (const a in ids) if (typeof ids[a] === 'string' && ids[a].startsWith('2:')) formerIds[ids[a]] = a;
      } catch (e) {}
    }
    return formerIds[k] != null ? map[formerIds[k]] : undefined;
  };

  // MixItUp draws a card again only when its numbers changed (and Rolimon's hands it the same cards otherwise)
  function dirty(mix) {
    try {
      if (mix && typeof mix.configure === 'function') mix.configure({ data: { dirtyCheck: true } });
    } catch (e) {}
  }

  function redraw(kind) {
    if (kind === 'ads') {
      generate_full_trade_ads(); // (Rolimon's list of every ad, with each side's Value, made again from the table)
      if (!canDraw()) return; // (Rolimon's hasn't drawn yet: it takes the new list itself)
      mixer_trade_ads = trade_ads_full;
      dirty(mixer);
      filter_control_handler(); // (its filters and sort on the new list, the page you're on kept, then drawn: prune() first)
    } else if (kind === 'create') {
      if (typeof item_array !== 'undefined' && Array.isArray(item_array) && typeof mixer_catalog !== 'undefined' && mixer_catalog) {
        // (a new object for each item whose numbers change, so only its card is drawn again: dirtyCheck can't see a change
        // made to the same object)
        for (let n = 0; n < item_array.length; n++) {
          const e = item_array[n];
          const row = item_details[e.key];
          if (!row) continue;
          const words = row[3] > 0 ? number_to_string_with_commas(row[3]) : '-';
          if (e.value !== row[5] || e.display_value !== words) item_array[n] = Object.assign({}, e, { value: row[5], display_value: words });
        }
        dirty(mixer_catalog);
        filter_control_handler_catalog(); // (its list made again from item_array, sorted, and drawn)
      }
      if (typeof live_player_assets !== 'undefined' && live_player_assets && live_player_assets.playerAssets && typeof mixer_inventory !== 'undefined' && mixer_inventory) {
        build_mixer_asset_list(live_player_assets.playerAssets, live_player_assets.holds);
        dirty(mixer_inventory);
        filter_control_handler_inventory();
        do_mixer_inventory(); // (its filter draws the cards only when the filters changed)
      }
      if (typeof trade_object !== 'undefined' && trade_object) {
        calculate_trade_object_totals();
        display_trade_totals();
      }
    } else if (kind === 'calc') {
      // (Rolimon's hasn't drawn yet: its own first draw makes its cards and totals from the table)
      if (typeof mixer === 'undefined' || !mixer || !Array.isArray(item_array)) return;
      // (a new object for each item whose numbers change, as the creator's catalog above)
      for (let n = 0; n < item_array.length; n++) {
        const e = item_array[n];
        const row = e && item_details[e.key];
        if (!row) continue;
        const words = row[16] > 0 ? number_to_string_with_commas(row[16]) : '-';
        if (e.value !== row[22] || e.display_value !== words) item_array[n] = Object.assign({}, e, { value: row[22], display_value: words });
      }
      dirty(mixer);
      filter_control_handler(); // (its list made again from item_array, sorted, the page you're on kept, and drawn)
      if (typeof trade_object !== 'undefined' && trade_object) {
        calculate_trade_object_totals();
        display_trade_totals(); // (and its gain/loss bar)
      }
    } else if (kind === 'player') {
      const a = typeof live_player_assets !== 'undefined' ? live_player_assets : null;
      if (!a || !a.playerAssets) return; // (not read yet: Rolimon's works it out from the table itself)
      if (!a.playerPrivacyEnabled) {
        const t = calculate_player_stats_from_assets(a.playerAssets);
        show_player_totals(t.value, t.rap, t.num_limiteds);
      }
      if (typeof mixer === 'undefined' || !mixer) return;
      mixer_asset_list = []; // (its build adds to the list)
      build_mixer_asset_list(a.playerAssets, a.holds);
      dirty(mixer);
      filter_control_handler();
      do_mixer(); // (its filter draws the cards only when the filters changed)
    } else if (kind === 'deals') {
      if (typeof mixer !== 'undefined' && mixer) dirty(mixer); // (Rolimon's has it on already)
      recalculate_and_draw_item_grid(); // (its cards' objects made again from the table; drawn once its mixer is made)
    } else if (kind === 'history') {
      // (Rolimon's inventoryhistory6.js: Value Now is that day's items at today's values, its sorting and Value filter
      // by Value or else RAP; Value Then is the player's Value that day, Rolimon's record, and stays)
      if (typeof mixer === 'undefined' || !mixer) return; // (not drawn yet: Rolimon's works it out from the table itself)
      player_value_now = 0; // (its sum adds to them)
      player_rap_now = 0;
      show_player_totals(chart_data);
      mixer_asset_list = [];
      build_mixer_asset_list(player_assets);
      dirty(mixer);
      filter_control_handler();
      do_mixer();
    } else if (kind === 'catalog' || kind === 'projected') {
      // (its cards' objects made from the table as the page loads: a new object for each card whose numbers change; the
      // catalog: value the Value or else the RAP, which its sorting and Value filters use, display_value its card's;
      // the projected items: value the card's, "-" for none)
      if (typeof mixer === 'undefined' || !mixer || !Array.isArray(item_array)) return;
      for (let n = 0; n < item_array.length; n++) {
        const e = item_array[n];
        const row = e && item_details[e.key];
        if (!row) continue;
        const next = kind === 'catalog' ? { value: row[22], display_value: row[16] > 0 ? number_to_string_with_commas(row[16]) : '-' } : { value: row[4] > 0 ? row[4] : '-' };
        if (Object.keys(next).some((f) => e[f] !== next[f])) item_array[n] = Object.assign({}, e, next);
      }
      dirty(mixer);
      filter_control_handler(); // (its list made again from item_array, sorted, the page you're on kept, and drawn)
    } else if (kind === 'itemtable') {
      itemTableRows();
    }
  }

  // The item table (rolimons.com/itemtable, Rolimon's itemtable9.js): a DataTables table, its rows made once from the
  // table as the page loads: each row's Default Value, Value, Valuation, Value/Price and Value/RAP made again as Rolimon's
  // makes them (its sorting, its Valued Only and Value filters then use them), the page you're on kept
  function itemTableRows() {
    if (typeof item_table === 'undefined' || !item_table || typeof item_table.rows !== 'function') return;
    let changed = false;
    item_table.rows().every(function () {
      const d = this.data();
      if (!Array.isArray(d)) return;
      const key = (/\/bundle\//.test(String(d[1])) ? '2:' : '1:') + d[25];
      const r = item_details[key];
      if (!r) return;
      const best = r[5] > 0 ? r[5] : '-';
      const value = r[16] > 0 ? r[16] : '-';
      const either = r[22];
      const next = [either, value, value !== '-' ? (r[23] == 1 ? 'RAP-Based' : 'Proof-Based') : '-', either === '-' || best === '-' ? '-' : (either / best).toFixed(2), value === '-' || r[8] == 0 ? '-' : (value / r[8]).toFixed(2)];
      if (next.every((x, i) => d[5 + i] === x)) return;
      const row = d.slice();
      for (let i = 0; i < next.length; i++) row[5 + i] = next[i];
      this.data(row);
      changed = true;
    });
    if (changed) item_table.draw(false);
  }

  // A number Rolimon's draws in the page's own HTML (an item's or a bundle's page: its Value box; Item Sales: Current
  // Value; a player's Wishlist cards): RoUtility's value there while they're shown (for none, Rolimon's own words for none
  // there: "Not Assigned" on an item's page, "-" on the Wishlist's cards), else Rolimon's words as they were. cls: the
  // class Rolimon's gives a number that is a value (the Wishlist's text-info)
  function setNumber(el, v, none, cls) {
    if (!el) return;
    let own = ownText.get(el);
    if (!own) ownText.set(el, (own = [el.textContent, cls ? el.classList.contains(cls) : false]));
    const words = valuesMap ? (v > 0 ? v.toLocaleString('en-US') : none) : own[0];
    if (el.textContent !== words) el.textContent = words;
    if (cls) {
      const on = valuesMap ? v > 0 : own[1];
      if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
    }
  }
  const rtOf = (key) => {
    const v = valuesMap ? valuesMap[key] : null;
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  function salesBox() {
    for (const h of document.querySelectorAll('.top-stat-header')) if (h.textContent.trim() === 'Current Value') return h.nextElementSibling;
    return null;
  }
  // done on every pass (cheap, and nothing changed when nothing needs to): the page's own HTML may come after the switch
  function pageNumbers(kind) {
    if (kind === 'item') {
      const box = [...document.querySelectorAll('.value-stat-header')].find((h) => h.textContent.trim() === 'Value');
      const data = box && box.parentElement.querySelector('.value-stat-data');
      const bundle = ITEM_PAGE[1] === 'bundle' ? (typeof bundle_details_data === 'object' && bundle_details_data) || {} : null;
      // (a dynamic head's old face's page: its bundle's first, as on its bundle's page and everywhere else)
      const item = !bundle && typeof item_details_data === 'object' && item_details_data ? item_details_data : {};
      const moved = item.migrated_to_bundle_id != null ? rtOf('b' + item.migrated_to_bundle_id) : null;
      setNumber(data, bundle ? rtOf('b' + ITEM_PAGE[2]) || rtOf(String(bundle.migrated_from_asset_id)) : moved || rtOf(ITEM_PAGE[2]), 'Not Assigned');
    } else if (kind === 'sales') {
      setNumber(salesBox(), rtOf(SALES_PAGE[1]), 'Not Assigned');
    } else if (kind === 'player') {
      // the Wishlist (its cards in the page's HTML: name, picture, RAP, Value), from the same table as the inventory
      for (const card of document.querySelectorAll('.wishlist_slider_card')) {
        const a = card.querySelector('a[href^="/item/"], a[href^="/bundle/"]');
        const rows = card.querySelectorAll('.wishlist_slider_info_section > a.d-flex');
        const m = a && /^\/(item|bundle)\/(\d{1,20})/.exec(a.getAttribute('href'));
        const number = rows[1] && rows[1].querySelector('.wishlist_stat_data');
        if (!m || !number) continue;
        const row = m[1] === 'item' ? item_list[m[2]] : null;
        setNumber(number, row ? row[3] : rtOf('b' + m[2]), '-', 'text-info');
      }
    }
  }

  // The site's search (Rolimon's search13.js, on every page): its item results (global_search_all_items_array, read
  // from Rolimon's item list when the search is first opened: value and display_value its card's Value, default_value
  // the Value or else the RAP, which orders them): a new object for each whose numbers change, then drawn again
  function searchItems(draw) {
    let all = null;
    try {
      all = typeof global_search_all_items_array !== 'undefined' ? global_search_all_items_array : null;
    } catch (e) {}
    if (!Array.isArray(all) || !all.length) return;
    const commas = typeof global_search_number_to_string_with_commas === 'function' ? global_search_number_to_string_with_commas : (n) => n.toLocaleString('en-US');
    let changed = false;
    for (let n = 0; n < all.length; n++) {
      const e = all[n];
      if (!e || typeof e !== 'object') continue;
      const own = e.rb_own || [e.value, e.display_value, e.default_value];
      let next = own;
      if (valuesMap) {
        const v = rtOf(e.item_type === 2 ? 'b' + e.id : String(e.id));
        next = v ? [v, commas(v), v] : ['-', '-', e.rap];
      }
      if (e.value !== next[0] || e.display_value !== next[1] || e.default_value !== next[2]) {
        all[n] = Object.assign({}, e, { value: next[0], display_value: next[1], default_value: next[2], rb_own: own });
        changed = true;
      }
    }
    if (!changed || !draw) return;
    if (typeof global_item_search_mixer !== 'undefined' && global_item_search_mixer) {
      dirty(global_item_search_mixer);
      global_item_search_filter_control_handler();
    }
  }
  let searchWrapped = false;
  function searchWrap() {
    if (searchWrapped || typeof global_item_search_add_items !== 'function') return;
    searchWrapped = true;
    const add = global_item_search_add_items;
    // (called by its global name when the search's list comes, its results drawn right after)
    window.global_item_search_add_items = function () {
      const out = add.apply(this, arguments);
      try {
        searchItems(false);
      } catch (e) {}
      return out;
    };
  }

  // A player's page: the point Rolimon's adds to their Value chart for now stays Rolimon's own Value (the chart is
  // Rolimon's record of their Value over time: RoUtility has none), whichever values the page shows
  let chartWrapped = false;
  function playerChart() {
    if (chartWrapped || typeof add_new_point_to_chart_data !== 'function') return;
    chartWrapped = true;
    const add = add_new_point_to_chart_data;
    window.add_new_point_to_chart_data = function (when, value, rap, count) {
      try {
        const owned = live_player_assets && live_player_assets.playerAssets;
        if (valuesMap && owned) {
          value = 0;
          for (const id in owned) {
            const row = item_list[id];
            if (!row) continue;
            const own = kept.get(id);
            value += (own ? own[1] : row[5]) * owned[id].length; // (Rolimon's Value or else RAP)
          }
        }
      } catch (e) {}
      return add.call(this, when, value, rap, count);
    };
  }

  // The deals (rolimons.com/deals, Rolimon's deals6.js): its cards are drawn from the objects its
  // generate_item_array_from_item_activity makes from the table (each item's price, RAP, Value or else RAP, and Deal %,
  // which its sorting and its Hide Deals Below filter use), and MixItUp draws a card again only when its object changes;
  // but a card's Value row is read from the table itself, so a card whose Value changed while those numbers didn't (an
  // item RoUtility doesn't value, whose Rolimon's value was its RAP) would keep its old Value row. So each object also
  // carries the Value its card shows (rb_value). From the start, whichever values are shown: its first draw has it
  // already (otherwise every card would be drawn again at the first switch).
  let dealsWrapped = false;
  function dealsObjects() {
    if (dealsWrapped) return;
    const make = typeof generate_item_array_from_item_activity === 'function' ? generate_item_array_from_item_activity : null;
    if (!make) return;
    dealsWrapped = true;
    // (Rolimon's calls it by its global name: as the page loads, from its polling and its RAP/Value switch)
    window.generate_item_array_from_item_activity = function () {
      const list = make.apply(this, arguments);
      try {
        for (const card of list) {
          const row = card && item_details[card.key];
          if (card) card.rb_value = row ? row[5] : null;
        }
      } catch (e) {}
      return list;
    };
  }

  // The trade calculator's cards while it shows an inventory (My Inventory, or another player's): how many copies of
  // each item, as the ad creator's inventory shows them. The holds Rolimon's calculator already draws (its clock and
  // "x<on hold>", as the creator's); the copies it doesn't: the creator's own badge, its style in rolimons.css (the
  // creator's page has it in its own <style>, the calculator's not). Rolimon's calls update_visible_calculator_hold_tags
  // after every drawing of its cards (mixer.dataset), so the badges follow it there.
  let calcWrapped = false;
  function calcCopies() {
    if (calcWrapped || typeof update_visible_calculator_hold_tags !== 'function') return;
    const holds = update_visible_calculator_hold_tags;
    calcWrapped = true;
    window.update_visible_calculator_hold_tags = function () {
      const out = holds.apply(this, arguments);
      try {
        const counts = {};
        const assets = hide_unowned_items && live_player_assets && live_player_assets.playerAssets;
        if (assets) {
          for (const id in assets) {
            const key = trade_calculator_item_key_from_asset_id(id);
            if (key != null && Array.isArray(assets[id])) counts[key] = (counts[key] || 0) + assets[id].length;
          }
        }
        for (const card of item_grid_container.querySelectorAll('[data-ref="item"][data-item-key]')) {
          const n = counts[card.getAttribute('data-item-key')] || 0;
          const box = card.querySelector('.hold_item_tag_container');
          let tag = card.querySelector('.rb-copies');
          if (n < 2 || !box) {
            if (tag) tag.remove();
            continue;
          }
          if (!tag) {
            tag = document.createElement('span');
            tag.className = 'rounded player-item-quantity rb-copies';
          }
          if (tag.textContent !== 'x' + n) tag.textContent = 'x' + n;
          if (box.nextSibling !== tag) box.after(tag);
        }
      } catch (e) {}
      return out;
    };
    // (cards drawn before the wrapping: once now)
    try {
      window.update_visible_calculator_hold_tags();
    } catch (e) {}
  }

  function values() {
    const html = document.documentElement;
    if (!html) return;
    const text = html.getAttribute(RT_VALUES) || '';
    if (text !== readText) {
      let map = null;
      if (text) {
        try {
          map = JSON.parse(text);
        } catch (e) {}
        if (!map || typeof map !== 'object') return;
      }
      readText = text;
      valuesMap = map;
    }
    // the site's search, on every page
    searchWrap();
    if (text !== searchText) {
      searchText = text;
      searchItems(true);
    }
    const kind = valuesKind || (valuesKind = kindOf());
    if (!kind) return;
    if (kind === 'deals') dealsObjects();
    if (kind === 'calc') calcCopies();
    if (kind === 'player') playerChart();
    if (html.getAttribute(VALUES_OK) !== kind) html.setAttribute(VALUES_OK, kind);
    if (text !== valuesText) {
      valuesText = text;
      const map = valuesMap;
      if (kind === 'ads') patchRows(item_details, map, 3, -1, 2, byAd);
      else if (kind === 'create') patchRows(item_details, map, 3, 5, 1, byKey);
      else if (kind === 'calc') patchRows(item_details, map, 16, 22, 8, byCalcKey);
      else if (kind === 'deals') patchRows(item_details, map, 5, 6, 2, byKey); // (its [5] the Value, [6] the Value or else the RAP)
      else if (kind === 'catalog' || kind === 'itemtable') patchRows(item_details, map, 16, 22, 8, byBundle); // (the calculator's columns)
      else if (kind === 'projected') patchRows(item_details, map, 4, -1, 2, byBundle); // (its [4] the Value)
      else if (kind === 'player' || kind === 'history') patchRows(item_list, map, 3, 5, 2, byId);
      if (kind !== 'item' && kind !== 'sales') redraw(kind);
    }
    pageNumbers(kind);
  }
  /* eslint-enable no-undef */

  function onChange() {
    queued = false;
    try {
      usdItems();
    } catch (e) {
      console.error('[RoTrading Utilities]', e);
    }
    try {
      tips();
    } catch (e) {
      console.error('[RoTrading Utilities]', e);
    }
    try {
      popovers();
    } catch (e) {
      console.error('[RoTrading Utilities]', e);
    }
    wrap();
    try {
      values();
    } catch (e) {
      console.error('[RoTrading Utilities]', e);
    }
    // (a block, an unblock, Show blocked, the duplicates button or the Robux limits: the page drawn again; prune() reads
    // the change)
    if (wrapped && canDraw() && marksChanged()) window.render_current_trade_ad_page();
    publishCounts(base || pageList());
  }

  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(onChange); // (once a frame at most: Rolimon's redraws the ads after changing the list)
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: [HIDE, DUPES, ROBUX_RANGE, TIP, RT_VALUES, OFF, SETTINGS] }); // (the
  //  document, not <html>: a script run this early may come before <html> exists)
  // (Rolimon's draws its first page when the page has loaded, in a DOMContentLoaded listener of its script: this one,
  // added before that script ran, comes first. The extension reads the blocked list as the page starts loading, so the
  // first page is usually drawn full; if the list comes later, the page is drawn again as it comes, in the next frame)
  // (and the values put in the tables then too, before Rolimon's makes its cards from them)
  // (capture: before Rolimon's also when this started a few ms after the page did, the person's answer read first in the
  // public copy; done at once when the page had been read by then, its first page drawn again by onChange if it must be)
  const loaded = () => {
    wrap();
    try {
      values();
    } catch (e) {
      console.error('[RoTrading Utilities]', e);
    }
  };
  document.addEventListener('DOMContentLoaded', loaded, true);
  if (document.readyState !== 'loading') loaded();
});
