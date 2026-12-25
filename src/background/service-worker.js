// The background (Manifest V3's service worker). It does the reads a page can't do, and answers the pages' questions.
//
// - MAY_ASK says which site's pages may ask for what, and mayAsk() looks at who sent each message first. Every
//   listener in this folder does the same.
// - `marks`: ad counts and bot warnings, from tradedata.soliviolet.link. One shared file holds most ad posters; only
//   the ids that aren't in it are asked about, one a request.
// - `usd`: RoUtility's catalog, read once for every tab and kept for 5 minutes: USD, values, tags and acronyms.
// - `usdHistory`: RoUtility's daily USD record of one player or item, for the charts.
//
// None of these goes with a login (credentials: 'omit'). After a failure nothing is asked for a while, twice as long
// each time (restAfter), or as long as the site asks. The background is put to sleep by the browser at any time, so
// whatever must outlive that is in chrome.storage. The rest of the background is imported at the end of this file.

// In detail:
//
// The extension's background: the only part that talks to the data server. (Rolimon's values for Roblox's pages:
// src/background/roblox-values.js, its own listener.)
//
// The public copy (RB.PUBLIC, src/shared/edition.js) has no key and asks the data server only its public part,
// /v1/public/* (one shared copy for everyone, kept by Cloudflare), with nothing about the user but the address it's
// asked from: the marks (marksPublic below), and from src/background/value-alerts.js the change feeds. RoUtility's
// catalog and records it reads from RoUtility directly, at the same paces.

// (which copy this is, src/shared/edition.js; the settings, src/shared/settings.js: for the trade notifications and the alerts,
// imported at the end)
importScripts('../shared/edition.js');
// (the gate, src/agree/gate.js: nothing here hears an event, or starts by itself, before the person has agreed. Every listener
// goes through its RB.hear, every start through RB.whenAgreed. Not in a try: without it, nothing may run)
importScripts('../agree/gate.js');
if (RB.PUBLIC !== false) importScripts('../agree/opener.js'); // (the screen opened after an install, the icon's "!")
try {
  importScripts('../shared/settings.js');
} catch (e) {}
const PUBLIC = typeof RB === 'object' && RB.PUBLIC === true;

const PI = 'https://tradedata.soliviolet.link';
const MOST = 100; // ids in one ask (the data server's MARKS_MOST)
const WAIT = 15000; // ms before an ask is given up

// Who may ask the background for what (every listener here looks at this first: src/background/roblox-values.js, src/background/quick-trade-reads.js,
// src/background/trade-notifications.js and src/background/value-alerts.js too): the extension's own part on Rolimon's pages, the one on Roblox's, or its
// pop-up. The browser itself says where a message comes from (sender.url), so a page of one site can't ask for what only
// the other's needs: one of the user's trades from a Rolimon's tab, say. The whole site is looked at, not the page on it
// (Roblox puts a language in the address, /de/trades). The pop-up, the extension's own page, may ask for anything. No
// website can send a message at all: only the extension's parts.
const ROLI_SITES = ['https://www.rolimons.com']; // (rolimons.com without www only sends the browser there)
const ROBLOX_SITES = ['https://www.roblox.com'];
const OWN_SITE = 'chrome-extension://' + chrome.runtime.id;
const OWN_PAGES = []; // (the pop-up only)
const MAY_ASK = {
  marks: ROLI_SITES,
  usd: [...ROLI_SITES, ...ROBLOX_SITES],
  usdHistory: [...ROLI_SITES, ...ROBLOX_SITES], // (the charts and USD Then; a Roblox profile's RoUtility pill)
  roliValues: ROBLOX_SITES,
  roliPlayer: ROBLOX_SITES,
  tradeQuick: ROBLOX_SITES,
  tradeDid: ROBLOX_SITES,
  alertItems: OWN_PAGES,
};
function mayAsk(msg, sender) {
  if (!msg || typeof msg !== 'object' || !sender || sender.id !== chrome.runtime.id || typeof sender.url !== 'string') return false;
  const site = /^[a-z-]+:\/\/[^/?#]+/.exec(sender.url);
  return !!site && Object.hasOwn(MAY_ASK, msg.type) && (site[0] === OWN_SITE || MAY_ASK[msg.type].includes(site[0]));
}

// How long nothing is asked after a failed read (any failure: a refusal, the data server's public part switched off, no
// answer, an answer that isn't the data): REST, twice as long after each one more in a row, REST_MOST at most, or the
// refusal's Retry-After when that's longer (followed up to AFTER_MOST). Used below for RoUtility's catalog and the
// public copy's marks; Rolimon's item list has the same (src/background/roblox-values.js)
const REST = 60e3;
const REST_MOST = 30 * 60e3;
const AFTER_MOST = 6 * 3600e3;
const restAfter = (fails, asked) => Math.max(Math.min(REST * 2 ** Math.min(fails - 1, 20), REST_MOST), Math.min(asked || 0, AFTER_MOST));

// The public part of the data server (the public copy's only asks to it): { ok: true, data } or { ok: false, why: "busy"
// | "down", status?, wait? } (wait: ms the data server asked to be left alone, its Retry-After). No key, no login,
// nothing but the path.
async function askPublic(path) {
  let res;
  try {
    res = await fetch(PI + path, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(WAIT) });
  } catch (e) {
    return { ok: false, why: 'down' };
  }
  if (res.status === 429 || res.status === 503) return { ok: false, why: 'busy', status: res.status, wait: retryAfter(res) };
  if (!res.ok) return { ok: false, why: 'down', status: res.status, wait: retryAfter(res) };
  try {
    const data = await res.json();
    return data && data.ok ? { ok: true, data } : { ok: false, why: 'down', status: res.status };
  } catch (e) {
    return { ok: false, why: 'down', status: res.status }; // (not the data server's JSON: a Cloudflare page, say)
  }
}


