// The background's reads for Roblox's pages.
//
// - `roliValues`: Rolimon's item list (api.rolimons.com, no login), kept as three copies: values, names with acronyms,
//   and the items marked projected. A dynamic head is kept by its bundle, as "b<bundle id>".
// - `roliPlayer`: what a player's items are worth. Roblox's own list of what they can trade is read page by page, with
//   your login (the browser adds it; read only), and added up here at Rolimon's values, or at RoUtility's USD.
//
// askedWait() reads how long a site asked to be left alone (Retry-After); the other background files use it too.

// In detail:
//
// Rolimon's values for Roblox's own trade pages (src/roblox/trades/trade-values.js). Loaded by the background
// (src/background/service-worker.js, importScripts), with a listener of its own: it answers only { type: 'roliValues' }
// (the values, and the items' names and acronyms with them) and { type: 'roliPlayer' } (a trade partner's value, below).
//
// Where they come from: Rolimon's item list (api.rolimons.com/items/v3/itemdetails: every item's RAP, value and default
// value). Two ways to it:
// 2. straight from Rolimon's (manifest host_permissions), only when the data server can't answer (down, busy), at most
// once every ROLI_FRESH for every tab, and after a failed read none for ROLI_WAIT, twice as long after each one more in
// a row (ROLI_WAIT_MOST at most), or as long as the refusal asked (its Retry-After) when that's longer. The public copy
// (RB.PUBLIC, src/shared/edition.js): Rolimon's directly, always (2. alone). While neither can be read the copy kept
// stays.

const ROLI_KEY = 'rolival:v1';
const NAME_KEY = 'roliname:v1';
const PROJ_KEY = 'roliproj:v1';
const ROLI_URL = 'https://api.rolimons.com/items/v3/itemdetails';
const ROLI_FRESH = 5 * 60e3;
const ROLI_WAIT = 60e3;
const ROLI_WAIT_MOST = 30 * 60e3;
let roliReading = null;
let roliFailedAt = 0;
let roliFails = 0; // (failed reads in a row)
let roliWait = ROLI_WAIT; // (the wait after the last of them)

// The waits after a failure (Rolimon's list's, the faces', the players'), kept in chrome.storage.session too
// ("roliwait:v1"): Chrome stops the background after half a minute with nothing to do, and one woken again goes on with
// them instead of asking at once. Read once as the background wakes, written after each change
const WAITS_KEY = 'roliwait:v1';
let waitsLoad = null;
function waitsReady() {
  if (!waitsLoad) {
    waitsLoad = chrome.storage.session
      .get(WAITS_KEY)
      .then((o) => {
        const w = o[WAITS_KEY] || {};
        const now = Date.now();
        const num = (v, most) => (Number.isFinite(v) && v > 0 ? Math.min(v, most) : 0);
        const past = (t) => (t <= now ? num(t, now) : 0); // (the clock set back since: none)
        if (past(w.roliFailedAt) > roliFailedAt) {
          [roliFailedAt, roliFails, roliWait] = [w.roliFailedAt, num(w.roliFails, 100), Math.max(ROLI_WAIT, num(w.roliWait, AFTER_MOST))];
        }
        if (past(w.facesFailedAt) > facesFailedAt) [facesFailedAt, facesWait] = [w.facesFailedAt, Math.max(FACES_WAIT, num(w.facesWait, AFTER_MOST))];
        playerPausedUntil = Math.max(playerPausedUntil, num(w.playerUntil, now + PLAYER_KEY_WAIT));
        playerFails = Math.max(playerFails, num(w.playerFails, 100));
      })
      .catch(() => {});
  }
  return waitsLoad;
}
function saveWaits() {
  const state = { roliFailedAt, roliFails, roliWait, facesFailedAt, facesWait, playerUntil: playerPausedUntil, playerFails };
  chrome.storage.session.set({ [WAITS_KEY]: state }).catch(() => {});
}
// how long a refusal (429 "too many", 503 "busy") asks to be left alone, in ms; 0 for any other answer
function askedWait(res) {
  return res.status === 429 || res.status === 503 ? Math.min(retryAfter(res), AFTER_MOST) : 0; // (both: src/background/service-worker.js)
}

