// A trade's items shown beside the list when the mouse rests on a row, without opening the trade: pictures, values,
// totals and the win or loss. The items come from RBX.trade (src/roblox/trades/trade-reader.js).

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(function () {
  'use strict';
  const RBX = globalThis.RBX;
  if (!RBX || window.__rbRobloxPreview) return;
  window.__rbRobloxPreview = true;

  const DELAY = 200; // (ms the mouse rests on a row before the pop-up shows)
  const GAP = 8; // (px between the list and the pop-up, and between the pop-up and the window's edges)

  const { h, icon, num, setText, setAttr, show } = RBX;

  // --- the settings ---
  const S = globalThis.RB && globalThis.RB.settings;
  const on = (key) => !S || S.on(key);
  const usdOn = () => (S ? S.usd('rbx') : !RBX.st.usdOff);
  let settingsRead = !S;
  const active = () => settingsRead && on('rbx-preview');

  // --- what's known: the trades (RBX.trade's answers) and the pictures (RBX.thumbs's) ---
  const got = new Map(); // trade id → its info, or null: couldn't load it (asked again on the next hover)
  const asking = new Set();
  const pics = new Map(); // "Asset:123" → the picture's address
  const picNone = new Map(); // "Asset:123" → when none came (Roblox still drawing it, or failed): asked again a while later
  const picAsking = new Set();
  const picKey = (t) => t.type + ':' + t.id;
  const valid = (info) =>
    !!(info && info.give && info.get && Array.isArray(info.give.items) && Array.isArray(info.get.items));

  function known(id) {
    if (got.has(id)) return got.get(id);
    const c = typeof RBX.tradeCached === 'function' ? RBX.tradeCached(id) : undefined;
    return valid(c) ? c : undefined;
  }
  // the trade under the mouse, asked for once the mouse has rested on it (so a sweep down the list asks nothing)
  function ask(id) {
    if (!active()) return; // (switched off: nothing asked)
    if (got.get(id) === null) got.delete(id); // (couldn't load it last time: again; RBX.trade keeps its own pauses)
    if (known(id) !== undefined || asking.has(id)) return;
    if (typeof RBX.trade !== 'function') {
      got.set(id, null);
      return;
    }
    asking.add(id);
    const done = (info) => {
      asking.delete(id);
      // (undefined: taken back, never asked, the preview switched off meanwhile: asked again on a hover)
      if (info !== undefined) got.set(id, valid(info) ? info : null);
      if (wantId === id) draw();
    };
    let p;
    try {
      p = RBX.trade(id, { hurry: true });
    } catch (e) {
      p = null;
    }
    Promise.resolve(p).then(done, () => done(null));
  }
  // the pictures of a trade's items, filled in as they come
  function pictures(info) {
    const need = [...info.give.items, ...info.get.items]
      .map((it) => it.thumb)
      .filter((t) => t && t.id && !pics.has(picKey(t)) && !picAsking.has(picKey(t)) && !(Date.now() - picNone.get(picKey(t)) < 30e3));
    if (!need.length || typeof RBX.thumbs !== 'function') return;
    const list = [...new Map(need.map((t) => [picKey(t), t])).values()];
    for (const t of list) picAsking.add(picKey(t));
    const done = (m) => {
      for (const t of list) {
        picAsking.delete(picKey(t));
        const url = m && typeof m.get === 'function' ? m.get(picKey(t)) : null;
        if (typeof url === 'string' && /^https:\/\//.test(url)) pics.set(picKey(t), url);
        else picNone.set(picKey(t), Date.now());
      }
      if (pop && !pop.hidden) draw();
    };
    let p;
    try {
      p = RBX.thumbs(list);
    } catch (e) {
      p = null;
    }
    Promise.resolve(p).then(done, () => done(null));
  }

  // --- the mouse: which row it's on ---
  let pop = null; // the pop-up (made on first use)
  let over = null; // the row under the mouse
  let muted = null; // a row whose pop-up a click or a scroll closed: none again until the mouse goes to another row
  let want = null; // the row whose trade is shown
  let wantId = null; // its trade's id (as when it showed: React may use the same row for another trade)
  let rested = false; // the mouse has rested on it (its trade asked for)
  let timer = 0;
  let waiting = false; // (the mouse resting on a row: the pop-up comes when DELAY is up)
  let leftAt = 0; // when the mouse last left the rows (back on one soon after: at once, as from row to row)
  let at = null; // where the mouse is ([x, y])
  let still = null; // where it was when the pop-up was closed (a click, a scroll, the row gone): none until it moves

  const rowOf = (t) => (t instanceof Element ? t.closest('div.trade-row') : null);
  const stampOf = (row) => {
    const v = row.getAttribute('data-rb-row-trade');
    return v && /^\d{1,20}$/.test(v) ? v : null;
  };
  const phone = (row) => !!row.closest('.trades-react.is-mobile');

  function enter(row) {
    if (row === over) return;
    over = row;
    if (want && !want.isConnected) return stop(); // (its row went from under the mouse: the one there now came by itself)
    clearTimeout(timer);
    if (row !== muted) muted = null;
    if (!row || muted || still || phone(row) || !active()) {
      if (want) leftAt = performance.now();
      close();
      return;
    }
    if (want || performance.now() - leftAt < 300) {
      // from one row to the next: the pop-up changes at once (the same pop-up, nothing hidden in between); the trade
      // is asked for once the mouse rests there
      open(row, false);
      timer = setTimeout(() => rest(row), DELAY);
    } else {
      waiting = true;
      timer = setTimeout(() => {
        waiting = false;
        open(row, true);
      }, DELAY);
    }
  }
  function open(row, now) {
    want = row;
    wantId = stampOf(row);
    rested = false;
    if (now) rest(row);
    else draw();
  }
  function rest(row) {
    if (row !== want) return;
    rested = true;
    if (wantId) ask(wantId);
    draw();
  }
  function close() {
    clearTimeout(timer);
    waiting = false;
    want = null;
    wantId = null;
    rested = false;
    if (pop && !pop.hidden) pop.hidden = true;
  }
  function stop() {
    muted = over;
    still = at || [NaN, NaN];
    close();
  }

  const mouse = (e) => e.pointerType === 'mouse' || e.pointerType === 'pen';
  document.addEventListener(
    'pointerover',
    (e) => {
      if (!mouse(e)) return;
      at = [e.clientX, e.clientY];
      enter(rowOf(e.target));
    },
    true
  );
  document.addEventListener(
    'pointermove',
    (e) => {
      if (!mouse(e)) return;
      at = [e.clientX, e.clientY];
      if (still && !(Math.abs(at[0] - still[0]) < 3 && Math.abs(at[1] - still[1]) < 3)) {
        still = null;
        over = undefined; // (the row under it looked at afresh)
        enter(rowOf(e.target));
      }
    },
    { capture: true, passive: true }
  );
  document.addEventListener(
    'pointerout',
    (e) => {
      if (mouse(e) && !e.relatedTarget) enter(null); // (out of the window)
    },
    true
  );
  document.addEventListener('pointerdown', stop, true);
  document.addEventListener('click', stop, true); // (a row opened from the keyboard too)
  document.addEventListener('scroll', () => (want || waiting) && stop(), true); // (the list's own box too: capture)
  window.addEventListener('resize', stop);
  window.addEventListener('blur', stop);
  document.addEventListener('visibilitychange', () => document.hidden && stop());

  // --- the pop-up ---
  let sig = '';
  let refs = null;

  function draw() {
    try {
      drawNow();
    } catch (e) {
      console.warn('RoTrading Utilities (Roblox trade preview):', e);
    }
  }
  function drawNow() {
    if (!want) return;
    if (!active()) return close(); // (switched off while it showed)
    if (!want.isConnected) return stop(); // (the row gone: Roblox's tab switched, the list loaded again, the trade removed)
    if (phone(want)) return close();
    const id = stampOf(want);
    if (wantId && id !== wantId) return stop(); // (React used the row for another trade)
    if (!id) {
      if (pop) pop.hidden = true; // (not read yet: src/roblox/page-world/page-trade-data.js stamps it at its next pass)
      return;
    }
    if (!wantId) {
      wantId = id;
      if (rested) ask(id);
    }
    if (!pop) {
      pop = h('div', 'rb-pv');
      pop.setAttribute('aria-hidden', 'true');
      pop.hidden = true;
    }
    if (pop.parentElement !== document.body) document.body.append(pop);
    const info = known(id);
    const state = info === undefined ? 'wait' : info === null ? 'fail' : 'ok';
    const tab = want.getAttribute('data-rb-row-tab') || '';
    // (the Robux tile is drawn with the pop-up: drawn again when robux-before-tax changes; the rates change only the USD
    // totals, filled at every pass)
    const s = [id, state, RBX.rtOn(), S ? S.source('rbx') : '', usdOn(), on('rbx-win-value'), !!S && S.on('robux-before-tax'), tab].join('|');
    if (s !== sig) {
      sig = s;
      refs = null;
      setAttr(pop, 'data-rb-pv-trade', id);
      if (state === 'ok') {
        const built = build(info, tab);
        refs = built.refs;
        pop.replaceChildren(built.root);
      } else pop.replaceChildren(h('div', 'rb-pv-msg', [state === 'wait' ? '…' : "Couldn't load this trade"]));
    }
    if (refs) fill(refs);
    if (state === 'ok') pictures(info);
    if (pop.hidden) pop.hidden = false;
    place();
  }

  // beside the list (on its right, over the trade window's edge), level with the row, inside the window
  function place() {
    const r = want.getBoundingClientRect();
    const box = want.closest('#trade-row-scroll-container') || want.parentElement || want; // (with its scroll bar)
    const edge = Math.max(r.right, box.getBoundingClientRect().right);
    const W = document.documentElement.clientWidth;
    const H = document.documentElement.clientHeight;
    const pw = pop.offsetWidth;
    const ph = pop.offsetHeight;
    let left = edge + GAP;
    let top = r.top;
    if (left + pw > W - GAP) {
      // (no room on the right: a narrow window, the list over the trade) under the row, else over it
      left = r.left + 48;
      top = r.bottom + GAP + ph <= H - GAP ? r.bottom + GAP : r.top - GAP - ph;
    }
    left = Math.round(Math.max(GAP, Math.min(left, W - GAP - pw)));
    top = Math.round(Math.max(GAP, Math.min(top, H - GAP - ph)));
    if (pop.style.left !== left + 'px') pop.style.left = left + 'px';
    if (pop.style.top !== top + 'px') pop.style.top = top + 'px';
  }

  // --- drawing a trade --- an item's picture (a square that stays its size while the picture comes), with its serial
  // over it as on Roblox's cards
  function pic(it, r) {
    const img = h('img', 'rb-pv-img');
    img.alt = '';
    img.decoding = 'async';
    img.hidden = true;
    r.img = img;
    const serial = it.serial != null ? h('span', 'rb-pv-serial', ['#' + it.serial]) : null;
    const box = h('div', 'rb-pv-pic', [img, serial]);
    // (which item, for RoUtility's tags in its top left corner: src/roblox/trades/item-tags.js)
    if (it.id && /^\d{1,20}$/.test(it.id)) box.setAttribute('data-rb-key', (it.kind === 'b' ? 'b' : 'a') + it.id);
    return box;
  }
  function robuxPic() {
    return h('div', 'rb-pv-pic rb-pv-pic-robux', [h('span', 'icon-robux-16x16')]);
  }
  // an item's Value: the logo of whose values they are (as in the trade window), the number
  function valueEl(r) {
    const n = h('span', 'rb-pv-num');
    r.val = n;
    return h('span', 'rb-pv-val', [RBX.sourceIcon(), n]);
  }
  // a side's totals: Value (with its logo) and USD under it
  function sum(side) {
    side.val = h('span', 'rb-pv-num');
    side.usd = h('span', 'rb-pv-num');
    side.usdLine = h('div', 'rb-pv-sum-usd', [icon('rb-rx-ic rb-rx-ic-usd', RBX.ICON_ROUTILITY), side.usd]);
    return h('div', 'rb-pv-sum', [h('div', 'rb-pv-sum-val', [RBX.sourceIcon(), side.val]), side.usdLine]);
  }
  // the difference, as the trade window's Value bar
  function diffBar(refs) {
    const arrow = h('span', 'rb-pv-arrow');
    const text = h('span', 'rb-pv-diff-text');
    refs.diff = { bar: h('div', 'rb-pv-diff', [arrow, text]), arrow, text };
    return refs.diff.bar;
  }
  const robuxShown = (side) => RBX.robuxCounted(side.robux, side.mine);

  function build(info, tab) {
    const done = tab === 'Completed' || info.status === 'Completed';
    const refs = { items: [], sides: [], diff: null };
    const sides = [
      { mine: true, word: done ? 'You gave' : 'You give', items: info.give.items, robux: Number(info.give.robux) > 0 ? Number(info.give.robux) : 0 },
      { mine: false, word: done ? 'You received' : 'You receive', items: info.get.items, robux: Number(info.get.robux) > 0 ? Number(info.get.robux) : 0 },
    ];
    const root = h('div', 'rb-pv-body');
    for (const side of sides) {
      refs.sides.push(side);
      root.append(sideEl(side, refs));
    }
    if (on('rbx-win-value')) root.append(diffBar(refs)); // (the Value bar: "Value win/loss")
    return { root, refs };
  }

  // a side: its heading, then a row of pictures, each Value (with its logo) under its picture, the side's total at the
  // row's end
  function sideEl(side, refs) {
    const tiles = side.items.map((it) => {
      const r = { it };
      refs.items.push(r);
      return h('div', 'rb-pv-tile rb-pv-it', [pic(it, r), valueEl(r)]);
    });
    if (side.robux > 0) {
      tiles.push(h('div', 'rb-pv-tile rb-pv-rx', [robuxPic(), h('span', 'rb-pv-val', [h('span', 'rb-pv-num', [num(robuxShown(side))])])]));
    }
    return h('div', 'rb-pv-side', [
      h('div', 'rb-pv-head', [side.word]),
      h('div', 'rb-pv-row', [h('div', 'rb-pv-tiles', tiles), sum(side)]),
    ]);
  }
  // the numbers (again at every pass: the values switch, newer values, USD on or off)
  function fill(refs) {
    for (const r of refs.items) {
      const v = RBX.valueOf(r.it);
      setText(r.val, v === undefined ? '…' : v == null ? '-' : num(v));
      const url = r.it.thumb ? pics.get(picKey(r.it.thumb)) : null;
      if (url) setAttr(r.img, 'src', url);
      show(r.img, !!url);
    }
    const sums = refs.sides.map((s) => RBX.sums(s.items, s.robux, s.mine));
    refs.sides.forEach((s, i) => {
      const x = sums[i];
      setText(s.val, x.valueLoading ? '…' : x.valueNone ? '-' : num(x.value));
      show(s.usdLine, usdOn());
      setText(s.usd, x.usdLoading ? '…' : RBX.usdText(x.usd || null));
    });
    if (refs.diff) diff(refs.diff, sums[0], sums[1]);
  }
  // what you get less what you give, and that as a part of what you give, in the trade window's words (src/roblox/trades/trade-values.js's
  // RBX.diffWords: "+12,000 Value (+5.0%)", "…" while loading, "Value: -" with none to compare)
  function diff(d, give, get) {
    const w = RBX.diffWords(give.value, get.value, 'Value', num, give.valueLoading || get.valueLoading, give.valueNone || get.valueNone);
    if (d.bar.getAttribute('data-way') !== w.way) {
      d.bar.setAttribute('data-way', w.way);
      d.arrow.innerHTML = w.way === 'up' ? RBX.ICON_UP : w.way === 'down' ? RBX.ICON_DOWN : ''; // (the constants only)
      show(d.arrow, w.way === 'up' || w.way === 'down');
    }
    setText(d.text, w.amt + (w.pct ? ' ' + w.pct : ''));
  }

  // --- the passes (src/roblox/trades/trade-values.js's: every change of the page, of the settings or the numbers) ---
  RBX.onPass(() => {
    if (want) draw();
  });
  // (a switch changed: shown again as it says, or gone)
  if (S) {
    const again = () => {
      settingsRead = true;
      if (want) draw();
    };
    Promise.resolve(S.ready).then(again, again);
    S.watch(() => {
      if (!active()) close();
      else if (want) draw();
    });
  }
})();
});
