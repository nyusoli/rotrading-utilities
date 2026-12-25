// Reads a trade's items quickly, for the search in the trades list. Asked by src/roblox/trades/quick-reads.js.
//
// GET trades.roblox.com/v1/trades/<id> with your login, read only, one at a time. Roblox's answers say how many reads
// are left this minute (x-ratelimit-remaining): it stops while a quarter of them is left, so Roblox's own page never
// runs out. After a "too many" (429) it waits as long as Roblox says.

(function () {
  'use strict';
  const API = 'https://trades.roblox.com/v1/trades/';
  const GAP = 150; // (between two asks, at least: the end of one, the start of the next)
  const BLIND_GAP = 1000; // (the same while Roblox's answers have given no count)
  const SPARE = 0.25; // (of Roblox's limit, left to its own page and the notifications: none asked here once it's down to this)
  const SPARE_LEAST = 10;
  const PAUSE = 30e3; // (after a 429, at least...)
  const PAUSE_MOST = 10 * 60e3; // (...and at most)
  const TIMEOUT = 20e3;
  const MAX_ITEMS = 4; // (Roblox's trades hold at most 4 items a side)
  const ANSWERS = 300;
  const FRESH = 10 * 60e3;
  const LINE_MOST = 500; // (asks waiting at most, every tab's: one more is answered 'busy' at once)
  const WAIT_KEY = 'tradequick:wait';

  const digits = (v) => (v != null && /^\d{1,20}$/.test(String(v)) ? String(v) : null);
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  function clean(v, max) {
    if (typeof v !== 'string') return null;
    const s = v.replace(/[\u0000-\u001f\u007f]/g, '').trim();
    return s ? s.slice(0, max) : null;
  }
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

  // --- Roblox's answer, checked: everything in it is data ---
  function item(x) {
    if (!isObj(x)) return null;
    const id = digits(x.assetId);
    if (!id) return null;
    const rap = Number(x.recentAveragePrice);
    const serial = x.serialNumber != null && /^\d{1,9}$/.test(String(x.serialNumber)) ? Number(x.serialNumber) : null;
    return { id, kind: 'a', rap: Number.isFinite(rap) && rap > 0 && rap < 1e12 ? Math.round(rap) : 0, serial, name: clean(x.name, 120) || '' };
  }
  function offer(o) {
    if (!isObj(o) || !Array.isArray(o.userAssets) || o.userAssets.length > MAX_ITEMS) return null;
    const items = [];
    for (const x of o.userAssets) {
      const it = item(x);
      if (!it) return null; // (one copy not as it should be: the whole trade refused, never one with an item missing)
      items.push(it);
    }
    const robux = o.robux == null ? 0 : Number(o.robux);
    if (!Number.isFinite(robux) || robux < 0 || robux > 1e10) return null;
    const u = isObj(o.user) ? o.user : null;
    const user =
      u && digits(u.id)
        ? { id: digits(u.id), name: typeof u.name === 'string' && /^\w{1,20}$/.test(u.name) ? u.name : null, displayName: clean(u.displayName, 64) }
        : null;
    return { user, items, robux: Math.round(robux) };
  }
  function parse(id, body) {
    if (!isObj(body) || (body.id != null && digits(body.id) !== id) || !Array.isArray(body.offers) || body.offers.length !== 2) return null;
    const offers = body.offers.map(offer);
    if (!offers[0] || !offers[1]) return null;
    if (offers[0].user && offers[1].user && offers[0].user.id === offers[1].user.id) return null; // (one player on both sides)
    const status = typeof body.status === 'string' && /^\w{1,40}$/.test(body.status) ? body.status : null;
    return { id, status, offers };
  }

  // --- the pace: Roblox's own count ---
  let lastAt = 0; // (when the last ask finished)
  let counted = false; // (Roblox's answers give a count)
  let limit = 0;
  let left = 0;
  let wholeAt = 0; // (when Roblox's count is all back)
  let pausedUntil = 0; // (after a 429)
  let waitsRead = null;
  function readWaits() {
    if (!waitsRead) {
      waitsRead = chrome.storage.session
        .get(WAIT_KEY)
        .then((o) => {
          const t = o && Number(o[WAIT_KEY]);
          if (Number.isFinite(t) && t > Date.now() && t - Date.now() <= PAUSE_MOST) pausedUntil = Math.max(pausedUntil, t);
        })
        .catch(() => {});
    }
    return waitsRead;
  }
  // Roblox's count from an answer's headers: true when it gave one
  function count(res) {
    const lim = parseInt(res.headers.get('x-ratelimit-limit') || '', 10); // ("500, 500;w=60": the first number)
    const rem = parseInt(res.headers.get('x-ratelimit-remaining') || '', 10);
    const reset = Number(res.headers.get('x-ratelimit-reset'));
    if (!(lim > 0 && rem >= 0 && Number.isFinite(reset) && reset >= 0 && reset <= 3600)) return false;
    counted = true;
    limit = lim;
    left = rem;
    wholeAt = Date.now() + reset * 1000;
    return true;
  }
  const spare = () => Math.max(SPARE_LEAST, Math.ceil(limit * SPARE));
  // how long before the next ask may go (0: now)
  function waitNow() {
    const now = Date.now();
    let at = lastAt + (counted ? GAP : BLIND_GAP);
    if (counted && now < wholeAt && left <= spare()) at = Math.max(at, wholeAt + 250);
    return Math.max(0, at - now, pausedUntil - now);
  }

  // --- asking: one at a time, the line's first next ---
  const line = []; // ids waiting, the next first
  const waiting = new Map(); // id: [reply, ...]
  const answers = new Map(); // id: { at, answer } (ok ones only)
  let running = false;
  async function ask(id) {
    let res;
    try {
      res = await fetch(API + id, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
    } catch (e) {
      return { ok: false, why: 'down' };
    } finally {
      lastAt = Date.now();
    }
    const gave = count(res);
    if (res.status === 429) {
      const reset = gave ? wholeAt - Date.now() : 0;
      const wait = Math.min(PAUSE_MOST, Math.max(PAUSE, askedWait(res), reset + 250)); // (askedWait: src/background/roblox-values.js)
      pausedUntil = Date.now() + wait;
      chrome.storage.session.set({ [WAIT_KEY]: pausedUntil }).catch(() => {});
      return { ok: false, why: 'busy', wait };
    }
    if (res.status === 401) return { ok: false, why: 'out' };
    if (res.status === 400 || res.status === 403 || res.status === 404) return { ok: false, why: 'gone' };
    if (res.status !== 200) return { ok: false, why: 'down' };
    let trade = null;
    try {
      trade = parse(id, await res.json());
    } catch (e) {} // (not Roblox's JSON: a challenge page, say)
    return trade ? { ok: true, trade } : { ok: false, why: 'gone' };
  }
  function answer(id, a) {
    const replies = waiting.get(id) || [];
    waiting.delete(id);
    for (const r of replies) {
      try {
        r(a);
      } catch (e) {} // (the tab gone meanwhile)
    }
  }
  async function run() {
    if (running) return;
    running = true;
    try {
      await readWaits();
      while (line.length) {
        const wait = waitNow();
        if (pausedUntil > Date.now()) {
          // (after a 429: every ask waiting answered now, none kept waiting minutes)
          for (const id of line.splice(0)) answer(id, { ok: false, why: 'busy', wait: pausedUntil - Date.now() });
          break;
        }
        if (wait > 0) {
          await sleep(wait);
          continue;
        }
        const id = line.shift();
        const a = await ask(id);
        if (a.ok) {
          answers.set(id, { at: Date.now(), answer: a });
          if (answers.size > ANSWERS) answers.delete(answers.keys().next().value);
        }
        answer(id, a);
      }
    } catch (e) {
      console.warn('RoTrading Utilities (quick trade reads):', e);
      for (const id of line.splice(0)) answer(id, { ok: false, why: 'down' });
    } finally {
      running = false;
    }
  }

  RB.hear(chrome.runtime.onMessage, (msg, sender, reply) => {
    if (!mayAsk(msg, sender) || msg.type !== 'tradeQuick') return; // (src/background/service-worker.js MAY_ASK: Roblox's pages only)
    const id = digits(msg.id);
    if (!id) return void reply({ ok: false, why: 'gone' });
    const kept = answers.get(id);
    if (kept && Date.now() - kept.at < FRESH) return void reply(kept.answer);
    if (pausedUntil > Date.now()) return void reply({ ok: false, why: 'busy', wait: pausedUntil - Date.now() });
    if (waiting.has(id)) {
      waiting.get(id).push(reply);
      return true; // (answers later)
    }
    if (line.length >= LINE_MOST) return void reply({ ok: false, why: 'busy', wait: PAUSE });
    waiting.set(id, [reply]);
    line.push(id);
    run();
    return true;
  });
})();
