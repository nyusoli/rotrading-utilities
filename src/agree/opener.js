// The background's part of the agree screen: opens it once in a tab when the extension is installed, or updated with
// new words, and shows a "!" on the icon while there's no answer. After a no it never opens by itself again.

// In detail:
//
// Imported by src/background/service-worker.js in the public copy only.
//
// After an update with new words the screen says so (src/agree/screen.html#update). After a no it's still in the pop-up,
// behind the toolbar's icon. While it isn't a yes there's no alarm, the ones an older version left included.

(function () {
  const A = RB.agreement;

  chrome.runtime.onInstalled.addListener((d) => {
    const why = d && d.reason;
    if (why !== 'install' && why !== 'update') return; // (the browser's own updates)
    A.ready.then(() => {
      if (A.state() !== 'none') return;
      chrome.tabs.create({ url: chrome.runtime.getURL('src/agree/screen.html' + (why === 'update' ? '#update' : '')) }).catch(() => {});
    });
  });

  function show() {
    const state = A.state();
    chrome.action.setBadgeText({ text: state === 'none' ? '!' : '' }).catch(() => {});
    if (state === 'none') chrome.action.setBadgeBackgroundColor({ color: '#0084dd' }).catch(() => {});
    if (state !== 'yes') chrome.alarms.clearAll().catch(() => {});
  }
  A.ready.then(show);
  A.watch(show);
})();
