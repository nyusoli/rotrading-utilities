// The background's part of the agree screen: opens it when the extension is installed, or when its words change.
(function () {
  const A = RB.agreement;

  chrome.runtime.onInstalled.addListener((d) => {
    const why = d && d.reason;
    if (why !== 'install' && why !== 'update') return; // (the browser's own updates)
    A.ready.then(() => {
      if (A.state() !== 'none') return;
      chrome.tabs.create({ url: chrome.runtime.getURL('src/agree.html' + (why === 'update' ? '#update' : '')) }).catch(() => {});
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
