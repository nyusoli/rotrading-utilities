// RoUtility's USD values beside Rolimon's Value and RAP: on trade ads, item cards, the item pop-up, the ad creator, the
// calculator, the deals, and players' stats and inventories.
//
// The values are the background's copy of RoUtility's catalog (`usd:v2`); this file asks nobody else. Everything is
// added to what Rolimon's drew, in place: a pass changes only what isn't right yet, never a card drawn again.
// RB.usd.get(key) is an item's USD, by asset id, or "b<bundle id>" for a dynamic head.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.usd = (function () {
  const KEY = 'usd:v2'; // (src/background/service-worker.js)
  const OFF_ATTR = 'data-rb-usd-off'; // (on <html> while the USD is off: src/rolimons/page-world/page-usd-chart.js, in the page's world)
  const FRESH = 10 * 60e3; // ms before asking the background for a newer copy
  const RETRY = 60e3; // ms between two asks when one didn't bring one
  const MAX_AGE = 24 * 3600e3; // ms: an older copy isn't shown (src/rolimons/values/values-switch.js the same for RoUtility's values)
  const usable = (c) => !!c && !!c.map && Date.now() - c.t < MAX_AGE;
  const GOLD = 'rb-usd'; // (the class of every golden amount: rolimons.css)
  let data = null; // { t, map } (none while the USD is off)
  let read = false; // (the stored copy, and the settings, have been looked for)
  let off = false; // (the USD off, as this page was first drawn: RB.settings.usd('roli'))
  let askedAt = 0;
  let known;
  const ready = new Promise((r) => (known = r)); // (resolved once read: src/rolimons/items/item-page.js, src/rolimons/values/usd-chart.js wait for it)

  let historyStats = true; // (Inventory History's USD Then and Now: the settings' switch, as the page was first drawn)
  let newer = null; // (a copy that came before the settings were read)
  try {
    // (the settings first: what's shown hangs on them; src/shared/settings.js, loaded before this)
    // (with the USD off nothing waits for the copy: a player's stats are left as Rolimon's as soon as that's known)
    const copy = chrome.storage.local.get(KEY);
    copy.catch(() => {});
    RB.settings.ready.then(() => (RB.settings.usd('roli') ? copy : null)).then(
      (o) => {
        off = !RB.settings.usd('roli');
        historyStats = RB.settings.on('roli-usd-history');
        // (the pop-up's USD switch: no change here while "RoUtility on Rolimon's" is off, so not loaded again for it then)
        if (RB.settings.on('roli-routility')) RB.settings.reloadOn(['usd']);
        if (off) document.documentElement.setAttribute(OFF_ATTR, '');
        read = true;
        // (the newest copy: the stored one, or one that came while the settings were read)
        const copies = [o && o[KEY], newer].filter(usable).sort((a, b) => b.t - a.t);
        if (!off && copies.length) data = copies[0];
        newer = null;
        known();
        early(); // (a player's page: its stats placed now if the page has come that far)
        RB.schedule();
      },
      () => {
        read = true;
        known();
        early();
      }
    );
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[KEY] || !usable(changes[KEY].newValue)) return;
      if (!read) return void (newer = changes[KEY].newValue); // (whether it's shown isn't known yet)
      if (off) return;
      data = changes[KEY].newValue;
      RB.schedule();
    });
  } catch (e) {
    read = true; // (the extension was reloaded under the page)
    known();
  }

  // The USD switched the other way than this page was drawn with (the pop-up's switch, or the settings' "RoUtility on
  // Rolimon's"): the page loaded again to be drawn the new way (taking the USD out of Rolimon's rows, tooltips and stats
  // where it was put in, or putting it in where the page was left as Rolimon's, isn't done in place), the shown tab at
  // once, a hidden one when it's next shown (not every tab at once: Rolimon's refuses requests that come too fast).
  // Never the trade ad creator or the trade calculator, which may have a trade being put together: they follow the
  // switch the next time they're opened. Turned back before it was shown: nothing to do. (src/shared/settings.js
  // reloadOn.) Inventory History likewise for its USD Then and Now.
  const KEEP = RB.SEL.createPage.test(location.pathname) || /^\/tradecalculator\/?$/.test(location.pathname);
  RB.settings.reloadOn(['roli-routility'], KEEP);
  if (/^\/history\/\d{1,20}(?:\/|$)/.test(location.pathname)) RB.settings.reloadOn(['roli-usd-history']);

  function refresh() {
    // (and nothing asked once the USD is switched off since: the creator and the calculator aren't loaded again for it)
    if (!read || off || !RB.settings.usd('roli')) return;
    const now = Date.now();
    if (data && now - data.t < FRESH) return;
    if (now - askedAt < RETRY) return;
    askedAt = now;
    try {
      chrome.runtime.sendMessage({ type: 'usd' }).catch(() => {});
    } catch (e) {} // (the extension was reloaded under the page)
  }

  // RoUtility's USD of an item (its asset id): a number, null when they have none, undefined while none is loaded
  function get(id) {
    if (!data) return undefined;
    const v = data.map[String(id)];
    return typeof v === 'number' && v > 0 ? v : null;
  }

  function fmt(n) {
    if (n == null || !(n > 0)) return '-';
    const cents = Math.max(1, Math.round(n * 100));
    if (cents < 1000) return '$' + (cents / 100).toFixed(2);
    return '$' + Math.round(n).toLocaleString('en-US');
  }

  const UNITS = [
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ];
  function abbr(n) {
    if (!(n >= 10000)) return Math.round(n).toLocaleString('en-US');
    n = Math.floor(n);
    for (let i = UNITS.length - 1; i >= 0; i--) {
      const [unit, sign] = UNITS[i];
      if (i > 0 && n >= UNITS[i - 1][0]) continue; // (a bigger unit's)
      // (in whole steps of the unit's last decimal shown, the rest dropped: exact, in whole numbers)
      const d = n >= 100 * unit ? 1 : 2;
      const step = unit / 10 ** d;
      const q = (n - (n % step)) / step;
      return (q / 10 ** d).toFixed(d).replace(/\.?0+$/, '') + sign;
    }
  }
  // a number's words shortened: "69,999" "69.99K", "$12,345" "$12.34K"
  const shortOf = (words) => (words[0] === '$' ? '$' : '') + abbr(Number(words.replace(/[$,]/g, '')));
  // n from 10,000 shortened as abbr, with `most` decimals at most (1 to 3), still rounded down
  function abbrTo(n, most) {
    n = Math.floor(n);
    for (let i = UNITS.length - 1; i >= 0; i--) {
      const [unit, sign] = UNITS[i];
      if (i > 0 && n >= UNITS[i - 1][0]) continue;
      const step = unit / 10 ** most;
      const q = (n - (n % step)) / step;
      return (q / 10 ** most).toFixed(most).replace(/\.?0+$/, '') + sign;
    }
  }
  // A deals number's shortened words, the most digits first: up to three decimals, each shorter than the whole words,
  // down to shortOf's (always last: shown where none fits). "2,074,999" ["2.074M", "2.07M"], "107,399,999" ["107.399M",
  // "107.39M", "107.3M"], "217,399" ["217.3K"] (its "217.39K" no shorter than "217,399"), "2,800,000" ["2.8M"]
  function shortForms(words) {
    const sign = words[0] === '$' ? '$' : '';
    const n = Number(words.replace(/[$,]/g, ''));
    const least = shortOf(words);
    const out = [];
    for (let d = 3; d >= 1; d--) {
      const f = sign + abbrTo(n, d);
      if (f === least) break;
      if (f.length < words.length && !out.includes(f)) out.push(f);
    }
    out.push(least);
    return out;
  }
  // a USD amount on a deals card: fmt's, shortened from $10,000 ("$15K"; shown whole where it fits: dealNumbers)
  const fmtShort = (n) => (n != null && n >= 9999.5 ? shortOf(fmt(n)) : fmt(n));

  // A total of items (asset ids, each copy once): { text, missing: [ids without a USD] }
  function total(ids) {
    let sum = 0;
    let known = 0;
    const missing = [];
    for (const id of ids) {
      const v = get(id);
      if (v == null) missing.push(id);
      else {
        sum += v;
        known++;
      }
    }
    return { text: known ? fmt(sum) : '-', missing };
  }

  const setText = (el, text) => {
    if (el.textContent !== text) el.textContent = text;
  };

  const ITEM_LINK = /\/item\/(\d{1,20})(?:[/?#]|$)/;
  const SELECT = /item_select_handler\(\s*(?:(['"])(?:([0-9]):)?(\d{1,20})\1|(\d{1,20}))\s*,/;
  // its item as the USD copy knows it: an asset id, "b<bundle id>" for a dynamic head (src/background/service-worker.js); null for another type
  function selected(m) {
    if (!m) return null;
    if (m[4]) return m[4];
    if (!m[2] || m[2] === '1') return m[3];
    return m[2] === '2' ? 'b' + m[3] : null;
  }
  // The item an item's picture stands for on a trade ad: Rolimon's in its click (SELECT), Ad History's in data-rb-item
  function itemOf(img) {
    const own = img.getAttribute('data-rb-item');
    if (own) return own;
    return selected(SELECT.exec(img.getAttribute('onclick') || ''));
  }

  // the item's name, from its tooltip's first line (Rolimon's: HTML, "&quot;" for quotes)
  function nameOf(img) {
    const own = img.getAttribute('data-rb-tip');
    if (own) return own.split('\n')[0];
    const t = img.getAttribute('title') || img.getAttribute('data-original-title') || '';
    const first = t.split('<br>')[0];
    const box = document.createElement('textarea');
    box.innerHTML = first;
    return box.value;
  }

  // A tooltip that names the items a total leaves out (they have no USD on RoUtility)
  function missingTip(el, names) {
    if (!names.length) {
      if (el.hasAttribute('data-rb-tip')) el.removeAttribute('data-rb-tip');
      if (el.hasAttribute('title')) el.removeAttribute('title');
      return;
    }
    RB.tip(el, `Not counted, no USD on RoUtility: ${names.join(', ')}`);
  }

  // --- trade ads (Rolimon's on every trade ads page, and Ad History's): a USD row under each side's RAP, and a USD
  // line in each item's tooltip ---
  // (the USD line its own block, lifted a little in rolimons.css)
  const TIP_USD = /<div class="rb-usd-line">USD <span class="rb-usd-tip">[^<]*<\/span><\/div>$/;
  const TIP_NUMS = /<br>(?:Value|VAL) ([^<]*)<br>RAP ([^<]*)/;
  function tradeAds() {
    for (const side of document.querySelectorAll('.ad_side_left, .ad_side_right')) {
      const details = side.querySelector(':scope > .ad_side_details');
      const rap = details && details.querySelector(':scope > .stat_rap');
      if (!rap) continue;
      const ids = [];
      const names = [];
      for (const img of side.querySelectorAll('img.ad_item_img')) {
        const id = itemOf(img);
        if (!id) continue;
        ids.push(id);
        itemTip(img, id);
        if (get(id) == null) names.push(nameOf(img));
      }
      let value = details.querySelector(':scope > .rb-usd-total');
      // (another extension's USD line there already, as some have on Rolimon's cards: not a second one under it)
      if (!value && [...details.children].some((c) => c.textContent.trim() === 'USD')) continue;
      for (const title of details.querySelectorAll(':scope > .stat_title')) toVal(title, details);
      if (!value) {
        value = RB.el('div', { class: `stat_usd ${GOLD} rb-usd-total` });
        rap.after(RB.el('div', { class: 'stat_title rb-usd-title', text: 'USD' }), value);
      }
      const t = total(ids);
      setText(value, t.text);
      missingTip(value, ids.length && t.missing.length < ids.length ? names : []);
    }
  }

  function itemTip(img, id) {
    const text = fmt(get(id));
    if (img.hasAttribute('data-rb-tip-lines')) {
      // (Ad History's: its lines, the USD one golden in src/rolimons/page-world/page-ads-and-values.js)
      const lines = (img.getAttribute('data-rb-tip') || '').split('\n').filter((l) => !l.startsWith('USD '));
      lines.push('USD ' + text);
      RB.tip(img, lines.join('\n'));
      return;
    }
    // Rolimon's: its words in title until its tooltip starts, then in data-original-title (Bootstrap's): the name, then
    // "<br>Value …<br>RAP …" (TIP_NUMS)
    const attr = img.getAttribute('title') ? 'title' : 'data-original-title';
    const words = img.getAttribute(attr);
    if (!words) return;
    const want = words.replace(TIP_USD, '').replace(TIP_NUMS, '<br>Value <span class="rb-val-tip">$1</span><br>RAP <span class="rb-rap-tip">$2</span>') + `<div class="rb-usd-line">USD <span class="rb-usd-tip">${text}</span></div>`;
    if (words !== want) img.setAttribute(attr, want);
  }

  let clicked = null; // [asset id, when]
  addEventListener(
    'click',
    (e) => {
      const el = e.target instanceof Element ? e.target.closest('[onclick*="item_select_handler("]') : null;
      const id = el && selected(SELECT.exec(el.getAttribute('onclick') || ''));
      if (id) clicked = id[0] === 'b' ? null : [id, Date.now()];
    },
    true
  );

  function itemPopup() {
    const modal = document.getElementById('item_select_modal');
    const rap = document.getElementById('item_select_modal_item_rap');
    const link = document.getElementById('item_select_modal_item_profile_button');
    if (!modal || !rap || !link) return;
    // (an item's page, /item/<asset id>, or a bundle's, /bundle/<bundle id>: a dynamic head's, looked up as on the
    // cards, "b<bundle id>")
    const href = link.getAttribute('href') || '';
    const m = ITEM_LINK.exec(href);
    const b = !m && BUNDLE_LINK.exec(href);
    const key = m ? m[1] : b ? 'b' + b[1] : null;
    const titles = rap.parentElement && rap.parentElement.previousElementSibling;
    if (!key || !titles) return;
    if (modal.getAttribute('data-rb-item') !== key) {
      // (another item: its numbers' widths, so its label fitted again)
      modal.setAttribute('data-rb-item', key);
      // (a bundle opened by a click on its picture just now: that picture's asset id)
      if (b && clicked && Date.now() - clicked[1] < 3000) modal.setAttribute('data-rb-asset', clicked[0]);
      else modal.removeAttribute('data-rb-asset');
      for (const l of titles.querySelectorAll(`[${LONG}]`)) fitted.delete(l);
      fitSoon();
    }
    for (const title of titles.children) toVal(title, titles.parentElement);
    let value = document.getElementById('rb_item_select_modal_item_usd');
    if (!value) {
      titles.append(RB.el('div', { class: 'item_select_modal_stat_title rb-usd-title', text: 'USD ' }));
      value = RB.el('div', { class: `item_select_modal_stat_usd ${GOLD}`, id: 'rb_item_select_modal_item_usd' });
      rap.after(value);
    }
    const asset = b && modal.getAttribute('data-rb-asset');
    const usd = get(key);
    setText(value, fmt(usd == null && asset ? get(asset) : usd));
  }

  // --- item cards (Rolimon's "mix_item": the ad creator's inventory and catalog, the trade calculator's, a player's
  // inventory, the catalog, the deals, the projected items): a USD row under the card's Value (or RAP), made from that
  // row so it looks like it. On a player's card with copies, a Total USD row in place of Total RAP (copyTotals below, so
  // the card is no taller); a card with copies but without those rows has the copies' USD in its USD row's tooltip. On
  // the deals' cards the USD takes the place of an empty row at their bottom, so they keep their height ---
  const KEY_ITEM = /^([12]):(\d{1,20})$/; // (Rolimon's keys: "1:<asset id>" for an item, "2:<bundle id>" for a bundle)
  const CLICK_KEY = /mixer_item_click_handler\('([^']+)'/;
  const ROBLOX_LINK = /^https:\/\/www\.roblox\.com\/catalog\/(\d{1,20})(?:[/?#]|$)/;
  const BUNDLE_LINK = /(?:^https:\/\/www\.roblox\.com\/bundles|\/bundle)\/(\d{1,20})(?:[/?#]|$)/;
  // the key of a card's item in RoUtility's list: its asset id, or "b<bundle id>" for a bundle (a dynamic head:
  // src/background/service-worker.js); null when it isn't an item's
  function cardItem(card) {
    const key = card.getAttribute('data-item-key') || (CLICK_KEY.exec(card.getAttribute('onclick') || '') || [])[1];
    if (key) return keyItem(key);
    // (a link to its page on Rolimon's, or on Roblox's catalog: the deals')
    const a = card.matches('a[href]') ? card : card.querySelector('a[href*="/item/"], a[href*="/bundle/"], a[href*="roblox.com/bundles/"], a[href*="roblox.com/catalog/"]');
    if (!a) return null;
    const href = a.getAttribute('href') || '';
    const m = ITEM_LINK.exec(href) || ROBLOX_LINK.exec(href);
    if (m) return m[1];
    const b = BUNDLE_LINK.exec(href);
    return b ? 'b' + b[1] : null;
  }
  function keyItem(key) {
    const m = KEY_ITEM.exec(key);
    return !m ? '' : m[1] === '2' ? 'b' + m[2] : m[2];
  }

  // an element's last innermost element (a row's label or number: Rolimon's wraps them in spans)
  const leaf = (el) => {
    while (el && el.lastElementChild) el = el.lastElementChild;
    return el;
  };
  // A copy of one of Rolimon's parts made bare: these attributes taken off it and everything in it (its ids, its
  // tooltips...; each caller's own list: src/rolimons/items/item-page.js too)
  const COPIED = ['id', 'title', 'data-original-title', 'data-toggle', 'aria-describedby'];
  function strip(root, names) {
    for (const el of [root, ...root.querySelectorAll('*')]) for (const a of names) el.removeAttribute(a);
    return root;
  }
  const asVal = (words) => words.replace(/\bValue\b/, 'VAL');
  const LONG = 'data-rb-long';
  const scopes = new WeakMap(); // (a label: the box its number must fit in, its row or its column of rows)
  const fitted = new WeakMap(); // (a label: what it was fitted for, fit()'s key; kept here, not on the page)
  // a box that changes width (Rolimon's lays some cards out narrower first, the pop-up shows another item...): its
  // labels fitted again
  const labelsOf = new WeakMap();
  const resized =
    typeof ResizeObserver === 'function' &&
    new ResizeObserver((entries) => {
      for (const e of entries) for (const l of labelsOf.get(e.target) || []) fitted.delete(l);
      fitSoon();
    });
  function toVal(el, scope) {
    const label = el && leaf(el);
    if (!label) return;
    if (!label.hasAttribute(LONG)) {
      const long = label.textContent.replace(/\bVAL\b/, 'Value');
      if (asVal(long) === long) return; // (not Value's)
      label.setAttribute(LONG, long);
      if (label.textContent !== long) label.textContent = long;
    }
    scope = scope || label.parentElement;
    if (scopes.get(label) !== scope) {
      scopes.set(label, scope);
      let set = labelsOf.get(scope);
      if (!set) {
        labelsOf.set(scope, (set = new Set()));
        if (resized) resized.observe(scope);
      }
      set.add(label);
    }
    if (!fitted.has(label)) fitSoon();
  }
  let fitting = 0;
  function fitSoon() {
    if (!fitting) fitting = requestAnimationFrame(fit);
  }
  addEventListener('resize', fitSoon);
  const textBox = (el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    return r.getBoundingClientRect();
  };
  // how a label's row looks with its words as they are now: how far things spill out (its box and the two around it, and
  // in a row its number's own boxes: a number cut short with "…"), and whether the number comes closer than 2 px to it
  function look(label) {
    const scope = scopes.get(label) || label.parentElement;
    let spill = 0;
    for (let e = scope, i = 0; e && i < 3; e = e.parentElement, i++) spill += Math.max(0, e.scrollWidth - e.clientWidth);
    let close = false;
    if (scope.matches('.d-flex.justify-content-between')) {
      const num = leaf(scope.lastElementChild);
      if (num && num !== label && num.textContent.trim()) {
        for (let e = num; e && e !== scope; e = e.parentElement) if (e.clientWidth) spill += Math.max(0, e.scrollWidth - e.clientWidth);
        // (in the row's own size: a card MixItUp is still growing in, scaled down, as the deals' cards drawn again after
        // the first draw, would otherwise look close and keep VAL)
        const w = scope.getBoundingClientRect().width;
        const scale = scope.offsetWidth > 0 && w > 0 ? w / scope.offsetWidth : 1;
        close = (textBox(num).left - textBox(label).right) / scale < 2;
      }
    }
    return { spill, close };
  }
  // (the fonts loaded: words take their real widths, so every label is fitted again)
  let fonts = 0;
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => {
    fonts++;
    fitSoon();
  });
  function fit() {
    fitting = 0;
    const key = `${innerWidth}/${devicePixelRatio}/${fonts}`;
    const todo = [];
    for (const l of document.querySelectorAll(`[${LONG}]`)) {
      const long = l.getAttribute(LONG);
      if (l.textContent !== long && l.textContent !== asVal(long)) {
        // (its words changed by something else, a copy made into USD's row: no longer Value's)
        l.removeAttribute(LONG);
        fitted.delete(l);
      } else if (fitted.get(l) !== key) todo.push(l);
    }
    // (only those shown, untouched otherwise: a hidden one is fitted once it shows)
    const shown = todo.filter((l) => l.getClientRects().length && (scopes.get(l) || l.parentElement).clientWidth);
    if (!shown.length) return;
    const set = (l, words) => {
      if (l.textContent !== words) l.textContent = words;
    };
    // the long words first: where they fit, as nearly everywhere, nothing more changes. Where something spills or the
    // number comes close, VAL is tried, and kept if it spills less (what spills anyway isn't the label's doing)
    for (const l of shown) set(l, l.getAttribute(LONG));
    const asLong = shown.map(look);
    const tight = shown.filter((l, i) => asLong[i].close || asLong[i].spill > 0.5);
    for (const l of tight) set(l, asVal(l.getAttribute(LONG)));
    const asShort = tight.map(look);
    tight.forEach((l, i) => {
      const was = asLong[shown.indexOf(l)];
      if (!was.close && was.spill <= asShort[i].spill + 0.5) set(l, l.getAttribute(LONG));
    });
    for (const l of shown) fitted.set(l, key);
  }
  // a card's row whose label is words ("Value", or VAL once renamed): its rows are flex rows, label first, number last
  function rowOf(card, words) {
    for (const row of card.querySelectorAll('.d-flex.justify-content-between')) {
      if (row.classList.contains('rb-usd-row')) continue;
      const label = row.firstElementChild;
      if (!label || label === row.lastElementChild) continue;
      const t = label.textContent.trim();
      if (t === words || t === asVal(words)) return row;
    }
    return null;
  }
  // a row like base, its label words and its number golden, right after base (once: then only its number changes)
  function rowAfter(base, words, text) {
    let row = base.nextElementSibling;
    if (!row || !row.classList.contains('rb-usd-row') || row.getAttribute('data-rb-label') !== words) {
      row = strip(base.cloneNode(true), [...COPIED, 'onclick', LONG, 'data-rb-full']); // (and Value's marks: its copy's label is USD's)
      row.classList.add('rb-usd-row');
      row.setAttribute('data-rb-label', words);
      leaf(row.firstElementChild).textContent = words;
      const number = leaf(row.lastElementChild);
      number.removeAttribute('style');
      for (const c of [...number.classList]) if (/^text-(?!truncate)/.test(c)) number.classList.remove(c); // (Bootstrap's colours win otherwise)
      number.classList.add(GOLD);
      base.after(row);
    }
    setText(leaf(row.lastElementChild), text);
    return row;
  }

  // A player's card with copies: Rolimon's Total RAP and Total Value rows become Total Value and Total USD, the last row
  // (golden), and for an item with no value (a "RAP item", its Value "-") Total RAP and Total USD; the other row hidden,
  // so the card is no taller. True when the card has those rows.
  function copyTotals(card, usd, copies) {
    const rap = rowOf(card, 'Total RAP');
    const value = rowOf(card, 'Total Value');
    if (!rap || !value) return false;
    const own = rowOf(card, 'Value');
    const noValue = !!own && /^-?$/.test(leaf(own.lastElementChild).textContent.trim());
    const keep = noValue ? rap : value;
    const gone = noValue ? value : rap;
    if (!gone.classList.contains(HID)) gone.classList.add(HID);
    if (keep.classList.contains(HID)) keep.classList.remove(HID);
    toVal(value.firstElementChild, value);
    const last = rap.compareDocumentPosition(value) & Node.DOCUMENT_POSITION_FOLLOWING ? value : rap; // (Rolimon's order: RAP, Value)
    const row = rowAfter(last, 'Total USD', usd != null ? fmt(usd * copies) : '-');
    if (!row.classList.contains('rb-usd-sum')) row.classList.add('rb-usd-sum');
    if (row.classList.contains(HID)) row.classList.remove(HID); // (a copy of Total Value, hidden for an item with no value)
    return true;
  }
  const HID = 'rb-usd-hid'; // (rolimons.css: not shown)

  function cards() {
    const stamp = String(data.t);
    for (const card of document.querySelectorAll('.mix_item, .global_item_search_mix_item')) {
      const id = cardItem(card);
      if (id == null) continue;
      if (card.getAttribute('data-rb-usd') === stamp + id && card.querySelector('.rb-usd-row')) continue; // (done)
      const own = rowOf(card, 'Value');
      const base = own || rowOf(card, 'RAP');
      if (!base) continue;
      if (own) {
        const rap = rowOf(card, 'RAP');
        if (rap && rap !== own) valLabel(own, rap);
        else toVal(own.firstElementChild, own);
      }
      const usd = id ? get(id) : null;
      const deal = !!card.querySelector('.deal-title');
      const row = rowAfter(base, 'USD', deal ? fmtShort(usd) : fmt(usd)); // (the deals': shortened, as their other numbers)
      if (deal) {
        // (its whole words, shown instead where they fit: dealNumbers)
        const n = leaf(row.lastElementChild);
        if (usd != null && usd >= 9999.5) n.setAttribute(FULL, fmt(usd));
        else if (n.hasAttribute(FULL)) n.removeAttribute(FULL);
      }
      const copies = Number(((card.querySelector('.player-item-quantity') || {}).textContent || '').replace(/\D/g, '')) || 1;
      if (!copyTotals(card, usd, copies) && copies > 1 && usd != null) RB.tip(leaf(row.lastElementChild), `Total USD (${copies} copies): ${fmt(usd * copies)}`);
      if (deal) {
        // (the deals: an empty row at the bottom gives its place)
        const empty = [...base.parentElement.children].filter((r) => r.matches('.d-flex.justify-content-between') && !r.classList.contains('rb-usd-row') && !r.textContent.trim());
        if (empty.length && !base.parentElement.querySelector(':scope > .rb-usd-gave')) empty[empty.length - 1].classList.add('rb-usd-gave');
      }
      card.setAttribute('data-rb-usd', stamp + id);
    }
  }

  const DEALS_PAGE = /^\/deals\/?$/.test(location.pathname);
  const FULL = 'data-rb-full';
  const WHOLE = /^(\d{1,3}(?:,\d{3})+|\d+)$/;
  const DEAL_GAP = 4; // (CSS px, at least, between a label's words and a whole number beside it: a little more than a space)
  const dealFit = new WeakMap(); // (a number: { key, full, shown } of its last fitting; kept here, not on the page)
  // a deals number's { full, short } words, or null (not one: a Deal %, "-", a blank row, under 10,000)
  function dealWords(el) {
    const t = el.textContent.trim();
    let full = el.getAttribute(FULL);
    if (!el.closest('.rb-usd-row') && WHOLE.test(t)) {
      // (Rolimon's number, or one shown whole here)
      if (Number(t.replace(/,/g, '')) < 10000) {
        if (full != null) el.removeAttribute(FULL);
        return null;
      }
      if (full !== t) el.setAttribute(FULL, (full = t));
    }
    if (!full) return null;
    const forms = shortForms(full);
    return t === full || forms.includes(t) ? { full, forms } : null;
  }
  // whether a number shown whole fits: not cut short ("..."), its row not spilling, DEAL_GAP from its label's words (in
  // the row's own size: a card MixItUp is still growing in is scaled down)
  function dealFits(el) {
    const row = el.parentElement;
    if (el.scrollWidth > el.clientWidth || row.scrollWidth > row.clientWidth) return false;
    const label = leaf(row.firstElementChild);
    if (!label || label === el || !label.textContent.trim()) return true;
    const w = row.getBoundingClientRect().width;
    const scale = row.offsetWidth > 0 && w > 0 ? w / row.offsetWidth : 1;
    return (textBox(el).left - textBox(label).right) / scale >= DEAL_GAP;
  }
  function dealNumbers() {
    if (!DEALS_PAGE) return;
    const key = `${innerWidth}/${devicePixelRatio}/${fonts}`;
    const todo = [];
    for (const el of document.querySelectorAll('.mix_item .d-flex.justify-content-between > .stat-data')) {
      const w = dealWords(el);
      if (!w) continue;
      const was = dealFit.get(el);
      if (was && was.key === key && was.full === w.full && el.textContent === was.shown) continue; // (fitted)
      if (!el.getClientRects().length || !el.parentElement.clientWidth) {
        setText(el, w.forms[w.forms.length - 1]); // (not drawn: shortest, so it fits wherever it shows; fitted once drawn)
        continue;
      }
      todo.push([el, w]);
    }
    if (!todo.length) return;
    const labels = new Set();
    for (const [el, w] of todo) {
      setText(el, w.full);
      const label = leaf(el.parentElement.firstElementChild);
      if (label && label.hasAttribute(LONG)) {
        setText(label, label.getAttribute(LONG));
        fitted.delete(label);
        labels.add(label);
      }
    }
    // (each pass: the layout read once for every number left, then the ones that don't fit given their next words, down
    // to the shortest, kept whether it fits or not)
    let left = todo.map(([el, w]) => ({ el, w, words: [w.full, ...w.forms], i: 0 }));
    while (left.length) {
      const fits = left.map((t) => dealFits(t.el));
      const next = [];
      left.forEach((t, k) => {
        if (fits[k] || t.i === t.words.length - 1) dealFit.set(t.el, { key, full: t.w.full, shown: t.words[t.i] });
        else {
          t.i++;
          setText(t.el, t.words[t.i]);
          next.push(t);
        }
      });
      left = next;
    }
    if (labels.size) fitSoon();
  }
  if (DEALS_PAGE) {
    addEventListener('resize', () => RB.schedule());
    if (document.fonts) document.fonts.addEventListener('loadingdone', () => RB.schedule());
  }

  // --- the totals of the ad creator's and the trade calculator's Offer and Request (USD under Value and RAP), from the
  // items src/rolimons/page-world/page-ads-and-values.js says are in the boxes (Robux isn't counted, as in Rolimon's own totals on the ads) ---
  function boxTotals() {
    const text = document.documentElement.getAttribute(RB.SEL.tradeItemsAttr);
    if (text == null) return;
    const sides = text.split('|');
    ['offer', 'request'].forEach((side, i) => {
      const rap = document.getElementById(side + '_rap_total_textbox');
      const numbers = rap && rap.parentElement;
      const labels = numbers && numbers.previousElementSibling;
      if (!labels || !labels.lastElementChild) return;
      for (const label of labels.children) toVal(label, labels.parentElement);
      let value = document.getElementById(`rb_${side}_usd_total_textbox`);
      if (!value) {
        const label = labels.lastElementChild.cloneNode(false); // (Rolimon's "RAP" label: its spacing)
        label.removeAttribute('id');
        label.classList.add('rb-usd-title');
        label.textContent = 'USD';
        labels.append(label);
        value = RB.el('span', { class: `d-block ${GOLD} rb-usd-box-total`, id: `rb_${side}_usd_total_textbox` });
        if (rap.classList.contains('trade-total-number')) value.classList.add('trade-total-number');
        numbers.append(value);
      }
      const keys = (sides[i] || '').split(',').filter(Boolean);
      const t = total(keys.map(keyItem));
      setText(value, keys.length ? t.text : '$0');
      countTip(value, keys.length && t.missing.length < keys.length ? t.missing.length : 0);
    });
  }

  // A tooltip saying how many items a total leaves out (they have no USD on RoUtility)
  function countTip(el, n) {
    if (!n) return missingTip(el, []);
    RB.tip(el, `Not counted, no USD on RoUtility: ${n} item${n === 1 ? '' : 's'}`);
  }

  // --- a player's page: their collectibles' USD (each copy counted) under their Value, then RAP; Collectibles where
  // Previous Names was, and the previous names behind a small button next to their name --- The USD icon (here and on an
  // item's page, src/rolimons/items/item-page.js): a coin with a milled edge, in the grey of Rolimon's stat icons, as
  // big as they are: a rim with 32 fine notches round it (one centred at the top, bottom and each side), and the thick
  // rounded "$" inside. It reaches 1.6 from its box's edges, as Rolimon's own do (the Robux hexagon 2.2, the charts
  // 1.5): any nearer and the stats' left column starts further left than RAP's icon, so the space left of it is 2 px
  // less than between the columns (rolimons.css)
  const DOLLAR_ICON = RB.ICON_USD; // (src/shared/logos.js)
  const SPIN = 'player_stat_spinner'; // (Rolimon's spinner on a stat whose number isn't in yet)
  // On <html> while a player's stats wait (rolimons.css hides them meanwhile): "wait" until they're placed, "numbers"
  // until their numbers are in (Rolimon's and the USD), so they're never drawn in Rolimon's old layout first, nor move
  // once drawn
  const STATS = 'data-rb-stats';
  const PLAYER_PAGE = /^\/player\/\d{1,20}(?:\/|$)/.test(location.pathname);
  const HISTORY_PAGE = /^\/history\/\d{1,20}(?:\/|$)/.test(location.pathname); // (a player's Inventory History: below)
  let settled = !PLAYER_PAGE && !HISTORY_PAGE; // (the stats placed, or left as Rolimon's: nothing more to wait for)
  let watch = null;
  const entryOf = (id) => {
    const e = document.getElementById(id);
    return e ? e.closest('.d-flex') : null;
  };
  // the row of the two columns, once the page has been read past its end (it, or one of its parents, has something
  // after it: nothing in it is still to come)
  function statsRow() {
    const names = document.getElementById(HISTORY_PAGE ? 'player_rap_now' : 'known_previous_names'); // (the stats' last)
    const row = names && names.closest('.stats_box > .d-flex');
    if (!row) return null;
    for (let e = row; e && e !== document.body; e = e.parentElement) if (e.nextSibling) return row;
    return document.readyState === 'loading' ? null : row;
  }

  // A list of items ("<asset id>:<copies>,...", src/rolimons/page-world/page-ads-and-values.js) at today's USD, each copy counted: { text, sum: the same
  // unrounded (null: none has a USD), left: the items without a USD } (a player's stats, and Inventory History's USD Now)
  function usdNow(items) {
    let sum = 0;
    let known = 0;
    let left = 0;
    for (const part of items ? items.split(',') : []) {
      const [id, copies] = part.split(':');
      const v = get(id);
      if (v == null) left++;
      else {
        sum += v * (Number(copies) || 1);
        known++;
      }
    }
    return { text: known ? fmt(sum) : '-', sum: known ? sum : null, left };
  }

  // The player's USD's tooltip, the same over its icon and over its words and number
  function playerTip(entry, left) {
    if (entry) statTip(entry, "Total USD of all the player's collectibles, by RoUtility" + (left ? `\nNot scanned: ${plural(left)}` : ''));
  }

  // The player's USD as their stats show it (null: not in yet, or "-"), told to src/rolimons/values/usd-chart.js each time it changes: today's
  // point of the USD line on their chart
  let playerUsd = null;
  let playerSeen = null;
  function onPlayer(fn) {
    playerSeen = fn;
    if (playerUsd !== null) fn(playerUsd);
  }

  function playerTotal() {
    if (!PLAYER_PAGE) return;
    const value = arrange();
    if (!value) return;
    const text = document.documentElement.getAttribute(RB.SEL.playerItemsAttr);
    if (text != null) {
      const now = usdNow(text);
      setText(value, now.text);
      if (value.classList.contains(SPIN)) value.classList.remove(SPIN);
      playerTip(value.closest('.d-flex'), now.left);
      if (now.sum !== playerUsd) {
        playerUsd = now.sum;
        if (playerSeen) playerSeen(playerUsd);
      }
    }
    reveal();
  }

  function arrange() {
    const row = statsRow();
    const valueEntry = entryOf('player_value');
    const rapEntry = entryOf('player_rap');
    const count = entryOf('player_num_limiteds');
    const names = entryOf('known_previous_names');
    if (!row || !valueEntry || !rapEntry || !rapEntry.firstElementChild || !count || !names) return null;
    let value = document.getElementById('rb_player_usd');
    if (value) return value; // (done)
    const mine = strip(rapEntry.cloneNode(true), COPIED); // (RAP's: the spacing of a row under the first)
    mine.firstElementChild.innerHTML = DOLLAR_ICON;
    playerTip(mine, 0);
    const header = mine.querySelector('h6');
    if (header) header.textContent = 'USD';
    value = leaf(mine.lastElementChild);
    value.id = 'rb_player_usd';
    value.textContent = '\u00a0';
    value.classList.add(SPIN);
    valueEntry.after(mine);
    const ghost = strip(count.cloneNode(true), COPIED);
    for (const el of [ghost, ...ghost.querySelectorAll('*')]) el.classList.remove(SPIN);
    ghost.classList.add('rb-stats-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    count.after(ghost);
    names.after(count);
    names.classList.add('rb-names-moved');
    names.setAttribute('aria-hidden', 'true');
    row.classList.add('rb-stats');
    const title = document.querySelector('h1.page_title');
    const icon = names.firstElementChild && names.firstElementChild.querySelector('svg');
    let show = names.querySelector('a[data-toggle="popover"]');
    let words = 'Previous names';
    if (!show) {
      // One name: Rolimon's shows it as words in the row, with no Show button (its button is for several), and the row
      // is hidden now, so it was shown nowhere. A button made as Rolimon's own (its classes, padding and popover, a list
      // of that one name), the same look by the name. "-": none known, no button. (Rolimon's sets the page's popovers up
      // as it loads, this one with them when it's made as the page is read;
      // src/rolimons/page-world/page-ads-and-values.js sets up one made after.)
      const one = (document.getElementById('known_previous_names').textContent || '').trim();
      if (!one || one === '-') return value;
      show = RB.el('a', {
        class: 'btn btn-dark btn-very-sharp btn-flat-dark-gray shadow-sm',
        tabindex: '0',
        role: 'button',
        'data-toggle': 'popover',
        'data-trigger': 'focus',
        title: 'Known Previous Names',
        'data-content': one, // (words: Bootstrap's popover shows it as text)
        style: 'padding-left: 11px; padding-right: 11px; padding-top: 2px; padding-bottom: 2px;',
      });
      words = one.split(/\s+/).length > 1 ? 'Previous names' : 'Previous name'; // (a Roblox name has no spaces)
    }
    if (!title) return value;
    show.classList.add('my-auto', 'rb-names-btn');
    show.textContent = '';
    if (icon) {
      const svg = icon.cloneNode(true);
      svg.setAttribute('width', '1.15em');
      svg.setAttribute('height', '1.15em');
      svg.removeAttribute('style');
      for (const path of svg.querySelectorAll('[fill]')) path.setAttribute('fill', 'currentColor');
      show.append(svg);
    }
    show.append(RB.el('span', { text: words }));
    const link = title.nextElementSibling; // (Rolimon's "View on Roblox" icon: after it)
    (link && link.matches('a') ? link : title).after(show);
    return value;
  }

  // As the page is read (a MutationObserver from the start sees each part as the page's reader adds it, before the page
  // is first drawn): once the stats have been read and it's known whether there's a USD copy, the stats placed (the
  // name's row shown then, the button by it; the stats once their numbers are in, reveal()), or, without a copy
  // (nothing added), left as Rolimon's and shown at once. True when there's nothing more to wait for.
  function early() {
    if (settled) return true;
    if (!read) return false; // (the stored copy, read as the page starts: usually long before the stats come)
    const placing = !!data && (!HISTORY_PAGE || historyStats); // (Inventory History's switched off: Rolimon's stats)
    const row = placing && statsRow();
    if (placing && !row && document.readyState === 'loading') return false;
    settled = true;
    if (watch) watch.disconnect();
    if (row && (HISTORY_PAGE ? historyArrange() : arrange())) {
      document.documentElement.setAttribute(STATS, 'numbers');
      reveal();
    } else {
      document.documentElement.removeAttribute(STATS); // (no USD copy, or no stats on the page)
    }
    return true;
  }

  // The stats shown once every number in them is in, Rolimon's (its spinners gone) and the USD (playerTotal), so they're
  // drawn once, in their places (rolimons.css shows them anyway after 1.5 s, should a number never come)
  const THEN_GRACE = 1500; // ms
  let thenLate = false;
  let thenTimer = 0;
  function reveal() {
    const html = document.documentElement;
    if (html.getAttribute(STATS) !== 'numbers') return;
    // (Inventory History's own numbers have no spinner: empty until Rolimon's writes them)
    if (HISTORY_PAGE && ['player_value', 'player_value_now'].some((id) => !(document.getElementById(id) || {}).textContent)) return;
    const row = statsRow();
    const spinning = row ? [...row.querySelectorAll('.' + SPIN)] : [];
    if (spinning.some((el) => el.id !== 'rb_history_usd_then')) return;
    // (USD Then can take a while, its prices read item by item the first time a day's items are seen: the rest is shown
    // without it after THEN_GRACE, it keeps its spinner)
    if (spinning.length && !thenLate) {
      thenTimer =
        thenTimer ||
        setTimeout(() => {
          thenLate = true;
          reveal();
        }, THEN_GRACE);
      return;
    }
    html.removeAttribute(STATS);
  }

  const HISTORY_TIPS = {
    then: "Their total USD on this day, by RoUtility's record of them",
    now: "Total USD of this day's collectibles at today's prices, by RoUtility",
  };
  // a stat's tooltip, on its icon or words and on its number (value: its entry, or anything in it)
  function statTip(value, text) {
    const entry = value.closest('.d-flex');
    for (const el of entry ? [entry.firstElementChild, entry.lastElementChild] : []) {
      if (!el.hasAttribute('data-rb-tip-lines')) el.setAttribute('data-rb-tip-lines', ''); // (on two lines: src/rolimons/page-world/page-ads-and-values.js)
      RB.tip(el, text);
    }
  }
  const plural = (n) => `${n} item${n === 1 ? '' : 's'}`;
  const THEN_AGAIN = 1000;
  const THEN_LOST = 15e3;
  const THEN_TRIES = 3;
  const THEN_REACH = 7;
  const NONE = 'Unavailable';
  const PLAYER_ID = HISTORY_PAGE ? /^\/history\/(\d{1,20})/.exec(location.pathname)[1] : null;
  let thenAsked = null; // the day as asked
  let thenShown = null; // [words, tooltip] once that's answered
  let thenRun = 0; // (the asking under way: a new day's ends the one before)
  const thenNow = (el) => document.getElementById('rb_history_usd_then') || el;
  function thenShow(el, text, tip) {
    setText(el, text);
    el.classList.remove(SPIN);
    statTip(el, tip);
  }
  const dayWords = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, '/'); // (as Rolimon's: 2026/10/01)
  // the record's word for a day (points: [[the day's 00:00 UTC in ms, usd, ...], ...], oldest first): [words, tooltip]
  function thenOf(points, day) {
    if (!points.length) return [NONE, HISTORY_TIPS.then + '\nRoUtility has no record of them'];
    let at = null;
    for (const p of points) if (p[0] <= day) at = p;
    if (!at) return [NONE, HISTORY_TIPS.then + `\nRoUtility's record of them starts on ${dayWords(points[0][0])}`];
    if (day - at[0] > THEN_REACH * 864e5) return [NONE, HISTORY_TIPS.then + '\nNo USD in their record near this day'];
    return [fmt(at[1]), HISTORY_TIPS.then];
  }
  function historyThen(el, day) {
    const key = String(day);
    if (thenAsked === key) {
      if (thenShown && el.classList.contains(SPIN)) thenShow(el, ...thenShown); // (a USD Then drawn again: the answer)
      return;
    }
    thenAsked = key;
    thenShown = null;
    const run = ++thenRun;
    const done = (text, tip) => {
      if (run !== thenRun) return;
      thenShown = [text, tip];
      thenShow(thenNow(el), text, tip);
      reveal();
    };
    const unread = () => done(NONE, HISTORY_TIPS.then + "\nRoUtility's record of them couldn't be read");
    if (!PLAYER_ID || !Number.isFinite(day)) return unread();
    let asks = 0; // (each ask's number: an answer to an older one, once asked again, is left)
    const again = () => (asks < THEN_TRIES ? setTimeout(ask, THEN_AGAIN) : unread());
    const ask = () => {
      if (run !== thenRun || thenShown) return;
      if (!RB.settings.usd('roli') || !RB.settings.on('roli-usd-history')) return; // (switched off since: above)
      const mine = ++asks;
      const lost = setTimeout(() => mine === asks && again(), THEN_LOST);
      let asking;
      try {
        asking = chrome.runtime.sendMessage({ type: 'usdHistory', kind: 'player', id: PLAYER_ID });
      } catch (e) {
        clearTimeout(lost);
        return unread(); // (the extension was reloaded under the page)
      }
      asking.then(
        (r) => {
          clearTimeout(lost);
          if (run !== thenRun || mine !== asks) return;
          if (!r || !r.ok || !Array.isArray(r.points)) return unread();
          done(...thenOf(r.points, day));
        },
        () => {
          clearTimeout(lost);
          if (run === thenRun && mine === asks) again(); // (the background stopped under the ask: started again by the next)
        }
      );
    };
    ask();
  }
  function historyArrange() {
    const then = document.getElementById('rb_history_usd_then');
    if (then) return { then, now: document.getElementById('rb_history_usd_now') }; // (placed: Collectibles' may have moved)
    const ids = ['player_value', 'player_rap', 'player_num_limiteds', 'player_value_now', 'player_rap_now'];
    const [valueThen, rapThen, count, valueNow, rapNow] = ids.map(entryOf);
    if (!statsRow() || !valueThen || !rapThen || !count || !valueNow || !rapNow) return null;
    const make = (rap, words, id, tip) => {
      const mine = strip(rap.cloneNode(true), COPIED); // (RAP's: the spacing of a row under the first)
      mine.firstElementChild.innerHTML = DOLLAR_ICON;
      const header = mine.querySelector('h6');
      if (header) header.textContent = words;
      const value = leaf(mine.lastElementChild);
      value.id = id;
      value.textContent = '\u00a0';
      value.classList.add(SPIN);
      for (const el of [mine.firstElementChild, mine.lastElementChild]) RB.tip(el, tip);
      return [mine, value];
    };
    const [thenEntry, thenValue] = make(rapThen, 'USD Then', 'rb_history_usd_then', HISTORY_TIPS.then);
    const [nowEntry, nowValue] = make(rapNow, 'USD Now', 'rb_history_usd_now', HISTORY_TIPS.now);
    valueThen.after(thenEntry);
    valueNow.after(nowEntry);
    count.classList.add('rb-count-moved'); // (until it's by the switch: rolimons.css hides it)
    historyCount();
    return { then: thenValue, now: nowValue };
  }
  // Collectibles' count by the Stack Hoards switch, to its left: Rolimon's own number (it writes it there by its id),
  // in the switch's words' size and colour (both from their box)
  function historyCount() {
    const number = document.getElementById('player_num_limiteds');
    const toggle = document.getElementById('historyStackHoardsToggle');
    const label = toggle && toggle.closest('label');
    if (!number || !label || number.closest('.rb-hist-count')) return;
    // (no colour or size of its own: the switch's, from the box they share)
    const count = RB.el('span', { class: 'rb-hist-count mt-2' });
    count.append(RB.el('span', { text: 'Collectibles' }), number);
    label.parentElement.classList.add('rb-hoards-row');
    label.before(count);
    const entry = document.querySelector('.stats_box .rb-count-moved');
    if (entry) entry.remove();
  }
  function historyTotals() {
    if (!HISTORY_PAGE || !settled || !historyStats) return; // (switched off: none placed, none of the records asked)
    const placed = historyArrange();
    if (!placed) return;
    historyCount();
    const html = document.documentElement;
    const text = html.getAttribute(RB.SEL.historyItemsAttr);
    if (text == null) return;
    const [day, items] = text.split('|');
    const now = usdNow(items);
    setText(placed.now, now.text === '-' ? NONE : now.text); // (no item that day with a USD: as USD Then, "Unavailable")
    placed.now.classList.remove(SPIN);
    statTip(placed.now, HISTORY_TIPS.now + (now.left ? `\nNot scanned: ${plural(now.left)}` : ''));
    historyThen(placed.then, Number(day));
    reveal();
  }

  if (PLAYER_PAGE || HISTORY_PAGE) {
    document.documentElement.setAttribute(STATS, 'wait');
    watch = new MutationObserver(early);
    watch.observe(document, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', early);
    early();
  }

  // (a player's items as the page's world tells them: the USD in the same frame, not at the next pass, so the end of their
  // chart's USD line is there from its first drawing)
  if (PLAYER_PAGE)
    new MutationObserver(() => data && playerTotal()).observe(document.documentElement, { attributes: true, attributeFilter: [RB.SEL.playerItemsAttr] });

  // (an item's own page, its USD box among the others: src/rolimons/items/item-page.js)

  // --- a player's Wishlist (the slider of cards on their page, Rolimon's "wishlist_slider_card": name, picture, RAP,
  // Value): a USD row under each card's Value, as on the other cards. Rolimon's squeezes the RAP row (line-height
  // 0.8em), and how far that puts Value under it depends on the zoom, so no one margin keeps USD as far under Value at
  // every zoom: a hidden copy of the RAP row stands right over the USD row, level with Value, and the USD row follows it
  // as Value follows RAP, by the browser's own layout (rolimons.css). Value's label is VAL, as big as RAP's, so RAP, VAL
  // and USD are three words alike. Once there, a newer USD copy changes only the row's number ---
  function wishlist() {
    const stamp = String(data.t);
    for (const card of document.querySelectorAll('.wishlist_slider_card')) {
      const id = cardItem(card); // (its links to the item's page)
      if (id == null) continue;
      const row = card.querySelector('.rb-usd-row');
      const value = rowOf(card, 'Value');
      // (right under Value's row: Rolimon's can add that row after the USD one went under RAP's, as on a test at 125 %)
      const placed = row && (!value || value.nextElementSibling === row);
      if (card.getAttribute('data-rb-usd') === stamp + id && placed) continue; // (done)
      const text = fmt(id ? get(id) : null);
      if (row) {
        setText(leaf(row.lastElementChild), text);
        if (!placed) {
          const rap = rowOf(card, 'RAP');
          if (rap && rap !== value) valLabel(value, rap);
          value.after(row);
        }
      } else {
        const base = rowOf(card, 'Value') || rowOf(card, 'RAP');
        if (!base) continue;
        const rap = rowOf(card, 'RAP');
        if (rap && rap !== base) valLabel(base, rap); // (before the USD row is copied from it: its label the same size)
        rowAfter(base, 'USD', text); // (its rows 20 px apart: rolimons.css)
      }
      card.setAttribute('data-rb-usd', stamp + id);
    }
  }
  // Value's label (Value, or VAL where its number doesn't fit: toVal), with the classes of RAP's
  function valLabel(value, rap) {
    const label = leaf(value.firstElementChild);
    for (const c of leaf(rap.firstElementChild).classList) if (!label.classList.contains(c)) label.classList.add(c);
    toVal(label, value);
  }

  function update() {
    refresh();
    if (data) {
      tradeAds();
      itemPopup();
      cards();
      boxTotals();
      playerTotal();
      historyTotals();
      wishlist();
    }
    dealNumbers(); // (without a copy too; after the cards' USD rows, fitted with the rest)
    if (data) fitSoon();
  }

  // (loaded: the stored copy has been looked for, so get's undefined means there is none; shown: read, and the USD on)
  return { get, fmt, update, loaded: () => read, shown: () => read && !off, ready, onPlayer, DOLLAR_ICON, leaf, strip, COPIED };
})();
});