const USD_KEY = 'usd:v2';
const VAL_KEY = 'rtval:v1';
const FACE_KEY = 'rtface:v1';
const TAG_KEY = 'rttag:v1';
const ACR_KEY = 'rtacr:v1';
// (a name or an acronym as text: trimmed, no control characters, at most `max` characters; '' when there's none)
const plain = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '');
const TAG_STATUS = { estimated: 'e', low_data: 'l', low_data_lower: 'd', low_data_higher: 'i', volatile: 'v', manipulated: 'm' };
function tagLetters(it) {
  let s = '';
  if (it.rare === true) s += it.ultra === true ? 'ru' : 'r';
  if (it.projected === true) s += 'p';
  if (it.hyped === true) s += 'y';
  if (typeof it.status === 'string' && Object.hasOwn(TAG_STATUS, it.status)) s += TAG_STATUS[it.status];
  return s;
}
// (the public copy reads it from RoUtility directly, at the same pace: at most every USD_FRESH for every tab)
const USD_URL = 'https://routility.io/api/public/items';
const USD_FRESH = 5 * 60e3;
let usdReading = null;
let usdFailedAt = 0; // (when the last read failed: none again for usdWait)
let usdFails = 0; // (failed reads in a row)
let usdWait = REST;

async function readUsd() {
  await limitsReady();
  const got = await chrome.storage.local.get([USD_KEY, VAL_KEY, FACE_KEY, TAG_KEY, ACR_KEY]);
  const have = got[USD_KEY];
  if (have && Date.now() - have.t < USD_FRESH && got[VAL_KEY] && got[FACE_KEY] && got[TAG_KEY] && got[ACR_KEY]) return { ok: true };
  if (Date.now() - usdFailedAt < usdWait) return { ok: false, why: 'down' };
  const failed = (why, status, wait) => {
    usdFailedAt = Date.now();
    usdWait = restAfter(++usdFails, wait);
    saveLimits();
    return { ok: false, why, status };
  };
  // (the public copy: RoUtility's own address)
  let url = USD_URL;
  let headers = {};
  let res;
  try {
    res = await fetch(url, { headers, cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(30000) });
  } catch (e) {
    return failed('down');
  }
  // (the relay's own answer says the body is RoUtility's, X-Relay "upstream"; RoUtility's own needs no such word)
  if (res.status !== 200 || (!PUBLIC && res.headers.get('X-Relay') !== 'upstream')) return failed('down', res.status, retryAfter(res));
  let body;
  try {
    body = await res.json();
  } catch (e) {
    return failed('down', res.status);
  }
  const list = body && Array.isArray(body.items) ? body.items : null;
  if (!list || list.length < 100) return failed('down', res.status); // (not their catalog as it should be)
  const map = {};
  const values = {};
  const faces = {};
  const tags = {};
  const acrs = {};
  for (const it of list) {
    const id = it && String(it.id);
    if (!/^\d{1,20}$/.test(id)) continue;
    const bundle = it.bundleId != null && String(it.bundleId);
    const both = bundle && /^\d{1,20}$/.test(bundle);
    if (both) faces[bundle] = id;
    const usd = it.usd;
    if (typeof usd === 'number' && usd > 0 && usd < 1e9) {
      map[id] = usd;
      if (both) map['b' + bundle] = usd;
    }
    const value = it.value;
    if (Number.isFinite(value) && value > 0 && value < 1e12) {
      values[id] = Math.round(value);
      if (both) values['b' + bundle] = Math.round(value);
    }
    const letters = tagLetters(it);
    if (letters) {
      tags[id] = letters;
      if (both) tags['b' + bundle] = letters;
    }
    const acr = plain(it.acr, 40);
    const name = plain(it.name, 100);
    if (acr && name) acrs[both ? 'b' + bundle : id] = [name, acr];
  }
  const t = Date.now();
  await chrome.storage.local.set({
    [USD_KEY]: { t, map },
    [VAL_KEY]: { t, map: values },
    [FACE_KEY]: { t, map: faces },
    [TAG_KEY]: { t, map: tags },
    [ACR_KEY]: { t, map: acrs },
  });
  if (usdFails) {
    [usdFailedAt, usdFails, usdWait] = [0, 0, REST];
    saveLimits();
  }
  return { ok: true };
}

