// Works beside other trading extensions on Roblox: the same number isn't shown twice.
RB.whenAgreed(() => { // (src/agree.js: nothing before the person agrees)
globalThis.RBC = (function () {
  // (each one's mark on what it adds; Roblox's own elements don't carry them)
  const COPIES = ['.routility-injected', '.valueSpan', '.value-price-info', '[class*="rovalra-"]', '[class*="ropro-"]'];
  const NOT_THEIRS = ':not(' + COPIES.join(', ') + ')';
  const THEIRS = COPIES.concat([
    '[class*="routility-"]',
    '[class^="nte-"]',
    '[class*=" nte-"]',
    '[id^="nte-"]',
    '.value-price-label',
    '.icon-rolimons',
    '.flagBox',
    '.tradeListValuesBox',
    '#winLossStatsContainer',
  ]).join(', ');
  // right after `at` (null: first in its box), or after it with only other extensions' additions in between
  function rightAfter(el, at) {
    for (let e = el.previousElementSibling; e; e = e.previousElementSibling) {
      if (e === at) return true;
      if (!e.matches(THEIRS)) return false;
    }
    return at === null;
  }
  return { NOT_THEIRS, THEIRS, rightAfter };
})();
});
