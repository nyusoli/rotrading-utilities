// Tells the background which trades you answered or sent yourself on Roblox's pages, so you get no notification about
// your own click. It sees only the addresses of the page's own requests (PerformanceObserver), and asks nothing.

// In detail:
//
// What the player does with their trades on Roblox's trade pages, told to the background for the trade notifications
// (src/background/trade-notifications.js): a trade they declined or cancelled themselves, with Roblox's buttons or ours,
// so it's never told as one the other player declined (Roblox's answers don't say whose decline it was), and a trade or
// counter just sent, so the next look comes at once. Roblox's own are read from the browser's record of the page's
// requests (PerformanceObserver: addresses only), which leaves out those of extensions: ours from RBX.decline's answer
// (src/roblox/trades/trade-reader.js, loaded before), another extension's button isn't seen. Nothing is asked or changed
// here.
RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(function () {
  'use strict';
  const S = globalThis.RB && globalThis.RB.settings;
  if (!S || typeof PerformanceObserver !== 'function') return;
  const DID = /^https:\/\/trades\.roblox\.com\/v\d\/trades\/(?:(\d{1,20})\/(decline|counter)|send)(?:[?#]|$)/;
  function tell(did, id) {
    try {
      chrome.runtime.sendMessage({ type: 'tradeDid', did, id }).catch(() => {});
    } catch (e) {} // (the extension was reloaded under the page)
  }
  function read(entries) {
    for (const e of entries) {
      const m = DID.exec(e.name);
      if (!m || e.responseStatus >= 400) continue; // (refused: Roblox's 403 with a fresh token comes before each first one)
      if (m[2] === 'decline') {
        if (S.on('notify-declined')) tell('declined', m[1]);
      } else if (S.on('notify-sent') || S.on('notify-declined')) tell('sent');
    }
  }
  const RBX = globalThis.RBX;
  if (RBX && typeof RBX.decline === 'function') {
    const decline = RBX.decline;
    RBX.decline = (id) =>
      decline(id).then((r) => {
        if (r && r.ok && S.on('notify-declined')) tell('declined', String(id));
        return r;
      });
  }
  S.ready.then(() => {
    new PerformanceObserver((list) => read(list.getEntries())).observe({ type: 'resource', buffered: true });
  });
})();
});