RB.hear(chrome.runtime.onInstalled, () => chrome.storage.local.remove(['usd:v1', 'rbnote:v1']).catch(() => {}));

// a refusal's Retry-After in ms (seconds, or a date), or 0
function retryAfter(res) {
  const h = res.headers.get('Retry-After');
  if (!h) return 0;
  const s = Number(h);
  if (Number.isFinite(s)) return Math.max(0, s * 1000);
  const at = Date.parse(h);
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : 0;
}

// --- The limits that spare the data server and RoUtility (the counts of the last minute, the waits after a refusal, the
// reads that brought nothing), kept in chrome.storage.session too, so a worker woken again (Chrome stops it after half a
// minute with nothing to do) keeps them instead of starting over. Read once as the worker starts, written after each
// change (one write at a time, the newest state) ---
const LIMITS_KEY = 'rb:limits';
let limitsLoad = null;
function limitsReady() {
  if (!limitsLoad) {
    limitsLoad = chrome.storage.session
      .get([LIMITS_KEY, HIST_WAIT_KEY])
      .then((o) => {
        const l = o[LIMITS_KEY] || {};
        const now = Date.now();
        const minute = (a, mine) => (Array.isArray(a) ? a.filter((t) => Number.isFinite(t) && t <= now && now - t < 60e3) : []).concat(mine);
        const num = (v) => (Number.isFinite(v) ? v : 0);
        histDirectAt = minute(l.directAt, histDirectAt);
        histDirectWait = Math.max(histDirectWait, num(o[HIST_WAIT_KEY]));
        piWaitUntil = Math.max(piWaitUntil, num(l.piWait));
        if (num(l.usdFailedAt) > usdFailedAt && l.usdFailedAt <= now) { // (one ahead: a clock set back since, none)
          [usdFailedAt, usdFails, usdWait] = [l.usdFailedAt, num(l.usdFails), Math.min(Math.max(REST, num(l.usdWait)), AFTER_MOST)];
        }
        for (const [k, w] of Object.entries(marksRest)) {
          const kept = (l.marksRest && l.marksRest[k]) || {};
          if (num(kept.until) > now + AFTER_MOST) continue; // (further ahead than any wait here: a clock set back since)
          w.until = Math.max(w.until, num(kept.until));
          w.fails = Math.max(w.fails, num(kept.fails));
        }
        marksOneAt = minute(l.marksOneAt, marksOneAt);
        for (const [k, t] of Array.isArray(l.histFailed) ? l.histFailed : []) {
          if (typeof k === 'string' && Number.isFinite(t) && !histFailed.has(k)) histFailed.set(k, t);
        }
      })
      .catch(() => {});
  }
  return limitsLoad;
}
let limitsSaving = null;
let limitsAgain = false;
function saveLimits() {
  if (limitsSaving) return void (limitsAgain = true);
  const now = Date.now();
  const recent = (map, wait) => [...map].filter(([, t]) => now - t < wait);
  const state = {
    directAt: histDirectAt.filter((t) => now - t < 60e3),
    piWait: piWaitUntil,
    usdFailedAt,
    usdFails,
    usdWait,
    marksRest,
    marksOneAt: marksOneAt.filter((t) => now - t < 60e3),
    histFailed: recent(histFailed, HIST_WAIT),
  };
  limitsSaving = chrome.storage.session
    .set({ [LIMITS_KEY]: state })
    .catch(() => {})
    .finally(() => {
      limitsSaving = null;
      if (limitsAgain) {
        limitsAgain = false;
        saveLimits();
      }
    });
}