async function roliFetch(key) {
  let url = ROLI_URL;
  let headers = {};
  let res;
  try {
    res = await fetch(url, { headers, cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(30000) });
  } catch (e) {
    return { wait: 0 };
  }
  // (the relay's own answer says the body is Rolimon's, X-Relay "upstream")
  if (res.status !== 200 || (key && res.headers.get('X-Relay') !== 'upstream')) return { wait: askedWait(res) };
  try {
    const body = await res.json();
    if (body && body.success && body.assets && typeof body.assets === 'object') return { body };
  } catch (e) {
    // (not their JSON: a challenge page, say)
  }
  return { wait: 0 };
}

async function roliRead() {
  const got = await chrome.storage.local.get([ROLI_KEY, NAME_KEY, PROJ_KEY]);
  const have = got[ROLI_KEY];
  // (the names and the projected too: a copy of the values kept from before them is read again at once)
  if (have && got[NAME_KEY] && got[PROJ_KEY] && Date.now() - have.t < ROLI_FRESH) return { ok: true };
  await waitsReady();
  if (Date.now() - roliFailedAt < roliWait) return { ok: false, why: 'down' };
  let pi = { wait: 0 };
  const own = pi.body ? pi : await roliFetch(null);
  const body = own.body;
  const map = {};
  const names = {};
  const proj = {};
  let count = 0;
  // (a name or an acronym as text: trimmed, no control characters, at most 100 and 40 characters)
  const text = (v, most) => {
    const s = typeof v === 'string' ? v.trim() : '';
    return s && s.length <= most && !/[\u0000-\u001f\u007f]/.test(s) ? s : '';
  };
  for (const [list, pre] of body ? [[body.assets, ''], [body.bundles || {}, 'b']] : []) {
    for (const [id, item] of Object.entries(list)) {
      if (!/^\d{1,20}$/.test(id) || !Array.isArray(item)) continue;
      const v = [item[3], item[4], item[2]].find((n) => Number.isFinite(n) && n > 0 && n < 1e12);
      if (v) {
        map[pre + id] = Math.round(v);
        count++;
      }
      const name = text(item[0], 100);
      if (name) names[pre + id] = [name, text(item[1], 40)];
      if (item[7] === 1) proj[pre + id] = 1;
    }
  }
  if (count < 100) {
    // (not their list as it should be)
    roliFailedAt = Date.now();
    roliWait = Math.max(Math.min(ROLI_WAIT * 2 ** roliFails, ROLI_WAIT_MOST), pi.wait || 0, own.wait || 0);
    roliFails++;
    saveWaits();
    return { ok: false, why: 'down' };
  }
  if (roliFails || roliFailedAt) {
    [roliFailedAt, roliFails, roliWait] = [0, 0, ROLI_WAIT];
    saveWaits();
  }
  const t = Date.now();
  await chrome.storage.local.set({ [ROLI_KEY]: { t, map }, [NAME_KEY]: { t, map: names }, [PROJ_KEY]: { t, map: proj } });
  return { ok: true };
}

const PLAYER_KEY = 'roliplayer:v2';
// Copies kept by older versions, let go once, when the extension is updated (were removed at every start of the
// background): "roliplayer:v1", and "rbtrade:v1", the trades list's trades as one object up to 1.16.8
// (src/roblox/trades/trade-reader.js keeps them one key a trade since)
RB.hear(chrome.runtime.onInstalled, (d) => {
  if (d && d.reason === 'update') chrome.storage.local.remove(['roliplayer:v1', 'rbtrade:v1']).catch(() => {});
});
const PLAYER_FRESH = 30 * 60e3;
const PLAYER_USD_AGAIN = 5 * 60e3;
const PLAYER_GAP = 1500;
const PLAYER_WAIT = 60e3;
const PLAYER_KEY_WAIT = 6 * 3600e3;
const PLAYER_BLOCK_KEY = 'roliplayer:blocked';
const PLAYER_QUEUE = 40;
const PLAYER_KEEP = 400;
const PLAYER_NOTES = ['unknown', 'private', 'terminated', 'novalue']; // (a value null's notes)
const playerAsking = new Map(); // id: { usd: asked for too, answer: the promise of its answer }, until it's answered
const playerQueue = new Map(); // id: { kept, answer, usd }, the oldest first
let playerRunning = false;
let playerLastAt = 0; // when the last request finished
let playerPausedUntil = 0;
let playerFails = 0; // (failed reads in a row)

