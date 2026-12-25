// The page's side of the search's quick reads: RBX.quick(id) asks the background (src/background/quick-trade-reads.js)
// and keeps the answers. Roblox's quick address may leave out dynamic heads, so its answers are compared with full
// reads whenever both are known, and quick reads stop for good if any other item is missing.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(function () {
  'use strict';
  const RBX = globalThis.RBX;
  if (!RBX || typeof RBX.trade !== 'function' || typeof RBX.quick === 'function') return;

  const KEEP = 3000;
  const MAX_ITEMS = 4;
  const SAVE_EVERY = 5e3;
  const SAVE_END = 1e3;
  const OTHER_TRIES = 2; // (answers for another player, or "not signed in", in a row: quick reads off for this page)
  const K_ONE = 'rbquick:t:';
  const K_INDEX = 'rbquick:ix';
  const K_GAPS = 'rbquick:gaps';
  const K_FULL = 'rbtrade:t:'; // (src/roblox/trades/trade-reader.js's: a trade read the full way)
  const LAST = 5;

  const digits = (v) => (v != null && /^\d{1,20}$/.test(String(v)) ? String(v) : null);
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  function me() {
    const meta = document.querySelector('meta[name="user-data"]');
    return meta ? digits(meta.getAttribute('data-userid')) : null;
  }
  const isInfo = (info) => !!(info && typeof info === 'object' && info.give && Array.isArray(info.give.items) && info.get && Array.isArray(info.get.items));

  // --- a quick trade, checked again here (it came from the background, or from the copy kept) ---
  function okRec(id, rec) {
    const okItem = (it) => isObj(it) && digits(it.id) && it.kind === 'a' && Number.isFinite(it.rap) && typeof it.name === 'string' && it.name.length <= 120;
    const okOffer = (o) =>
      isObj(o) && Array.isArray(o.items) && o.items.length <= MAX_ITEMS && o.items.every(okItem) && Number.isFinite(o.robux) &&
      (o.user === null || (isObj(o.user) && digits(o.user.id)));
    return isObj(rec) && rec.id === id && Array.isArray(rec.offers) && rec.offers.length === 2 && rec.offers.every(okOffer);
  }
  // as written: no picture's type and id, no serial it hasn't; and back
  const each = (rec, one) => ({ id: rec.id, status: rec.status, offers: rec.offers.map((o) => ({ user: o.user, items: o.items.map(one), robux: o.robux })) });
  const slim = (rec) =>
    each(rec, (it) => {
      const s = { id: it.id, kind: 'a', rap: it.rap, name: it.name };
      if (it.serial != null) s.serial = it.serial;
      return s;
    });
  const whole = (rec) =>
    each(rec, (it) => ({ id: it.id, kind: 'a', rap: it.rap, ci: null, serial: it.serial == null ? null : it.serial, name: it.name, thumb: { type: 'Asset', id: it.id } }));
  // as the signed-in player sees it, or null when neither side is theirs
  const views = new Map();
  function view(rec) {
    const self = me();
    if (!self || !rec) return null;
    const v = views.get(rec.id);
    if (v && v.self === self && v.rec === rec) return v.info;
    const [a, b] = rec.offers;
    const pair = a.user && a.user.id === self ? [a, b] : b.user && b.user.id === self ? [b, a] : null;
    const info = pair && {
      id: rec.id,
      status: rec.status,
      partner: pair[1].user ? Object.assign({}, pair[1].user) : null,
      give: { items: pair[0].items, robux: pair[0].robux },
      get: { items: pair[1].items, robux: pair[1].robux },
      quick: true,
    };
    views.set(rec.id, { self, rec, info });
    return info;
  }

  // --- what's known: memory, and the copy kept ---
  const known = new Map(); // id: the quick trade (whole)
  const dirty = new Map(); // id: when it was read
  let gaps = { seen: 0, a: 0, b: 0, extra: 0, last: [] };
  const takeGaps = (v) => {
    if (!isObj(v)) return;
    const n = (x) => (Number.isFinite(x) && x >= 0 ? x : 0);
    gaps = { seen: n(v.seen), a: n(v.a), b: n(v.b), extra: n(v.extra), last: Array.isArray(v.last) ? v.last.slice(-LAST) : [] };
  };
  function take(id, v) {
    if (!digits(id) || known.has(id) || !isObj(v) || !okRec(id, v.trade)) return false;
    known.set(id, whole(v.trade));
    return true;
  }
  const index = (v) => {
    const out = {};
    if (isObj(v)) for (const [id, t] of Object.entries(v)) if (digits(id) && Number.isFinite(t)) out[id] = t;
    return out;
  };
  let loaded;
  try {
    const store = chrome.storage.local;
    loaded = store
      .get([K_INDEX, K_GAPS])
      .then(async (o) => {
        takeGaps(o[K_GAPS]);
        const ids = Object.keys(index(o[K_INDEX]));
        if (ids.length) {
          const got = await store.get(ids.map((id) => K_ONE + id));
          for (const id of ids) take(id, got[K_ONE + id]);
        }
      })
      .catch(() => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      for (const [k, c] of Object.entries(changes)) {
        if (!c) continue;
        if (k === K_GAPS && c.newValue) takeGaps(c.newValue);
        else if (k.startsWith(K_ONE) && c.newValue) take(k.slice(K_ONE.length), c.newValue); // (another tab's)
        else if (k.startsWith(K_FULL) && c.newValue) compareSoon(k.slice(K_FULL.length)); // (read the full way: compared)
      }
    });
  } catch (e) {
    loaded = Promise.resolve(); // (the extension was reloaded under the page: memory only)
  }
  // trades known both ways from before: compared once the full ones are known too
  Promise.all([loaded, RBX.tradesReady]).then(() => {
    for (const id of [...known.keys()]) compare(id);
  });

  let saveTimer = 0;
  let saving = Promise.resolve();
  const gone = new Set(); // (ids dropped since the last write: compared, the full one kept instead)
  function keep(id) {
    dirty.set(id, Date.now());
    if (!saveTimer) saveTimer = setTimeout(save, SAVE_EVERY);
  }
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, SAVE_END);
  }
  function save() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    const fresh = [...dirty];
    dirty.clear();
    const out = [...gone];
    gone.clear();
    const g = gapsDirty ? gaps : null;
    gapsDirty = false;
    if (!fresh.length && !out.length && !g) return saving;
    saving = saving.then(async () => {
      try {
        const store = chrome.storage.local;
        const o = await store.get(K_INDEX);
        const ix = index(o[K_INDEX]); // (as written last, by any tab)
        const put = {};
        for (const [id, t] of fresh) {
          if (!known.has(id) || ix[id] >= t) continue;
          ix[id] = t;
          put[K_ONE + id] = { t, trade: slim(known.get(id)) };
        }
        const remove = [];
        for (const id of out) {
          delete ix[id];
          delete put[K_ONE + id];
          remove.push(K_ONE + id);
        }
        const drop = (most) => {
          const ids = Object.keys(ix);
          if (ids.length <= most) return;
          ids.sort((x, y) => ix[y] - ix[x]);
          for (const old of ids.slice(most)) {
            delete ix[old];
            delete put[K_ONE + old];
            remove.push(K_ONE + old);
          }
        };
        drop(KEEP);
        put[K_INDEX] = ix;
        if (g) put[K_GAPS] = g;
        try {
          await store.set(put);
        } catch (e) {
          drop(Math.floor(Object.keys(ix).length / 2)); // (no room left: the oldest half out first)
          await store.remove(remove);
          await store.set(put);
        }
        if (remove.length) await store.remove(remove);
      } catch (e) {} // (the extension was reloaded under the page)
    });
    return saving;
  }
  addEventListener('pagehide', () => {
    if (dirty.size || gone.size || gapsDirty) save();
  });

  // --- the two ways compared ---
  let gapsDirty = false;
  const compareSoon = (id) => setTimeout(() => compare(id), 0); // (src/roblox/trades/trade-reader.js's own listener first)
  function compare(id) {
    const rec = known.get(id);
    if (!rec) return;
    const full = typeof RBX.tradeCached === 'function' ? RBX.tradeCached(id) : undefined;
    if (full === undefined) return; // (not known the full way yet)
    known.delete(id);
    views.delete(id);
    gone.add(id);
    saveSoon();
    const quick = view(rec);
    if (!isInfo(full) || !isInfo(quick)) return; // (neither side the signed-in player's, one way or the other)
    gaps.seen++;
    for (const side of ['give', 'get']) {
      const had = quick[side].items.map((it) => it.id);
      for (const it of full[side].items) {
        const at = had.indexOf(it.id);
        if (it.kind === 'a' && at >= 0) {
          had.splice(at, 1);
          continue;
        }
        if (it.kind === 'b') gaps.b++;
        else gaps.a++;
        gaps.last = gaps.last.concat({ id: it.id, kind: it.kind, name: String(it.name || '').slice(0, 120) }).slice(-LAST);
      }
      gaps.extra += had.length;
    }
    gapsDirty = true;
  }

  // --- reading ---
  let pausedUntil = 0;
  let refusedAt = 0;
  let other = 0; // (answers in a row for another player, or "not signed in")
  const asking = new Map(); // id: promise
  const quickOn = () => other < OTHER_TRIES && gaps.a === 0 && Date.now() >= pausedUntil;
  function cached(id) {
    const full = typeof RBX.tradeCached === 'function' ? RBX.tradeCached(id) : undefined;
    if (full !== undefined) {
      if (known.has(id)) compare(id); // (read the full way in this page, not written yet)
      return full;
    }
    const rec = known.get(id);
    const info = rec ? view(rec) : null;
    return info || undefined; // (a quick copy neither side of which is the signed-in player's: read the full way)
  }
  const fully = (id) => RBX.trade(id, { list: true });
  async function read(id) {
    await Promise.all([loaded, RBX.tradesReady]);
    const now = cached(id);
    if (now !== undefined) return now;
    if (!quickOn() || !me() || known.has(id)) return fully(id); // (known: as another player's, so the full way)
    let a;
    try {
      a = await chrome.runtime.sendMessage({ type: 'tradeQuick', id });
    } catch (e) {
      a = null; // (the extension was reloaded under the page)
    }
    if (!isObj(a)) return fully(id);
    if (a.ok) {
      const rec = isObj(a.trade) ? a.trade : null;
      if (!rec || !okRec(id, rec)) return fully(id);
      const self = me();
      if (!rec.offers.some((o) => o.user && o.user.id === self)) {
        other++; // (the background signed in as someone else: the full way, read from this page)
        return fully(id);
      }
      other = 0;
      if (!known.has(id)) {
        known.set(id, whole(rec));
        keep(id);
      }
      const full = RBX.tradeCached(id);
      return full !== undefined ? full : view(known.get(id));
    }
    if (a.why === 'busy') {
      refusedAt = Date.now();
      pausedUntil = Math.max(pausedUntil, Date.now() + (Number.isFinite(a.wait) && a.wait > 0 ? Math.min(a.wait, 10 * 60e3) : 30e3));
      if (typeof RBX.schedule === 'function') RBX.schedule(); // (the search stops: "Roblox is busy")
      return undefined; // (not read, nothing failed: asked again once the wait is over, or the full way)
    }
    if (a.why === 'out') other++;
    return fully(id); // ('gone': Roblox won't give it this way, a dynamic head's trade say; 'out', 'down')
  }

  RBX.quick = (id) => {
    const key = digits(id);
    if (!key) return Promise.resolve(null);
    if (asking.has(key)) return asking.get(key);
    const p = read(key)
      .catch(() => null)
      .finally(() => {
        asking.delete(key);
        if (!asking.size) saveSoon();
      });
    asking.set(key, p);
    return p;
  };
  RBX.quickCached = (id) => {
    const key = digits(id);
    return key ? cached(key) : undefined;
  };
  RBX.quickOn = () => quickOn();
  RBX.quickTrusted = () => gaps.a === 0;
  RBX.quickRefused = () => refusedAt;
  RBX.quickPaused = () => Math.max(0, pausedUntil - Date.now());
})();
});