const HIST_URL = { p: 'https://routility.io/web/usd-history/', i: 'https://routility.io/api/public/item-usd-history/' };
const HIST_ID = { p: 'user_id', i: 'item_id' }; // (whose record it says it is)
const HIST_FRESH = 30 * 60e3;
const HIST_NEAR = 30 * 60; // s: a copy of the data server's this new is as good as RoUtility's own
const HIST_DIRECT_MOST = 10;
const HIST_BACKOFF = 5 * 60e3;
const HIST_WAIT = 60e3;
const HIST_KEEP = 50;
const HIST_WAIT_KEY = 'usdh:wait'; // (when RoUtility may be asked again after a refusal, kept past the worker's naps)
const PI_WAIT = 30e3;
const PI_BUSY = 60e3;
const PI_BADKEY = 10 * 60e3;
const PI_WAIT_MOST = 30 * 60e3;
const histReading = new Map(); // "p<user id>" or "i<asset id>" -> the read going on
const histFailed = new Map(); // the same -> when a read brought nothing
let histDirectAt = []; // when each direct read of the last minute started
let histDirectWait = 0;
let piWaitUntil = 0; // (the data server not asked for histories until then)

const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

// RoUtility's record of a player or an item (kind "p" or "i") as [[the day's 00:00 UTC in ms, usd, value in Robux or
// null, RAP or null], ...] oldest first, or null when it isn't that record
function histPoints(kind, id, body) {
  if (!body || String(body[HIST_ID[kind]]) !== id || !Array.isArray(body.datapoints)) return null;
  const days = new Map();
  const robux = (n) => (Number.isFinite(n) && n > 0 && n < 1e12 ? Math.round(n) : null); // (an amount in R$, or null)
  for (const p of body.datapoints) {
    const m = p && typeof p.date === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.date) : null;
    const usd = p && p.usd;
    if (!m || !(typeof usd === 'number' && usd > 0 && usd < 1e10)) continue;
    days.set(Date.UTC(+m[1], +m[2] - 1, +m[3]), [Math.round(usd * 100) / 100, robux(p.value), robux(p.rap)]);
  }
  return [...days].sort((a, b) => a[0] - b[0]).map(([day, point]) => [day, ...point]);
}
// a kept copy as this version keeps it (its points with their values and RAPs)
const histFits = (have) => !!have && Array.isArray(have.points) && have.points.every((p) => p.length === 4);


// RoUtility's own: { points } or { why }
async function histDirect(kind, id) {
  const now = Date.now();
  histDirectAt = histDirectAt.filter((t) => now - t < 60e3);
  if (now < histDirectWait || histDirectAt.length >= HIST_DIRECT_MOST) return { why: 'busy' };
  histDirectAt.push(now);
  saveLimits();
  const refused = (ms) => {
    histDirectWait = Date.now() + Math.max(HIST_BACKOFF, ms || 0);
    chrome.storage.session.set({ [HIST_WAIT_KEY]: histDirectWait }).catch(() => {});
    return { why: 'busy' };
  };
  let res;
  try {
    res = await fetch(HIST_URL[kind] + id, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(WAIT) });
  } catch (e) {
    return { why: 'down' };
  }
  if (res.status === 429 || res.status === 403 || res.status === 503) return refused(retryAfter(res));
  if (res.status !== 200) return { why: 'down' };
  let points = null;
  try {
    points = histPoints(kind, id, await res.json());
  } catch (e) {}
  return points ? { points } : refused(); // (not their JSON: a challenge page, say)
}

