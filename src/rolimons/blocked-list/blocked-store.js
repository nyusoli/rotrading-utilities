// Keeps the blocked lists in the browser's sync storage: one entry a blocked player, "b:<your id>:<their id>", so two
// computers blocking at once both keep their block. Sync storage holds 512 entries, so about 500 players in all.
// Players are kept by id, since names change. RB.store: block, unblock, blockMany, has, list, onChange.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.store = (function () {
  const MAX = 500;
  const AVATAR_DAYS = 7; // how long a picture's address is reused before asking again
  const sync = () => chrome.storage.sync;
  const local = () => chrome.storage.local;
  const keyOf = (account, userId) => `b:${account}:${userId}`;
  const prefixOf = (account) => `b:${account}:`;

  let account = null; // the logged-in account's id (a number), or null
  let blocked = new Map(); // that account's list: user id -> { name, at, base? }
  const listeners = new Set();

  // a sync item as the list keeps it (base: the numbers as they were blocked, checked: three whole numbers)
  function entryOf(id, v) {
    const e = { name: String(v.n || id), at: Number(v.t) || 0 };
    const s = v.s;
    if (Array.isArray(s) && s.length === 3 && s.every((x) => Number.isSafeInteger(x) && x >= -1)) e.base = s.slice();
    return e;
  }
  // and back
  function itemOf(e) {
    const v = { n: e.name, t: e.at };
    if (e.base) v.s = e.base;
    return v;
  }

  function changed() {
    for (const fn of listeners) {
      try {
        fn();
      } catch (e) {
        console.error('[RoTrading Utilities]', e);
      }
    }
  }

  // Load the list of this account (null: logged out, an empty list).
  async function use(accountId) {
    account = accountId;
    blocked = new Map(); // (nothing of the last account's list stays while this one loads)
    changed();
    const fresh = new Map();
    if (accountId) {
      const all = await sync().get(null);
      const prefix = prefixOf(accountId);
      for (const [key, v] of Object.entries(all)) {
        if (!key.startsWith(prefix) || !v) continue;
        const id = Number(key.slice(prefix.length));
        if (Number.isSafeInteger(id) && id > 0) fresh.set(id, entryOf(id, v));
      }
    }
    if (account !== accountId) return; // (the account changed again while this one loaded)
    blocked = fresh;
    changed();
  }

  // Changes from other tabs and other computers.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !account) return;
    const prefix = prefixOf(account);
    let any = false;
    for (const [key, ch] of Object.entries(changes)) {
      if (!key.startsWith(prefix)) continue;
      const id = Number(key.slice(prefix.length));
      if (!Number.isSafeInteger(id)) continue;
      if (ch.newValue) blocked.set(id, entryOf(id, ch.newValue));
      else blocked.delete(id);
      any = true;
    }
    if (any) changed();
  });

  // base: their numbers now (src/rolimons/blocked-list/blocked-stats.js), or null; Undo gives back the ones they had
  async function block(userId, name, at, base) {
    const acct = account; // (the account that blocks: another may log in while Chrome sync is read)
    if (!acct) throw new Error('Not logged in');
    if (userId === acct) throw new Error("You can't block yourself."); // (your own ads have no Block button anyway)
    if (blocked.has(userId)) return;
    const all = await sync().get(null);
    if (account !== acct) throw new Error('Another account logged in meanwhile. Nothing was blocked.');
    const used = Object.keys(all).filter((k) => k.startsWith('b:')).length;
    if (used >= MAX) throw new Error(`The blocked list is full (${MAX} players). Unblock someone first.`);
    const e = { name, at: at || Math.floor(Date.now() / 1000) };
    if (base) e.base = base;
    await sync().set({ [keyOf(acct, userId)]: itemOf(e) });
    if (account !== acct) return; // (saved on that account's list, which isn't the one shown now)
    blocked.set(userId, e);
    changed();
  }

  async function unblock(userId) {
    const acct = account;
    if (!acct) throw new Error('Not logged in');
    await sync().remove(keyOf(acct, userId));
    if (account !== acct) return; // (another account logged in meanwhile: its list isn't touched)
    blocked.delete(userId);
    changed();
  }

  // Many players at once (the Blocked list's Import, src/rolimons/blocked-list/blocked-csv.js): entries [{ id, name, at }], in the file's order,
  // each id once. Only adds: a player already on this account's list keeps their name and day; the account itself is
  // left out; past MAX (every account's blocks together) the rest are left out. One write to Chrome sync for them all
  // (sync allows about 120 writes a minute, and the list is drawn again once).
  // -> { account, added: [ids], already, over, self }, or { switched: true } if another account logged in meanwhile.
  async function blockMany(entries) {
    const acct = account;
    if (!acct) throw new Error('Not logged in');
    const all = await sync().get(null); // (what's saved now, this computer's and other computers')
    let room = MAX - Object.keys(all).filter((k) => k.startsWith('b:')).length;
    const save = {};
    const added = [];
    let already = 0;
    let over = 0;
    let self = 0;
    for (const e of entries) {
      if (e.id === acct) self++;
      else if (all[keyOf(acct, e.id)] || blocked.has(e.id)) already++;
      else if (room <= 0) over++;
      else {
        room--;
        save[keyOf(acct, e.id)] = { n: e.name || String(e.id), t: e.at || Math.floor(Date.now() / 1000) };
        added.push(e.id);
      }
    }
    if (account !== acct) return { switched: true };
    if (added.length) {
      await sync().set(save);
      if (account === acct) {
        for (const id of added) blocked.set(id, { name: save[keyOf(acct, id)].n, at: save[keyOf(acct, id)].t });
        changed();
      }
    }
    return { account: acct, added, already, over, self };
  }

  // Undoes an import: those players unblocked again, in one write (only while that account is still the one logged in).
  async function unblockMany(acct, ids) {
    if (!account || account !== acct) throw new Error('Another account is logged in now. Nothing was unblocked.');
    if (!ids.length) return;
    await sync().remove(ids.map((id) => keyOf(account, id)));
    for (const id of ids) blocked.delete(id);
    changed();
  }

  // A blocked player's ad shows another name: keep the new one (quietly; at most once per player per page load).
  const renamed = new Set();
  function rename(userId, name) {
    const e = blocked.get(userId);
    if (!account || !e || !name || e.name === name || renamed.has(userId)) return;
    renamed.add(userId);
    e.name = name;
    sync().set({ [keyOf(account, userId)]: itemOf(e) }).catch(() => {}); // (their numbers as they were blocked kept)
  }

  // --- pictures (this computer only) ---
  function rememberAvatar(userId, url) {
    if (typeof url === 'string' && url.startsWith('https://tr.rbxcdn.com/')) {
      local().set({ ['a:' + userId]: { u: url, t: Date.now() } }).catch(() => {});
    }
  }

  // user id -> picture address, for these ids: kept ones, then the rest asked of Rolimon's (99 at a time, as it does). An
  // ask is given up after AVATAR_TIMEOUT; after one that failed none for AVATAR_REST (the addresses kept meanwhile, old
  // ones too)
  const AVATAR_TIMEOUT = 20e3;
  const AVATAR_REST = 60e3;
  let avatarsUntil = 0; // (none asked before)
  async function avatars(ids) {
    const out = new Map();
    const keys = ids.map((id) => 'a:' + id);
    const kept = keys.length ? await local().get(keys) : {};
    const missing = [];
    for (const id of ids) {
      const k = kept['a:' + id];
      if (k && k.u && Date.now() - k.t < AVATAR_DAYS * 864e5) out.set(id, k.u);
      else missing.push(id);
    }
    const sorted = [...new Set(missing)].sort((a, b) => a - b);
    for (let i = 0; i < sorted.length; i += 99) {
      const batch = sorted.slice(i, i + 99);
      try {
        if (Date.now() < avatarsUntil) throw new Error('resting');
        const res = await fetch(`https://thumbnails.rolimons.com/avatarbust?userIds=${batch.join(',')}&size=150x150`, { signal: AbortSignal.timeout(AVATAR_TIMEOUT) });
        if (!res.ok) throw new Error('status ' + res.status);
        const data = await res.json();
        const thumbs = (data && data.success && data.thumbnails) || {};
        const save = {};
        for (const id of batch) {
          const t = thumbs[String(id)];
          if (t && t.state === 'Completed' && typeof t.url === 'string' && t.url.startsWith('https://tr.rbxcdn.com/')) {
            out.set(id, t.url);
            save['a:' + id] = { u: t.url, t: Date.now() };
          } else if (kept['a:' + id] && kept['a:' + id].u) {
            out.set(id, kept['a:' + id].u); // (an old address is better than none)
          }
        }
        if (Object.keys(save).length) local().set(save).catch(() => {});
      } catch (e) {
        if (Date.now() >= avatarsUntil) avatarsUntil = Date.now() + AVATAR_REST;
        for (const id of batch) if (kept['a:' + id] && kept['a:' + id].u) out.set(id, kept['a:' + id].u);
      }
    }
    return out;
  }

  return {
    MAX,
    use,
    block,
    unblock,
    blockMany,
    unblockMany,
    rename,
    rememberAvatar,
    avatars,
    account: () => account,
    has: (userId) => blocked.has(userId),
    get: (userId) => blocked.get(userId),
    ids: () => [...blocked.keys()],
    // newest first
    list: () => [...blocked.entries()].map(([id, e]) => ({ id, name: e.name, at: e.at, base: e.base })).sort((a, b) => b.at - a.at || a.name.localeCompare(b.name)),
    onChange: (fn) => listeners.add(fn),
  };
})();
});
