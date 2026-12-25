// The points of the USD line on Rolimon's charts: asks the background for RoUtility's daily record (`usdHistory`) and
// leaves them on <html data-rb-usd-chart>. src/rolimons/page-world/page-usd-chart.js draws the line. Asked only once
// the line is switched on in a chart.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(function () {
  const m = /^\/(player|item|bundle|history)\/(\d{1,20})(?:\/|$)/.exec(location.pathname);
  if (!m) return;
  const ATTR = 'data-rb-usd-chart'; // (src/rolimons/page-world/page-usd-chart.js)
  const ASSET = 'data-rb-usd-asset'; // (src/rolimons/page-world/page-usd-chart.js: a face's old asset id, on its bundle's page)
  const WANT = 'data-rb-usd-want'; // (src/rolimons/page-world/page-usd-chart.js: the USD line turned on)
  const PLAYER = m[1] === 'player' || m[1] === 'history';
  const put = (text) => {
    const html = document.documentElement;
    if (!html) return document.addEventListener('DOMContentLoaded', () => put(text), { once: true });
    if (html.getAttribute(ATTR) !== text) html.setAttribute(ATTR, text);
  };
  const TRIES = 3;
  const SOON = 1000; // (the message didn't reach the background: it was starting, say)
  const LATER = 65e3; // (it found nothing: src/background/service-worker.js reads that again only after its HIST_WAIT, 60 s)
  let record = null; // (RoUtility's points, once they came)
  let live = null; // (a player's page: the USD in their stats)
  const DAY = 864e5;
  const show = () => {
    const out = { page: m[2], points: record || [] };
    if (record && record.length && live !== null) out.live = [Math.floor(Date.now() / DAY) * DAY, live];
    put(JSON.stringify(out));
  };
  const none = () => {
    record = null;
    show();
  };
  let asked = false;
  const ask = (kind, id) => {
    if (asked) return;
    asked = true;
    let tries = 0;
    // (still to be shown: the USD switched off meanwhile asks nothing more)
    const again = (wait) => tries < TRIES && !!setTimeout(() => RB.usd.shown() && RB.settings.on('roli-usd-chart') && send(), wait);
    const send = () => {
      tries++;
      try {
        chrome.runtime.sendMessage({ type: 'usdHistory', kind, id }).then(
          (r) => {
            if (r && r.ok && Array.isArray(r.points)) {
              record = r.points;
              return show();
            }
            none();
            if (!(r && r.why === 'bad')) again(LATER);
          },
          () => again(SOON) || none()
        );
      } catch (e) {} // (the extension was reloaded under the page)
    };
    send();
  };
  // the USD line left on in this kind of chart
  function wanted() {
    const html = document.documentElement;
    if (html && html.hasAttribute(WANT)) return true;
    let all = null;
    try {
      all = JSON.parse(localStorage.getItem('rb-chart-lines'));
    } catch (e) {}
    const kinds = PLAYER ? ['player'] : ['item-history', 'item-value'];
    return !!all && kinds.some((k) => all[k] && all[k].USD === true);
  }
  const watch = new MutationObserver(look);
  function look() {
    if (!wanted()) return;
    if (m[1] !== 'bundle') {
      watch.disconnect();
      return ask(PLAYER ? 'player' : 'item', m[2]);
    }
    // a face's bundle: once its old asset id is known (a bundle that was never a face has none: nothing is asked)
    const id = document.documentElement && document.documentElement.getAttribute(ASSET);
    if (!id) return;
    watch.disconnect();
    ask('item', id);
  }
  RB.settings.reloadOn(['roli-usd-chart']);
  RB.usd.ready.then(() => {
    if (!RB.usd.shown() || !RB.settings.on('roli-usd-chart')) return; // (RB.usd.ready comes after the settings are read)
    if (m[1] === 'player')
      RB.usd.onPlayer((usd) => {
        live = usd;
        if (record) show();
      });
    watch.observe(document, { subtree: true, attributes: true, attributeFilter: [ASSET, WANT] });
    look();
  });
})();
});
