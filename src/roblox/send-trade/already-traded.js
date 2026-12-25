// A warning in the send window when you already sent that player a trade, or had one with them lately that didn't go
// through. It reads your own lists of trades from Roblox, with your login, read only, at most 3 pages of each. It only
// tells you: Send is never held back.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(function () {
  'use strict';
  const RBX = globalThis.RBX;
  if (!RBX || typeof RBX.triedBefore === 'function') return;

  const HOUR = 3600e3;
  const PAGES = 3;
  const GAP = 400; // (between two asks: the end of one, the start of the next)
  const KEEP = 3 * 60e3;
  const PAUSE = 60e3; // (after a 429; twice as long after each more...)
  const PAUSE_MAX = 10 * 60e3; // (...up to this)
  const FAILED_FOR = 60e3;
  const SENT_IN = 3e3; // (Roblox's Send clicked: the trade looked for this long after)
  const SENT_FOR = 60e3; // (and looked for again at the next pop-up, if the last look was this soon after the click)
  const TIMEOUT = 20e3;
  const API = 'https://trades.roblox.com/v1/trades/';
  const K = 'rbrepeat:v1'; // { me, sentAt, until, pauses, outbound: { t, whole, trades }, inactive: the same }
  const KINDS = ['outbound', 'inactive'];
  // Roblox's statuses of a trade that didn't go through, with how its line ends
  const FAILED = { Declined: 'was declined', Countered: 'was countered', Expired: 'expired', RejectedDueToError: 'failed' };

  const digits = (v) => (v != null && /^\d{1,20}$/.test(String(v)) ? String(v) : null);
  // a time of Roblox's trade API, in milliseconds, or NaN. Its times are UTC, but its answers don't always say so: one
  // without "Z" was read as this computer's time. So no zone means UTC; any length of fraction.
  function utc(v) {
    const m = typeof v === 'string' && v.length <= 40 ? /^(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?)(?:\.(\d{1,9}))?(Z|[+-]\d\d:?\d\d)?$/i.exec(v.trim()) : null;
    return m ? Date.parse(m[1] + (m[2] ? '.' + (m[2] + '00').slice(0, 3) : '') + (m[3] ? m[3].toUpperCase() : 'Z')) : NaN;
  }
  function me() {
    const meta = document.querySelector('meta[name="user-data"]');
    return meta ? digits(meta.getAttribute('data-userid')) : null;
  }

  // --- the switch: off until the stored ones are read ---
  const SETTINGS = globalThis.RB && globalThis.RB.settings;
  let settingsRead = !SETTINGS;
  const enabled = () => settingsRead && (!SETTINGS || SETTINGS.on('rbx-repeat'));
  // how far back a closed trade counts: the setting's hours (src/shared/settings.js keeps them 1 to 168), 48 without it
  function windowMs() {
    const h = SETTINGS ? SETTINGS.num('rbx-repeat-hours') : 48;
    return (Number.isFinite(h) && h >= 1 && h <= 168 ? h : 48) * HOUR;
  }

  // --- the lists as read: t when (0: not yet), whole (read as far as it's ever read, not only to one player's trade), back
  // (how far back it was read then, windowMs(): a longer one set since reads it again) ---
  const none = () => ({ t: 0, whole: false, back: 0, trades: [] });
  let lists = { outbound: none(), inactive: none() };
  let sentAt = 0; // (Roblox's Send last clicked, in any tab)
  let until = 0; // (nothing asked before: a 429, or a failure)
  let pauses = 0; // (429s in a row)
  // a trade as Roblox gives it: { id, user, status, sent, ends }, or null (a date it can't have, no player: left out)
  function trade(x) {
    const id = x && typeof x === 'object' ? digits(x.id) : null;
    const user = id && x.user && typeof x.user === 'object' ? digits(x.user.id) : null;
    const time = utc;
    const sent = user ? time(x.created) : NaN;
    const ends = user ? time(x.expiration) : NaN;
    if (!(sent >= Date.UTC(2006, 0, 1) && sent <= Date.now() + 24 * HOUR) || typeof x.status !== 'string' || !/^\w{1,40}$/.test(x.status)) return null;
    return { id, user, status: x.status, sent, ends: Number.isFinite(ends) ? ends : null };
  }
  // a kept list, as this file writes it, and no older than KEEP (should Roblox not answer now, an old one isn't shown)
  function keptList(l) {
    const ok = (x) => x && typeof x === 'object' && digits(x.id) && digits(x.user) && typeof x.status === 'string' && Number.isFinite(x.sent) && (x.ends === null || Number.isFinite(x.ends));
    return l && typeof l === 'object' && Number.isFinite(l.t) && l.t <= Date.now() && Date.now() - l.t <= KEEP && Array.isArray(l.trades) && l.trades.every(ok) ? { t: l.t, whole: l.whole === true, back: Number.isFinite(l.back) ? l.back : 48 * HOUR, trades: l.trades } : null;
  }
  // the copy kept (another tab's too): only the signed-in player's, only what's newer than what's known here
  function take(o) {
    if (!o || typeof o !== 'object' || !me() || o.me !== me()) return;
    for (const k of KINDS) {
      const l = keptList(o[k]);
      if (l && l.t > lists[k].t) lists[k] = l;
    }
    if (Number.isFinite(o.sentAt) && o.sentAt <= Date.now()) sentAt = Math.max(sentAt, o.sentAt);
    if (Number.isFinite(o.until) && o.until > until && o.until <= Date.now() + PAUSE_MAX) {
      until = o.until;
      pauses = Number.isInteger(o.pauses) && o.pauses > 0 ? Math.min(o.pauses, 9) : 0;
    }
  }
  function save() {
    try {
      chrome.storage.local.set({ [K]: { me: me(), sentAt, until, pauses, outbound: lists.outbound, inactive: lists.inactive } }).catch(() => {});
    } catch (e) {} // (the extension was reloaded under the page: memory only)
  }

  // --- which trade, and its words ---
  // the trade being countered, on its Counter page (/trades/<id>/counter, a language in front or not), or null
  function counterOf() {
    const m = /^(?:\/[a-z]{2}(?:-[a-z]{2,4})?)?\/trades\/(\d{1,20})\/counter\/?$/i.exec(location.pathname);
    return m && m[1];
  }
  const failed = (x) => Object.hasOwn(FAILED, x.status);
  // when a trade expired, or null (not expired, or Roblox's answer has a time still to come)
  const expiredAt = (x) => (x.status === 'Expired' && x.ends !== null && x.ends <= Date.now() ? x.ends : null);
  const isOpenTo = (x, who) => x.user === who && !failed(x) && x.status !== 'Completed' && x.id !== counterOf();
  // (on a Counter page a trade they countered is no news: it's what's being answered)
  const isFailedWith = (x, who) =>
    x.user === who && failed(x) && Date.now() - (expiredAt(x) ?? x.sent) <= windowMs() && x.id !== counterOf() && !(counterOf() && x.status === 'Countered');
  const newest = (list) => list.reduce((a, x) => (!a || x.sent > a.sent ? x : a), null);
  const openTo = (who) => newest(lists.outbound.trades.filter((x) => isOpenTo(x, who)));
  const failedWith = (who) => newest(KINDS.flatMap((k) => lists[k].trades).filter((x) => isFailedWith(x, who)));
  // the trade the line is about, for the player `who`: one of the lists', or null (none, or the outbound list not read:
  // an open one could be missed, and the line then say less than it should)
  function triedBefore(who) {
    return who && lists.outbound.t ? openTo(who) || failedWith(who) : null;
  }
  function wordsFor(x) {
    const since = expiredAt(x) ?? x.sent;
    const ago = RBX.ago(Date.now() - since);
    if (!failed(x)) return 'You already sent them a trade ' + ago;
    const end = FAILED[x.status];
    if (ago === 'just now') return 'Your trade with them ' + (end.startsWith('was ') ? end.replace('was ', 'was just ') : 'just ' + end);
    return 'Your trade with them ' + (since === x.sent ? ago + ' ' + end : end + ' ' + ago);
  }

  // --- asking Roblox ---
  const need = { outbound: false, inactive: false };
  let who = null; // (the player the send page's offer is for)
  let running = false;
  let timer = 0;
  let lastAt = 0;
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  // whether what's known of a list answers for the player: all of it read, or their trade in it
  const covers = (k) => (lists[k].whole && (k === 'outbound' || lists[k].back >= windowMs())) || (k === 'outbound' ? !!openTo(who) : !!failedWith(who));
  // an answer needed: each list not read, not as far as the player's trade, or read longer than KEEP ago, or (the outbound
  // one) before a trade sent since could be in it: within `settled` of the click
  function want(settled) {
    const now = Date.now();
    for (const k of KINDS) {
      const l = lists[k];
      if (!covers(k) || now - l.t > KEEP || (k === 'outbound' && l.t < sentAt + settled)) need[k] = true;
    }
    run();
  }
  // one list read from Roblox, as far as the player's trade: true (the list in `lists`), or false (nothing known of it, or
  // as much as was read before Roblox stopped answering; `until` set)
  async function read(kind) {
    const trades = [];
    let cursor = '';
    let whole = false;
    const t = Date.now();
    const back = windowMs();
    const done = (ok) => {
      if (ok || trades.length) lists[kind] = { t, whole, back, trades };
      save();
      RBX.schedule();
      return ok;
    };
    for (let page = 0; page < PAGES; page++) {
      const gap = lastAt + GAP - Date.now();
      if (gap > 0) await sleep(gap);
      if (!enabled()) return false; // (switched off meanwhile: the ask before was the last)
      let res = null;
      let body = null;
      try {
        const q = new URLSearchParams({ sortOrder: 'Desc', limit: '100' });
        if (cursor) q.set('cursor', cursor);
        res = await fetch(API + kind + '?' + q, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
        if (res.status === 200) body = await res.json();
      } catch (e) {} // (no answer, or not Roblox's JSON)
      lastAt = Date.now();
      if (res && res.status === 429) {
        until = lastAt + Math.min(PAUSE_MAX, PAUSE * 2 ** pauses++);
        return done(false);
      }
      if (!body || !Array.isArray(body.data)) {
        // (not signed in, Roblox down…: not asked again by itself)
        until = lastAt + FAILED_FOR;
        need.outbound = need.inactive = false;
        return done(false);
      }
      const got = body.data.map(trade).filter(Boolean);
      trades.push(...got);
      const next = typeof body.nextPageCursor === 'string' && body.nextPageCursor !== cursor ? body.nextPageCursor : '';
      const past = kind === 'inactive' && got.some((x) => Date.now() - x.sent > back);
      whole = !next || past || page === PAGES - 1;
      cursor = next;
      if (whole || got.some((x) => (kind === 'outbound' ? isOpenTo(x, who) : isFailedWith(x, who)))) break;
    }
    pauses = 0;
    return done(true);
  }
  async function run() {
    if (running || !loaded) return;
    running = true;
    clearTimeout(timer);
    try {
      for (;;) {
        // (another tab in front: on when the page is seen again)
        if (!enabled() || !who || !me() || document.hidden) break;
        const kind = need.outbound ? 'outbound' : need.inactive && !openTo(who) ? 'inactive' : null;
        if (!kind) break;
        const wait = until - Date.now();
        if (wait > 0) {
          timer = setTimeout(run, wait + 50);
          break;
        }
        if (await read(kind)) need[kind] = false;
      }
    } catch (e) {
      console.warn('RoTrading Utilities (already traded):', e);
    }
    running = false;
  }

  let loaded = false;
  function start(o) {
    take(o && o[K]);
    loaded = true;
    RBX.schedule();
  }
  try {
    chrome.storage.local.get(K).then(start, () => start(null));
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[K] || !changes[K].newValue) return;
      take(changes[K].newValue);
      RBX.schedule();
    });
  } catch (e) {
    start(null); // (the extension was reloaded under the page: memory only)
  }

  // --- the send page ---
  // the player the offer is for: their offer's (src/roblox/page-world/page-trade-data.js's stamp), else the page's address's
  function partner(win) {
    const self = me();
    const offer = win.querySelector('.trade-request-window-offer[data-rb-mine="0"]');
    const url = /^(?:\/[a-z]{2}(?:-[a-z]{2,4})?)?\/users\/(\d{1,20})\/trade\/?$/i.exec(location.pathname);
    const id = (offer && digits(offer.getAttribute('data-rb-user'))) || (url && url[1]);
    return self && id && id !== self ? id : null;
  }
  // the pop-up itself, told from Roblox's others as src/roblox/trades/trade-values.js tells it: its note, its words and its Send
  const isPopup = (d) => d.getAttribute('data-state') !== 'closed' && !!d.querySelector('.text-footer') && !!d.querySelector('.text-content-emphasis') && RBX.sendsOf(d).length > 0;
  let seen = null; // (the pop-up open now)
  RBX.onPass(() => {
    const win = enabled() ? document.querySelector('.trade-request-window') : null;
    const now = win ? partner(win) : null;
    if (loaded && now !== who) {
      who = now;
      need.outbound = need.inactive = false;
      if (who) want(0);
    }
    let popup = null;
    for (const d of document.querySelectorAll('[role="dialog"]')) {
      let line = d.querySelector('.rb-rp-line');
      const shown = win && isPopup(d);
      if (shown) popup = d;
      const x = shown && loaded ? triedBefore(who) : null;
      if (!x) {
        if (line) line.remove();
        continue;
      }
      if (!line) line = RBX.h('div', 'rb-rp-line', [RBX.icon('rb-rp-sign', RBX.ICON_WARN), RBX.h('span', 'rb-rp-words')]);
      // (under the overpay warning's box, which keeps its own place right after Roblox's words: src/roblox/trades/trade-values.js)
      const above = d.querySelector('.rb-rx-sum') || d.querySelector('.text-content-emphasis');
      if (line.previousElementSibling !== above) above.after(line);
      RBX.setText(line.querySelector('.rb-rp-words'), wordsFor(x));
    }
    if (popup && popup !== seen && who && loaded) {
      want(Date.now() - sentAt < KEEP ? SENT_FOR : 0);
    }
    if (loaded) seen = popup;
  });
  // Roblox's Send clicked (one src/roblox/trades/trade-values.js holds never gets here: its listener is before this one): a trade may be
  // on its way
  document.addEventListener(
    'click',
    (e) => {
      const btn = e.target instanceof Element && enabled() && who ? e.target.closest('[role="dialog"] button') : null;
      const d = btn && btn.closest('[role="dialog"]');
      if (!d || !isPopup(d) || !RBX.sendsOf(d).includes(btn)) return;
      sentAt = Date.now();
      save(); // (Roblox may leave the page now: the next one asks again)
      setTimeout(() => want(SENT_IN), SENT_IN);
    },
    true
  );
  document.addEventListener('visibilitychange', () => run());
  if (SETTINGS) {
    SETTINGS.ready.then(() => {
      settingsRead = true;
      RBX.schedule();
    });
    SETTINGS.watch((keys) => (keys.has('rbx-repeat') || keys.has('rbx-repeat-hours')) && RBX.schedule());
  }
  RBX.triedBefore = triedBefore; // (given out so it can be checked by itself)
  RBX.schedule();
})();
});