async function readHistory(kind, id) {
  await limitsReady();
  const key = 'usdh:' + kind + id;
  const got = await chrome.storage.session.get([key, HIST_WAIT_KEY]);
  const have = histFits(got[key]) ? got[key] : null;
  if (have && Date.now() - have.t < HIST_FRESH) return { ok: true, points: have.points };
  const kept = (why) => (have ? { ok: true, points: have.points } : { ok: false, why });
  if (Date.now() - (histFailed.get(kind + id) || 0) < HIST_WAIT) return kept('down');
  histDirectWait = Math.max(histDirectWait, got[HIST_WAIT_KEY] || 0); // (a wait set since by another worker's life)
  const last = (points) => (points.length ? utcDay(points[points.length - 1][0]) : '');
  let pi = { why: 'nokey' }; // (the public copy: none, RoUtility directly)
  let best = pi.points || null;
  if (!best || (last(best) !== utcDay(Date.now()) && pi.age > HIST_NEAR)) {
    const direct = await histDirect(kind, id);
    if (direct.points && (!best || last(direct.points) >= last(best))) best = direct.points;
  }
  if (!best) {
    histFailed.set(kind + id, Date.now());
    saveLimits();
    return kept(pi.why === 'nokey' ? 'down' : pi.why);
  }
  if (histFailed.delete(kind + id)) saveLimits();
  const t = Date.now();
  await chrome.storage.session.set({ [key]: { t, points: best } });
  copiesAt.set(key, t);
  await prune('usdh:', HIST_KEEP);
  return { ok: true, points: best };
}

// The charts' copies kept in chrome.storage.session (usdh:…), by key -> when each was read: found once (one read of all
// of them) and then kept up to date as they're written and taken away (chrome.storage.onChanged, whoever does it), so
// keeping each kind under its most never reads the copies themselves
const copiesAt = new Map();
let copiesFound = null;
const copyTime = (k, v) => (k.startsWith('usdh:') && k !== HIST_WAIT_KEY && v && Number.isFinite(v.t) ? v.t : null);
function copiesKnown() {
  if (!copiesFound) {
    copiesFound = chrome.storage.session
      .get(null)
      .then((all) => {
        for (const [k, v] of Object.entries(all)) {
          const t = copyTime(k, v);
          if (t !== null && !copiesAt.has(k)) copiesAt.set(k, t);
        }
      })
      .catch(() => {});
  }
  return copiesFound;
}
RB.hear(chrome.storage.onChanged, (changes, area) => {
  if (area !== 'session') return;
  for (const [k, c] of Object.entries(changes)) {
    const t = 'newValue' in c ? copyTime(k, c.newValue) : null;
    if (t !== null) copiesAt.set(k, t);
    else copiesAt.delete(k);
  }
});
// a kind's copies (by its prefix) down to `most`, the oldest first
async function prune(prefix, most) {
  await copiesKnown();
  const mine = [...copiesAt].filter(([k]) => k.startsWith(prefix) && k !== HIST_WAIT_KEY);
  if (mine.length <= most) return;
  const gone = mine
    .sort((a, b) => a[1] - b[1])
    .slice(0, mine.length - most)
    .map(([k]) => k);
  for (const k of gone) copiesAt.delete(k);
  await chrome.storage.session.remove(gone);
}

