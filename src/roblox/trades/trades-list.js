// Roblox's list of trades: both sides' values and a win or loss bar on each row, how long ago it was sent, and Decline
// or Cancel.
//
// Rows in view are read first, then the rest from the top down. Decline takes two real clicks: the first turns the
// button into "Confirm", the second declines. A script's click never counts (isTrusted): see press().

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(function () {
  'use strict';
  const RBX = globalThis.RBX;
  if (!RBX || window.__rbRobloxList) return;
  window.__rbRobloxList = true;

  // --- the settings ---
  const S = globalThis.RB && globalThis.RB.settings;
  const on = (key) => !S || S.on(key);
  const colOn = () => on('rbx-list-column') && on('rbx-win-value');
  const ownedOn = () => on('rbx-owned') && typeof RBX.notOwned === 'function';
  let settingsRead = !S;
  if (S) {
    Promise.resolve(S.ready).then(
      () => {
        settingsRead = true;
        RBX.schedule();
      },
      () => {
        settingsRead = true;
        RBX.schedule();
      }
    );
    S.watch(() => RBX.schedule());
  }

  const DIGITS = /^\d{1,20}$/;
  const ASKS = 3; // (this file's asks for trades of rows in view waiting at once, at most...)
  const PREFETCH_ASKS = 2; // (...and for rows not in view, only while fewer than ASKS wait in all)
  const FAILED_WAIT = 60e3; // (a trade that couldn't be read: asked again after this, while its row is in view)
  const FAILED_TRIES = 3;
  const FAILED_SHOWN = 3000; // ("Failed" on the Decline button for 3 s)
  const DECLINED_FOR = 800; // ("Declined" / "Cancelled" this long, then the row fades out...)
  const FADE = 250; // (...in this long, and is gone)
  const RELOADS = [0, 1500, 3000, 6000]; // (a list left with no row: loaded again after each of these, until Roblox's has none or others)
  const CONFIRM_FOR = 4000; // ("Confirm" waits this long for the second click)
  // the least time between the question and its answer: a second press sooner is taken for an accident, not a yes. A
  // key's: a key that bounces.
  const CONFIRM_MIN_MS = 500;
  const CONFIRM_MIN_MOUSE_MS = 50;
  const AGO_EVERY = 30e3; // (the "how long ago" words brought up to date this often while one is shown)
  const LOG = 'RoTrading Utilities (Roblox trades list):';

  // --- what's known, by trade id (never by element) ---
  const trades = new Map(); // trade id: { info, asking, ahead (asked for a row not in view), failedAt, tries }
  // trade id: { tab, at } of each trade declined or cancelled here: its rows on that tab hidden for the page's life, from
  // `at` (fading out until FADE later)
  const gone = new Map();
  const fades = new WeakMap(); // (a row fading out: its animation)
  // trade id: { state: 'confirm' | 'declining' | 'declined' | 'failed', tab, until; a question's: at (when), via ('mouse' |
  // 'key': how it was asked) }
  const declines = new Map();
  let asking = 0; // (this file's asks for trades not answered yet...)
  let aheadAsking = 0; // (...and of them, for rows not in view when asked)
  // (the trades kept from before known: RBX.tradeCached knows them all, none asked for meanwhile)
  let ready = false;
  Promise.resolve(RBX.tradesReady).then(
    () => {
      ready = true;
      RBX.schedule();
    },
    () => {
      ready = true;
      RBX.schedule();
    }
  );

  // a trade's items and Robux: the info, undefined while it's on its way (or not asked yet), null when it can't be had
  // (asked for after each pass, by ask() below)
  function infoOf(id) {
    let t = trades.get(id);
    if (!t) trades.set(id, (t = { info: null, asking: false, ahead: false, failedAt: 0, tries: 0 }));
    if (t.info) return t.info;
    if (typeof RBX.tradeCached === 'function') {
      const kept = RBX.tradeCached(id);
      if (isInfo(kept)) return (t.info = kept);
    }
    if (t.asking) return undefined; // (on its way: "…")
    if (typeof RBX.trade !== 'function') return null; // (no way to ask: nothing, not a "…" for ever)
    return t.failedAt > 0 ? null : undefined; // (a failed one asked again only while its row is in view: ask())
  }
  // the asks, after each pass: the trades of the rows in view (from the top) while fewer than ASKS of those wait; then,
  // while the page is seen, those of the other rows from the top of the list down, while fewer than PREFETCH_ASKS of those
  // and fewer than ASKS in all wait. A
  // row asked for while not in view and in view now: its ask moved up, ahead of those for rows not in view; one asked
  // for while in view and scrolled away from: moved back among those (a fast scroll: the rows it ends on next)
  function ask(inView, rest) {
    if (!ready || typeof RBX.trade !== 'function') return;
    const now = Date.now();
    for (const id of inView) {
      const t = trades.get(id);
      if (!t || t.info) continue;
      if (t.asking) {
        if (t.ahead) {
          t.ahead = false;
          aheadAsking--;
          try {
            RBX.trade(id, { list: true }); // (the same ask: src/roblox/trades/trade-reader.js moves it up)
          } catch (e) {}
        }
        continue;
      }
      if (asking - aheadAsking >= ASKS) continue; // (those for rows not in view never in the way: held back after a 429)
      if (t.failedAt > 0 && (t.tries >= FAILED_TRIES || now - t.failedAt < FAILED_WAIT)) continue;
      start(id, t, false);
    }
    for (const id of rest) {
      const t = trades.get(id);
      if (!t || t.info || !t.asking || t.ahead) continue;
      t.ahead = true;
      aheadAsking++;
      try {
        RBX.trade(id, { later: true, list: true }); // (the same ask: src/roblox/trades/trade-reader.js moves it back)
      } catch (e) {}
    }
    if (document.hidden) return; // (another tab in front: the rest when the page is seen again)
    for (const id of rest) {
      if (asking >= ASKS || aheadAsking >= PREFETCH_ASKS) return;
      const t = trades.get(id);
      if (!t || t.info || t.asking || t.failedAt > 0) continue;
      start(id, t, true);
    }
  }
  function start(id, t, ahead) {
    if (t.failedAt > 0) RBX.schedule(); // (its row, hidden since it failed: a "…" again while it's asked)
    t.asking = true;
    t.ahead = ahead;
    t.tries++;
    asking++;
    if (ahead) aheadAsking++;
    let got;
    try {
      got = Promise.resolve(RBX.trade(id, ahead ? { later: true, list: true } : { list: true }));
    } catch (e) {
      got = Promise.resolve(null);
    }
    got
      .then((info) => info, () => null)
      .then((info) => {
        t.asking = false;
        asking--;
        if (t.ahead) aheadAsking--;
        t.ahead = false;
        if (isInfo(info)) t.info = info;
        else if (info === undefined) t.tries = Math.max(0, t.tries - 1); // (taken back, never asked: its part switched off)
        else t.failedAt = Date.now();
        RBX.schedule(); // (its row drawn at once, and the next ask)
      });
  }
  // the trade open in Roblox's trade window: Roblox's page has read it (its offers copied by src/roblox/page-world/page-trade-data.js), known
  // for this page's life (RBX.tradeKeep, memory only), so its row needs no ask
  function fromWindow() {
    if (typeof RBX.tradeKeep !== 'function' || typeof RBX.tradeCached !== 'function') return;
    for (const el of document.querySelectorAll('.trades-list-detail[data-rb-trade-offers]')) {
      const id = el.getAttribute('data-rb-trade');
      if (!id || !DIGITS.test(id)) continue;
      if (typeof RBX.tradeOpened === 'function') RBX.tradeOpened(id); // (Roblox's page asked for it: counted with ours)
      if (RBX.tradeCached(id) !== undefined) continue;
      let body = null;
      try {
        body = JSON.parse(el.getAttribute('data-rb-trade-offers'));
      } catch (e) {
        continue;
      }
      RBX.tradeKeep(id, body);
    }
  }
  const isSide = (s) => !!(s && Array.isArray(s.items));
  const isInfo = (info) => !!(info && typeof info === 'object' && isSide(info.give) && isSide(info.get));

  // --- which rows are in view: an IntersectionObserver on the list's own scroll box (#trade-row-scroll-container), one
  // per box, made once; a row gone from the page is no longer watched ---
  const observers = new Map(); // its box (the document for a row outside one): its observer
  const watched = new Map(); // row: the observer watching it
  const visible = new WeakSet();
  const told = new WeakSet(); // (rows the observer has said in or out of view of, at least once: it says so of each at first)
  function seen(entries) {
    for (const e of entries) {
      told.add(e.target);
      if (e.isIntersecting) visible.add(e.target);
      else visible.delete(e.target);
    }
    RBX.schedule();
  }
  function watch(row, root) {
    const key = root || document;
    let io = observers.get(key);
    if (!io) observers.set(key, (io = new IntersectionObserver(seen, { root })));
    const was = watched.get(row);
    if (was === io) return;
    if (was) was.unobserve(row);
    watched.set(row, io);
    io.observe(row);
  }
  function unwatchGone() {
    for (const [row, io] of watched) {
      if (row.isConnected) continue;
      io.unobserve(row);
      watched.delete(row);
      visible.delete(row);
    }
    for (const [key, io] of observers) {
      if (key === document || key.isConnected) continue;
      io.disconnect();
      observers.delete(key);
    }
  }

  // --- a row's parts ---
  // the bar and the two numbers, before Roblox's name (a float on the right: the name, the time's line and the status
  // line end before it; the bar down to the row's bottom, the numbers centred on one another: trades-list.css)
  function column(inner, lead, id) {
    let col = inner.querySelector(':scope > .rb-ls-col');
    if (!col) {
      col = RBX.h('div', 'rb-ls-col', [
        RBX.h('span', 'rb-ls-bar'),
        RBX.h('span', 'rb-ls-nums', [RBX.h('span', 'rb-ls-give'), RBX.h('span', 'rb-ls-rule'), RBX.h('span', 'rb-ls-get')]),
      ]);
    }
    if (col.nextElementSibling !== lead) lead.before(col);
    RBX.setAttr(col, 'data-rb-for', id);
    const info = infoOf(id);
    let way = 'wait';
    let give = '…';
    let get = '';
    let label = null;
    if (info === null) way = 'gone';
    else if (info) {
      const g = RBX.sums(info.give.items, info.give.robux, true);
      const r = RBX.sums(info.get.items, info.get.robux, false);
      if (g.valueNone || r.valueNone) {
        // (no values at all, the data server and Rolimon's down: never a Value made of RAP)
        way = 'none';
        give = get = '-';
      } else if (!g.valueLoading && !r.valueLoading) {
        // (green: you get more; grey: exactly what you give, the two numbers shown the same; red: you get less)
        const diff = Math.round(r.value) - Math.round(g.value);
        way = diff === 0 ? 'equal' : diff > 0 ? 'up' : 'down';
        give = RBX.num(g.value);
        get = RBX.num(r.value);
        label = 'You give ' + give + ', you get ' + get + (RBX.rtOn() ? " (RoUtility's values)" : " (Rolimon's values)");
      }
    }
    RBX.setAttr(col, 'data-way', way);
    RBX.show(col, way !== 'gone');
    RBX.setText(col.querySelector('.rb-ls-give'), give);
    RBX.setText(col.querySelector('.rb-ls-get'), get);
    RBX.setAttr(col, 'aria-label', label);
    RBX.setAttr(col, 'role', label ? 'img' : null);
  }

  function ago(ms) {
    const minutes = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 60e3) : 0;
    const words = (n, unit) => n + ' ' + unit + (n === 1 ? '' : 's');
    const two = (a, unitA, b, unitB) => words(a, unitA) + (b > 0 ? ' and ' + words(b, unitB) : '') + ' ago';
    if (minutes < 1) return 'just now';
    if (minutes < 60) return words(minutes, 'minute') + ' ago';
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return two(hours, 'hour', minutes % 60, 'minute');
    const days = Math.floor(hours / 24);
    if (days < 30) return two(days, 'day', hours % 24, 'hour');
    const years = Math.floor(days / 365);
    const rest = days - years * 365; // (the days after the whole years)
    const start = (k) => Math.floor((k * 365) / 12); // (the day month k starts on)
    let months = 0;
    while (months < 11 && start(months + 1) <= rest) months++;
    return years > 0 ? two(years, 'year', months, 'month') : two(months, 'month', rest - start(months), 'day');
  }
  // the clock it counts from: this computer's
  const clock = () => Date.now();
  RBX.ago = ago; // (given out so its words can be checked for any time)
  // when the row's trade was sent (src/roblox/page-world/page-trade-data.js's stamp, checked again here: a date as Date writes them, after
  // Roblox began and no later than a day from now: a date to come would read "just now"), in milliseconds, or null
  const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
  const DAY = 864e5;
  function sentOf(row) {
    const v = row.getAttribute('data-rb-row-created');
    const ms = v && ISO.test(v) ? Date.parse(v) : NaN;
    return Number.isFinite(ms) && ms >= Date.UTC(2006, 0, 1) && ms <= clock() + DAY ? ms : null;
  }

  // the line under the name: how long ago the trade was sent, in Roblox's grey, cut with "…" when the row is too narrow.
  // No hover box on it: when it was sent as the time's data-rb-sent (an ISO date), seen by no one
  function subLine(inner, lead, sent) {
    let line = inner.querySelector(':scope > .rb-ls-sub');
    if (!line) line = RBX.h('div', 'rb-ls-sub');
    let t = line.querySelector(':scope > .rb-ls-time');
    if (!t || line.childNodes.length !== 1) line.replaceChildren((t = RBX.h('span', 'rb-ls-time')));
    if (line.previousElementSibling !== lead) lead.after(line);
    RBX.setText(t, sent == null ? '' : ago(clock() - sent));
    RBX.setAttr(t, 'data-rb-sent', sent == null ? null : new Date(sent).toISOString());
  }

  // the elements this file made that act on a click: the Decline / Cancel buttons and the ↗ links (no other element is
  // ever taken for one)
  const made = new WeakSet();

  // the ↗ after the name: inside Roblox's name, at its end (trades-list.css keeps it just after the words, a long name
  // cut before it). Roblox puts the name back by replacing all it holds, ours with it: then a new one
  function profileLink(lead, partner) {
    let a = null;
    for (const x of lead.querySelectorAll(':scope > .rb-ls-link')) {
      if (!made.has(x)) continue;
      if (!a) a = x;
      else x.remove();
    }
    if (!partner || typeof RBX.link !== 'function') {
      if (a) a.remove();
      return;
    }
    if (!a) {
      a = RBX.link('rb-ls-link');
      made.add(a);
    }
    if (a.parentElement !== lead || a !== lead.lastChild) lead.append(a);
    RBX.setAttr(a, 'href', 'https://www.rolimons.com/player/' + partner);
    RBX.setAttr(a, 'aria-label', "This player on Rolimon's");
  }

  // the warning sign after the ↗, on an open trade with an item its player no longer owns (src/roblox/trades/not-owned.js's
  // RBX.notOwned, by copy; nothing while that isn't known). The asks: for rows in view only
  const ICON_WARN =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M6.9 1.9a1.27 1.27 0 0 1 2.2 0l6 10.6a1.27 1.27 0 0 1-1.1 1.9H2a1.27 1.27 0 0 1-1.1-1.9zM7.1 5.4l.3 4.3h1.2l.3-4.3zM8 10.7a.95.95 0 1 0 0 1.9.95.95 0 0 0 0-1.9z"/></svg>';
  RBX.ICON_WARN = ICON_WARN; // (src/roblox/send-trade/already-traded.js's line too)
  function warnSign(row, lead, id, inView) {
    let w = null;
    for (const x of lead.querySelectorAll(':scope > .rb-ls-warn')) {
      if (!made.has(x)) continue;
      if (!w) w = x;
      else x.remove();
    }
    const d = declines.get(id);
    const open = !!KIND[row.getAttribute('data-rb-row-tab')] && row.getAttribute('data-rb-row-status') === 'Open' && !(d && d.state === 'declined');
    const info = open && ownedOn() ? infoOf(id) : null;
    const off = info ? RBX.notOwned(info, inView) : null;
    if (!off || !(off.mine.length || off.theirs.length)) {
      if (w) w.remove();
      return;
    }
    if (!w) {
      w = RBX.h('span', 'rb-ls-warn');
      w.innerHTML = ICON_WARN;
      w.setAttribute('role', 'img');
      made.add(w);
    }
    // (before the ↗, the name's last: drawn after it, trades-list.css)
    const a = lead.querySelector(':scope > .rb-ls-link');
    if (a ? w.nextElementSibling !== a : w !== lead.lastChild) a ? a.before(w) : lead.append(w);
    const who = off.mine.length && off.theirs.length ? 'You and they no longer own items' : off.mine.length ? 'You no longer own an item' : 'They no longer own an item';
    RBX.setAttr(w, 'aria-label', who + ' in this trade');
  }

  // the button's words: Decline on a Received trade, Cancel on a Sent one (the same request: Roblox's own Decline and
  // Cancel both POST /v1/trades/<id>/decline)
  const KIND = { Inbound: 'decline', Outbound: 'cancel' };
  const WORDS = {
    decline: { ready: 'Decline', confirm: 'Confirm', declining: 'Declining…', declined: 'Declined', failed: 'Failed', label: 'Decline this trade', ask: 'Click again to decline this trade' },
    cancel: { ready: 'Cancel', confirm: 'Confirm', declining: 'Cancelling…', declined: 'Cancelled', failed: 'Failed', label: 'Cancel this trade', ask: 'Click again to cancel this trade' },
  };
  // (the words the button is as wide as, whichever it shows, one to a line: trades-list.css's ::before, unseen, holds
  // them. All it shows in its outline, so it never changes width: the second click lands where the first did, and
  // "Declining…" / "Cancelling…" don't push it out; "Declined" / "Cancelled" are words alone, no button any more)
  const wide = (w) => [w.ready, w.confirm, w.declining, w.failed].join('\n');
  const WIDE = { decline: wide(WORDS.decline), cancel: wide(WORDS.cancel) };
  function paint(btn, kind, state) {
    const w = WORDS[kind];
    RBX.setAttr(btn, 'data-kind', kind);
    RBX.setAttr(btn, 'data-state', state);
    RBX.setAttr(btn, 'data-wide', WIDE[kind]);
    RBX.setText(btn, w[state]);
    RBX.setAttr(btn, 'aria-label', state === 'ready' ? w.label : state === 'confirm' ? w.ask : null);
    // (not the disabled attribute: a click on a disabled button may go on to the row and open the trade)
    RBX.setAttr(btn, 'aria-disabled', state === 'ready' || state === 'confirm' ? null : 'true');
  }
  // the button's spot: after the last thing another extension put after Roblox's status and left showing, else at the
  // end of the status line itself
  function declineSpot(inner, status, btn) {
    let last = null;
    for (let e = status.nextElementSibling; e; e = e.nextElementSibling) {
      if (e === btn || e.classList.contains('trade-sent-date') || /(^|\s)rb-ls-/.test(e.getAttribute('class') || '')) continue;
      if (e.getAttribute('data-rb-foreign') === '1' && on('rbx-hide-rt-pill')) continue; // (shown when that's off: after it)
      last = e;
    }
    return last;
  }
  function declineButton(row, inner, status, id) {
    // (ours in the row: the first; never two. Roblox puts the status's text back by replacing all it holds, ours with it:
    // then a new one)
    let btn = null;
    for (const b of inner.querySelectorAll('.rb-ls-decline')) {
      if (!made.has(b)) continue;
      if (!btn) btn = b;
      else b.remove();
    }
    const tab = row.getAttribute('data-rb-row-tab');
    const kind = KIND[tab];
    const d = declines.get(id);
    const open = !!kind && row.getAttribute('data-rb-row-status') === 'Open';
    // ("Declined" / "Cancelled" only on its own tab: a trade declined here shows on Closed as Roblox shows it, without one)
    const done = !!kind && !!d && d.state === 'declined' && d.tab === tab;
    if (!status || !on('rbx-list-buttons') || typeof RBX.decline !== 'function' || !(open || done)) {
      if (btn) btn.remove();
      return;
    }
    if (!btn) {
      btn = RBX.h('button', 'rb-ls-decline');
      btn.type = 'button';
      made.add(btn);
    }
    const after = declineSpot(inner, status, btn);
    if (after) {
      if (btn.previousElementSibling !== after || btn.parentElement !== after.parentElement) after.after(btn);
    } else if (btn.parentElement !== status || btn !== status.lastChild) status.append(btn);
    RBX.setAttr(btn, 'data-rb-for', id);
    paint(btn, kind, d && d.tab === tab ? d.state : 'ready');
  }

  function press(btn, via) {
    const row = btn.closest('div.trade-row');
    const id = btn.getAttribute('data-rb-for');
    // (only the trade the row says it is now, a Received or Sent one still open: React may have re-used the row since)
    if (!row || !id || !DIGITS.test(id) || row.getAttribute('data-rb-row-trade') !== id) return;
    const tab = row.getAttribute('data-rb-row-tab');
    const kind = KIND[tab];
    if (!kind || row.getAttribute('data-rb-row-status') !== 'Open' || typeof RBX.decline !== 'function' || !on('rbx-list-buttons')) return;
    const d = declines.get(id);
    const now = Date.now();
    if (!d) {
      declines.set(id, { state: 'confirm', tab, until: now + CONFIRM_FOR, at: now, via });
      paint(btn, kind, 'confirm');
      setTimeout(() => RBX.schedule(), CONFIRM_FOR + 50); // (then "Decline" again, if no second click came)
      return;
    }
    // (one request, whatever the presses: only from "Confirm", in time, not too soon, the same kind, on its own tab)
    const least = via === 'mouse' ? CONFIRM_MIN_MOUSE_MS : CONFIRM_MIN_MS;
    if (d.state !== 'confirm' || d.tab !== tab || now >= d.until || now - d.at < least || d.via !== via) return;
    declines.set(id, { state: 'declining', tab });
    paint(btn, kind, 'declining');
    let ask;
    try {
      ask = Promise.resolve(RBX.decline(id));
    } catch (e) {
      ask = Promise.resolve(null);
    }
    ask
      .then((r) => r, () => null)
      .then((r) => {
        if (r && r.ok === true) {
          declines.set(id, { state: 'declined', tab });
          reloads = 0;
          moveOn(id, tab);
          setTimeout(() => {
            gone.set(id, { tab, at: Date.now() });
            RBX.schedule();
          }, DECLINED_FOR); // (then its row goes)
        } else {
          declines.set(id, { state: 'failed', tab, until: Date.now() + FAILED_SHOWN });
          setTimeout(() => RBX.schedule(), FAILED_SHOWN + 50);
        }
        RBX.schedule();
      });
  }
  const ours = (e, sel) => {
    const el = e.target instanceof Element ? e.target.closest(sel) : null;
    return el && made.has(el) ? el : null;
  };
  const isKey = (e) => e.key === 'Enter' || e.key === ' ';
  // These listen on the document, in the capture phase, so they come before Roblox's own, lower down: a click or key on our button
  // never reaches the row. Only a person's own counts (isTrusted): a script's .click() or dispatched event never does. Our ↗
  // opens its page as a link does, the row not told.

  // a mouse press never puts the keyboard on our button
  document.addEventListener(
    'mousedown',
    (e) => {
      if (ours(e, '.rb-ls-decline')) e.preventDefault();
    },
    true
  );
  document.addEventListener(
    'click',
    (e) => {
      if (ours(e, 'a.rb-ls-link')) {
        e.stopPropagation();
        return;
      }
      const btn = ours(e, '.rb-ls-decline');
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.isTrusted && e.detail >= 1 && btn.getAttribute('aria-disabled') !== 'true') press(btn, 'mouse');
    },
    true
  );
  // Space: as a button's own, on its release, when it went down on the same button with the keyboard on it (focus-
  // visible: tabbed to); Enter: on its press, not a held key's repeats
  let spaceOn = null;
  const keyboardOn = (btn) => document.activeElement === btn && btn.matches(':focus-visible');
  document.addEventListener(
    'keydown',
    (e) => {
      if (ours(e, 'a.rb-ls-link')) {
        if (isKey(e)) e.stopPropagation(); // (Enter opens the link, not the trade: the row opens its trade on Enter)
        return;
      }
      const btn = ours(e, '.rb-ls-decline');
      if (!btn || !isKey(e)) return;
      e.stopPropagation(); // (the row opens its trade on Enter or Space)
      if (e.key === ' ') {
        if (!keyboardOn(btn)) return;
        e.preventDefault(); // (no click made from the key: its release answers, below)
        if (e.isTrusted && !e.repeat) spaceOn = btn;
        return;
      }
      e.preventDefault(); // (and no click made from the key)
      if (e.isTrusted && !e.repeat && btn.getAttribute('aria-disabled') !== 'true') press(btn, 'key');
    },
    true
  );
  document.addEventListener(
    'keyup',
    (e) => {
      if (!isKey(e)) return;
      const was = e.key === ' ' ? spaceOn : null;
      if (e.key === ' ') spaceOn = null;
      if (ours(e, 'a.rb-ls-link')) {
        e.stopPropagation();
        return;
      }
      const btn = ours(e, '.rb-ls-decline');
      if (!btn) return;
      e.stopPropagation();
      if (e.key === 'Enter' || was === btn) e.preventDefault(); // (no click made from the key)
      if (was === btn && e.isTrusted && btn.getAttribute('aria-disabled') !== 'true') press(btn, 'key');
    },
    true
  );

  // --- the trade window after a trade declined or cancelled here --- The trade shown in the window being the one
  // declined: the nearest row above it still there is opened, or the nearest under it, by a click on Roblox's own row.
  // Another trade shown: it stays. No row left: Roblox's own chip of the tab shown is clicked, which loads the list
  // again: Roblox draws its empty page itself, or the next trades when there are more. Only these two are ever clicked,
  // never a button of a trade
  let reloads = 0; // (how many times the list was loaded again since the last decline)
  const listRows = () => [...document.querySelectorAll('#trade-row-scroll-container div.trade-row')];
  function shownTrade() {
    const d = document.querySelector('.trades-list-detail');
    return d && d.getClientRects().length ? d.getAttribute('data-rb-trade') : null;
  }
  function stays(row, tab) {
    const id = row.getAttribute('data-rb-row-trade');
    if (!id || !DIGITS.test(id) || row.getAttribute('data-rb-row-tab') !== tab || row.hasAttribute('data-rb-gone')) return false;
    const d = declines.get(id);
    return !(d && d.tab === tab && (d.state === 'declining' || d.state === 'declined'));
  }
  function moveOn(id, tab) {
    if (shownTrade() !== id) return;
    const rows = listRows();
    const at = rows.findIndex((r) => r.getAttribute('data-rb-row-trade') === id && r.getAttribute('data-rb-row-tab') === tab);
    if (at < 0) return;
    const pick = (ok) => rows.slice(0, at).reverse().find(ok) || rows.slice(at + 1).find(ok);
    // (one that's shown first: the search, src/roblox/trades/trade-search.js, hides those that don't match)
    const next = pick((r) => stays(r, tab) && r.getClientRects().length > 0) || pick((r) => stays(r, tab));
    if (next) next.click();
  }
  const allGone = () => {
    const rows = listRows();
    return rows.length > 0 && rows.every((r) => r.getAttribute('data-rb-gone') === '1');
  };
  // (after each row gone. Roblox's list just loaded may still have the trade declined a moment ago: hidden again by
  // hideGone(), which comes back here, so the next try is a little later, RELOADS.length of them at most. Once for all the
  // rows gone together, and one load waited for at a time)
  let settling = 0;
  let reloading = 0;
  function settle() {
    if (!settling) settling = setTimeout(settleNow, 0);
  }
  function settleNow() {
    settling = 0;
    const id = shownTrade();
    const g = id ? gone.get(id) : undefined;
    if (g) moveOn(id, g.tab); // (it had no row to move to when it was declined, or Roblox opened it again)
    if (!allGone()) return more();
    if (reloading || reloads >= RELOADS.length) return;
    reloading = setTimeout(() => {
      reloading = 0;
      const chip = document.querySelector('.trade-filter-chips-scroll > button[aria-pressed="true"]');
      if (chip && allGone()) chip.click();
    }, RELOADS[reloads++]);
  }

  // a row of a trade declined or cancelled here, on that tab: faded out (if it's the one that was showing, and the fade
  // isn't over yet), then hidden (data-rb-gone: trades-list.css); true while it is. Any other row shown, a row element
  // React has drawn another trade in again too
  function hideGone(row, id) {
    const g = id ? gone.get(id) : undefined;
    const want = !!g && g.tab === row.getAttribute('data-rb-row-tab');
    const was = row.getAttribute('data-rb-gone');
    if (!want) {
      if (was) {
        const a = fades.get(row);
        fades.delete(row);
        if (a) a.cancel();
        RBX.setAttr(row, 'data-rb-gone', null);
      }
      return false;
    }
    if (was) return true;
    const left = g.at + FADE - Date.now();
    if (left < 40 || typeof row.animate !== 'function' || !row.getClientRects().length) {
      RBX.setAttr(row, 'data-rb-gone', '1'); // (drawn again, or the page not seen meanwhile: at once)
      settle();
      return true;
    }
    // (see-through and flat together, from as it's drawn now: what's under it moves up as it goes)
    const cs = getComputedStyle(row);
    const box = ['height', 'paddingTop', 'paddingBottom', 'marginTop', 'marginBottom', 'borderTopWidth', 'borderBottomWidth'];
    const from = { opacity: cs.opacity };
    const to = { opacity: '0' };
    for (const k of box) {
      from[k] = cs[k];
      to[k] = '0px';
    }
    RBX.setAttr(row, 'data-rb-gone', 'fading');
    let a;
    try {
      a = row.animate([from, to], { duration: left, easing: 'ease', fill: 'forwards' });
    } catch (e) {
      RBX.setAttr(row, 'data-rb-gone', '1');
      settle();
      return true;
    }
    fades.set(row, a);
    a.finished.then(
      () => {
        if (fades.get(row) !== a) return; // (React drew another trade in it meanwhile: shown again)
        fades.delete(row);
        RBX.setAttr(row, 'data-rb-gone', '1');
        a.cancel();
        settle();
      },
      () => {}
    );
    return true;
  }
  // Only in those two cases its own handler is told to look again (a scroll event on its box: it reads where the box is,
  // as for a real one)
  function more() {
    const box = document.getElementById('trade-row-scroll-container');
    if (box && box.scrollTop + box.clientHeight >= box.scrollHeight - 2) box.dispatchEvent(new Event('scroll'));
  }

  // a row without its stamps (not read yet, or Roblox changed its page): none of ours on it
  function strip(row) {
    for (const e of row.querySelectorAll('.rb-ls-col, .rb-ls-sub, .rb-ls-decline, .rb-ls-link, .rb-ls-warn')) {
      if (made.has(e) || e.classList.contains('rb-ls-col') || e.classList.contains('rb-ls-sub')) e.remove();
    }
  }

  // --- the passes (after each of src/roblox/trades/trade-values.js's) ---
  // (returns the row's trade id, and whether the row is in view, for the asks)
  function one(row, root) {
    const id = row.getAttribute('data-rb-row-trade');
    if (hideGone(row, id)) return null; // (nothing more drawn on it, nothing asked for it)
    const inner = row.querySelector(':scope > .trade-row-container > .trade-row-details > div');
    const lead = inner && inner.querySelector(':scope > .text-lead');
    if (!id || !DIGITS.test(id) || !lead) {
      strip(row);
      return null;
    }
    watch(row, root && root.contains(row) ? root : null);
    const inView = visible.has(row);
    const status = [...inner.children].find((e) => e.classList.contains('text-date-hint') && !e.classList.contains('trade-sent-date'));
    const raw = row.getAttribute('data-rb-row-partner');
    const partner = raw && DIGITS.test(raw) ? raw : null;
    if (colOn()) column(inner, lead, id);
    else for (const e of inner.querySelectorAll(':scope > .rb-ls-col')) e.remove();
    profileLink(lead, on('rbx-name-links') ? partner : null);
    warnSign(row, lead, id, inView);
    if (on('rbx-list-ago')) subLine(inner, lead, sentOf(row));
    else for (const e of inner.querySelectorAll(':scope > .rb-ls-sub')) e.remove();
    declineButton(row, inner, status, id);
    // (an open trade, for the warning sign's asks: warnSign's own test)
    const d = declines.get(id);
    const open = !!KIND[row.getAttribute('data-rb-row-tab')] && row.getAttribute('data-rb-row-status') === 'Open' && !(d && d.state === 'declined');
    return { id, inView, open, told: told.has(row) };
  }
  // the trades the list wants asked (src/roblox/trades/trade-reader.js asks it before each, RBX.listWants): every one while the
  // column is on (as before the settings: the rows' of every tab); else only the open trades in view at the last pass,
  // for the warning sign, while that's on
  let ownedWant = new Set();
  // (and none of a row the search hides, src/roblox/trades/trade-search.js: no one sees its column; read ahead again once it's back)
  let hiddenNow = new Set();
  const searchHides = (row) => document.documentElement.hasAttribute('data-rb-tf') && !row.hasAttribute('data-rb-tf-show');
  RBX.listWants = (id) => (colOn() && !hiddenNow.has(String(id))) || (ownedOn() && ownedWant.has(String(id)));
  function pass() {
    if (!settingsRead) return; // (nothing drawn, nothing asked, before the settings are read)
    const now = Date.now();
    const buttons = on('rbx-list-buttons');
    // (a question left open when the buttons went: none when they come back)
    for (const [id, d] of declines) if ((d.state === 'failed' || d.state === 'confirm') && (now >= d.until || !buttons)) declines.delete(id);
    unwatchGone();
    try {
      fromWindow();
    } catch (e) {
      console.warn(LOG, e);
    }
    const root = document.getElementById('trade-row-scroll-container');
    const inView = [];
    const rest = [];
    const col = colOn();
    const owned = ownedOn();
    const want = new Set(); // (the open trades in view: the warning sign's)
    const hidden = new Set(); // (the rows the search hides)
    let unsure = false; // (a row the observer hasn't said of yet: maybe in view; the rows not in view wait for it)
    for (const row of document.querySelectorAll('div.trade-row')) {
      try {
        const r = one(row, root);
        if (!r) continue;
        if (searchHides(row)) {
          hidden.add(r.id);
          continue;
        }
        if (r.open && r.inView) want.add(r.id);
        // (the column: every row, those in view first; without it, the warning sign's only: the open ones in view)
        if (col) (r.inView ? inView : rest).push(r.id);
        else if (owned && r.open && r.inView) inView.push(r.id);
        if (!r.told) unsure = true;
      } catch (e) {
        console.warn(LOG, e);
      }
    }
    ownedWant = want;
    hiddenNow = hidden;
    try {
      ask(inView, unsure || !col ? [] : rest);
    } catch (e) {
      console.warn(LOG, e);
    }
    // (the asks waiting that the list no longer wants, a switch gone off or a row scrolled away from: never made)
    if (typeof RBX.tradeSweep === 'function') RBX.tradeSweep();
  }
  RBX.onPass(() => {
    try {
      pass();
    } catch (e) {
      console.warn(LOG, e);
    }
  });
  // (src/roblox/page-world/page-trade-data.js writes the rows' stamps and the foreign marks in its own frame, and src/roblox/trades/trade-values.js doesn't
  // watch them: a pass when they change)
  new MutationObserver(() => RBX.schedule()).observe(document, {
    subtree: true,
    attributes: true,
    attributeFilter: ['data-rb-row-trade', 'data-rb-row-partner', 'data-rb-row-status', 'data-rb-row-tab', 'data-rb-row-created', 'data-rb-foreign', 'data-rb-trade-offers'],
  });
  // (the page seen again: the asks for rows not in view go on; a pass only runs while it's seen)
  document.addEventListener('visibilitychange', () => RBX.schedule());
  // the "how long ago" words move on with the clock: a pass every AGO_EVERY while one is shown (one timer for the page,
  // not one per row; the pass changes only the words that changed)
  setInterval(() => {
    if (document.querySelector('.rb-ls-time:not(:empty)')) RBX.schedule();
  }, AGO_EVERY);
  RBX.schedule();
})();
});
