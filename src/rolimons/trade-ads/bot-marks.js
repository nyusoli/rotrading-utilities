// The numbers behind the ad count and the bot warning beside each poster's name.
//
// They come from tradedata.soliviolet.link, through the background (`marks`): this file sends the ids of the posters
// on the page, and nothing else. For each one: their trade ads in all, those of the last 30 days, their Rolimon's
// badge, and how many ads Rolimon's lately took for a bot's. Each answer is kept for a while (chrome.storage.local
// `p:<id>`). Drawn by src/rolimons/trade-ads/bot-marks-ui.js, used by the blocked list too.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.marks = (function () {
  const KEEP = 300e3; // ms an answer is used before asking again
  // ms, for a poster whose exact count the data server hasn't read yet: asks go only to the data server (no Rolimon's
  // read), so the number shows within seconds of the data server reading it
  const KEEP_UNREAD = 15e3;
  const KEEP_MISSED = 30e3; // ms before asking again when the data server didn't answer
  // ms, while the data server is still building its bot scores from its stored ads (the first minute or two after an
  // update that changes the rules, "building": true): those answers are partial, so they're used this long and never
  // stored
  const KEEP_BUILDING = 60e3;
  const MOST = 100; // ids in one ask (the data server's MARKS_MOST)
  const GATHER = 60; // ms the first ask waits for the rest of the page's ads
  const PRUNE = 864e5; // stored answers older than this are cleared, once a day
  const local = () => chrome.storage.local;

  const known = new Map(); // id -> { m, t, until }
  const loaded = new Set(); // ids whose stored answer was looked for
  const busy = new Set(); // ids being looked up or asked about now
  let want = new Set();
  let timer = 0;
  let wakes = []; // when (ms) a pass is due again, for later()
  let retry = 0; // (the timer for the soonest of them)
  let retryAt = 0;
  let keyless = false;
  let stopped = false; // (the extension was reloaded under the page: nothing more to do until it's reloaded)

  function dead(e) {
    if (/context invalidated|Extension context/i.test(String((e && e.message) || e))) stopped = true;
    return stopped;
  }

  // Whether the marks by names are wanted at all (either of the two switches on)
  const wanted = () => RB.isOn('roli-ad-count') || RB.isOn('roli-bot-warning');

  // ad-buttons.js calls this for every ad on every pass: the poster is asked about when there's nothing fresh for them.
  function watch(ad, id) {
    if (stopped || busy.has(id) || !wanted()) return;
    const k = known.get(id);
    if (k && k.until > Date.now()) return;
    want.add(id);
    if (!timer) timer = setTimeout(flush, GATHER);
  }

  const n = (v) => (typeof v === 'number' && v === v && v >= 0 && v < 1e9 ? Math.floor(v) : undefined);

  // Only the fields this uses, checked (the answer is the data server's, but a number is a number).
  function clean(raw) {
    const m = {};
    if (!raw || typeof raw !== 'object') return m;
    if (n(raw.count) !== undefined) m.count = n(raw.count);
    if (n(raw.badge) !== undefined) m.badge = n(raw.badge);
    if (n(raw.n30) !== undefined) m.n30 = n(raw.n30);
    if (Array.isArray(raw.roli) && n(raw.roli[0]) !== undefined) m.roli = [n(raw.roli[0]), n(raw.roli[1]) || 0];
    return m;
  }

  function untilFor(m, t) {
    return t + (m.count === undefined ? KEEP_UNREAD : KEEP);
  }

  async function flush() {
    timer = 0;
    const ids = [...want];
    want = new Set();
    if (!ids.length || stopped || !wanted()) return; // (both switched off since they were wanted)
    ids.forEach((id) => busy.add(id));
    try {
      // 1. What's stored from an earlier page
      const fresh = ids.filter((id) => !loaded.has(id));
      if (fresh.length) {
        const got = await local().get(fresh.map((id) => 'p:' + id));
        for (const id of fresh) {
          loaded.add(id);
          const s = got['p:' + id];
          if (s && typeof s.t === 'number' && s.m) known.set(id, { m: clean(s.m), t: s.t, until: untilFor(clean(s.m), s.t) });
        }
        RB.schedule();
      }
      // 2. The data server, for the rest, up to MOST at a time
      const now = Date.now();
      const ask = ids.filter((id) => {
        const k = known.get(id);
        return !(k && k.until > now);
      });
      for (let i = 0; i < ask.length && !stopped; i += MOST) await askPi(ask.slice(i, i + MOST));
    } catch (e) {
      if (!dead(e)) console.error('[RoTrading Utilities]', e);
    } finally {
      ids.forEach((id) => busy.delete(id));
    }
  }

  // (quiet: the Blocked list's asks, which show a dash for what isn't known rather than a message)
  async function askPi(ids, quiet) {
    const res = await chrome.runtime.sendMessage({ type: 'marks', ids });
    const t = Date.now();
    if (!res || !res.ok) {
      for (const id of ids) {
        const k = known.get(id) || { m: null, t: 0 };
        known.set(id, { ...k, until: t + KEEP_MISSED });
      }
      later(KEEP_MISSED);
      keyless = !!res && (res.why === 'nokey' || res.why === 'badkey');
      if (!keyless) console.warn("[RoTrading Utilities] the Pi didn't answer", res && (res.status || res.why));
      RB.schedule();
      return;
    }
    keyless = false;
    const marks = (res.data && res.data.marks) || {};
    const building = !!(res.data && res.data.building);
    const items = {};
    let unread = false;
    for (const id of ids) {
      const m = clean(marks[String(id)]);
      if (m.count === undefined) unread = true;
      known.set(id, { m, t, until: Math.min(untilFor(m, t), building ? t + KEEP_BUILDING : Infinity) });
      items['p:' + id] = { m, t };
    }
    if (!building) {
      await local().set(items);
      if (RB.blockStats) RB.blockStats.note(ids, t); // (a blocked player's numbers today, for the Blocked list's "toned down": src/rolimons/blocked-list/blocked-stats.js)
    }
    later(Math.min(unread ? KEEP_UNREAD : KEEP, building ? KEEP_BUILDING : Infinity));
    RB.schedule();
  }

  // The Blocked list's numbers (src/rolimons/blocked-list/blocked-window.js): these players' marks, from what's stored,
  // then the data server for those with no answer in the last KEEP (an unread count isn't asked again sooner here: the
  // list is looked at, not watched), MOST at a time, quietly. Resolves once they're in: true when something was asked or
  // read.
  const listBusy = new Set();
  async function ask(ids) {
    if (stopped) return false;
    const fresh = (id) => {
      const k = known.get(id);
      // (an answer without the count isn't kept KEEP: the list asks again after KEEP_UNREAD, src/rolimons/blocked-list/blocked-window.js)
      return !!k && (k.until > Date.now() || (!!k.m && k.m.count !== undefined && Date.now() - k.t < KEEP));
    };
    const mine = [...new Set(ids)].filter((id) => !fresh(id) && !busy.has(id) && !listBusy.has(id));
    if (!mine.length) return false;
    mine.forEach((id) => listBusy.add(id));
    let need = mine;
    try {
      const unloaded = need.filter((id) => !loaded.has(id));
      if (unloaded.length) {
        const got = await local().get(unloaded.map((id) => 'p:' + id));
        for (const id of unloaded) {
          loaded.add(id);
          const s = got['p:' + id];
          if (s && typeof s.t === 'number' && s.m && !known.has(id)) known.set(id, { m: clean(s.m), t: s.t, until: untilFor(clean(s.m), s.t) });
        }
        need = need.filter((id) => !fresh(id));
      }
      for (let i = 0; i < need.length && !stopped; i += MOST) await askPi(need.slice(i, i + MOST), true);
    } catch (e) {
      if (!dead(e)) console.error('[RoTrading Utilities]', e);
      // (no answer at all, the background unreachable: missed, as a failed answer is, so the list's redraw doesn't ask
      // again at once, round and round without a pause, which froze the page)
      const until = Date.now() + KEEP_MISSED;
      for (const id of need) if (!fresh(id)) known.set(id, { ...(known.get(id) || { m: null, t: 0 }), until });
    } finally {
      mine.forEach((id) => listBusy.delete(id));
    }
    return true;
  }

  // Wakes the page up when answers are due again (a pass watches every ad again; Rolimon's may not redraw meanwhile).
  // Every wake asked for is kept until it's due, the soonest on the timer: a later one (an answer kept KEEP) never puts
  // off a sooner one (a count not read yet, asked again after KEEP_UNREAD), nor the other way round.
  function later(ms) {
    const at = Date.now() + ms + 50;
    wakes.push(at);
    if (retry && retryAt <= at) return; // (a sooner one is timed: this one waits its turn)
    clearTimeout(retry);
    retryAt = at;
    retry = setTimeout(woke, ms + 50);
  }
  function woke() {
    retry = 0;
    const now = Date.now();
    wakes = wakes.filter((t) => t > now);
    RB.schedule();
    if (!wakes.length) return;
    retryAt = Math.min(...wakes);
    retry = setTimeout(woke, retryAt - now);
  }


  // The data server's mark for a player, as cleaned ({} when it has none for them), or null while not known.
  function get(id) {
    const k = known.get(id);
    return k && k.m ? k.m : null;
  }

  // Once a day: old answers go, and what the earlier version kept ("n:", "g:", "r:" keys: its own reads of Rolimon's).
  // Not while nothing asks the data server for them (both switches of the marks off, and the Blocked list's too:
  // src/rolimons/blocked-list/blocked-window.js).
  async function prune() {
    if (!wanted() && !RB.isOn('roli-blocked-list')) return;
    const st = await local().get('pi:pruned');
    if (Date.now() - (Number(st['pi:pruned']) || 0) < PRUNE) return;
    await local().set({ 'pi:pruned': Date.now() });
    const all = await local().get(null);
    const old = Object.keys(all).filter(
      (k) => /^[ngr]:/.test(k) || (/^p:/.test(k) && Date.now() - (Number(all[k] && all[k].t) || 0) > PRUNE)
    );
    if (old.length) await local().remove(old);
  }
  setTimeout(() => prune().catch(dead), 20000); // (after the page and its first asks)

  // when the data server's answer for a player was asked (ms), or 0
  const at = (id) => (known.get(id) && known.get(id).m ? known.get(id).t : 0);

  return { watch, get, ask, at, keyless: () => keyless };
})();
});
