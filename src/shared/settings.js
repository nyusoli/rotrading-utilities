// The settings: one list (LIST) that says every switch and number, which the pop-up draws and every other file reads.
// Kept in chrome.storage.local `settings:v1`, only what differs from the defaults.
//
//   RB.settings.ready              a promise: the stored settings have been read. Draw and ask nothing before it.
//   RB.settings.on(key)            the switch is on, and so is every switch it needs.
//   RB.settings.num / pick / amount / ids (key)    a number, a chosen word, an amount, the items left out.
//   RB.settings.usd(site), .source(site)           whether USD shows on a site, and whose values it shows there.
//   RB.settings.watch(fn), .reloadOn(keys)         told of a change; or the page loaded again after one.
//
// It also writes the switches that are off on <html data-rb-off="...">, for the style files and for the scripts in the
// page's own world, which can't read the extension's storage.
// To add a switch: a line in LIST, then RB.settings.on('its-key') where it's used.

var RB = globalThis.RB || (globalThis.RB = {});

RB.settings = (function () {
  const KEY = 'settings:v1';
  const USD_OFF = 'usd:off';
  const SRC = 'values:source';

  // the pop-up's order: sites (its tabs), then groups, each group a card
  const SITES = [
    ['both', "Rolimon's and Roblox"],
    ['roli', "Rolimon's"],
    ['rbx', "Roblox's trade pages"],
    ['pf', 'Roblox profiles'],
    ['item', 'Roblox item pages'],
    ['alerts', 'Alerts'],
  ];
  // key, site, group, words, needs (other switches that must be on for this one to work)
  const LIST = [
    { key: 'usd', site: 'both', group: 'RoUtility', words: 'RoUtility USD values' },
    { key: 'values', site: 'both', group: 'RoUtility', words: 'Values', choice: ['rolimons', 'routility'] },

    // Rolimon's
    { key: 'roli-routility', site: 'roli', group: "RoUtility on Rolimon's", words: "RoUtility on Rolimon's" },
    { key: 'roli-usd-chart', site: 'roli', group: "RoUtility on Rolimon's", words: 'USD line on charts', needs: ['usd', 'roli-routility'] },
    { key: 'roli-usd-history', site: 'roli', group: "RoUtility on Rolimon's", words: 'USD Then and Now on Inventory History', needs: ['usd', 'roli-routility'] },
    { key: 'roli-values-switch', site: 'roli', group: "RoUtility on Rolimon's", words: 'Values switch in the top bar', needs: ['roli-routility'] },

    { key: 'roli-block', site: 'roli', group: 'Blocking', words: 'Block button on trade ads' },
    { key: 'roli-see-ads', site: 'roli', group: 'Blocking', words: 'See ads in place of Details' },
    { key: 'roli-show-blocked', site: 'roli', group: 'Blocking', words: 'Show blocked button' },
    { key: 'roli-blocked-list', site: 'roli', group: 'Blocking', words: 'Blocked list in the top bar' },
    { key: 'roli-full-pages', site: 'roli', group: 'Blocking', words: 'Full pages with players blocked' },

    { key: 'roli-ad-count', site: 'roli', group: 'Trade ads', words: 'Trade ad count by names' },
    { key: 'roli-bot-warning', site: 'roli', group: 'Trade ads', words: 'Ad bot warning by names' },
    { key: 'roli-dupes-filter', site: 'roli', group: 'Trade ads', words: 'Exclude duplicates filter' },
    { key: 'roli-robux-filter', site: 'roli', group: 'Trade ads', words: 'Offer Robux filter' },
    { key: 'roli-nft', site: 'roli', group: 'Trade ads', words: 'Not For Trade tags in the calculator and ad creator' },
    { key: 'roli-ask-tags', site: 'roli', group: 'Trade ads', words: 'Asking tags in the calculator and ad creator' },

    { key: 'roli-ad-history', site: 'roli', group: 'Your ads', words: 'Ad History in the trade ad creator' },
    { key: 'roli-repost', site: 'roli', group: 'Your ads', words: 'Repost on your own ads' },

    { key: 'roli-item-layout', site: 'roli', group: 'Item pages', words: 'Item pages rearranged', needs: ['usd', 'roli-routility'] }, // (with the USD off an item page is Rolimon's own anyway: src/rolimons/items/item-page.js)

    // Roblox's trade pages
    { key: 'rbx-routility', site: 'rbx', group: 'RoUtility on Roblox', words: 'RoUtility on Roblox' },
    { key: 'rbx-tags', site: 'rbx', group: 'RoUtility on Roblox', words: "RoUtility's item tags", needs: ['rbx-routility'] },

    { key: 'rbx-win-rap', site: 'rbx', group: 'Win/loss', words: 'RAP win/loss' },
    { key: 'rbx-win-value', site: 'rbx', group: 'Win/loss', words: 'Value win/loss' },
    { key: 'rbx-win-usd', site: 'rbx', group: 'Win/loss', words: 'USD win/loss', needs: ['usd', 'rbx-routility'] },

    { key: 'rbx-card-values', site: 'rbx', group: 'Trade window', words: 'Values on item cards' },
    { key: 'rbx-totals', site: 'rbx', group: 'Trade window', words: 'RAP, Value and USD totals' },
    { key: 'rbx-send', site: 'rbx', group: 'Trade window', words: 'Send button' },
    { key: 'rbx-serials-button', site: 'rbx', group: 'Trade window', words: 'Hide serials button' },
    { key: 'rbx-sparkle', site: 'rbx', group: 'Trade window', words: "Serial opens the copy on Rolimon's" },
    { key: 'rbx-proof', site: 'rbx', group: 'Trade window', words: 'Proof button' },
    { key: 'rbx-owned', site: 'rbx', group: 'Trade window', words: 'Items no longer owned' },
    // (the line naming the items RoUtility doesn't value, left out of the USD: src/roblox/trades/trade-values.js)
    { key: 'rbx-usd-missing', site: 'rbx', group: 'Trade window', words: "Items RoUtility doesn't value", needs: ['usd', 'rbx-routility'] },
    { key: 'rbx-item-links', site: 'rbx', group: 'Trade window', words: '↗ links by values' },
    { key: 'rbx-name-links', site: 'rbx', group: 'Trade window', words: "↗ to Rolimon's by names" },

    { key: 'rbx-search', site: 'rbx', group: 'Send page', words: 'Inventory search' },
    { key: 'rbx-overpay', site: 'rbx', group: 'Send page', words: 'Overpay warning' },
    { key: 'rbx-repeat', site: 'rbx', group: 'Already traded warning', words: 'Already traded warning' },
    // (how far back it looks: 1 to 168 hours, 48 at first)
    { key: 'rbx-repeat-hours', site: 'rbx', group: 'Already traded warning', words: 'Hours to look back', num: { def: 48, min: 1, max: 168, step: 1 }, needs: ['rbx-repeat'] },

    { key: 'rbx-list-column', site: 'rbx', group: 'Trades list', words: 'Win/loss column', needs: ['rbx-win-value'] }, // (the Value's win/loss: src/roblox/trades/trades-list.js)
    { key: 'rbx-list-search', site: 'rbx', group: 'Trades list', words: 'Search trades by items or names' },
    { key: 'rbx-list-ago', site: 'rbx', group: 'Trades list', words: 'How long ago' },
    { key: 'rbx-list-buttons', site: 'rbx', group: 'Trades list', words: 'Decline and Cancel buttons' },
    { key: 'rbx-preview', site: 'rbx', group: 'Trades list', words: 'Trade preview on hover' },
    { key: 'rbx-hide-rt-pill', site: 'rbx', group: 'Trades list', words: "Hide RoUtility extension's red button" },

    // the Robux in the trade pages' totals: USD a thousand Robux, yours as you give them and theirs as you get them
    // (src/roblox/trades/trade-values.js)
    { key: 'robux-rate', site: 'rbx', group: 'Robux', words: 'Robux rate, $ per 1,000', num: { def: 3.8, min: 0.01, max: 100, step: 0.01 }, needs: ['usd', 'rbx-routility'] },
    { key: 'robux-rate-in', site: 'rbx', group: 'Robux', words: 'Robux receiving rate, $ per 1,000', num: { def: 3.8, min: 0.01, max: 100, step: 0.01 }, needs: ['usd', 'rbx-routility'] },
    { key: 'robux-before-tax', site: 'rbx', group: 'Robux', words: 'Count received Robux before tax', off: false },

    // Roblox profiles
    { key: 'pf-values', site: 'pf', group: 'Profiles', words: 'Values under the username' },
    { key: 'pf-link', site: 'pf', group: 'Profiles', words: "↗ to Rolimon's after the username" },
    { key: 'pf-trade', site: 'pf', group: 'Profiles', words: 'Trade Items button' },
    { key: 'pf-trade-tab', site: 'pf', group: 'Profiles', words: 'Trade button opens a new tab' },

    // Roblox item pages (src/roblox/pages/roblox-item.js): the item's Value and USD on its own page ("excluding rap"), a
    // Trade button by each reseller, and a ↗ after the item's name and after each reseller's
    { key: 'it-link', site: 'item', group: 'Item pages', words: "↗ to Rolimon's after the item's name" },
    { key: 'it-values', site: 'item', group: 'Item pages', words: 'Value and USD' },
    { key: 'it-trade', site: 'item', group: 'Item pages', words: 'Trade button by each reseller' },
    { key: 'it-player', site: 'item', group: 'Item pages', words: "↗ to Rolimon's by each reseller" },

    { key: 'notify', site: 'alerts', group: 'Trade notifications', words: 'Trade notifications' },
    { key: 'notify-received', site: 'alerts', group: 'Trade notifications', words: 'Received', needs: ['notify'] },
    { key: 'notify-sent', site: 'alerts', group: 'Trade notifications', words: 'Sent', off: false, needs: ['notify'] },
    { key: 'notify-completed', site: 'alerts', group: 'Trade notifications', words: 'Completed', needs: ['notify'] },
    { key: 'notify-declined', site: 'alerts', group: 'Trade notifications', words: 'Declined', off: false, needs: ['notify'] },
    // Three kinds of their own: pick (words to choose from, the first at first), amount (Robux, 0 at first: none) and
    // ids (items left out, by their asset id: a dynamic head by its old face's, as Rolimon's and RoUtility list it).
    { key: 'alert-roli', site: 'alerts', group: "Rolimon's value changes", words: "Rolimon's value changes", pi: true },
    { key: 'alert-roli-items', site: 'alerts', group: "Rolimon's value changes", words: 'Items', pick: [['mine', 'My items'], ['all', 'All items']], needs: ['alert-roli'], pi: true },
    { key: 'alert-roli-changes', site: 'alerts', group: "Rolimon's value changes", words: 'Changes', pick: [['both', 'Both'], ['rises', 'Rises'], ['drops', 'Drops']], needs: ['alert-roli'], pi: true },
    { key: 'alert-roli-projected', site: 'alerts', group: "Rolimon's value changes", words: 'Becomes projected', needs: ['alert-roli'], pi: true },
    { key: 'alert-roli-min', site: 'alerts', group: "Rolimon's value changes", words: 'Min value', amount: { max: 1e11 }, needs: ['alert-roli'], pi: true },
    { key: 'alert-roli-skip', site: 'alerts', group: "Rolimon's value changes", words: 'Leave out', ids: { max: 300 }, needs: ['alert-roli'], pi: true },
    { key: 'alert-rt', site: 'alerts', group: 'RoUtility value changes', words: 'RoUtility value changes', pi: true },
    { key: 'alert-rt-items', site: 'alerts', group: 'RoUtility value changes', words: 'Items', pick: [['mine', 'My items'], ['all', 'All items']], needs: ['alert-rt'], pi: true },
    { key: 'alert-rt-changes', site: 'alerts', group: 'RoUtility value changes', words: 'Changes', pick: [['both', 'Both'], ['rises', 'Rises'], ['drops', 'Drops']], needs: ['alert-rt'], pi: true },
    { key: 'alert-rt-min', site: 'alerts', group: 'RoUtility value changes', words: 'Min value', amount: { max: 1e11 }, needs: ['alert-rt'], pi: true },
    { key: 'alert-rt-skip', site: 'alerts', group: 'RoUtility value changes', words: 'Leave out', ids: { max: 300 }, needs: ['alert-rt'], pi: true },
    { key: 'alert-sales', site: 'alerts', group: 'Sales of your items', words: 'Sales of your items', off: false, pi: true },
    { key: 'alert-sales-min', site: 'alerts', group: 'Sales of your items', words: 'Min value', amount: { max: 1e11 }, needs: ['alert-sales'], pi: true },
    { key: 'alert-sales-skip', site: 'alerts', group: 'Sales of your items', words: 'Leave out', ids: { max: 300 }, needs: ['alert-sales'], pi: true },
  ];
  const BY = new Map(LIST.map((s) => [s.key, s]));

  let stored = {}; // settings:v1 (the ones switched off)
  let usdOff = false;
  let src = 'rolimons';
  let read = false;
  const watchers = [];

  function raw(key) {
    if (key === 'usd') return !usdOff;
    if (key === 'values') return true;
    const s = BY.get(key);
    if (s && (s.num || s.pick || s.amount || s.ids)) return true;
    if (s && s.off === false) return stored[key] === true; // (off at first)
    return stored[key] !== false;
  }
  function num(key) {
    const s = BY.get(key);
    if (!s || !s.num) return NaN;
    const v = stored[key];
    return typeof v === 'number' && Number.isFinite(v) && v >= s.num.min && v <= s.num.max ? v : s.num.def;
  }
  // the alerts' kinds (rb-alerts): a pick's word ('mine'), an amount (Robux, 0: none), the ids left out (asset ids, as text)
  function pick(key) {
    const s = BY.get(key);
    if (!s || !s.pick) return undefined;
    return s.pick.some(([v]) => v === stored[key]) ? stored[key] : s.pick[0][0];
  }
  function amount(key) {
    const s = BY.get(key);
    if (!s || !s.amount) return NaN;
    const v = stored[key];
    return Number.isSafeInteger(v) && v > 0 && v <= s.amount.max ? v : 0;
  }
  const idsIn = (v, most) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && /^\d{1,20}$/.test(x)))].slice(0, most) : []);
  function ids(key) {
    const s = BY.get(key);
    return s && s.ids ? idsIn(stored[key], s.ids.max) : [];
  }
  function on(key, seen) {
    const s = BY.get(key);
    if (!s || !raw(key)) return !s ? true : false;
    seen = seen || new Set();
    if (seen.has(key)) return true;
    seen.add(key);
    return (s.needs || []).every((k) => on(k, seen));
  }
  const ROUTILITY = { roli: 'roli-routility', rbx: 'rbx-routility', pf: 'rbx-routility', item: 'rbx-routility' };
  function usd(site) {
    return on('usd') && (!ROUTILITY[site] || on(ROUTILITY[site]));
  }
  function source(site) {
    return ROUTILITY[site] && !on(ROUTILITY[site]) ? 'rolimons' : src;
  }
  // every key's on(), and whose values on each site: what a change is measured against
  function snapshot() {
    const m = new Map(LIST.map((s) => [s.key, s.num ? num(s.key) : s.pick ? pick(s.key) : s.amount ? amount(s.key) : s.ids ? ids(s.key).join() : on(s.key)]));
    m.set('values', src + '|' + source('roli') + '|' + source('rbx'));
    return m;
  }
  function mark() {
    const html = globalThis.document && document.documentElement;
    if (!html) return;
    const off = LIST.filter((s) => !s.choice && !s.num && !s.pick && !s.amount && !s.ids && s.off !== false && !on(s.key)).map((s) => s.key);
    if (off.length) html.setAttribute('data-rb-off', off.join(' '));
    else html.removeAttribute('data-rb-off');
    const onNow = LIST.filter((s) => s.off === false && on(s.key)).map((s) => s.key);
    if (onNow.length) html.setAttribute('data-rb-on', onNow.join(' '));
    else html.removeAttribute('data-rb-on');
    if (read) html.setAttribute('data-rb-settings', '');
  }
  function take(o) {
    stored = o && o[KEY] && typeof o[KEY] === 'object' && !Array.isArray(o[KEY]) ? o[KEY] : {};
    usdOff = !!o && o[USD_OFF] === true;
    src = o && o[SRC] === 'routility' ? 'routility' : 'rolimons';
  }

  let isReady;
  const ready = new Promise((r) => (isReady = r));
  RB.whenAgreed(() => { // (src/agree/gate.js: nothing read, and nothing written on the page, before the person agrees)
  try {
    const use = (o) => {
      take(o);
      read = true;
      mark();
      isReady();
    };
    const first = RB.firstSwitches(); // (the public copy, on a site's page: they came with the person's yes)
    if (first) use(first);
    else chrome.storage.local.get([KEY, USD_OFF, SRC]).then(
      use,
      () => {
        read = true;
        mark();
        isReady();
      }
    );
    RB.hear(chrome.storage.onChanged, (changes, area) => {
      if (area !== 'local' || !(changes[KEY] || changes[USD_OFF] || changes[SRC])) return;
      const before = snapshot();
      if (changes[KEY]) stored = changes[KEY].newValue && typeof changes[KEY].newValue === 'object' ? changes[KEY].newValue : {};
      if (changes[USD_OFF]) usdOff = changes[USD_OFF].newValue === true;
      if (changes[SRC]) src = changes[SRC].newValue === 'routility' ? 'routility' : 'rolimons';
      const after = snapshot();
      const changed = new Set([...after.keys()].filter((k) => after.get(k) !== before.get(k)));
      if (!changed.size) return;
      mark();
      for (const fn of watchers.slice()) {
        try {
          fn(changed);
        } catch (e) {}
      }
    });
  } catch (e) {
    read = true; // (the extension was reloaded under the page: as it was drawn)
    isReady();
  }
  mark();
  });

  function watch(fn) {
    watchers.push(fn);
  }

  // the tab loaded again when one of these keys' on() differs from the page as drawn
  let drawn = null;
  const reloadKeys = new Set();
  let reloadKeep = false;
  function stale() {
    return !reloadKeep && [...reloadKeys].some((k) => drawn && drawn.get(k) !== snapshot().get(k));
  }
  function reloadShown() {
    if (stale() && document.visibilityState === 'visible') location.reload();
  }
  function reloadOn(keys, keep) {
    if (keep) reloadKeep = true;
    const first = !reloadKeys.size;
    for (const k of keys) reloadKeys.add(k);
    if (!first) return;
    ready.then(() => {
      drawn = snapshot();
      watch(reloadShown);
      document.addEventListener('visibilitychange', reloadShown);
    });
  }

  // a setting's new value (the pop-up: src/popup/settings-rows.js; the first two in their own keys). One
  // write after another: each reads what's stored and writes it back, so two at once would lose the first.
  let writing = Promise.resolve();
  function set(key, value) {
    const run = writing.then(() => write(key, value));
    writing = run.catch(() => {});
    return run;
  }
  async function write(key, value) {
    if (key === 'usd') return value ? chrome.storage.local.remove(USD_OFF) : chrome.storage.local.set({ [USD_OFF]: true });
    if (key === 'values') return chrome.storage.local.set({ [SRC]: value === 'routility' ? 'routility' : 'rolimons' });
    const was = (await chrome.storage.local.get(KEY))[KEY];
    const now = was && typeof was === 'object' && !Array.isArray(was) ? Object.assign({}, was) : {}; // (anything else: as at first)
    const s = BY.get(key);
    if (s && s.num) {
      const v = Number(value);
      if (!Number.isFinite(v) || v < s.num.min || v > s.num.max || v === s.num.def) delete now[key];
      else now[key] = v;
    } else if (s && s.pick) {
      if (!s.pick.some(([v]) => v === value)) return; // (not one of its words: as it was)
      if (value === s.pick[0][0]) delete now[key];
      else now[key] = value;
    } else if (s && s.amount) {
      const v = Number(value);
      if (!Number.isSafeInteger(v) || v < 0 || v > s.amount.max) return;
      if (v) now[key] = v;
      else delete now[key];
    } else if (s && s.ids) {
      const v = idsIn(value, s.ids.max);
      if (v.length) now[key] = v;
      else delete now[key];
    } else if (s && s.off === false) {
      if (value) now[key] = true;
      else delete now[key];
    } else if (value) delete now[key];
    else now[key] = false;
    return Object.keys(now).length ? chrome.storage.local.set({ [KEY]: now }) : chrome.storage.local.remove(KEY);
  }
  function reset() {
    // (every switch and number as at first; whose values stay as chosen, and the alerts' items left out: a list, not a switch)
    const run = writing.then(async () => {
      const was = (await chrome.storage.local.get(KEY))[KEY];
      const keep = {};
      for (const s of LIST) if (s.ids && was && typeof was === 'object' && idsIn(was[s.key], s.ids.max).length) keep[s.key] = idsIn(was[s.key], s.ids.max);
      if (!Object.keys(keep).length) return chrome.storage.local.remove([KEY, USD_OFF]);
      await chrome.storage.local.remove(USD_OFF);
      return chrome.storage.local.set({ [KEY]: keep });
    });
    writing = run.catch(() => {});
    return run;
  }

  return { SITES, LIST, ready, on, raw, num, pick, amount, ids, usd, source, watch, reloadOn, set, reset, get values() { return src; } };
})();
