// An item's or a dynamic head's page on Roblox: a ↗ after its name to its page on Rolimon's, its Value and USD under Best
// Price, and by each reseller a Trade link and a ↗ to that player's page on Rolimon's.
// It asks nothing of Roblox. The page can change its item without loading again, so the id is read at every pass.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(() => {
  if (globalThis.__rbItem) return; // (once a page)
  globalThis.__rbItem = true;

  const S = RB.settings;
  // Roblox's own price read past other extensions' copies of it, ours under it with theirs allowed in between
  // (src/roblox/other-extensions.js)
  const { NOT_THEIRS, rightAfter } = RBC;
  const set = { read: false };
  const PATH = /^\/(?:[a-z]{2}(?:[-_][a-z]{2,4})?\/)?(catalog|bundles)\/([1-9]\d{0,19})(?:[/?#]|$)/i;
  const num = (n) => Math.round(n).toLocaleString('en-US');
  // (to the cent, after the $ sign's icon: "47.00", "418,000.00")
  const usdText = (n) => Math.max(0.01, n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // --- the copies (chrome.storage.local), as src/roblox/trades/trade-values.js reads them ---
  const K_USD = 'usd:v2';
  const K_RT = 'rtval:v1';
  const K_ROLI = 'rolival:v1';
  const K_FACE = 'rtface:v1';
  const KEYS = [K_USD, K_RT, K_ROLI, K_FACE];
  const st = { read: false, usd: null, rt: null, roli: null, face: null, usdFailed: false, roliFailed: false };
  const COPY = { usd: K_USD, rt: K_RT, roli: K_ROLI, face: K_FACE };
  const MAX_AGE = 24 * 3600e3; // (RoUtility's copies older than a day are as none: src/roblox/trades/trade-values.js)
  const mapOf = (o) => (o && o.map && typeof o.map === 'object' ? o : null);
  function take(o, changes) {
    for (const [name, k] of Object.entries(COPY)) {
      if (changes && !o[k]) continue;
      const v = changes ? o[k].newValue : o[k];
      st[name] = mapOf(v);
    }
    for (const name of ['usd', 'rt', 'face']) if (st[name] && !(Date.now() - st[name].t < MAX_AGE)) st[name] = null;
  }
  try {
    chrome.storage.local.get(KEYS).then(
      (o) => {
        st.read = true;
        take(o || {}, false);
        soon();
      },
      () => (st.read = true)
    );
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !KEYS.some((k) => k in changes)) return;
      take(changes, true);
      soon();
    });
  } catch (e) {
    st.read = true; // (the extension was reloaded under the page)
  }

  // newer copies asked of the background, only what's shown needs, at most once a minute each
  let askedRt = 0;
  let askedRoli = 0;
  function refresh() {
    const values = S.on('it-values');
    if (!st.read || !set.read || !(values || S.on('it-link'))) return;
    const now = Date.now();
    const ask = (type, failed) => {
      try {
        chrome.runtime
          .sendMessage({ type })
          .then((r) => {
            if (r && r.ok === false && !st[failed]) {
              st[failed] = true;
              soon();
            }
          })
          .catch(() => {});
      } catch (e) {} // (the extension was reloaded under the page)
    };
    const rtWanted = values && (S.usd('item') || S.source('item') === 'routility');
    if (rtWanted && (!st.usd || !st.rt || !st.face || now - st.usd.t > 10 * 60e3) && now - askedRt > 60e3) {
      askedRt = now;
      ask('usd', 'usdFailed');
    }
    if ((!st.roli || now - st.roli.t > 5 * 60e3) && now - askedRoli > 60e3) {
      askedRoli = now;
      ask('roliValues', 'roliFailed');
    }
  }

  // --- the item: { id, kind: 'a' | 'b', key, rtId }, or null (not an item's page, or Roblox still drawing another one) ---
  function item() {
    const m = PATH.exec(location.pathname);
    if (!m || !document.querySelector('.item-details-section')) return null;
    let id = m[2];
    let kind = m[1].toLowerCase() === 'bundles' ? 'b' : 'a';
    // (Roblox's own word on what's drawn: another item's, while it changes pages, draws nothing yet)
    const data = document.querySelector('#asset-resale-data-container[data-target-id]');
    if (data) {
      const did = data.getAttribute('data-target-id');
      const dkind = data.getAttribute('data-is-bundle') === 'true' ? 'b' : 'a';
      // (an old face's address with its bundle drawn: that bundle, when it's the one the face became)
      const face = dkind === 'b' && kind === 'a' && st.face ? st.face.map[did] : null;
      if (face != null && String(face) === id) [id, kind] = [did, 'b'];
      else if (did !== id || dkind !== kind) return null;
    }
    // (an old face's page that stays one: the bundle that face became, from RoUtility's faces)
    if (kind === 'a' && st.face) {
      for (const [b, f] of Object.entries(st.face.map)) {
        if (String(f) === id && /^\d{1,20}$/.test(b)) {
          [id, kind] = [b, 'b'];
          break;
        }
      }
    }
    let rtId = id;
    if (kind === 'b') {
      const f = st.face && st.face.map[id];
      rtId = /^\d{1,20}$/.test(String(f)) ? String(f) : null;
    }
    return { id, kind, key: (kind === 'b' ? 'b' : '') + id, rtId };
  }

  const rtOn = () => S.source('item') === 'routility' && !!st.rt;
  function numbers(it) {
    const pos = (v) => (typeof v === 'number' && v > 0 && Number.isFinite(v) ? v : null);
    const m = rtOn() ? st.rt : st.roli;
    const value = m ? pos(m.map[it.key]) : null;
    const usd = S.usd('item') && st.usd ? pos(st.usd.map[it.key]) : null;
    return { value, usd, listed: value != null || usd != null };
  }
  const roliPage = (it) => 'https://www.rolimons.com/' + (it.kind === 'b' ? 'bundle/' : 'item/') + it.id;
  const valuePage = (it) => (rtOn() && it.kind !== 'b' ? 'https://routility.io/items/' + it.id : roliPage(it));

  // --- drawing ---
  const h = (tag, cls, kids) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    for (const k of kids || []) if (k) el.append(k);
    return el;
  };
  const setText = (el, t) => el.textContent !== t && (el.textContent = t);
  const setAttr = (el, name, v) => (v == null ? el.hasAttribute(name) && el.removeAttribute(name) : el.getAttribute(name) !== v && el.setAttribute(name, v));
  function icon(cls, svg) {
    const s = h('span', cls);
    s.innerHTML = svg; // (the extension's own drawings: src/shared/logos.js)
    return s;
  }

  const ICON_DOLLAR =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3" ' +
    'stroke-linecap="round" stroke-linejoin="round" d="M12 2.5v19M17 6.6C16.2 5.2 14.4 4.4 12 4.4c-3 0-5 1.5-5 3.6 0 4.9 10 2.5 10 7.5 0 2.1-2.1 3.7-5 3.7-2.6 0-4.5-1-5.3-2.6"/></svg>';
  // one line: its logo (the value's site's, or the dollar sign), then its number, a link to its page
  function line(kind) {
    const el = h('a', 'rb-it-line', [icon('rb-it-ic', kind === 'usd' ? ICON_DOLLAR : RB.ICON_ROLIMONS), h('span', 'rb-it-num')]);
    el.target = '_blank';
    el.rel = 'noopener noreferrer';
    el.dataset.part = kind;
    return el;
  }
  // the number's type as Roblox's own price's, read from it each pass (its theme's, or another extension's font)
  function priceType(from) {
    const num = from && from.querySelector(`.item-price-value${NOT_THEIRS} .text-robux-lg, .text-robux-lg${NOT_THEIRS}`);
    if (!num) return;
    const c = getComputedStyle(num);
    const want = [c.fontFamily, c.fontSize, c.fontWeight, c.lineHeight, c.color].join('|');
    if (box.dataset.type === want) return;
    box.dataset.type = want;
    for (const [k, v] of [['--rb-it-font', c.fontFamily], ['--rb-it-size', c.fontSize], ['--rb-it-weight', c.fontWeight], ['--rb-it-lh', c.lineHeight], ['--rb-it-color', c.color]])
      box.style.setProperty(k, v);
  }
  let box = null;
  const parts = {};
  function drawValues(it) {
    const want = it && set.read && st.read && S.on('it-values') ? numbers(it) : null;
    if (!want || !want.listed) {
      if (box && box.isConnected) box.remove();
      return;
    }
    if (!box) {
      box = h('div', 'rb-it-vals');
      for (const k of ['value', 'usd']) box.append((parts[k] = line(k)));
    }
    for (const [k, v] of Object.entries({ value: want.value, usd: want.usd })) {
      const el = parts[k];
      el.hidden = v == null;
      if (v == null) continue;
      const text = k === 'usd' ? usdText(v) : num(v);
      setText(el.querySelector('.rb-it-num'), text);
      setAttr(el, 'href', k === 'value' ? valuePage(it) : it.rtId ? 'https://routility.io/items/' + it.rtId : null);
      const src = k === 'value' ? (rtOn() ? 'rt' : 'roli') : k;
      if (el.dataset.src !== src) {
        el.dataset.src = src;
        if (k === 'value') el.querySelector('.rb-it-ic').innerHTML = src === 'rt' ? RB.ICON_ROUTILITY : RB.ICON_ROLIMONS; // (the value's logo the source's)
      }
      setAttr(el, 'aria-label', (k === 'value' ? (src === 'rt' ? "RoUtility's value" : "Rolimon's value") : 'USD on RoUtility') + ': ' + (k === 'usd' ? '$' : '') + text);
    }
    // where: right under Roblox's price, in its column (5 px apart, as its own lines); with no price line, at the column's
    // top; with no Best Price row at all, at the top of the details
    const section = document.querySelector('.item-details-section');
    const info = section.querySelector(`.price-row-container .price-info${NOT_THEIRS}`);
    if (info) {
      const price = info.querySelector(`:scope > .item-price-value${NOT_THEIRS}, :scope > .icon-robux-price-container${NOT_THEIRS}`);
      if (price) {
        if (!rightAfter(box, price)) price.after(box);
      } else if (box.parentElement !== info || !rightAfter(box, null)) info.prepend(box);
      priceType(info);
      return;
    }
    if (section.firstElementChild !== box) section.prepend(box);
    priceType(section);
  }

  // --- the Trade buttons ---
  const ICON_TRADE = // (two arrows, one each way)
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" ' +
    'stroke-linecap="round" stroke-linejoin="round" d="M4 8h14l-4-4M20 16H6l4 4"/></svg>';
  function viewer() {
    const meta = document.querySelector('meta[name="user-data"]');
    const id = meta && meta.getAttribute('data-userid');
    return id && /^\d{1,20}$/.test(id) ? id : null;
  }
  // the seller's id in a reseller's row: Roblox's Buy button's, else its link to their profile, else their picture's
  function sellerOf(row) {
    const buy = row.querySelector('.reseller-purchase-button[data-expected-seller-id]');
    const b = buy && buy.getAttribute('data-expected-seller-id');
    if (b && /^\d{1,20}$/.test(b.trim())) return b.trim();
    for (const a of row.querySelectorAll('a[href*="/users/"]')) {
      if (a.classList.contains('rb-it-trade')) continue;
      const m = /\/users\/(\d{1,20})\/profile/i.exec(a.getAttribute('href') || '');
      if (m) return m[1];
    }
    const pic = row.querySelector('[thumbnail-target-id]');
    const p = pic && /avatar|headshot/i.test(pic.getAttribute('thumbnail-type') || '') ? pic.getAttribute('thumbnail-target-id') : null;
    return p && /^\d{1,20}$/.test(p) ? p : null;
  }
  // Roblox's own reseller Trade button (its classes: Buy's size, 12 px before it, on Buy's line), outlined as Buy
  // (Roblox's own is its grey one), the arrows and "Trade" in it
  function tradeButton(seller) {
    const a = h('a', 'btn-min-width btn-secondary-md reseller-trade-link rb-it-trade', [icon('rb-it-trade-ic', ICON_TRADE), h('span', 'rb-it-trade-words', ['Trade'])]);
    a.href = '/users/' + seller + '/trade';
    a.target = '_blank'; // (a new tab: the item page stays)
    a.rel = 'noopener';
    a.title = 'Send them a trade';
    a.setAttribute('aria-label', 'Send them a trade');
    const el = h('div', 'trade-button-container rb-it-trade-box', [a]);
    el.dataset.seller = seller;
    return el;
  }
  // --- the ↗ after the item's name, to its page on Rolimon's, and after each reseller's, to that player's ---
  const ICON_OPEN = // (src/roblox/trades/trade-values.js's: a box with an arrow out of it)
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 3h7v7h-2.2V6.76l-8.02 ' +
    '8.02-1.56-1.56 8.02-8.02H14V3ZM5.5 5H11v2.2H5.7v11.1h11.1V13H19v5.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 3 18.5v-11A2.5 2.5 ' +
    '0 0 1 5.5 5Z"/></svg>';
  function openLink(cls, words) {
    const a = h('a', cls);
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.innerHTML = ICON_OPEN; // (the constant above only)
    a.setAttribute('aria-label', words);
    return a;
  }
  let itemLink = null;
  function drawItemLink(it) {
    const listed = it && set.read && S.on('it-link') && st.roli && typeof st.roli.map[it.key] === 'number';
    const name = listed ? document.querySelector('.item-details-name-row h1, .item-name-container h1') : null;
    if (!name) {
      if (itemLink && itemLink.isConnected) itemLink.remove();
      return;
    }
    if (!itemLink) itemLink = openLink('rb-it-link', "This item on Rolimon's");
    setAttr(itemLink, 'href', roliPage(it));
    if (name.lastChild !== itemLink) name.append(itemLink);
  }
  // (a reseller's: Roblox's box for the name and its verified badge, ours last in it; without that box, right after the name)
  function drawPlayerLink(row, seller) {
    let link = null;
    for (const a of row.querySelectorAll('a.rb-it-player')) {
      if (link || !seller) a.remove(); // (one only)
      else link = a;
    }
    const name = seller && row.querySelector('.resale-info a.text-name, .resale-info .username');
    if (!name) {
      if (link) link.remove();
      return;
    }
    if (!link) link = openLink('rb-it-player', "This player on Rolimon's");
    setAttr(link, 'href', 'https://www.rolimons.com/player/' + seller);
    const box = name.closest('.item-reseller-container');
    if (box) box.lastElementChild !== link && box.append(link);
    else if (name.nextElementSibling !== link) name.after(link);
  }

  function drawRows() {
    const shown = set.read && !!item();
    const on = shown && S.on('it-trade');
    const links = shown && S.on('it-player');
    const me = viewer();
    for (const row of document.querySelectorAll('.reseller-item:not(.routility-owner-row)')) {
      drawPlayerLink(row, links ? sellerOf(row) : null);
      const ours = row.querySelector('.rb-it-trade-box');
      const seller = on ? sellerOf(row) : null;
      const at = row.querySelector('.reseller-buttons-container');
      const skip =
        !seller ||
        seller === me ||
        !at ||
        !!row.querySelector('.remove-sale, .reseller-offer-btn, .reseller-trade-link:not(.rb-it-trade)'); // (Roblox's own)
      if (skip) {
        if (ours) ours.remove();
        continue;
      }
      // (anywhere in Buy's box: Roblox's styles put it before Buy whatever else another extension puts first)
      if (ours && ours.dataset.seller === seller && ours.parentElement === at) continue;
      if (ours) ours.remove(); // (Roblox gave the row to another seller, or drew its buttons again)
      at.prepend(tradeButton(seller));
    }
    // (rows Roblox took away took ours with them; one left outside a row, none)
    for (const el of document.querySelectorAll('.rb-it-trade-box')) if (!el.closest('.reseller-item')) el.remove();
  }

  function draw() {
    const it = item();
    drawItemLink(it);
    drawValues(it);
    drawRows();
    refresh();
  }

  S.ready.then(() => {
    set.read = true;
    draw();
  });
  S.watch(soon); // (a switch, the USD's or whose values: as the page is now)

  let due = false;
  function soon() {
    if (due) return;
    due = true;
    setTimeout(() => {
      due = false;
      draw();
    }, 150);
  }
  const ours = (n) => n === box || (box && box.contains(n)) || (n instanceof Element && !!n.closest('.rb-it-trade-box, .rb-it-player, .rb-it-link'));
  new MutationObserver((records) => {
    // (our own change sets nothing off again)
    // (a change of words or of an id has no nodes added or taken: Roblox's unless it's in ours)
    const mine = (r) => ours(r.target) || (r.type === 'childList' && [...r.addedNodes, ...r.removedNodes].every(ours));
    if (records.every(mine)) return;
    soon();
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true, // (a row Roblox gives another seller, an item drawn in place of another: their ids change)
    attributeFilter: ['data-expected-seller-id', 'href', 'thumbnail-target-id', 'data-target-id', 'data-is-bundle'],
  });
  // (Roblox's theme, light or dark, on the body: the numbers' colour read again)
  if (document.body) new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  addEventListener('popstate', soon);
  draw();
})();
});