function playerNum(n) {
  return Number.isFinite(n) && n >= 0 && n < 1e15 ? Math.round(n) : null;
}

// what's answered when it isn't asked or didn't answer: the copy kept, however old, or why
function playerHeld(kept, why, note) {
  if (kept) return playerKept(kept, { stale: true });
  return note ? { ok: false, why, note } : { ok: false, why };
}

// an answer from a copy kept ({ t, value, rap, note? })
function playerKept(kept, more) {
  const out = { ok: true, value: playerNum(kept.value), rap: playerNum(kept.rap), t: kept.t, ...more };
  if (Number.isFinite(kept.usd) && kept.usd >= 0) out.usd = kept.usd;
  if (out.value === null) out.note = PLAYER_NOTES.includes(kept.note) ? kept.note : 'unknown'; // (a copy from before notes: most were their "no")
  return out;
}

// Rolimon's item values ("rolival:v1"'s map), read again first when they're old; null when there are none
async function playerItemValues() {
  if (!roliReading) roliReading = roliRead().catch(() => ({ ok: false, why: 'down' })).finally(() => (roliReading = null));
  await roliReading;
  const have = (await chrome.storage.local.get(ROLI_KEY))[ROLI_KEY];
  return have && have.map && typeof have.map === 'object' ? have.map : null;
}

// RoUtility's USD by item, for a player's total; null when there's none. Read again first when it's over USD_OLD old
// (the one catalog every page shares, at its own pace), waited for USD_LATE at most so Rolimon's pill doesn't wait for a
// slow RoUtility: the copy kept then, up to a day old
const USD_OLD = 30 * 60e3;
const USD_LATE = 5000;
const USD_MOST = 24 * 3600e3; // (src/rolimons/values/usd.js's MAX_AGE)
async function playerUsd() {
  const kept = async () => (await chrome.storage.local.get(USD_KEY))[USD_KEY];
  let have = await kept();
  if (!have || !(Date.now() - have.t < USD_OLD)) {
    if (!usdReading) usdReading = readUsd().catch(() => ({ ok: false, why: 'down' })).finally(() => (usdReading = null));
    await Promise.race([usdReading, new Promise((go) => setTimeout(go, USD_LATE))]);
    have = await kept();
  }
  return have && have.map && typeof have.map === 'object' && Date.now() - have.t < USD_MOST ? have.map : null;
}
// a sum of USD to the cent; null without RoUtility's catalog; undefined when it wasn't asked for
const playerCents = (wanted, usd, sum) => (!wanted ? undefined : usd ? Math.round(sum * 100) / 100 : null);

// The faces that became dynamic-head bundles. The data server gives Rolimon's playerassets as it comes, where a head is
// still under its old face's asset id (Super Super Happy Face: 494291269), but Rolimon's item list values it only under
// its bundle ("b158380697314856"), with no asset of that old id. With RoUtility's own for one the data server's hasn't
// (no copy yet: the data server just restarted, say); Rolimon's where they differ. The public copy: RoUtility's match
// alone (it lists the same 158).
const FACES_KEY = 'rolifaces:v1';
const FACES_FRESH = 3600e3;
const FACES_WAIT = 5 * 60e3;
let facesReading = null;
let facesFailedAt = 0;
let facesWait = FACES_WAIT;


// { "<old face id>": "<bundle id>" }: Rolimon's match over RoUtility's; {} when neither is kept
async function playerFaces() {
  // (the public copy: the faces come only with RoUtility's catalog, src/background/service-worker.js readUsd: read here when no page has read
  // it yet, a profile opened first, say, so a dynamic head is still counted; the same read as the pages', at its pace)
  if (PUBLIC && !(await chrome.storage.local.get('rtface:v1'))['rtface:v1']) {
    if (!usdReading) usdReading = readUsd().catch(() => ({ ok: false, why: 'down' })).finally(() => (usdReading = null));
    await usdReading;
  }
  return facesKept();
}
// the same from the copies kept alone, nothing read (a click on a notification: src/background/value-alerts.js)
async function facesKept() {
  const got = await chrome.storage.local.get([FACES_KEY, 'rtface:v1']);
  const out = {};
  const rt = got['rtface:v1'] && got['rtface:v1'].map; // ({ bundleId: assetId })
  if (rt && typeof rt === 'object') {
    for (const [bundle, old] of Object.entries(rt)) if (/^\d{1,20}$/.test(bundle) && /^\d{1,20}$/.test(String(old))) out[String(old)] = bundle;
  }
  const roli = got[FACES_KEY] && got[FACES_KEY].map;
  if (roli && typeof roli === 'object') Object.assign(out, roli);
  return out;
}


