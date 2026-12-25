// Starts everything on Rolimon's pages.
//
// Rolimon's draws and redraws its pages itself, so a MutationObserver watches the page. After any change RB.schedule()
// asks for one pass before the browser's next frame, and the pass calls each part's update(). A part only changes what
// isn't right yet, so its own changes don't start another pass, and one that throws leaves the others working. Start
// reading Rolimon's side here: pass() below is the list of its parts.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.account = null; // { id, name } of the logged-in account, or null
(function () {
  let accountId; // (undefined until the first pass: then the account's id, or null)
  let queued = false;

  RB.schedule = function () {
    if (queued) return;
    queued = true;
    requestAnimationFrame(pass); // (once a frame at most, before it's drawn; in a hidden tab, when it's shown)
  };

  function pass() {
    queued = false;
    const a = RB.readAccount();
    RB.account = a;
    const id = a ? a.id : null;
    if (id !== accountId) {
      accountId = id;
      RB.store.use(id).catch((e) => RB.toast("Couldn't load the blocked list", RB.saveError(e)));
      RB.list.refresh();
    }
    if (!RB.settingsRead) return; // (src/rolimons/look.js; the pass below comes as they're read)
    part(() => RB.list.ensureNavItem());
    part(() => RB.ads.apply());
    part(() => RB.robux.update());
    part(() => RB.dupes.update());
    part(() => RB.filter.lights());
    part(() => RB.history.update());
    part(() => RB.usd.update());
    part(() => RB.values.update());
    part(() => RB.itemPage.update()); // (an item's page: its USD amount once Chrome's storage has it; the rest is done as the page is read)
    part(() => RB.nft.update());
  }

  function part(run) {
    try {
      run();
    } catch (e) {
      console.error('[RoTrading Utilities]', e);
    }
  }

  RB.store.onChange(() => {
    RB.schedule();
    RB.list.refresh();
  });
  // (the whole document: at document_start there is no <body> yet)
  new MutationObserver(RB.schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    // (the ad counts on <html>, written in the page's world after a redraw; for the USD, the items in the creator's boxes,
    // in a player's inventory and in their Inventory History's day, written there too; whose inventory the calculator
    // shows, for the Not For Trade tags)
    attributeFilter: [RB.SEL.adCountsAttr, RB.SEL.tradeItemsAttr, RB.SEL.playerItemsAttr, RB.SEL.historyItemsAttr, RB.SEL.invPlayerAttr, RB.SEL.headAssetsAttr],
  });
  document.addEventListener('visibilitychange', RB.schedule);
  window.addEventListener('focus', RB.schedule);
  pass(); // (now: who is logged in, and their list starts loading)
  RB.settings.ready.then(() => pass()); // (the first full pass, as soon as the settings are read)
  RB.settings.watch(() => RB.schedule()); // (a switch changed: every part puts itself right)
})();
});
