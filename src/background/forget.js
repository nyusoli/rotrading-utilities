// Forgets the players you looked up, a day after. Two lists in chrome.storage.local have them, each a copy used for minutes only:
//
//   roliplayer:v2   the value shown on a Roblox profile you opened (src/background/roblox-values.js)
//   rbnft:v1        a player's Not For Trade and asking tags, on Rolimon's calculator and ad creator (src/rolimons/items/not-for-trade.js)
//
// And the ids of players whose tags couldn't be read (`rbnft:wait`, hours at most), once their waits are over.
//
// It looks whenever the background wakes and whenever one of the lists changes, and sets the alarm `forget` for when the
// next of them has to go, so they go with no page open too. Was the browser closed then, they go as it starts.
// With nobody kept there's no alarm.

(function () {
  const LISTS = ['roliplayer:v2', 'rbnft:v1']; // (each { "<player id>": { t: when they were read, ... } })
  const WAITS = 'rbnft:wait'; // ({ all: until when, players: { "<player id>": until when } })
  const DAY = 24 * 3600e3;
  const MINUTE = 60e3;
  const ALARM = 'forget';
  const store = chrome.storage.local;

  // (written only when somebody goes. A player read in the same moment may be lost with it: they're read again, that's all)
  async function look() {
    const now = Date.now();
    const got = await store.get([...LISTS, WAITS]);
    let next = Infinity;
    for (const list of LISTS) {
      const all = got[list];
      if (!all || typeof all !== 'object') continue;
      const keep = {};
      for (const [id, one] of Object.entries(all)) {
        const t = one && one.t;
        if (!(t > now - DAY && t < now + MINUTE)) continue; // (a time still to come, the clock was set back: they'd never go)
        keep[id] = one;
        next = Math.min(next, t + DAY);
      }
      const left = Object.keys(keep).length;
      if (left === Object.keys(all).length) continue;
      if (left) await store.set({ [list]: keep });
      else await store.remove(list);
    }
    const waits = got[WAITS];
    if (waits) {
      const over = Math.max(0, ...[waits.all, ...Object.values(waits.players || {})].filter((t) => t < now + DAY));
      if (over > now) next = Math.min(next, over);
      else await store.remove(WAITS);
    }
    if (next === Infinity) await chrome.alarms.clear(ALARM);
    else await chrome.alarms.create(ALARM, { when: Math.max(next, now + MINUTE) });
  }
  const start = () => void look().catch(() => {}); // (the storage didn't answer: at the next wake)

  RB.hear(chrome.alarms.onAlarm, (a) => {
    if (a.name === ALARM) start();
  });
  RB.hear(chrome.storage.onChanged, (changes, area) => {
    if (area === 'local' && [...LISTS, WAITS].some((k) => changes[k])) start();
  });
  RB.whenAgreed(start);
})();