// What a player owns, from Roblox: the list its own send page reads of what a player can trade, copies on hold too (the one
// src/roblox/trades/not-owned.js reads on the trades page and src/background/value-alerts.js for your own items), read only, as the browser's
// signed-in player (the browser's own sign-in, sent by the browser to Roblox's own address):
//   GET trades.roblox.com/v2/users/<id>/tradableItems?sortBy=CreationTime&sortOrder=Desc&limit=50[&cursor]
//   { items: [{ itemTarget: { itemType: 'Asset' | 'Bundle', targetId }, instances: [copy, ...] }], nextPageCursor }
// 50 different items a page, so one ask for most players; a dynamic head comes as its bundle, as Rolimon's lists it. (Not
// inventory.roblox.com's collectibles list: it has no bundles, so no dynamic head.) Every page PLAYER_GAP after the one
// before (40 a minute at most), none while Roblox's own count (x-ratelimit-remaining) has none left, and none while the
// trades page holds back from the same address after a 429 ("rbwait:owned", src/roblox/trades/not-owned.js), which a 429 here is
// told to as well. An empty list is no value, not a 0: Roblox doesn't say whether they own nothing or it can't be seen.
const TRADABLE_URL = 'https://trades.roblox.com/v2/users/';
const TRADABLE_PAGES = 60; // (3,000 different items: more than Rolimon's lists)
const TRADABLE_WAIT_KEY = 'rbwait:owned';
const TRADABLE_WAIT_MOST = 10 * 60e3; // (as long as the trades page's own can be)
let tradableClearAt = 0; // (Roblox's count was used up: none until it's back)

