// "Proof" on a completed trade: its items, values, players and date as a short text you can edit and copy.
// It asks nobody anything, and copies only on your own click.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(function () {
  'use strict';
  if (window.__rbRobloxProof) return;
  window.__rbRobloxProof = true;
  const RBX = globalThis.RBX;
  if (!RBX || typeof RBX.onPass !== 'function') return; // (src/roblox/trades/trade-values.js not running: nothing to add to)

  // --- the switch (src/shared/settings.js): off until the stored switches are read, a pass on each change ---
  const SETTINGS = globalThis.RB && globalThis.RB.settings;
  let settingsRead = !SETTINGS;
  const enabled = () => settingsRead && (!SETTINGS || SETTINGS.on('rbx-proof'));
  if (SETTINGS) {
    SETTINGS.ready.then(() => {
      settingsRead = true;
      RBX.schedule();
    });
    // (and the Robux's counting, the USD and RoUtility on Roblox: an open pop-up's text written again, as with values read
    // late, unless changed by hand)
    const WATCH = ['rbx-proof', 'robux-rate', 'robux-rate-in', 'usd', 'values', 'rbx-routility'];
    SETTINGS.watch((keys) => WATCH.some((k) => keys.has(k)) && RBX.schedule());
  }

  const MIN_PART = 0.3;
  const K_NAMES = 'roliname:v1';
  const ICON_X =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="m4 4 8 8M12 4l-8 8"/></svg>';

  // --- Rolimon's names and acronyms: { t, map: { id | "b<bundle id>": [name, acronym] } } ---
  let names = null;
  function takeNames(v) {
    names = v && typeof v === 'object' && v.map && typeof v.map === 'object' ? v : null;
    RBX.schedule();
  }
  try {
    chrome.storage.local.get(K_NAMES).then((o) => takeNames(o && o[K_NAMES]), () => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[K_NAMES]) takeNames(changes[K_NAMES].newValue);
    });
  } catch (e) {} // (the extension was reloaded under the page)
  // a newer copy asked of the background when a proof is opened without one (src/background/roblox-values.js reads Rolimon's list, the
  // values and the names together), at most once a minute
  let askedAt = 0;
  function askNames() {
    if ((names && Date.now() - names.t < 10 * 60e3) || Date.now() - askedAt < 60e3) return;
    askedAt = Date.now();
    try {
      chrome.runtime.sendMessage({ type: 'roliValues' }).catch(() => {});
    } catch (e) {}
  }

  function short(n) {
    n = Math.floor(Number(n));
    if (!Number.isFinite(n) || n < 0) return '-';
    if (n < 1000) return String(n);
    const s = String(n); // (whole digits: no "e" below 1e21)
    const [zeros, unit] = n >= 1e9 ? [9, 'b'] : n >= 1e6 ? [6, 'm'] : [3, 'k'];
    const whole = s.length - zeros;
    const frac = s.slice(whole, whole + Math.max(0, 3 - whole)).replace(/0+$/, '');
    return s.slice(0, whole) + (frac ? '.' + frac : '') + unit;
  }
  // (A millionth of a cent added before cutting: 0.73 + 3.80 adds up to 4.52999... in fractions)
  function usdShort(x) {
    const cents = Math.floor(Number(x) * 100 + 1e-6);
    if (!Number.isFinite(cents) || cents <= 0) return '-';
    if (cents < 1000) return '$' + Math.floor(cents / 100) + '.' + String(cents % 100).padStart(2, '0');
    return '$' + Math.floor(cents / 100).toLocaleString('en-US');
  }

  // --- the values: Rolimon's ('roli') or RoUtility's ('rt'), whichever the proof's switch says, whatever the setting.
  const rtAllowed = () => !SETTINGS || SETTINGS.on('rbx-routility');
  const usdShown = () => !SETTINGS || SETTINGS.usd('rbx');
  const keyOf = RBX.keyOf; // (as the values' and the names' lists are keyed: "123", a bundle's "b456")
  // an item's value (src/roblox/trades/trade-values.js's RBX.valueOf, for the proof's values): a number, null when it has none,
  // undefined while none are loaded
  const valueFor = (it, src) => RBX.valueOf(it, src === 'rt');
  // a side's totals (src/roblox/trades/trade-values.js's RBX.sums, with the proof's values): Robux in the totals, both
  // sides' as offered, before Roblox's fee; an item without a value at its RAP; USD from the items that have one, and
  // the Robux at the pop-up's rates (theirs at the received rate)
  const sumsFor = (side, src) => RBX.sums(side.items, side.robux, side.mine, src === 'rt', true);

  // --- the trade, as the window shows it ---
  const digitsOf = RBX.digitsOf;
  const clean = (s) => String(s || '').replace(/[\u0000-\u001f\u007f\u200e\u200f\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  // an item card's item: { id, kind, rap, name } from src/roblox/page-world/page-trade-data.js's stamps, else the card's own link and numbers
  function itemOf(li) {
    let id = li.getAttribute('data-rb-id');
    let kind = li.getAttribute('data-rb-kind');
    let rap = li.getAttribute('data-rb-rap');
    if (id && !/^\d{1,20}$/.test(id)) id = null; // (stamped in the page's world: checked again here)
    if (!id) {
      const a = li.querySelector('a[href*="/catalog/"], a[href*="/bundles/"]');
      const m = a && /\/(catalog|bundles)\/(\d{1,20})(?:[/?#]|$)/.exec(a.getAttribute('href'));
      if (m) {
        id = m[2];
        kind = m[1] === 'bundles' ? 'b' : 'a';
      }
    }
    if (rap == null) rap = digitsOf((li.querySelector(`.item-card-price${RBC.NOT_THEIRS} .text-robux-tile${RBC.NOT_THEIRS}`) || {}).textContent); // (Roblox's own, not another extension's copy: src/roblox/other-extensions.js)
    const name = clean((li.querySelector('.item-card-name') || {}).textContent).slice(0, 120);
    return { id: id || null, kind: kind === 'b' ? 'b' : 'a', rap: Number(rap) || 0, name };
  }
  const USERNAME = /^\w{1,20}$/; // (Roblox's usernames: letters, digits and _)
  // their username: src/roblox/page-world/page-trade-data.js's stamp, else the "@username" in Roblox's heading, else
  // their row's stamp in the list
  function partnerName(root, row) {
    const stamped = root.getAttribute('data-rb-partner-name');
    if (stamped && USERNAME.test(stamped)) return stamped;
    const a = root.querySelector('h2 a.paired-name');
    const m = a && /@(\w{1,20})(?!\w)/.exec((a.textContent || '').replace(/[\s\u200e\u200f\u2066-\u2069]/g, ''));
    if (m) return m[1];
    const r = row && row.getAttribute('data-rb-row-partner-name');
    return r && USERNAME.test(r) ? r : '';
  }
  // yours: the page's signed-in player, as Roblox's pages carry it (<meta name="user-data" data-name="...">)
  function myName() {
    const meta = document.querySelector('meta[name="user-data"]');
    const n = meta && meta.getAttribute('data-name');
    return n && USERNAME.test(n) ? n : '';
  }
  // when the trade was sent (Roblox has no time it was completed), in milliseconds, or null. The trade window
  // keeps it with the trade (Roblox's own props: the trade shown, its "created"), stamped on the window as
  // data-rb-trade-created where src/roblox/page-world/page-trade-data.js does; else the trade's row in the list beside it (data-rb-row-created,
  // the date Roblox shows on the row). A phone's page shows the window without the list: there, without the first, none
  const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
  function createdOf(root, row) {
    for (const v of [root.getAttribute('data-rb-trade-created'), row && row.getAttribute('data-rb-row-created')]) {
      const ms = v && ISO.test(v) ? Date.parse(v) : NaN;
      if (Number.isFinite(ms) && ms >= Date.UTC(2006, 0, 1)) return ms;
    }
    return null;
  }
  // "12/17/26": month/day/year, this computer's own time
  function dateText(ms) {
    if (ms == null) return '';
    const d = new Date(ms);
    return d.getMonth() + 1 + '/' + d.getDate() + '/' + String(d.getFullYear() % 100).padStart(2, '0');
  }
  // the trade shown, read once when Proof is clicked: { id, sides: [yours, theirs], them, me, created }, or null
  function readTrade(root) {
    const offers = [...root.querySelectorAll('.trade-list-detail-offer')];
    if (offers.length !== 2) return null;
    let mineAt = offers.findIndex((o) => o.getAttribute('data-rb-mine') === '1');
    if (mineAt < 0) mineAt = 0; // (yours: Roblox puts it first)
    const sides = offers.map((o, i) => {
      let robux = Number(o.getAttribute('data-rb-robux'));
      if (!o.hasAttribute('data-rb-robux') || !Number.isFinite(robux)) {
        const line = [...o.querySelectorAll('.robux-line')].find((l) => !l.querySelector('.text-lead'));
        robux = line ? RBX.beforeFee(digitsOf((line.querySelector('.robux-line-value') || {}).textContent)) : 0;
      }
      return { mine: i === mineAt, items: [...o.querySelectorAll('li.trade-item-card')].map(itemOf), robux };
    });
    if (mineAt === 1) sides.reverse();
    const id = root.getAttribute('data-rb-trade');
    const tid = id && /^\d{1,20}$/.test(id) ? id : null;
    const row = tid ? document.querySelector('div.trade-row[data-rb-row-trade="' + tid + '"]') : null;
    return { id: tid, sides, them: partnerName(root, row), me: myName(), created: createdOf(root, row) };
  }

  // --- the proof's text ---
  // an item as named on the first line: its Rolimon's acronym, else its full name (Rolimon's, else Roblox's on its card)
  function nameOf(it) {
    const e = names && it.id ? names.map[keyOf(it)] : null;
    const acr = Array.isArray(e) && typeof e[1] === 'string' ? clean(e[1]) : '';
    if (acr) return acr;
    const full = Array.isArray(e) && typeof e[0] === 'string' ? clean(e[0]) : '';
    return full || it.name || (it.kind === 'b' ? 'Bundle ' : 'Item ') + (it.id || '?');
  }
  RBX.itemName = nameOf; // (src/roblox/trades/not-owned.js's red lines)
  function itemsLine(trade, src) {
    const listed = [];
    trade.sides.forEach((side, s) => {
      const total = sumsFor(side, src).value;
      const worth = side.items.map((it, i) => ({ it, w: valueFor(it, src) || it.rap, at: s * 100 + i }));
      if (!worth.length) return;
      const biggest = worth.reduce((a, b) => (b.w > a.w || (b.w === a.w && b.it.rap > a.it.rap) ? b : a));
      for (const x of worth) if (x === biggest || x.w >= MIN_PART * total) listed.push(x);
    });
    listed.sort((a, b) => b.w - a.w || b.it.rap - a.it.rap || a.at - b.at);
    return listed.map((x) => nameOf(x.it)).join('/');
  }
  function proofText(trade, src) {
    const [mine, theirs] = trade.sides.map((side) => sumsFor(side, src));
    const val = (s) => (s.valueLoading ? '…' : s.valueNone ? '-' : short(s.value));
    const usd = (s) => (s.usdLoading ? '…' : s.usdNone ? '-' : usdShort(s.usd));
    const values =
      src === 'rt' && usdShown() ? val(mine) + ' (' + usd(mine) + ') vs ' + val(theirs) + ' (' + usd(theirs) + ')' : val(mine) + ' vs ' + val(theirs);
    return [itemsLine(trade, src), values, 'S: ' + trade.them, 'R: ' + trade.me, 'D: ' + dateText(trade.created)].join('\n');
  }

  // Where it wouldn't fit after the ↗, it goes on a line of its own just under the heading, right under the ↗ (its right
  // edge on the ↗'s), rather than be cut off; Roblox's heading itself left as it is. Looked at again on every pass and
  // when the window changes size.
  const GAP = 6; // (px between the ↗ and Proof: src/roblox/trades/proof.css's margin)
  const made = new WeakSet(); // (the buttons and lines this file made: no other element is ever taken for one)
  function makeButton() {
    const b = RBX.h('button', 'rb-pf-btn', ['Proof']);
    b.type = 'button';
    b.setAttribute('aria-haspopup', 'dialog');
    b.title = 'Copy a proof of this trade';
    made.add(b);
    return b;
  }
  const ours = (sel) => [...document.querySelectorAll(sel)].filter((e) => made.has(e));
  // where Proof goes: { fits } on the heading's line after `at`, else { under }: how far from the heading's start its own
  // line puts it, so that its right edge is the ↗'s (the heading's end where that's cut off)
  function measure(h2, at, btn) {
    const w = btn.getBoundingClientRect().width;
    if (!w) return { fits: true }; // (not drawn: nothing to measure)
    const cs = getComputedStyle(h2);
    const h = h2.getBoundingClientRect();
    const start = h.left + h2.clientLeft + (parseFloat(cs.paddingLeft) || 0);
    const end = h.left + h2.clientLeft + h2.clientWidth - (parseFloat(cs.paddingRight) || 0);
    const right = at.getBoundingClientRect().right;
    if (right + GAP + w <= end + 0.5) return { fits: true };
    return { fits: false, under: Math.max(0, Math.min(right, end) - start - w) };
  }
  function placeButton() {
    const root = document.querySelector('.trades-list-detail');
    const h2 = root && root.querySelector('h2.trades-header-nowrap');
    const all = ours('.rb-pf-btn');
    const rows = ours('.rb-pf-row');
    // (a Completed trade only, read from Roblox's own status: src/roblox/page-world/page-trade-data.js's stamp; none with the switch off)
    if (!enabled() || !h2 || root.getAttribute('data-rb-trade-status') !== 'Completed' || root.querySelectorAll('.trade-list-detail-offer').length !== 2) {
      for (const e of [...all, ...rows]) e.remove();
      return;
    }
    let row = rows.find((r) => r.previousElementSibling === h2) || null;
    for (const r of rows) if (r !== row) r.remove();
    let btn = all.find((b) => h2.contains(b) || (row && row.contains(b)));
    for (const b of all) if (b !== btn) b.remove(); // (never two)
    if (!btn) btn = makeButton();
    // after "@username ↗" (src/roblox/trades/trade-values.js's), else after Roblox's name while there's none; first there, to be measured
    const at = h2.querySelector('.rb-rx-at') || h2.querySelector('a.paired-name');
    const inline = () => {
      if (!at) {
        if (btn.parentElement !== h2) h2.append(btn);
      } else if (btn.previousElementSibling !== at || btn.parentElement !== at.parentElement) at.after(btn);
    };
    if (!row) inline();
    const m = at ? measure(h2, at, btn) : { fits: true };
    if (m.fits) {
      if (row) {
        inline();
        row.remove();
      }
      return;
    }
    if (!row) {
      row = RBX.h('div', 'rb-pf-row');
      made.add(row);
    }
    if (row.previousElementSibling !== h2) h2.after(row);
    if (btn.parentElement !== row) row.append(btn);
    const pad = Math.round(m.under * 10) / 10 + 'px';
    if (row.style.paddingLeft !== pad) row.style.paddingLeft = pad;
  }
  window.addEventListener('resize', () => RBX.schedule());

  // --- the pop-up ---
  let pop = null; // { el, box, trade, src, wrote (the text last written into the box), from (the Proof button), timer }
  function makePopup() {
    const seg = RBX.h('div', 'rb-pf-seg');
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-label', 'Values');
    for (const [src, words, svg] of [['roli', "Rolimon's", RBX.ICON_ROLIMONS], ['rt', 'RoUtility', RBX.ICON_ROUTILITY]]) {
      const b = RBX.h('button', 'rb-pf-src', [RBX.icon('rb-pf-logo', svg), RBX.h('span', null, [words])]);
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('data-src', src);
      b.addEventListener('click', (e) => {
        e.preventDefault();
        if (b.disabled || !pop || pop.src === src) return;
        pop.src = src;
        write(); // (always the text anew: changes made in the box go)
      });
      seg.append(b);
    }
    const x = RBX.h('button', 'rb-pf-x');
    x.type = 'button';
    x.setAttribute('aria-label', 'Close');
    x.innerHTML = ICON_X; // (the constant above only)
    x.addEventListener('click', (e) => {
      e.preventDefault();
      // (Enter or Space on it, which the browser makes a click of, detail 0: the keyboard back on Proof; a mouse's: not)
      close(e.isTrusted && e.detail === 0 ? 'key' : 'mouse');
    });
    const box = RBX.h('textarea', 'rb-pf-text');
    box.rows = 5;
    box.spellcheck = false;
    box.setAttribute('aria-label', "The proof's text");
    const copy = RBX.h('button', 'rb-pf-copy', ['Copy']);
    copy.type = 'button';
    copy.addEventListener('click', (e) => {
      e.preventDefault();
      if (e.isTrusted && e.detail >= 1) doCopy();
    });
    let spaceOn = false;
    copy.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); // (no click made from the key)
      const mine = e.isTrusted && !e.repeat && document.activeElement === copy;
      if (e.key === ' ') spaceOn = mine;
      else if (mine) doCopy();
    });
    copy.addEventListener('keyup', (e) => {
      if (e.key !== ' ') return;
      e.preventDefault();
      const was = spaceOn;
      spaceOn = false;
      if (was && e.isTrusted && document.activeElement === copy) doCopy();
    });
    copy.addEventListener('blur', () => (spaceOn = false));
    function doCopy() {
      if (!pop) return;
      const text = box.value;
      let p;
      try {
        p = navigator.clipboard.writeText(text);
      } catch (err) {
        p = Promise.reject(err);
      }
      Promise.resolve(p).then(
        () => said('Copied', 'ok'),
        () => {
          said("Couldn't copy", 'failed');
          box.focus(); // (the text chosen, for Ctrl+C)
          box.select();
        }
      );
    }
    const el = RBX.h('div', 'rb-pf', [
      RBX.h('div', 'rb-pf-head', [RBX.h('span', 'rb-pf-title', ['Proof']), seg, x]),
      box,
      RBX.h('div', 'rb-pf-foot', [copy]),
    ]);
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Proof of this trade');
    // (keys typed in the box are ours: the page's own key handlers never see them)
    for (const type of ['keydown', 'keyup', 'keypress']) el.addEventListener(type, (e) => e.stopPropagation());
    return el;
  }
  // Copy's answer for 1.5 s, then "Copy" again
  function said(words, state) {
    if (!pop) return;
    const copy = pop.el.querySelector('.rb-pf-copy');
    clearTimeout(pop.timer);
    copy.textContent = words;
    copy.setAttribute('data-state', state);
    const was = pop;
    pop.timer = setTimeout(() => {
      if (pop !== was) return;
      copy.textContent = 'Copy';
      copy.removeAttribute('data-state');
    }, 1500);
  }
  // the switch as the proof's values, RoUtility's half off while there are none of theirs, or "RoUtility on Roblox" is off
  // (then a proof on RoUtility's goes to Rolimon's: pass())
  function drawSwitch() {
    for (const b of pop.el.querySelectorAll('.rb-pf-src')) {
      const src = b.getAttribute('data-src');
      const off = src === 'rt' && (!RBX.st.rt || !rtAllowed());
      if (b.disabled !== off) b.disabled = off;
      RBX.setAttr(b, 'aria-checked', String(pop.src === src));
      RBX.setAttr(b, 'title', !off ? null : rtAllowed() ? "RoUtility's values aren't loaded" : '"RoUtility on Roblox" is off in the settings');
    }
  }
  function write() {
    drawSwitch();
    pop.wrote = proofText(pop.trade, pop.src);
    pop.box.value = pop.wrote;
  }
  function open(btn) {
    const root = document.querySelector('.trades-list-detail');
    const trade = root && btn.isConnected && enabled() ? readTrade(root) : null;
    if (!trade) return;
    askNames();
    if (pop && trade.id && pop.trade.id === trade.id && pop.el.isConnected) {
      pop.from = btn;
      typeHere();
      return;
    }
    close('replaced');
    const el = makePopup();
    pop = { el, box: el.querySelector('.rb-pf-text'), trade, src: RBX.rtOn() ? 'rt' : 'roli', wrote: '', from: btn, timer: 0 };
    write();
    document.body.append(el);
    typeHere();
  }
  // the keyboard in the text, at its end: a key pressed next (Space to scroll, say) goes into the box, never to a button
  function typeHere() {
    const box = pop.box;
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
  }
  // how: 'key' (Escape, or Enter or Space on ×): the keyboard back on Proof; 'mouse' (×, a click outside) or 'replaced'
  // (another trade's in its place): the keyboard left where it is (the page's, once the pop-up's gone), so a Space then
  // scrolls the page and never opens it again
  function close(how) {
    if (!pop) return;
    const was = pop;
    pop = null;
    clearTimeout(was.timer);
    const active = document.activeElement;
    const hadFocus = was.el.contains(active) || !active || active === document.body;
    was.el.remove();
    if (how === 'key' && hadFocus && was.from && was.from.isConnected) was.from.focus({ preventScroll: true });
  }

  document.addEventListener(
    'click',
    (e) => {
      const t = e.target instanceof Element ? e.target : null;
      const btn = t && t.closest('.rb-pf-btn');
      if (!btn || !made.has(btn)) return;
      e.preventDefault();
      e.stopPropagation(); // (Roblox's heading isn't told)
      if (e.isTrusted) open(btn);
    },
    true
  );
  // a click outside the pop-up closes it (not one on Proof: that opens it, or another trade's in its place)
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!pop) return;
      const t = e.target instanceof Element ? e.target : null;
      if (t && (pop.el.contains(t) || (t.closest('.rb-pf-btn') && made.has(t.closest('.rb-pf-btn'))))) return;
      close('mouse');
    },
    true
  );
  // a mouse press never puts the keyboard on our buttons: the keyboard stays in the box, or where it was
  document.addEventListener(
    'mousedown',
    (e) => {
      const t = e.target instanceof Element ? e.target : null;
      const b = t && t.closest('.rb-pf-btn, .rb-pf button');
      if (b && (made.has(b) || (pop && pop.el.contains(b)))) e.preventDefault();
    },
    true
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (!pop || e.key !== 'Escape') return;
      if (e.target instanceof Node && pop.el.contains(e.target)) e.stopPropagation();
      close('key');
    },
    true
  );

  // --- the passes (after each of src/roblox/trades/trade-values.js's: every change to the page) ---
  function pass() {
    placeButton();
    if (pop && !enabled()) close('mouse'); // (switched off: the pop-up closed, the keyboard left where it is)
    if (pop && !pop.el.isConnected) pop = null;
    if (pop) {
      if (pop.src === 'rt' && !rtAllowed()) pop.src = 'roli'; // ("RoUtility on Roblox" switched off: Rolimon's, as everywhere)
      drawSwitch();
      if (pop.box.value === pop.wrote) {
        const text = proofText(pop.trade, pop.src);
        if (text !== pop.wrote) {
          pop.wrote = text;
          pop.box.value = text;
        }
      }
    }
  }
  RBX.onPass(() => {
    try {
      pass();
    } catch (e) {
      console.warn('RoTrading Utilities (proof):', e);
    }
  });
  RBX.schedule();

})();
});