// The public copy's marks: the data server's one file of every poster with an ad on either site in its last 6 hours and
// every one whose warning shows (/v1/public/marks, one copy for everyone, read at most every MARKS_FILE_FRESH), then,
// only for a poster not in it, that poster alone (/v1/public/marks/<id>), MARKS_ONE_AT_ONCE at a time and
// MARKS_ONE_MINUTE a minute at most (the rest answered without, and asked for again by the page a little later), each
// answer kept MARKS_ONE_FRESH. After a failed read (any: a refusal, the public part off, no answer) none for a minute,
// twice as long after each one more in a row (restAfter above; until v1.29.3 a flat minute, and only after a refusal):
// the file and the posters' own asks count theirs apart, as Cloudflare may still give a kept file while the data server
// refuses the rest. With the file failing no poster is asked alone either, and a poster's Retry-After holds the file
// too. The waits and the minute's count outlive the background's naps ("rb:limits" above).
const MARKS_FILE_FRESH = 5 * 60e3;
const MARKS_ONE_FRESH = 10 * 60e3;
const MARKS_ONE_AT_ONCE = 3;
const MARKS_ONE_MINUTE = 30;
const MARKS_ONE_KEEP = 2000;
const MARKS_FILE_KEY = 'pmarks:file';
const MARKS_ONE_KEY = 'pmarks:one';
let marksFileReading = null;
let marksFileHeld = null; // (the file as last read or kept, while this background lives: the page asks every few seconds)
const marksRest = { file: { fails: 0, until: 0 }, one: { fails: 0, until: 0 } }; // (failed reads in a row; none asked until)
let marksOneAt = []; // (when each poster's ask of the last minute started)
const marksOneGoing = new Map(); // "<id>" -> that poster's ask under way (two tabs with the same poster: one ask)
let marksKeeping = Promise.resolve();

// a failed read: the wait begins (one that failed beside another, the wait already on: the same wait, not a longer one)
function marksFailed(w, asked) {
  const now = Date.now();
  if (now >= w.until) w.fails++;
  w.until = Math.max(w.until, now + restAfter(w.fails, asked));
  saveLimits();
}

// the file ({ t, marks, building }), read again when it's over MARKS_FILE_FRESH old; null when there's none
async function marksFile() {
  const got = marksFileHeld || (await chrome.storage.session.get(MARKS_FILE_KEY))[MARKS_FILE_KEY];
  const have = got && typeof got.t === 'number' && got.marks && typeof got.marks === 'object' ? (marksFileHeld = got) : null;
  if ((have && Date.now() - have.t < MARKS_FILE_FRESH) || Date.now() < marksRest.file.until) return have;
  if (!marksFileReading) {
    marksFileReading = (async () => {
      const r = await askPublic('/v1/public/marks');
      const marks = r.ok && r.data.marks;
      if (!marks || typeof marks !== 'object' || Array.isArray(marks)) {
        marksFailed(marksRest.file, r.wait);
        return have;
      }
      if (marksRest.file.fails) {
        marksRest.file = { fails: 0, until: 0 };
        saveLimits();
      }
      const file = { t: Date.now(), marks, building: r.data.building === true };
      await chrome.storage.session.set({ [MARKS_FILE_KEY]: (marksFileHeld = file) });
      return file;
    })()
      .catch(() => have)
      .finally(() => (marksFileReading = null));
  }
  return marksFileReading;
}

// one poster's marks, from the data server's public part ({ marks: { "<id>": {...} } }, or {} for none): { m } ({} for
// none), or { failed: true, wait } when the read failed, or null when it isn't asked now
async function marksOne(id) {
  const going = marksOneGoing.get(id);
  if (going) return going;
  const now = Date.now();
  marksOneAt = marksOneAt.filter((t) => now - t < 60e3);
  if (now < marksRest.file.until || now < marksRest.one.until || marksOneAt.length >= MARKS_ONE_MINUTE) return null;
  marksOneAt.push(now);
  const asking = askPublic('/v1/public/marks/' + id)
    .then((r) => {
      if (!r.ok || !r.data.marks || typeof r.data.marks !== 'object') return { failed: true, wait: r.wait || 0 };
      const m = r.data.marks[id];
      return { m: m && typeof m === 'object' ? m : {} };
    })
    .finally(() => marksOneGoing.delete(id));
  marksOneGoing.set(id, asking);
  return asking;
}

// these posters' answers ({ "<id>": { t, m } }) put in with those kept, one write after another
function marksKeep(fresh) {
  const run = marksKeeping.then(async () => {
    const kept = (await chrome.storage.session.get(MARKS_ONE_KEY))[MARKS_ONE_KEY] || {};
    Object.assign(kept, fresh);
    const ids = Object.keys(kept);
    if (ids.length > MARKS_ONE_KEEP) {
      ids.sort((a, b) => kept[a].t - kept[b].t);
      for (const k of ids.slice(0, ids.length - MARKS_ONE_KEEP)) delete kept[k];
    }
    await chrome.storage.session.set({ [MARKS_ONE_KEY]: kept });
  });
  marksKeeping = run.catch(() => {});
  return marksKeeping;
}

