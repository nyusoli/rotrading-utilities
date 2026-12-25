// The blocked list's numbers: each player's trade ads when you blocked them and now, and whether they toned down
// since. Nothing is asked for them besides what src/rolimons/trade-ads/bot-marks.js reads. A point a day is kept on
// this computer (chrome.storage.local `bs:<id>`).

// In detail:
//
// The Blocked list's numbers: for each blocked player, their trade ads (all time), their botted ads now and whether they
// toned down: their ads a day since they were blocked against the 30 days before.
//
// Every number is the data server's (src/rolimons/trade-ads/bot-marks.js: count, n30, roli).
//
// "Toned down": their ads a day before the block, the data server's 30 days then / 30, against since the block, (count
// now - count then) / days since (a month on: the data server's 30 days now, all after the block; with the count unread
// as they were blocked, from the first one kept after). Blocks from before this, imports, and blocks made while the data
// server's numbers weren't known start from the first reading instead (its date is shown; the list asks about them as it
// opens, src/rolimons/blocked-list/blocked-window.js). Under a day since the start, no answer yet. With no count read on
// either side, the bot score's change.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.blockStats = (function () {
  const DAY = 86400; // s
  const MONTH = 30 * DAY;
  const POINTS_MOST = 120;
  const SINCE_LEAST = DAY; // s from the start before ads a day since are worked out
  const FLAGGED = 30; // a score from here shows a warning (src/rolimons/trade-ads/bot-marks-ui.js BOT_TIERS' lowest)
  const PRUNE = 864e5; // ms: once a day, the points of players no one blocks any more, untouched for PRUNE_AFTER, go
  const PRUNE_AFTER = 30 * DAY;
  const local = () => chrome.storage.local;
  const keyOf = (id) => 'bs:' + id;

  const kept = new Map(); // user id -> points (loaded)
  const loading = new Map(); // user id -> the read under way
  const listeners = new Set();

  function changed() {
    for (const fn of listeners) {
      try {
        fn();
      } catch (e) {
        console.error('[RoTrading Utilities]', e);
      }
    }
  }

  function numbersOf(m) {
    if (!m) return null;
    return [m.count !== undefined ? m.count : -1, m.n30 || 0, m.roli ? m.roli[0] : 0];
  }

  const isPoint = (p) => Array.isArray(p) && p.length === 4 && p.every((x) => Number.isSafeInteger(x) && x >= -1);

  // These players' points from storage (once per page load): true when some were read now.
  async function load(ids) {
    const need = [...new Set(ids)].filter((id) => !kept.has(id) && !loading.has(id));
    if (need.length) {
      const reading = local()
        .get(need.map(keyOf))
        .then((got) => {
          for (const id of need) {
            const list = got[keyOf(id)];
            kept.set(id, Array.isArray(list) ? list.filter(isPoint) : []);
          }
        })
        .catch(() => need.forEach((id) => kept.has(id) || kept.set(id, [])))
        .finally(() => need.forEach((id) => loading.delete(id)));
      need.forEach((id) => loading.set(id, reading));
    }
    await Promise.all([...new Set(ids)].map((id) => loading.get(id)).filter(Boolean));
    return need.length > 0;
  }

  // bot-marks.js, after each answer from the data server (t: when, ms): the blocked ones among them get today's point.
  async function note(ids, t) {
    if (!RB.isOn('roli-blocked-list')) return;
    const mine = ids.filter((id) => RB.store.has(id));
    if (!mine.length) return;
    try {
      await load(mine);
      const s = Math.floor(t / 1000);
      const save = {};
      for (const id of mine) {
        const nums = numbersOf(RB.marks.get(id));
        if (!nums) continue;
        const list = kept.get(id) || [];
        const last = list[list.length - 1];
        const point = [s, ...nums];
        // (each day's latest, but never in place of the first one: where they started)
        if (last && list.length > 1 && Math.floor(last[0] / DAY) === Math.floor(s / DAY)) list[list.length - 1] = point;
        else list.push(point);
        if (list.length > POINTS_MOST) list.splice(1, list.length - POINTS_MOST);
        kept.set(id, list);
        save[keyOf(id)] = list;
      }
      if (Object.keys(save).length) {
        await local().set(save);
        changed();
      }
    } catch (e) {
      if (!/context invalidated/i.test(String((e && e.message) || e))) console.error('[RoTrading Utilities]', e);
    }
  }

  // What the list shows of a blocked player ({ id, at, base } of RB.store.list()), from what's known now:
  // {
  //   now: { count (-1: not read), n30, score, least (the least their ads can be, while the count isn't read), live },
  //   start: { count, n30, score, t (unix s), block (true: as they were blocked; false: the first reading) },
  //   before, after: ads a day (after: null until a day has passed, or with no count read),
  //   change: after / before (or the score's, without counts): under 1, fewer than before; null when unknown,
  //   word: 'stopped' | 'down' | 'same' | 'up' | null, flagged (their score now shows a warning)
  // }, each part null when not known.
  function of(e) {
    const out = { now: null, start: null, before: null, after: null, change: null, word: null, flagged: false };
    const list = kept.get(e.id) || [];
    const live = RB.marks.get(e.id);
    let nowT = 0;
    if (live) {
      const n = numbersOf(live);
      const shown = RB.markui.summary(live);
      out.now = { count: n[0], n30: n[1], score: n[2], least: shown && shown.badge && shown.badge.least ? shown.badge.least : n[1], live: true };
      nowT = Math.floor(RB.marks.at(e.id) / 1000) || Math.floor(Date.now() / 1000);
    } else if (list.length) {
      const p = list[list.length - 1];
      out.now = { count: p[1], n30: p[2], score: p[3], least: p[2], live: false };
      nowT = p[0];
    }
    if (e.base) out.start = { count: e.base[0], n30: e.base[1], score: e.base[2], t: e.at, block: true };
    else {
      const p = list.find((x) => x[0] >= (e.at || 0)) || null;
      if (p) out.start = { count: p[1], n30: p[2], score: p[3], t: p[0], block: false };
    }
    if (!out.now) return out;
    out.flagged = out.now.score >= FLAGGED;
    const st = out.start;
    if (!st) return out;
    out.before = st.n30 / 30;
    const span = nowT - st.t;
    // (the count to count from: the start's, or when the data server hadn't read it then, the first one kept after)
    let from = st.count >= 0 ? [st.t, st.count] : null;
    if (!from) {
      const p = list.find((x) => x[0] >= (e.at || 0) && x[1] >= 0);
      if (p) from = [p[0], p[1]];
    }
    if (span >= MONTH) out.after = out.now.n30 / 30;
    else if (from && nowT - from[0] >= SINCE_LEAST && out.now.count >= 0) out.after = Math.max(0, out.now.count - from[1]) / ((nowT - from[0]) / DAY);
    if (out.after !== null) {
      if (out.before > 0) out.change = out.after / out.before;
      else if (out.after > 0) out.change = Infinity;
      if (out.after === 0 && out.before > 0) out.word = 'stopped';
    } else if (span >= SINCE_LEAST && st.score >= FLAGGED) {
      out.change = out.now.score / st.score; // (no count read on one side: the bot score's change)
    }
    if (out.change !== null && !out.word) out.word = out.change <= 0.5 ? 'down' : out.change >= 1.5 ? 'up' : 'same';
    return out;
  }

  // Once a day: the points of players no account on this computer blocks any more, with nothing new for PRUNE_AFTER.
  async function prune() {
    if (!RB.isOn('roli-blocked-list')) return;
    const st = await local().get('bs:pruned');
    if (Date.now() - (Number(st['bs:pruned']) || 0) < PRUNE) return;
    await local().set({ 'bs:pruned': Date.now() });
    const blocked = new Set(Object.keys(await chrome.storage.sync.get(null)).filter((k) => k.startsWith('b:')).map((k) => Number(k.split(':')[2])));
    const all = await local().get(null);
    const cutoff = Date.now() / 1000 - PRUNE_AFTER;
    const old = Object.keys(all).filter((k) => {
      if (!/^bs:\d+$/.test(k)) return false;
      const list = all[k];
      const last = Array.isArray(list) && list.length ? list[list.length - 1][0] : 0;
      return !blocked.has(Number(k.slice(3))) && last < cutoff;
    });
    if (old.length) {
      await local().remove(old);
      for (const k of old) kept.delete(Number(k.slice(3)));
    }
  }
  setTimeout(() => prune().catch(() => {}), 25000); // (after the page and its first asks)

  // Whether there's anything to start from for a blocked player: their numbers as blocked, or a point since (loaded).
  const started = (e) => !!e.base || (kept.get(e.id) || []).some((x) => x[0] >= (e.at || 0));

  return { numbersOf, load, note, of, started, onChange: (fn) => listeners.add(fn) };
})();
});