async function tradableWait() {
  const kept = (await chrome.storage.local.get(TRADABLE_WAIT_KEY))[TRADABLE_WAIT_KEY] || {};
  const now = Date.now();
  const ahead = (t) => (Number.isFinite(t) && t > now && t <= now + 2 * TRADABLE_WAIT_MOST ? t : 0);
  return { until: ahead(kept.until), rows: ahead(kept.rows), pauses: Number.isInteger(kept.pauses) && kept.pauses > 0 ? kept.pauses : 1 };
}
// a page of it: { items, next }, or { note } (no list to be had: kept), or { why[, note, wait] }
async function tradablePage(id, cursor) {
  for (let gap; (gap = Math.max(playerLastAt + PLAYER_GAP, tradableClearAt) - Date.now()) > 0; ) await new Promise((go) => setTimeout(go, gap));
  let res;
  try {
    res = await fetch(TRADABLE_URL + id + '/tradableItems?sortBy=CreationTime&sortOrder=Desc&limit=50' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''), { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(20000) });
  } catch (e) {
    return { why: 'down', note: e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'timeout' : 'offline' };
  } finally {
    playerLastAt = Date.now();
  }
  const count = (name) => (res.headers.get(name) || '').split(',').map((x) => parseInt(x, 10)).filter((x) => x >= 0);
  const left = count('x-ratelimit-remaining');
  const reset = left.length && Math.min(...left) === 0 ? Math.min(Math.max(0, ...count('x-ratelimit-reset')), 60) * 1000 : 0;
  if (reset) tradableClearAt = playerLastAt + reset + 250;
  if (res.status === 429) {
    const wait = Math.max(askedWait(res), reset);
    const until = Math.min(playerLastAt + Math.max(PLAYER_WAIT, wait), playerLastAt + TRADABLE_WAIT_MOST);
    const kept = await tradableWait();
    const told = { by: 'background', at: playerLastAt, until: Math.max(until, kept.until), rows: Math.max(until, kept.rows), pauses: kept.pauses };
    await chrome.storage.local.set({ [TRADABLE_WAIT_KEY]: told }).catch(() => {});
    return { why: 'busy', wait };
  }
  if (res.status === 401) return { why: 'out' }; // (nobody signed in to Roblox)
  const body = await res.json().catch(() => null);
  const isObj = body && typeof body === 'object';
  if ([400, 403, 404].includes(res.status) && isObj && Array.isArray(body.errors) && !res.headers.get('rblx-challenge-id')) {
    return { note: res.status === 403 ? 'private' : 'unknown' };
  }
  if (res.status !== 200) return { why: 'down', note: 'status ' + res.status };
  if (!isObj || !Array.isArray(body.items)) return { why: 'down', note: 'not json' };
  return { items: body.items, next: typeof body.nextPageCursor === 'string' ? body.nextPageCursor : '' };
}
// a player's value from it, { value, rap: null[, note] }, or { why[, note, wait, held] } (held: not asked, the trades page
// is holding back)
async function playerRoblox(id, wantUsd) {
  const none = (note) => ({ value: null, rap: null, note });
  const held = (await tradableWait()).until;
  if (held) return { why: 'busy', wait: held - Date.now(), held: true };
  const values = await playerItemValues();
  if (!values) return { why: 'down', note: 'no item values' };
  const keyOf = (t) => (t && /^[1-9]\d{0,19}$/.test(String(t.targetId)) ? (t.itemType === 'Bundle' ? 'b' : '') + t.targetId : null);
  const owned = new Map(); // "<asset id>" or "b<bundle id>" (as "rolival:v1" has them): how many copies
  const seen = new Set(); // (the copies counted: one that moved to the next page meanwhile isn't counted twice)
  let cursor = '';
  for (let page = 0; ; page++) {
    const got = await tradablePage(id, cursor);
    if (got.why) return got;
    if (got.note) return none(got.note);
    for (const item of got.items) {
      const copies = item && Array.isArray(item.instances) ? item.instances : [];
      if (!copies.length) return none('novalue'); // (an item without its copies: no sum, rather than a wrong one)
      for (const copy of copies) {
        const key = copy && (keyOf(copy.itemTarget) || keyOf(item.itemTarget));
        if (!key) return none('novalue');
        const ci = typeof copy.collectibleItemInstanceId === 'string' ? copy.collectibleItemInstanceId.toLowerCase() : '';
        if (ci && seen.has(ci)) continue;
        if (ci) seen.add(ci);
        owned.set(key, (owned.get(key) || 0) + 1);
      }
    }
    if (!got.next) break;
    if (got.next === cursor || page + 1 >= TRADABLE_PAGES) return none('novalue');
    cursor = got.next;
  }
  if (!owned.size) return none('novalue');
  // (a head Rolimon's has under its other id, its old face's or its bundle's: the faces only when something isn't found)
  const faces = [...owned.keys()].some((k) => !values[k]) ? await playerFaces() : {};
  const olds = Object.fromEntries(Object.entries(faces).map(([old, bundle]) => [bundle, old]));
  const sum = (map) => {
    let all = 0;
    for (const [k, n] of owned) {
      const each = map[k] || (k[0] === 'b' ? map[olds[k.slice(1)]] : map['b' + faces[k]]);
      if (Number.isFinite(each) && each > 0) all += each * n;
    }
    return all;
  };
  const usd = wantUsd ? await playerUsd() : null;
  return { value: sum(values), rap: null, usd: playerCents(wantUsd, usd, usd && sum(usd)) };
}
function playerRead(id, wantUsd) {
  return playerRoblox(id, wantUsd);
}

// the copy kept, its PLAYER_KEEP newest
async function playerKeep(id, t, got) {
  const all = (await chrome.storage.local.get(PLAYER_KEY))[PLAYER_KEY];
  const keep = all && typeof all === 'object' ? all : {};
  keep[id] = { t, value: got.value, rap: got.rap };
  if (got.usd !== undefined) keep[id].usd = got.usd;
  if (got.note) keep[id].note = got.note;
  const ids = Object.keys(keep);
  if (ids.length > PLAYER_KEEP) {
    const when = (k) => (keep[k] && Number.isFinite(keep[k].t) ? keep[k].t : 0);
    ids.sort((a, b) => when(b) - when(a));
    for (const old of ids.slice(PLAYER_KEEP)) delete keep[old];
  }
  await chrome.storage.local.set({ [PLAYER_KEY]: keep });
}