// the page's ask: { ok: true, data: { marks, building? } } (posters with nothing known left out)
// or { ok: false, why: 'down' } when neither the file nor any poster could be had
async function marksPublic(ids) {
  await limitsReady();
  const file = await marksFile();
  const out = {};
  const kept = (await chrome.storage.session.get(MARKS_ONE_KEY))[MARKS_ONE_KEY] || {};
  const now = Date.now();
  const rest = [];
  for (const id of ids) {
    const k = String(id);
    const one = kept[k];
    if (one && now - one.t < MARKS_ONE_FRESH) {
      if (one.m && Object.keys(one.m).length) out[k] = one.m;
    } else if (file && file.marks[k]) out[k] = file.marks[k];
    else rest.push(k);
  }
  const fresh = {};
  for (let i = 0; i < rest.length; i += MARKS_ONE_AT_ONCE) {
    const got = await Promise.all(rest.slice(i, i + MARKS_ONE_AT_ONCE).map((k) => marksOne(k).then((r) => [k, r])));
    const read = got.filter(([, r]) => r && r.m);
    const failed = got.filter(([, r]) => r && r.failed);
    for (const [k, { m }] of read) {
      fresh[k] = { t: Date.now(), m };
      if (Object.keys(m).length) out[k] = m;
    }
    if (read.length) marksRest.one.fails = 0; // (the data server answers: one that failed beside these is a minute's wait again)
    if (failed.length) {
      const asked = Math.max(...failed.map(([, r]) => r.wait));
      marksFailed(marksRest.one, asked);
      if (asked) marksRest.file.until = Math.max(marksRest.file.until, Date.now() + Math.min(asked, AFTER_MOST));
    }
    if (read.length || failed.length) saveLimits();
    if (failed.length || !read.length) break; // (none more now: the rest wait for the page's next ask)
  }
  if (Object.keys(fresh).length) await marksKeep(fresh);
  if (!file && !Object.keys(fresh).length && !Object.keys(out).length) return { ok: false, why: 'down' };
  return { ok: true, data: file && file.building ? { marks: out, building: true } : { marks: out } };
}



RB.hear(chrome.runtime.onMessage, (msg, sender, reply) => {
  if (!mayAsk(msg, sender)) return; // (MAY_ASK above)
  if (msg.type === 'marks') {
    const ids = [...new Set(Array.isArray(msg.ids) ? msg.ids : [])].filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, MOST);
    if (!ids.length) {
      reply({ ok: true, data: { marks: {} } });
      return;
    }
    marksPublic(ids)
      .catch(() => ({ ok: false, why: 'down' }))
      .then(reply);
    return true;
  }
  if (msg.type === 'usd') {
    if (!usdReading) usdReading = readUsd().catch(() => ({ ok: false, why: 'down' })).finally(() => (usdReading = null));
    usdReading.then(reply);
    return true;
  }
  if (msg.type === 'usdHistory') {
    // (only "player" or "item" and an id: the address is made here, so a page can't make it ask anything else)
    const kind = msg.kind === 'player' ? 'p' : msg.kind === 'item' ? 'i' : null;
    const id = typeof msg.id === 'string' && /^[1-9]\d{0,19}$/.test(msg.id) ? msg.id : null;
    if (!kind || !id) {
      reply({ ok: false, why: 'bad' });
      return;
    }
    let reading = histReading.get(kind + id);
    if (!reading) {
      reading = readHistory(kind, id)
        .catch(() => ({ ok: false, why: 'down' }))
        .finally(() => histReading.delete(kind + id));
      histReading.set(kind + id, reading);
    }
    reading.then(reply);
    return true;
  }
});


// Rolimon's values for Roblox's own trade pages (src/roblox/trades/trade-values.js): their own file, with their own listener
importScripts('roblox-values.js');
// Quick reads of a trade's items for the trades list's search (Roblox's count of what's left read here)
importScripts('quick-trade-reads.js');
// The trade notifications: Roblox's trade lists looked at now and then (chrome.alarms)
importScripts('trade-notifications.js');
// Value change and sale alerts: the data server's change feeds looked at now and then (chrome.alarms), the player's
// items from Roblox
importScripts('value-alerts.js');
// The players looked up, forgotten a day after (chrome.alarms)
importScripts('forget.js');
