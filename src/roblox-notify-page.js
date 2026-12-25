// Tells the background about trades you answer or send yourself on Roblox, so you get no notification about your own click.
RB.whenAgreed(() => { // (src/agree.js: nothing before the person agrees)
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