// reads the waiting ids, one at a time (one run at a time)
async function playerRun() {
  if (playerRunning) return;
  playerRunning = true;
  try {
    while (playerQueue.size && Date.now() >= playerPausedUntil) {
      const gap = playerLastAt + PLAYER_GAP - Date.now();
      if (gap > 0) {
        await new Promise((go) => setTimeout(go, gap));
        continue;
      }
      const [id, job] = playerQueue.entries().next().value;
      playerQueue.delete(id);
      const got = await playerRead(id, job.usd).catch(() => ({ why: 'down' })); // (whatever went wrong: answered, never left waiting)
      playerLastAt = Date.now();
      if (got.why === 'out') {
        job.answer(playerHeld(job.kept, 'out')); // (no pause: signed in, the next ask is answered)
        continue;
      }
      if (got.why) {
        playerPausedUntil = playerLastAt + (got.keyed ? PLAYER_KEY_WAIT : got.held ? got.wait : PUBLIC ? restAfter(++playerFails, got.wait) : Math.max(PLAYER_WAIT, got.wait || 0));
        saveWaits();
        if (got.keyed) {
          try {
            await chrome.storage.local.set({ [PLAYER_BLOCK_KEY]: { until: playerPausedUntil } });
          } catch (e) {
            // (paused here all the same)
          }
        }
        job.answer(playerHeld(job.kept, got.why, got.note));
        for (const other of playerQueue.values()) other.answer(playerHeld(other.kept, 'busy'));
        playerQueue.clear();
        continue;
      }
      if (playerFails) {
        playerFails = 0;
        saveWaits();
      }
      const t = Date.now();
      try {
        await playerKeep(id, t, got);
      } catch (e) {
        // (answered all the same, only not kept)
      }
      job.answer(playerKept({ t, value: got.value, rap: got.rap, usd: got.usd, note: got.note }, {}));
    }
  } finally {
    playerRunning = false;
  }
}

async function playerAnswer(id, usd) {
  const got = await chrome.storage.local.get([PLAYER_KEY, PLAYER_BLOCK_KEY]);
  await waitsReady();
  const all = got[PLAYER_KEY];
  const block = got[PLAYER_BLOCK_KEY];
  if (block && Number.isFinite(block.until) && block.until > playerPausedUntil) {
    playerPausedUntil = Math.min(block.until, Date.now() + PLAYER_KEY_WAIT); // (a kept time never longer than one wait)
  }
  const kept = all && all[id] && Number.isFinite(all[id].t) ? all[id] : null;
  // (a copy without the USD asked for: read again when it was kept by a version before 1.33.3 or with the USD off, or
  // PLAYER_USD_AGAIN after RoUtility's catalog wasn't there; not one whose items can't be read, which has no USD to come)
  const lacks = usd && kept && kept.value !== null && (kept.usd === undefined || (kept.usd === null && Date.now() - kept.t > PLAYER_USD_AGAIN));
  if (kept && !lacks && Date.now() - kept.t < PLAYER_FRESH) return playerKept(kept, {});
  if (Date.now() < playerPausedUntil) return playerHeld(kept, 'busy');
  return new Promise((answer) => {
    playerQueue.set(id, { kept, answer, usd });
    while (playerQueue.size > PLAYER_QUEUE) {
      const [old, job] = playerQueue.entries().next().value;
      playerQueue.delete(old);
      job.answer(playerHeld(job.kept, 'busy'));
    }
    playerRun();
  });
}

function roliPlayer(id, usd) {
  if (typeof id !== 'string' || !/^[1-9]\d{0,19}$/.test(id)) return Promise.resolve({ ok: false, why: 'bad' });
  const going = playerAsking.get(id);
  if (going) return usd && !going.usd ? going.answer.then(() => roliPlayer(id, true)) : going.answer; // (one read at a time for a player)
  const answer = playerAnswer(id, usd)
    .catch(() => ({ ok: false, why: 'down' }))
    .finally(() => playerAsking.delete(id));
  playerAsking.set(id, { usd, answer });
  return answer;
}

RB.hear(chrome.runtime.onMessage, (msg, sender, reply) => {
  if (!mayAsk(msg, sender)) return; // (src/background/service-worker.js MAY_ASK: Roblox's pages only)
  if (msg.type === 'roliValues') {
    if (!roliReading) roliReading = roliRead().catch(() => ({ ok: false, why: 'down' })).finally(() => (roliReading = null));
    roliReading.then(reply);
    return true; // (answers later)
  }
  if (msg.type === 'roliPlayer') {
    roliPlayer(msg.id, msg.usd === true).then(reply);
    return true;
  }
});
