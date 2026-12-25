// The gate: until the person has agreed on the extension's own screen, it does nothing at all. No request, nothing
// changed on a page, nothing stored, no alarm, no notification.
//
// Loaded right after src/shared/edition.js everywhere. Every other file hands what it does to one of these two:
//
//   RB.whenAgreed(fn)     fn runs once the person has agreed: at once if they have, else later, or never.
//   RB.hear(event, fn)    listens to a browser event (an alarm, a message); fn hears nothing before the person agrees.
//
// The answer is in chrome.storage.local `agreed:v1`, with the version of the words agreed to (VERSION); a yes to older
// words asks again. The scripts in a page's own world are told by <html data-rb-agreed> and the event `rb-agreed`.
// Only src/agree/screen.js, after a real click, may write the answer (RB.agreement.answer).

var RB = globalThis.RB || (globalThis.RB = {});
(function () {
  const VERSION = 2; // (2: v1.33.6, the players looked up go after a day)
  const KEY = 'agreed:v1';

  const SITE = !!globalThis.document && location.protocol !== 'chrome-extension:'; // (a website's page)
  const mark = () => document.documentElement && document.documentElement.setAttribute('data-rb-agreed', '');

  if (RB.PUBLIC === false) {
    if (SITE) mark(); // (at once: its style rules apply from the page's start, as before there was a gate)
    RB.whenAgreed = (fn) => void fn();
    RB.hear = (event, fn) => event.addListener(fn);
    RB.agreement = { VERSION, KEY, ready: Promise.resolve(), state: () => 'yes', older: () => false, watch: () => {} };
    RB.firstSwitches = () => null; // (src/shared/settings.js reads them itself)
    return;
  }

  const OWN_PAGE = !!globalThis.document && !SITE; // (the pop-up, the screen)
  let state = null; // 'yes', 'no' or 'none' (never answered, unreadable, or a yes to other words); null until it's read
  let older = false; // (a yes to other words)
  const SWITCHES = ['settings:v1', 'usd:off', 'values:source']; // (src/shared/settings.js's own three)
  const VALUES = SITE && location.hostname === 'www.rolimons.com' ? ['rtval:v1'] : [];
  let switches = null; // (as read with the answer, while the parts waiting for a yes start)
  const queue = [];
  const watchers = [];
  let isReady;
  const ready = new Promise((r) => (isReady = r));

  // (each on its own, as separate files would be: one that throws leaves the ones after it working)
  function run(fn, ...args) {
    try {
      return fn(...args);
    } catch (e) {
      console.error('[RoTrading Utilities]', e);
    }
  }

  function take(v) {
    const was = state;
    const right = !!v && typeof v === 'object' && !Array.isArray(v);
    state = right && v.yes === false ? 'no' : right && v.yes === true && v.v === VERSION ? 'yes' : 'none';
    older = right && v.yes === true && v.v !== VERSION;
    if (state === 'yes' && was !== 'yes') {
      if (SITE) {
        mark();
        document.dispatchEvent(new Event('rb-agreed'));
      }
      while (queue.length) run(queue.shift());
    }
    isReady();
    if (state !== was) for (const fn of watchers.slice()) run(fn, state);
  }

  RB.whenAgreed = function (fn) {
    if (state === 'yes' && !queue.length) run(fn);
    else queue.push(fn);
  };

  // One listener for each event, added at once: the event that woke the background is only given to those there as it starts.
  // It comes before the answer has been read then, so it waits for it (a few ms). A message's sender always gets an answer,
  // an empty one when no one here has one for it, instead of waiting for good.
  const heard = new Map(); // event -> what listens to it
  RB.hear = function (event, fn) {
    if (heard.has(event)) return void heard.get(event).push(fn);
    const fns = [fn];
    heard.set(event, fns);
    const all = (args) => fns.map((f) => run(f, ...args)).includes(true); // (true: a message's answer comes later)
    event.addListener((...args) => {
      if (state === 'yes') return all(args) || undefined;
      if (state !== null) return;
      const reply = typeof args[2] === 'function' ? args[2] : null;
      ready.then(() => {
        const later = state === 'yes' && all(args);
        if (reply && !later) reply();
      });
      return reply ? true : undefined;
    });
  };

  RB.firstSwitches = () => (state === 'yes' ? switches : null);
  RB.agreement = {
    VERSION,
    KEY,
    ready, // (once the answer has been read)
    state: () => state || 'none',
    older: () => older,
    watch: (fn) => void watchers.push(fn),
  };
  // the person's answer kept (src/agree/screen.js, after their click): fails when it couldn't be, and nothing starts then
  if (OWN_PAGE) {
    RB.agreement.answer = async (yes) => {
      const v = { v: VERSION, yes: yes === true, t: Date.now() };
      await chrome.storage.local.set({ [KEY]: v });
      take(v);
    };
  }

  let told = false; // (a change came before the first read did: the newer of the two)
  if (!SITE) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[KEY]) return;
      told = true;
      take(changes[KEY].newValue);
    });
  }
  (async () => await chrome.storage.local.get(SITE ? [KEY, ...SWITCHES, ...VALUES] : KEY))().then(
    (o) => {
      if (told) return;
      if (SITE) switches = o;
      take(o[KEY]);
      switches = null; // (from here on src/shared/settings.js follows their changes itself)
    },
    () => told || take(undefined) // (it can't be read: not a yes)
  );
})();
