// Values in Roblox's trade window, on the send page and in its pop-up: RAP, Value and USD for each item, both sides'
// totals, and what you win or lose.
//
// This is the base the other files in src/roblox/trades/ and src/roblox/send-trade/ build on. It makes RBX:
//   RBX.st             the copies of values, names and tags, read from the storage and kept up to date
//   RBX.valueOf(item)  an item's value, as the values switch says; without one, its RAP counts
//   RBX.sums(side)     a side's RAP, Value and USD, its Robux included
//   RBX.onPass(fn)     fn is called after each pass (a MutationObserver asks for one after Roblox redraws anything)
// Which item a card shows is read from the data-rb-* attributes that src/roblox/page-world/page-trade-data.js writes.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(function () {
  'use strict';
  if (window.__rbRobloxTrades) return;
  window.__rbRobloxTrades = true;

  // The pop-up's warning: when you give more than this part more Value than you get (0.2: give 100,000, get under
  // 80,000)
  const WARN_OVER = 0.2;

  // the logos, shared with the rest of the extension: src/shared/logos.js (loaded just before this file, in the same world)
  const LOGOS = globalThis.RB || {};
  const ICON_ROLIMONS = LOGOS.ICON_ROLIMONS || '';
  const ICON_ROUTILITY = LOGOS.ICON_ROUTILITY || '';
  const ICON_OPEN = // (a box with an arrow out of it: opens in a new tab)
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 3h7v7h-2.2V6.76l-8.02 ' +
    '8.02-1.56-1.56 8.02-8.02H14V3ZM5.5 5H11v2.2H5.7v11.1h11.1V13H19v5.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 3 18.5v-11A2.5 2.5 ' +
    '0 0 1 5.5 5Z"/></svg>';
  const ICON_UP =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 1.5 15 9h-4.2v5.5H5.2V9H1Z"/></svg>';
  const ICON_DOWN =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 14.5 1 7h4.2V1.5h5.6V7H15Z"/></svg>';

  // --- the switches (src/shared/settings.js, loaded just before this file) ---
  const S = RB.settings;
  const on = (key) => S.on(key);
  // Roblox's own price and total lines read past other extensions' copies of them (src/roblox/other-extensions.js)
  const { NOT_THEIRS, rightAfter } = RBC;
  let settingsRead = false;
  // the pop-up's USD and values switches with "RoUtility on Roblox" (rbx-routility) as these pages show them: no USD and
  // Rolimon's values while it's off. In st for the trades list and its preview too (globalThis.RBX, below)
  function fromSettings() {
    st.usdOff = !S.usd('rbx');
    st.source = S.source('rbx') === 'routility' ? 'routility' : 'rolimons';
  }
  // What the numbers are asked of the background for (refresh()), by the switches that show them, this file's and the
  // other Roblox files' that read them from here (RBX.st): Rolimon's list ('roliValues': a Value, or Rolimon's in place of
  // RoUtility's while those aren't read), RoUtility's catalog ('usd': the USD, RoUtility's values, the faces' ids, the
  // tags). A switch that reads them is in these lists (src/roblox/trades/proof.js and src/roblox/send-trade/inventory-search.js also ask for
  // Rolimon's list themselves, when theirs open). The trades list's win/loss column (rbx-list-column) shows the Value's
  // only, and only while rbx-win-value is on too: that one is here for it.
  const VALUE_USERS = ['rbx-card-values', 'rbx-totals', 'rbx-win-value', 'rbx-overpay', 'rbx-preview', 'rbx-proof'];
  const USD_USERS = ['rbx-card-values', 'rbx-totals', 'rbx-win-usd', 'rbx-overpay', 'rbx-preview', 'rbx-proof'];
  const TAG_USERS = ['rbx-tags'];
  function wanted() {
    const values = VALUE_USERS.some(on);
    const usd = S.usd('rbx') && USD_USERS.some(on);
    const rtValues = values && S.source('rbx') === 'routility';
    // (Rolimon's list for its values, and for its projected items with the tags on: src/roblox/trades/item-tags.js)
    return { roli: values || TAG_USERS.some(on), rt: usd || rtValues || TAG_USERS.some(on), values, usd };
  }

  // --- the settings and the numbers (chrome.storage.local) ---
  const K_USD = 'usd:v2';
  const K_RT = 'rtval:v1';
  const K_ROLI = 'rolival:v1';
  const K_FACE = 'rtface:v1'; // (a dynamic head's bundle id to its RoUtility id: src/background/service-worker.js)
  const K_SERIALS = 'serials:off'; // (true: the trade window's serials hidden, the button below)
  const K_TAG = 'rttag:v1'; // (RoUtility's status tags, rare, projected...: src/background/service-worker.js, drawn by src/roblox/trades/item-tags.js)
  const K_RPROJ = 'roliproj:v1'; // (the items Rolimon's marks projected: src/background/roblox-values.js, drawn by src/roblox/trades/item-tags.js)
  const KEYS = [K_USD, K_RT, K_ROLI, K_FACE, K_SERIALS, K_TAG, K_RPROJ]; // (the USD and values switches: RB.settings, above)
  const st = { read: false, usdOff: false, source: 'rolimons', usd: null, rt: null, roli: null, face: null, serialsOff: false, tag: null, rproj: null };
  const mapOf = (o) => (o && o.map && typeof o.map === 'object' ? o : null);
  // RoUtility's copies (USD, values, the faces' ids, tags): one over MAX_AGE old (the data server down or refusing for a
  // day) is as none, "-" and Rolimon's values, as on Rolimon's pages (src/rolimons/values/usd.js)
  const RT_COPIES = { usd: K_USD, rt: K_RT, face: K_FACE, tag: K_TAG };
  const MAX_AGE = 24 * 3600e3;
  function take(o, changes) {
    const v = (k) => (changes ? o[k].newValue : o[k]);
    for (const [name, k] of Object.entries(RT_COPIES)) {
      if (changes && !o[k]) continue;
      const gone = changes && v(k) === undefined;
      st[name] = mapOf(v(k)) || (changes && !gone ? st[name] : null);
      if (gone) st.usdFailed = true; // ("-", not a "…" until the next ask)
    }
    if (!changes || o[K_ROLI]) st.roli = mapOf(v(K_ROLI)) || (changes ? st.roli : null);
    if (!changes || o[K_RPROJ]) st.rproj = mapOf(v(K_RPROJ)) || (changes ? st.rproj : null);
    if (!changes || o[K_SERIALS]) st.serialsOff = v(K_SERIALS) === true;
    dropOld();
  }
  function dropOld() {
    for (const name of Object.keys(RT_COPIES)) if (st[name] && !(Date.now() - st[name].t < MAX_AGE)) st[name] = null;
  }
  try {
    chrome.storage.local.get(KEYS).then(
      (o) => {
        st.read = true;
        take(o || {}, false);
        schedule();
      },
      () => (st.read = true)
    );
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !KEYS.some((k) => k in changes)) return;
      take(changes, true);
      schedule();
    });
  } catch (e) {
    st.read = true; // (the extension was reloaded under the page)
  }
  fromSettings();
  S.ready.then(() => {
    settingsRead = true;
    fromSettings();
    schedule();
  });
  S.watch(() => {
    fromSettings();
    schedule();
  });

  // asks the background for newer copies (RoUtility's catalog: USD and values, src/background/service-worker.js; Rolimon's list,
  // src/background/roblox-values.js), at most once a minute each while none comes; only what something shown needs (wanted())
  let askedRt = 0;
  let askedRoli = 0;
  function refresh() {
    if (!st.read || !settingsRead) return;
    const want = wanted();
    const now = Date.now();
    // (an answer that none came, the data server and Rolimon's down, say: '-' in place of '…' until one comes)
    const ask = (type, failed) => {
      try {
        chrome.runtime
          .sendMessage({ type })
          .then((r) => {
            if (r && r.ok === false && !st[failed]) {
              st[failed] = true;
              schedule();
            }
          })
          .catch(() => {});
      } catch (e) {} // (the extension was reloaded under the page)
    };
    // (a kept copy from before the faces' ids, or the tags, were kept: read again, src/background/service-worker.js reads them with the rest)
    if (want.rt && (!st.usd || !st.rt || !st.face || !st.tag || now - st.usd.t > 10 * 60e3) && now - askedRt > 60e3) {
      askedRt = now;
      ask('usd', 'usdFailed');
    }
    // (a kept copy from before the projected items were kept: read again, src/background/roblox-values.js reads them with the values)
    if (want.roli && (!st.roli || !st.rproj || now - st.roli.t > 5 * 60e3) && now - askedRoli > 60e3) {
      askedRoli = now;
      ask('roliValues', 'roliFailed');
    }
  }

  const rtOn = () => st.source === 'routility' && !!st.rt; // (without RoUtility's, Rolimon's: as src/rolimons/values/values-switch.js)
  const keyOf = (it) => (it.kind === 'b' ? 'b' : '') + it.id;
  // an item's Value as shown: a number, null when there's none, undefined while none are loaded. `rt`: RoUtility's (true)
  // or Rolimon's (false) whatever is shown (src/roblox/trades/proof.js's switch)
  function valueOf(it, rt = rtOn()) {
    const m = rt ? st.rt : st.roli;
    if (!m || !it.id) return m || (rt ? st.usdFailed : st.roliFailed) ? null : undefined;
    const v = m.map[keyOf(it)];
    return typeof v === 'number' && v > 0 ? v : null;
  }
  function usdOf(it) {
    if (!st.usd || !it.id) return st.usd || st.usdFailed ? null : undefined;
    const v = st.usd.map[keyOf(it)];
    return typeof v === 'number' && v > 0 ? v : null;
  }
  // an item's id on RoUtility, for its page there: an asset's own; a dynamic head's bundle, the head's old asset id that
  // RoUtility lists it under, when that's known (digits only: it goes into an address); else null
  function rtIdOf(it) {
    if (!it.id) return null;
    if (it.kind !== 'b') return it.id;
    const f = st.face && st.face.map[it.id];
    const id = typeof f === 'number' ? String(f) : f;
    return typeof id === 'string' && /^\d{1,20}$/.test(id) ? id : null;
  }
  const afterFee = (robux) => (robux > 0 ? robux - Math.ceil(0.3 * robux) : 0); // (Roblox's own sum)
  // Robux in the USD totals, at RoUtility's rate: $3.80 a thousand at first, counted as the Robux are, yours as offered,
  // theirs after Roblox's fee.
  const robuxCounted = (robux, mine) => (mine || on('robux-before-tax') ? robux : afterFee(robux));
  const robuxRate = (mine) => S.num(mine ? 'robux-rate' : 'robux-rate-in'); // ($ per 1,000: yours, theirs)
  // the least Robux that leave `after` once the fee is taken (Roblox's "after 30% fee" line back to what was offered)
  function beforeFee(after) {
    if (!(after > 0)) return 0;
    let x = Math.max(0, Math.floor(after / 0.7) - 2);
    while (afterFee(x) < after) x++;
    return x;
  }

  // --- small helpers ---
  function h(tag, cls, kids) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    for (const k of kids || []) if (k != null) e.append(k);
    return e;
  }
  function icon(cls, svg) {
    const e = h('span', cls);
    e.innerHTML = svg; // (the constants above only)
    return e;
  }
  const setText = (e, text) => {
    if (e.textContent !== text) e.textContent = text;
  };
  const setAttr = (e, name, value) => {
    if (value == null) {
      if (e.hasAttribute(name)) e.removeAttribute(name);
    } else if (e.getAttribute(name) !== value) e.setAttribute(name, value);
  };
  const show = (e, on) => {
    if (e.hidden === on) e.hidden = !on;
  };
  const num = (n) => Math.round(n).toLocaleString('en-US');
  // the USD difference to the cent ("+$11.80 USD"), the totals as they were
  const usdCents = (n) => '$' + (n > 0 ? n : 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const usdText = (n) => {
    if (n == null || !(n > 0)) return '-';
    const cents = Math.max(1, Math.round(n * 100));
    return cents < 1000 ? '$' + (cents / 100).toFixed(2) : '$' + Math.round(n).toLocaleString('en-US');
  };
  const digitsOf = (text) => {
    const d = String(text || '').replace(/[^\d]/g, '');
    return d ? Number(d) : 0;
  };

  // an item card's or a chosen item's row's item: { kind, id, rap, ci } from what src/roblox/page-world/page-trade-data.js read, else from
  // the page's own link and RAP
  function itemOf(el) {
    let id = el.getAttribute('data-rb-id');
    let kind = el.getAttribute('data-rb-kind');
    let rap = el.getAttribute('data-rb-rap');
    // (stamped in the page's world: checked again here, an asset's or a bundle's id is digits, its kind apart; it goes
    // into the ↗s' addresses and the values' keys. Anything else: as unstamped, the page's own link)
    if (id && !/^\d{1,20}$/.test(id)) id = null;
    if (!id) {
      const a = el.querySelector('a[href*="/catalog/"], a[href*="/bundles/"]');
      const m = a && /\/(catalog|bundles)\/(\d{1,20})(?:[/?#]|$)/.exec(a.getAttribute('href'));
      if (m) {
        id = m[2];
        kind = m[1] === 'bundles' ? 'b' : 'a';
      }
    }
    if (rap == null)
      rap = digitsOf((el.querySelector(`.item-card-price${NOT_THEIRS} .text-robux-tile${NOT_THEIRS}, .item-value${NOT_THEIRS} .text-robux${NOT_THEIRS}`) || {}).textContent);
    return { id: id || null, kind: kind === 'b' ? 'b' : 'a', rap: Number(rap) || 0, ci: el.getAttribute('data-rb-ci') };
  }

  // the item's page on the site whose values are shown (a dynamic head's bundle: Rolimon's, which keys it by bundle)
  function itemPage(it) {
    if (rtOn() && it.kind !== 'b') return 'https://routility.io/items/' + it.id;
    return 'https://www.rolimons.com/' + (it.kind === 'b' ? 'bundle/' : 'item/') + it.id;
  }
  // a copy's page on Rolimon's: by its old user asset id when it's a number, else by the copy's id (Roblox's trades know
  // each copy only by that since 2025: collectibleItemInstanceId)
  const copyPage = (ci) => 'https://www.rolimons.com/' + (/^\d+$/.test(ci) ? 'uaid/' : 'ciiid/') + encodeURIComponent(ci);

  // the logo of whose values are shown
  const sourceIcon = () => (rtOn() ? icon('rb-rx-ic rb-rx-ic-rt', ICON_ROUTILITY) : icon('rb-rx-ic rb-rx-ic-roli', ICON_ROLIMONS));
  // keeps a line's logo the source's
  function sourceLogo(line) {
    const want = rtOn() ? 'rt' : 'roli';
    const ic = line.querySelector(':scope > .rb-rx-ic');
    if (ic && ic.classList.contains('rb-rx-ic-' + want)) return;
    const fresh = sourceIcon();
    if (ic) ic.replaceWith(fresh);
    else line.prepend(fresh);
  }
  function link(cls) {
    const a = h('a', 'rb-rx-link ' + (cls || ''));
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.innerHTML = ICON_OPEN;
    return a;
  }

  // --- an item's Value and USD lines (a card's caption) ---
  function cardLines(card, it) {
    const cap = card.querySelector('.item-card-caption');
    let box = cap && cap.querySelector(':scope > .rb-rx-lines');
    if (!on('rbx-card-values')) {
      // (switched off: Roblox's own card, its RAP line and height)
      if (box) box.remove();
      if (card.classList.contains('rb-rx-l1') || card.classList.contains('rb-rx-l2')) card.classList.remove('rb-rx-l1', 'rb-rx-l2');
      return;
    }
    if (!cap) return;
    if (!box) {
      box = h('div', 'rb-rx-lines', [
        h('div', 'rb-rx-line rb-rx-val', [h('span', 'rb-rx-num'), link('rb-rx-item-link')]),
        h('div', 'rb-rx-line rb-rx-usd', [icon('rb-rx-ic rb-rx-ic-usd', ICON_ROUTILITY), h('span', 'rb-rx-num rb-rx-gold')]),
      ]);
    }
    const price = cap.querySelector(`:scope > .item-card-price${NOT_THEIRS}`);
    if (price ? !rightAfter(box, price) : box.parentElement !== cap) {
      if (price) price.after(box);
      else cap.append(box);
    }
    fillItem(box, it);
  }
  // the two lines' numbers (a card's box or a row's)
  function fillItem(box, it) {
    const val = box.querySelector('.rb-rx-val');
    sourceLogo(val);
    // (Roblox's cards are 240 px tall whatever they hold: taller by our lines, so nothing is cut off)
    const li = box.closest('li.trade-item-card');
    if (li) {
      li.classList.toggle('rb-rx-l1', !!st.usdOff);
      li.classList.toggle('rb-rx-l2', !st.usdOff);
    }
    const v = valueOf(it);
    setText(val.querySelector('.rb-rx-num'), v === undefined ? '…' : v == null ? '-' : num(v));
    const links = on('rbx-item-links'); // (the ↗s after the numbers)
    const a = val.querySelector('.rb-rx-link');
    if (it.id) setAttr(a, 'href', itemPage(it));
    show(a, !!it.id && links);
    setAttr(a, 'aria-label', rtOn() ? "This item on RoUtility" : "This item on Rolimon's");
    const usd = box.querySelector('.rb-rx-usd');
    show(usd, !st.usdOff);
    const u = usdOf(it);
    setText(usd.querySelector('.rb-rx-num'), u === undefined ? '…' : usdText(u));
    // (↗ after the USD: the item's RoUtility page, for an item with a USD; a dynamic head's by its RoUtility id, rtIdOf(),
    // none while that isn't known)
    let ua = usd.querySelector(':scope > .rb-rx-usd-link');
    if (!ua) usd.append((ua = link('rb-rx-usd-link')));
    const rtId = rtIdOf(it);
    const rt = !!rtId && typeof u === 'number';
    if (rt) setAttr(ua, 'href', 'https://routility.io/items/' + rtId);
    show(ua, rt && links);
    setAttr(ua, 'aria-label', 'This item on RoUtility');
  }

  // --- a side's totals --- { rap, value, usd, usdMissing, loading, robuxBefore, valueBefore } of a side's items and
  // Robux: yours (mine) before the fee, theirs after it, or before it too with robux-before-tax on (robuxBefore: theirs
  // before it, 0 when they're counted so; valueBefore: their Value with them before it, for the line under their
  // totals); in USD at the rates the same way (robuxRate). `rt`: as valueOf's. `before`: every Robux before the fee,
  // whatever the setting (the proofs, src/roblox/trades/proof.js), their USD still at the received rate
  function sums(items, robux, mine, rt = rtOn(), before = false) {
    robux = robux > 0 ? robux : 0;
    const counted = before ? robux : robuxCounted(robux, mine);
    const out = { rap: counted, value: counted, usd: 0, usdMissing: 0, valueLoading: false, usdLoading: false, robuxBefore: counted === robux ? 0 : robux };
    // (no values at all, none read and none coming, the data server and Rolimon's down: no Value total, never one made
    // of RAP)
    out.valueNone = !(rt ? st.rt : st.roli) && !!(rt ? st.usdFailed : st.roliFailed);
    out.usdNone = !st.usd && !!st.usdFailed;
    if (!out.usdNone) out.usd = (counted * robuxRate(mine)) / 1000; // (no USD at all: none for the Robux either)
    for (const it of items) {
      out.rap += it.rap;
      const v = valueOf(it, rt);
      if (v === undefined) out.valueLoading = true;
      out.value += v || it.rap;
      const u = usdOf(it);
      if (u === undefined) out.usdLoading = true;
      else if (u == null) out.usdMissing++;
      else out.usd += u;
    }
    out.valueBefore = out.value - counted + robux; // (e.g. 240,830 with 3,850 after the fee: 242,480 with 5,500; yours: value)
    return out;
  }
  // "Total Value:" with RAP, Value and USD centred under each other, in place of Roblox's number
  function totals(offer, s) {
    if (!on('rbx-totals')) {
      // (switched off: Roblox's own number back)
      for (const l of offer.querySelectorAll('.robux-line.rb-rx-total')) {
        const c = l.querySelector(':scope > .rb-rx-totals');
        if (c) c.remove();
        l.classList.remove('rb-rx-total');
      }
      return;
    }
    const lines = [...offer.querySelectorAll(`.robux-line${NOT_THEIRS}`)].filter((l) => l.querySelector('.text-lead'));
    const line = lines[lines.length - 1];
    if (!line) return;
    let col = line.querySelector(':scope > .rb-rx-totals');
    if (!col) {
      col = h('div', 'rb-rx-totals', [
        h('div', 'rb-rx-tot rb-rx-tot-rap', [h('span', 'icon-robux-16x16'), h('span', 'rb-rx-num')]),
        h('div', 'rb-rx-tot rb-rx-tot-val', [h('span', 'rb-rx-num')]),
        h('div', 'rb-rx-tot rb-rx-tot-usd', [icon('rb-rx-ic rb-rx-ic-usd', ICON_ROUTILITY), h('span', 'rb-rx-num rb-rx-gold')]),
        h('div', 'rb-rx-tot-pre', [h('span', 'rb-rx-num')]),
      ]);
      line.append(col);
    }
    if (!line.classList.contains('rb-rx-total')) line.classList.add('rb-rx-total'); // (Roblox's own number hidden: trade-values.css)
    setText(col.querySelector('.rb-rx-tot-rap .rb-rx-num'), num(s.rap));
    const val = col.querySelector('.rb-rx-tot-val');
    sourceLogo(val);
    setText(val.querySelector('.rb-rx-num'), s.valueLoading ? '…' : s.valueNone ? '-' : num(s.value));
    const usd = col.querySelector('.rb-rx-tot-usd');
    show(usd, !st.usdOff);
    setText(usd.querySelector('.rb-rx-num'), s.usdLoading ? '…' : usdText(s.usd || null));
    const pre = col.querySelector(':scope > .rb-rx-tot-pre');
    const preOn = s.robuxBefore > 0 && !s.valueNone;
    show(pre, preOn);
    if (preOn) {
      let n = pre.querySelector(':scope > .rb-rx-num');
      if (!n) pre.replaceChildren((n = h('span', 'rb-rx-num'))); // (one drawn before this line had its logo)
      sourceLogo(pre);
      setText(n, (s.valueLoading ? '…' : num(s.valueBefore)) + ' before tax');
    }
  }

  function diffs(host, give, get) {
    let box = host.querySelector(':scope > .rb-rx-diffs');
    const want = { rap: on('rbx-win-rap'), val: on('rbx-win-value'), usd: on('rbx-win-usd') && !st.usdOff };
    if (!want.rap && !want.val && !want.usd) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      // (the percentage in its own span: where three bars in a row are too narrow, it goes to a second line)
      const text = () => h('span', 'rb-rx-diff-text', [h('span', 'rb-rx-diff-amt'), ' ', h('span', 'rb-rx-diff-pct')]);
      const bar = (kind) => h('div', 'rb-rx-diff rb-rx-diff-' + kind, [h('span', 'rb-rx-arrow'), text()]);
      box = h('div', 'rb-rx-diffs', [h('div', 'rb-rx-diff-row', [bar('rap'), bar('val'), bar('usd')])]);
    }
    if (box.parentElement !== host || box !== host.lastElementChild) host.append(box);
    const look = 'rb-rx-diffs ' + (want.usd ? 'rb-rx-look-3' : 'rb-rx-look-0') + (want.rap !== want.val ? ' rb-rx-lone' : '');
    if (box.className !== look) box.className = look;
    const rap = box.querySelector('.rb-rx-diff-rap');
    show(rap, want.rap);
    fillDiff(rap, diffWords(give.rap, get.rap, 'RAP', num, false, false));
    const loadingVal = give.valueLoading || get.valueLoading;
    const val = box.querySelector('.rb-rx-diff-val');
    show(val, want.val);
    fillDiff(val, diffWords(give.value, get.value, 'Value', num, loadingVal, give.valueNone || get.valueNone));
    const usd = box.querySelector('.rb-rx-diff-usd');
    show(usd, want.usd);
    const loadingUsd = give.usdLoading || get.usdLoading;
    const cents = (x) => Math.round(x * 100);
    const noUsd = give.usdNone || get.usdNone;
    fillDiff(usd, diffWords(cents(give.usd), cents(get.usd), 'USD', (c) => usdCents(c / 100), loadingUsd, noUsd));
  }
  // UNVAL_LOOK: which of the looks (src/roblox/trades/trade-values.css, rb-rx-unval-1 to -4)
  const UNVAL_LOOK = 3;
  const ICON_WARN =
    '<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">' +
    '<path fill="currentColor" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" d="M12 3.4 21.2 19.6H2.8z"/>' +
    '<rect x="10.85" y="8.4" width="2.3" height="6.4" rx="1.15" fill="#1b1c1f"/><circle cx="12" cy="17.3" r="1.35" fill="#1b1c1f"/></svg>';
  function unvalued(at, items) {
    const want = !!at && !st.usdOff && !!st.usd && on('rbx-usd-missing') && (on('rbx-totals') || on('rbx-win-usd'));
    const missing = want ? items.filter((it) => it.id && usdOf(it) === null) : [];
    for (const old of document.querySelectorAll('.rb-rx-unval')) if (!missing.length || old.parentElement !== at) old.remove();
    if (!missing.length) return;
    let line = at.querySelector(':scope > .rb-rx-unval');
    if (!line) {
      const mark = UNVAL_LOOK === 3 ? icon('rb-rx-ic rb-rx-unval-ic', ICON_WARN) : UNVAL_LOOK === 4 ? icon('rb-rx-ic rb-rx-unval-ic rb-rx-ic-usd', ICON_ROUTILITY) : null;
      line = h('div', 'rb-rx-unval rb-rx-unval-' + UNVAL_LOOK, [mark, h('span', 'rb-rx-unval-text')]);
    }
    if (at.firstElementChild !== line) at.prepend(line);
    const n = new Map();
    for (const it of missing) {
      // (an item Rolimon's doesn't list: the name on its card, not "Item <id>")
      const own = it.el && (it.el.querySelector('.item-card-name, .item-name') || {}).textContent;
      if (own && own.trim()) it.name = own.trim().slice(0, 80);
      const name = typeof RBX.itemName === 'function' ? RBX.itemName(it) : it.name || it.id;
      n.set(name, (n.get(name) || 0) + 1);
    }
    setText(line.querySelector('.rb-rx-unval-text'), 'Not valued on RoUtility: ' + [...n].map(([name, k]) => (k > 1 ? name + ' x' + k : name)).join(', '));
  }

  // a bar's arrow and words (diffWords())
  function fillDiff(bar, w) {
    if (bar.getAttribute('data-way') !== w.way) {
      bar.setAttribute('data-way', w.way);
      const arrow = bar.querySelector('.rb-rx-arrow');
      arrow.innerHTML = w.way === 'up' ? ICON_UP : w.way === 'down' ? ICON_DOWN : '';
      show(arrow, w.way === 'up' || w.way === 'down');
    }
    setText(bar.querySelector('.rb-rx-diff-amt'), w.amt);
    const pc = bar.querySelector('.rb-rx-diff-pct');
    setText(pc, w.pct);
    show(pc, !!w.pct);
  }
  // a difference's words, what you get less what you give and that as a part of what you give: { way: 'up' | 'down' |
  // 'even' | 'none', amt: "+52,971 RAP", "-$25.00 USD", pct: "(+63.5%)" }; "…" while loading, "Value: -" when there are
  // none to compare. Whole numbers only (the USD in cents), so a difference is exactly 0 or at least one. Also the trades
  // list's preview's Value bar (src/roblox/trades/trade-preview.js)
  function diffWords(give, get, label, format, loading, none) {
    const d = get - give;
    const way = loading || none ? 'none' : d > 0 ? 'up' : d < 0 ? 'down' : 'even';
    if (none) return { way, amt: label + ': -', pct: '' };
    if (loading) return { way, amt: '…', pct: '' };
    const sign = (n) => (n > 0 ? '+' : n < 0 ? '-' : '');
    const p = give > 0 ? (d / give) * 100 : null;
    return { way, amt: sign(d) + format(Math.abs(d)) + ' ' + label, pct: p == null ? '' : '(' + sign(p) + percent(Math.abs(p)) + '%)' };
  }
  const percent = (p) => p.toLocaleString('en-US', p > 0 && p < 0.1 ? { maximumSignificantDigits: 1 } : { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  // --- the trade window ---
  function tradeWindow(root) {
    const offers = [...root.querySelectorAll('.trade-list-detail-offer')];
    header(root);
    serialsButton(root);
    sendButton(root);
    if (!offers.length) {
      liftButtons(root, null); // (while Roblox reads the trade: the row where Roblox draws it)
      unvalued(null, []);
      return;
    }
    const mineAt = Math.max(0, offers.findIndex((o) => o.getAttribute('data-rb-mine') === '1')); // (yours: the first, else)
    const sides = offers.map((offer, i) => {
      const items = [];
      for (const card of offer.querySelectorAll('li.trade-item-card')) {
        const it = itemOf(card);
        cardLines(card, it);
        items.push(Object.assign(it, { el: card })); // (el: its name, unvalued())
      }
      let robux = Number(offer.getAttribute('data-rb-robux'));
      if (!offer.hasAttribute('data-rb-robux')) {
        const line = [...offer.querySelectorAll(`.robux-line${NOT_THEIRS}`)].find((l) => !l.querySelector('.text-lead'));
        robux = line ? beforeFee(digitsOf((line.querySelector(`.robux-line-value${NOT_THEIRS}`) || {}).textContent)) : 0;
      }
      const s = sums(items, robux, i === mineAt);
      totals(offer, s);
      return { offer, s, mine: i === mineAt, items };
    });
    if (sides.length === 2) {
      const give = sides[mineAt];
      const get = sides.find((x) => x !== give);
      diffs(sides[0].offer, give.s, get.s);
    }
    // (first in the offers' box: "You no longer own" goes before that box, so above it)
    unvalued(offers[0].parentElement, sides.flatMap((x) => x.items));
    liftButtons(root, sides[sides.length - 1].offer);
  }

  // The buttons' row (Roblox's Accept, Counter, our Send, Decline; or our own row with Send alone, a closed trade) up
  // beside the last side's totals, on the left under its "Total Value:", beside their Value and USD lines: LIFT_UNDER px
  // under the Value line's top, so Roblox's 40 px buttons end where the USD line does (two 24 px lines). Roblox's row is
  // React's, and so is the box around it: nothing is moved or remade, it's only drawn higher
  // (src/roblox/trades/trade-values.css, rb-rx-up: position relative, `top` up by --rb-rx-lift and the same off its
  // bottom margin, so the space it leaves under the totals goes too). A negative top margin can't do it: the row clears
  // the floated box of the offers above it (Roblox's .trade-buttons { clear: both }), and clearance would put it back.
  // How far up is measured here, each pass (a window resized, a zoom or the font loading: a pass too, at the end of this
  // file), from where the row is drawn without it: to there. Only where the buttons end at least LIFT_ROOM px left of
  // the totals (the narrow layout, a phone: not; the row then stays where Roblox draws it)
  const LIFT_ROOM = 16;
  const LIFT_UNDER = 8;
  function liftButtons(root, offer) {
    for (const row of root.querySelectorAll('.trade-buttons')) {
      const tot = offer && offer.querySelector('.rb-rx-total > .rb-rx-totals');
      const val = tot && tot.querySelector(':scope > .rb-rx-tot-val');
      const now = row.classList.contains('rb-rx-up') ? -parseFloat(getComputedStyle(row).top) || 0 : 0;
      let lift = 0;
      if (val && val.getClientRects().length && row.getClientRects().length) {
        const kids = [...row.children].filter((k) => k.getClientRects().length);
        const right = Math.max(...kids.map((k) => k.getBoundingClientRect().right));
        const up = row.getBoundingClientRect().top + now - val.getBoundingClientRect().top - LIFT_UNDER;
        if (kids.length && up > 0 && right + LIFT_ROOM <= tot.getBoundingClientRect().left) lift = Math.round(up * 100) / 100;
      }
      if (Math.abs(lift - now) < 0.01) continue;
      if (lift > 0) {
        row.style.setProperty('--rb-rx-lift', lift + 'px'); // (React gives the row no style of its own: never one to undo)
        row.classList.add('rb-rx-up');
      } else {
        row.classList.remove('rb-rx-up');
        row.style.removeProperty('--rb-rx-lift');
      }
    }
  }

  function partnerOf(root) {
    const id = root.getAttribute('data-rb-partner');
    if (id && /^\d{1,20}$/.test(id)) return id; // (stamped in the page's world: checked again here)
    const a = root.querySelector('h2 a.paired-name[href*="/users/"]');
    const m = a && /\/users\/(\d{1,20})\//.exec(a.getAttribute('href'));
    return m ? m[1] : null;
  }

  // "@username ↗" after "Trade with <name>"
  function header(root) {
    const h2 = root.querySelector('h2.trades-header-nowrap');
    const a = h2 && h2.querySelector('a.paired-name');
    const raw = root.getAttribute('data-rb-partner-name');
    const name = raw && /^\w{1,20}$/.test(raw) ? raw : null; // (stamped in the page's world: checked again here)
    const id = partnerOf(root);
    let tag = h2 && h2.querySelector('.rb-rx-at');
    if (!a || !name || !id || !on('rbx-name-links')) {
      if (tag) tag.remove();
      return;
    }
    if (!tag) tag = h('span', 'rb-rx-at', [h('span', 'rb-rx-at-name'), link('rb-rx-player-link')]);
    if (tag.previousElementSibling !== a) a.after(tag);
    // (its words without direction marks and spaces; usernames are letters, digits and _, checked by src/roblox/page-world/page-trade-data.js)
    const words = (a.textContent || '').replace(/[\s\u200e\u200f\u2066-\u2069]/g, '');
    const own = new RegExp('@' + name + '(?!\\w)', 'i').test(words);
    show(tag.firstChild, !own);
    if (tag.classList.contains('rb-rx-at-own') !== own) tag.classList.toggle('rb-rx-at-own', own);
    setText(tag.firstChild, '@' + name);
    const go = tag.querySelector('.rb-rx-player-link');
    setAttr(go, 'href', 'https://www.rolimons.com/player/' + id);
    setAttr(go, 'aria-label', "This player on Rolimon's");
  }

  function serialsButton(root) {
    const h2 = root.querySelector('h2.trades-header-nowrap');
    let btn = root.querySelector('.rb-rx-ser');
    let row = root.querySelector('.rb-rx-ser-row');
    const any = !!root.querySelector('li.trade-item-card .limited-icon-container .limited-number-container');
    // (Roblox's line: the first after the heading that's Roblox's (ours, Proof's row and the like skipped: their classes
    // start rb-; Proof's row can be there a moment as another trade opens), if it's text, at most a few inline words of
    // its own; never the offers)
    let next = h2 && h2.nextElementSibling;
    while (next && /^rb-/.test(next.className)) next = next.nextElementSibling;
    const line = next && textLine(next) ? next : null;
    const want = any && on('rbx-serials-button');
    for (const l of root.querySelectorAll('.rb-rx-ser-line')) if (l !== line || !want) l.classList.remove('rb-rx-ser-line');
    if (!h2 || !want) {
      if (btn) btn.remove();
      if (row) row.remove();
      return;
    }
    if (!btn) btn = makeSerials();
    if (line) {
      if (row) row.remove();
      if (!line.classList.contains('rb-rx-ser-line')) line.classList.add('rb-rx-ser-line'); // (its words and the button in a row)
      if (btn.parentElement !== line || btn !== line.lastChild) line.append(btn);
    } else {
      if (!row) row = h('div', 'rb-rx-ser-row');
      const pf = h2.nextElementSibling && h2.nextElementSibling.classList.contains('rb-pf-row') ? h2.nextElementSibling : null;
      const at = pf || h2;
      if (row.previousElementSibling !== at) at.after(row);
      if (btn.parentElement !== row) row.append(btn);
    }
    setAttr(btn, 'aria-pressed', st.serialsOff ? 'true' : 'false'); // (its state, which src/roblox/trades/trade-values.css draws)
  }
  function textLine(e) {
    const words = (e.textContent || '').trim();
    if (!words || words.length > 80) return false;
    for (const k of e.querySelectorAll('*')) if (!k.classList.contains('rb-rx-ser') && !k.closest('.rb-rx-ser') && !/^(SPAN|B|STRONG|TIME|EM|I)$/.test(k.tagName)) return false;
    return true;
  }
  function makeSerials() {
    const b = h('button', 'rb-rx-ser', [h('span', 'rb-rx-ser-pill', [h('span', 'icon-shop-limited'), h('span', 'rb-rx-ser-hash', ['#'])])]);
    b.type = 'button';
    b.setAttribute('aria-label', 'Hide serials');
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      st.serialsOff = !st.serialsOff;
      schedule(); // (at once: the stored value follows, and every other tab with it)
      try {
        chrome.storage.local.set({ [K_SERIALS]: st.serialsOff }).catch(() => {});
      } catch (err) {} // (the extension was reloaded under the page)
    });
    return b;
  }

  // Roblox's Standard button, as its own (Foundation's button: its classes, read from Roblox's page code)
  const BUTTON =
    'foundation-web-button relative clip group/interactable focus-visible:outline-focus disabled:outline-none cursor-pointer ' +
    'relative flex items-center justify-center stroke-none padding-y-none select-none radius-medium text-label-medium height-1000 ' +
    'padding-x-medium bg-action-standard content-action-standard';
  function sendLink(href) {
    const a = h('a', BUTTON + ' rb-rx-send', [
      h('div', 'absolute inset-[0] transition-colors group-hover/interactable:bg-[var(--color-state-hover)] group-active/interactable:bg-[var(--color-state-press)] group-disabled/interactable:bg-none'),
      h('span', 'flex items-center min-width-0 gap-small', [h('span', 'padding-y-xsmall text-truncate-end text-no-wrap')]),
    ]);
    a.firstChild.setAttribute('aria-hidden', 'true');
    a.style.textDecoration = 'none';
    a.lastChild.firstChild.textContent = 'Send';
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }
  // "Send": a link to a new trade with them, in a new tab
  function sendButton(root) {
    const id = partnerOf(root);
    let btn = root.querySelector('.rb-rx-send');
    let own = root.querySelector('.rb-rx-own-buttons');
    const offersBox = root.querySelector('.trade-list-detail-offer') && root.querySelector('.trade-list-detail-offer').parentElement;
    if (!id || !offersBox || root.getAttribute('data-rb-trade-status') === 'Completed' || !on('rbx-send')) {
      if (btn) btn.remove();
      if (own) own.remove();
      return;
    }
    const href = 'https://www.roblox.com/users/' + id + '/trade';
    if (!btn) btn = sendLink(href);
    setAttr(btn, 'href', href);
    const row = [...root.querySelectorAll('.trade-buttons')].find((r) => r !== own);
    if (row) {
      // Roblox's own row (an open trade): after Counter, before Decline (its last button)
      if (own) own.remove();
      const native = row.querySelectorAll(':scope > button');
      const before = native[native.length - 1]; // (Decline: last of Accept, Counter, Decline; an outbound trade's only one)
      if (before) {
        if (btn.nextElementSibling !== before) row.insertBefore(btn, before);
      } else if (btn.parentElement !== row) row.append(btn);
    } else {
      // a completed or closed trade: a row of its own under the items
      if (!own) own = h('div', 'trade-buttons rb-rx-own-buttons');
      if (own.previousElementSibling !== offersBox) offersBox.after(own);
      if (btn.parentElement !== own) own.append(btn);
    }
  }

  // --- the send page ---
  function sendPage(win) {
    const offers = [...win.querySelectorAll('.trade-request-window-offer')];
    for (const card of win.querySelectorAll('.trade-inventory-panel li.trade-item-card')) cardLines(card, itemOf(card));
    const mineAt = Math.max(0, offers.findIndex((o) => o.getAttribute('data-rb-mine') === '1')); // (yours: the first, else)
    const sides = offers.map((offer, i) => {
      const items = [];
      for (const row of offer.querySelectorAll('.trade-request-item')) {
        if (row.classList.contains('blank-item') || row.classList.contains('draggable-border')) continue;
        const it = itemOf(row);
        rowLine(row, it);
        items.push(Object.assign(it, { el: row })); // (el: its name, unvalued())
      }
      const s = sums(items, robuxTyped(offer), i === mineAt);
      totals(offer, s);
      return { offer, s, mine: i === mineAt, items };
    });
    sendHeader(win, offers, mineAt);
    unvalued(offers[0] || null, sides.flatMap((x) => x.items)); // (first in the first offer, above its "Your offer")
    if (sides.length === 2) {
      const give = sides[mineAt];
      const get = sides.find((x) => x !== give);
      // (under the first offer's totals, yours: Roblox puts it first, so the bars sit between the two offers, as in the
      // trade window)
      diffs(sides[0].offer, give.s, get.s);
      return { give: give.s, get: get.s };
    }
    return null;
  }
  // the Robux in an offer's box, as it shows them now. An amount Roblox's box doesn't take (50,000,000: the box red, its
  // own "After 30% fee" line 0) counts as none, as that line says; 1 is taken, the fee all of it. No box: the amount
  // src/roblox/page-world/page-trade-data.js read
  function robuxTyped(offer) {
    const input = offer.querySelector('.robux-input-group input');
    if (!input) return Number(offer.getAttribute('data-rb-robux')) || 0;
    const robux = digitsOf(input.value);
    const line = [...offer.querySelectorAll(`.robux-line${NOT_THEIRS}`)].find((l) => !l.querySelector('.text-lead'));
    const fee = line && (line.querySelector(`.robux-line-value${NOT_THEIRS}`) || {}).textContent;
    return afterFee(robux) > 0 && /^\s*0\s*$/.test(fee || '') ? 0 : robux;
  }
  function sendHeader(win, offers, mineAt) {
    const span = win.querySelector('h1.trades-header-nowrap > .paired-name');
    let tag = win.querySelector('h1.trades-header-nowrap .rb-rx-at');
    const theirs = offers.length === 2 ? offers[mineAt === 0 ? 1 : 0] : null;
    const stamped = theirs && theirs.getAttribute('data-rb-user');
    // (with Roblox's language in front too: /de/users/<id>/trade, /pt-br/…)
    const inUrl = /^(?:\/[a-z]{2}(?:-[a-z]{2,4})?)?\/users\/(\d{1,20})\/trade\/?$/i.exec(location.pathname);
    const id = stamped && /^\d{1,20}$/.test(stamped) ? stamped : inUrl ? inUrl[1] : null;
    if (!span || !id || !on('rbx-name-links')) {
      if (tag) tag.remove();
      return;
    }
    if (!tag) tag = h('span', 'rb-rx-at rb-rx-at-own', [link('rb-rx-player-link')]);
    if (tag.previousElementSibling !== span) span.after(tag);
    const go = tag.querySelector('.rb-rx-player-link');
    setAttr(go, 'href', 'https://www.rolimons.com/player/' + id);
    setAttr(go, 'aria-label', "This player on Rolimon's");
  }
  // a chosen item's row: its Value and USD after its RAP (with the cards' switch: Roblox's own RAP line while it's off)
  function rowLine(row, it) {
    let box = row.querySelector(':scope > .rb-rx-row');
    if (!on('rbx-card-values')) {
      if (box) box.remove();
      if (row.classList.contains('rb-rx-row-on')) row.classList.remove('rb-rx-row-on');
      return;
    }
    if (!box) {
      box = h('div', 'rb-rx-row', [
        h('span', 'rb-rx-line rb-rx-rap', [h('span', 'icon-robux-16x16'), h('span', 'rb-rx-num')]),
        h('span', 'rb-rx-line rb-rx-val', [h('span', 'rb-rx-num'), link('rb-rx-item-link')]),
        h('span', 'rb-rx-line rb-rx-usd', [icon('rb-rx-ic rb-rx-ic-usd', ICON_ROUTILITY), h('span', 'rb-rx-num rb-rx-gold')]),
      ]);
    }
    const name = row.querySelector(':scope > .item-name');
    if (name ? box.previousElementSibling !== name : box.parentElement !== row) {
      if (name) name.after(box);
      else row.append(box);
    }
    if (!row.classList.contains('rb-rx-row-on')) row.classList.add('rb-rx-row-on'); // (Roblox's own RAP line hidden: trade-values.css)
    setText(box.querySelector('.rb-rx-rap .rb-rx-num'), num(it.rap));
    fillItem(box, it);
  }

  const wordsOf = (b) => (b.textContent || '').replace(/\s+/g, ' ').trim();
  function sendsOf(d) {
    const buttons = [...d.querySelectorAll('button')].filter((b) => !b.closest('.rb-rx-sum'));
    const send = buttons.filter((b) => /^send$/i.test(wordsOf(b)));
    if (send.length) return send;
    const main = buttons.filter((b) => b.classList.contains('bg-action-emphasis') && !/^cancel$/i.test(wordsOf(b)));
    return main.length === 1 ? main : [];
  }
  // whether a click on `btn` in pop-up `d` is held: it's that pop-up's Send while our warning's tick box is shown and empty,
  // read from the pop-up as it is now (not from our class on Roblox's button, which React may draw again without it)
  function heldClick(d, btn) {
    if (!settingsRead || !on('rbx-overpay')) return false;
    const review = d.querySelector('.rb-rx-sum .rb-rx-review');
    const tick = review && review.querySelector('input.rb-rx-tick');
    return !!tick && !review.hidden && !tick.checked && sendsOf(d).includes(btn);
  }
  // (our class and aria-disabled on Send only show it's held: put back at once should React draw the button's classes
  // again, its own observer, on the buttons held only)
  const classWatch = new MutationObserver(schedule);
  const watched = new WeakSet();
  function sendPopup(sum) {
    for (const d of document.querySelectorAll('[role="dialog"]')) {
      const box = d.querySelector('.rb-rx-sum');
      const foot = d.querySelector('.text-footer');
      const body = d.querySelector('.text-content-emphasis');
      const sends = sendsOf(d);
      if (!sum || !foot || !body || !sends.length || d.getAttribute('data-state') === 'closed' || !on('rbx-overpay')) {
        if (box) box.remove();
        // (Roblox's Send never left held without our box: the overpay switch turned off with it held, say)
        for (const g of d.querySelectorAll('button.rb-rx-gated')) {
          g.classList.remove('rb-rx-gated');
          g.removeAttribute('aria-disabled');
        }
        continue;
      }
      popupBox(d, body, sends, box, sum);
    }
  }
  function popupBox(d, body, sends, box, sum) {
    if (!box) {
      const side = (word) =>
        h('div', 'rb-rx-sum-side', [
          h('div', 'rb-rx-sum-head', [word]),
          h('div', 'rb-rx-sum-row rb-rx-sum-val', [h('span', 'rb-rx-sum-label', ['Value']), h('span', 'rb-rx-num')]),
          h('div', 'rb-rx-sum-row rb-rx-sum-rap', [h('span', 'rb-rx-sum-label', ['RAP']), h('span', 'rb-rx-num')]),
          h('div', 'rb-rx-sum-row rb-rx-sum-usd', [h('span', 'rb-rx-sum-label', ['USD']), h('span', 'rb-rx-num rb-rx-gold')]),
        ]);
      const tick = h('input');
      tick.type = 'checkbox';
      tick.className = 'rb-rx-tick';
      tick.addEventListener('change', () => schedule());
      box = h('div', 'rb-rx-sum', [
        h('div', 'rb-rx-sum-sides', [side('You give'), side('You receive')]),
        h('div', 'rb-rx-warn'),
        h('label', 'rb-rx-review', [tick, h('span', null, ["I've reviewed this trade"])]),
      ]);
    }
    if (box.previousElementSibling !== body) body.after(box);
    const sides = box.querySelectorAll('.rb-rx-sum-side');
    [sum.give, sum.get].forEach((s, i) => {
      const side = sides[i];
      setText(side.querySelector('.rb-rx-sum-val .rb-rx-num'), s.valueLoading ? '…' : s.valueNone ? '-' : num(s.value));
      setText(side.querySelector('.rb-rx-sum-rap .rb-rx-num'), num(s.rap));
      const usd = side.querySelector('.rb-rx-sum-usd');
      show(usd, !st.usdOff);
      setText(usd.querySelector('.rb-rx-num'), s.usdLoading ? '…' : usdText(s.usd || null));
    });
    const over = sum.give.value - sum.get.value;
    const part = sum.give.value > 0 ? over / sum.give.value : 0;
    const known = !sum.give.valueLoading && !sum.get.valueLoading && !sum.give.valueNone && !sum.get.valueNone;
    const warn = known && over > 0 && part > WARN_OVER;
    const w = box.querySelector('.rb-rx-warn');
    show(w, warn);
    if (warn) setText(w, "You're overpaying by " + num(over) + ' (+' + percent(part * 100) + '%)');
    const review = box.querySelector('.rb-rx-review');
    const tick = review.querySelector('input');
    // (a new trade in the same pop-up: ticked again)
    const sig = [sum.give.value, sum.get.value, sum.give.rap, sum.get.rap].join('|');
    if (box.getAttribute('data-sig') !== sig) {
      box.setAttribute('data-sig', sig);
      tick.checked = false;
    }
    show(review, warn);
    const gated = warn && !tick.checked;
    for (const g of d.querySelectorAll('button.rb-rx-gated')) {
      if (sends.includes(g)) continue;
      g.classList.remove('rb-rx-gated'); // (one no longer taken for Send)
      g.removeAttribute('aria-disabled');
    }
    for (const send of sends) {
      if (send.classList.contains('rb-rx-gated') !== gated) send.classList.toggle('rb-rx-gated', gated);
      setAttr(send, 'aria-disabled', gated ? 'true' : null);
      if (!watched.has(send)) {
        watched.add(send);
        classWatch.observe(send, { attributes: true, attributeFilter: ['class', 'aria-disabled'] });
      }
    }
  }

  // --- clicks: before Roblox's own (capture, on the document: Roblox's listen lower down) ---
  document.addEventListener(
    'click',
    (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t) return;
      // the pop-up's Send while the tick box is empty: nothing (the box's line flashes)
      const dialog = t.closest('[role="dialog"]');
      const pressed = dialog && t.closest('button');
      if (pressed && heldClick(dialog, pressed)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const review = dialog.querySelector('.rb-rx-review');
        if (review) {
          review.classList.remove('rb-rx-flash');
          void review.offsetWidth;
          review.classList.add('rb-rx-flash');
        }
        return;
      }
      // our links (↗): only theirs (the card around them is a link to the item's Roblox page, and the send page's
      // picks the item)
      if (t.closest('a.rb-rx-link')) {
        e.stopPropagation();
        return;
      }
      // the sparkle button: the copy's page on Rolimon's (switched off: Roblox's own)
      const spark = t.closest('.limited-icon-container');
      const card = spark && spark.closest('li.trade-item-card');
      const ci = card && card.getAttribute('data-rb-ci');
      if (ci && settingsRead && on('rbx-sparkle')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        window.open(copyPage(ci), '_blank', 'noopener');
      }
    },
    true
  );
  // Enter on our ↗ (focused with Tab): the browser's own, opening the link. The send page's inventory card around it takes
  // Enter itself (Roblox's onKeyDown: it cancels the key and picks the item), so the key stops here, before the card's;
  // its default stays (only Enter: Space on a link does nothing of its own)
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Enter' || !(e.target instanceof Element) || !e.target.closest('a.rb-rx-link')) return;
      e.stopPropagation();
    },
    true
  );

  // --- Roblox's white Robux icon, for the Robux icons by our numbers --- Roblox's pages carry two sets of Robux icons
  // under the same names: its StyleGuide's (round "R$", 16 px) and its economy icons' (the hexagon, 20 px boxes with
  // blank sides), whichever stylesheet comes last winning. Read again when the theme changes; until Roblox's stylesheets
  // have loaded, tried at most once a second.
  let rwTheme = null;
  let rwTried = 0;
  let rwFails = 0;
  function robuxWhite() {
    const body = document.body;
    if (!body) return;
    const theme = body.closest('.dark-theme') ? 'dark' : body.closest('.light-theme') ? 'light' : 'none';
    if (theme === rwTheme || Date.now() - rwTried < 1000) return;
    rwTried = Date.now();
    const probe = h('span', 'icon-robux-white-16x16');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:absolute;left:-200px;top:0;visibility:hidden;pointer-events:none';
    body.append(probe);
    const cs = getComputedStyle(probe);
    const img = cs.backgroundImage;
    const pos = cs.backgroundPosition;
    const size = cs.backgroundSize;
    const w = parseFloat(cs.width);
    const ht = parseFloat(cs.height);
    probe.remove();
    if (!/^url\(/.test(img) || !(w > 0 && w <= 32) || !(ht > 0 && ht <= 32)) {
      if (++rwFails <= 60) setTimeout(schedule, 1100); // (not loaded yet: again in a second, for a minute at most)
      return;
    }
    rwTheme = theme;
    const root = document.documentElement;
    const set = (k, v) => {
      if (root.style.getPropertyValue(k) !== v) root.style.setProperty(k, v);
    };
    set('--rb-rx-rw-img', img);
    set('--rb-rx-rw-pos', pos);
    set('--rb-rx-rw-size', size);
    set('--rb-rx-rw-w', w + 'px');
    set('--rb-rx-rw-h', ht + 'px');
    set('--rb-rx-rw-mx', (16 - w) / 2 + 'px');
    set('--rb-rx-rw-my', (16 - ht) / 2 + 'px');
    root.classList.add('rb-rx-rw');
    root.classList.toggle('rb-rx-rw-dark', theme === 'dark');
  }

  // --- for the trades list (src/roblox/trades/trades-list.js, src/roblox/trades/trade-preview.js, loaded after this file into the same world): the
  // same settings, numbers and helpers, and a pass of theirs after each of this file's ---
  const after = [];
  globalThis.RBX = {
    st, valueOf, rtOn, sums, afterFee, beforeFee, robuxCounted, num, digitsOf, usdText, diffWords, keyOf, h, icon, link, sourceIcon,
    setText, setAttr, show, ICON_UP, ICON_DOWN, ICON_ROLIMONS, ICON_ROUTILITY, itemOf, sendsOf, NOT_THEIRS, rightAfter,
    schedule: () => schedule(),
    onPass: (f) => after.push(f),
  };

  // --- the passes ---
  function pass() {
    try {
      if (!settingsRead) return; // (nothing drawn before the switches are read: the trades list's and others' passes still run)
      fromSettings();
      dropOld(); // (a page left open for a day)
      refresh();
      if (on('rbx-card-values') || on('rbx-totals')) robuxWhite(); // (only for icons of ours: none drawn, Roblox's own read)
      // (the serials hidden or shown: src/roblox/trades/trade-values.css, the trade window's cards only; the page's own element, not React's;
      // shown whatever was kept while their button is switched off)
      const html = document.documentElement;
      const noSerials = st.serialsOff && on('rbx-serials-button');
      if (html.classList.contains('rb-rx-no-serials') !== noSerials) html.classList.toggle('rb-rx-no-serials', noSerials);
      const detail = document.querySelector('.trades-list-detail');
      if (detail) tradeWindow(detail);
      const win = document.querySelector('.trade-request-window');
      const sum = win ? sendPage(win) : null;
      sendPopup(sum);
      const spark = on('rbx-sparkle');
      for (const card of document.querySelectorAll('li.trade-item-card[data-rb-ci]')) {
        const c = card.querySelector('.limited-icon-container');
        if (c && c.classList.contains('rb-rx-spark') !== spark) c.classList.toggle('rb-rx-spark', spark); // (its pointer: trade-values.css)
      }
      if (!spark) for (const c of document.querySelectorAll('.rb-rx-spark')) c.classList.remove('rb-rx-spark');
    } finally {
      // (the list's and the preview's passes even when the trade window's failed: an error there mustn't stop them)
      for (const f of after) {
        try {
          f();
        } catch (e) {
          console.warn('RoTrading Utilities (Roblox trades list):', e);
        }
      }
    }
  }
  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      try {
        pass();
      } catch (e) {
        console.warn('RoTrading Utilities (Roblox trades):', e);
      }
    });
  }
  new MutationObserver(schedule).observe(document, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['data-rb-id', 'data-rb-rap', 'data-rb-ci', 'data-rb-robux', 'data-rb-mine', 'data-rb-partner', 'data-rb-partner-name', 'data-rb-trade-status', 'data-state', 'value'],
  });
  document.addEventListener('input', (e) => {
    if (e.target instanceof Element && e.target.closest('.robux-input-group')) schedule();
  });
  // (what liftButtons() measures changes with the window's width, the zoom and the font, none of them a change to the page)
  window.addEventListener('resize', schedule);
  try {
    document.fonts.addEventListener('loadingdone', schedule);
  } catch (e) {}
  setInterval(schedule, 30e3); // (newer numbers: refresh() asks for them)
  schedule();
})();
});
