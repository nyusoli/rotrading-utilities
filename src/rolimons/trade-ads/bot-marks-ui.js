// Draws the two marks beside a poster's name: the warning triangle and the ad count's pill, with their tooltips.
// BOT_TIERS says from which number of botted ads each warning shows, BADGE_TIERS the pill's colours.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.markui = (function () {

  const BOT_TIERS = [
    { at: 400, name: 'Ad Bot', color: 'rgb(240, 56, 66)' },
    { at: 200, name: 'Probably an Ad Bot', color: 'rgb(255, 104, 28)' },
    { at: 100, name: 'Possibly an Ad Bot', color: 'rgb(255, 212, 38)' },
    { at: 30, name: 'Conceivably an Ad Bot', color: 'rgb(255, 241, 168)' },
  ];
  const BADGE_TIERS = [
    { at: 10000, words: '10K+', color: 'rgb(186, 150, 255)' },
    { at: 1000, words: '1K+', color: 'rgb(96, 170, 255)' },
    { at: 100, words: '100+', color: 'rgb(64, 214, 140)' },
    { at: 10, words: '10+', color: 'rgb(178, 186, 198)' },
  ];
  const tierOf = (list, n) => (typeof n === 'number' ? list.find((t) => n >= t.at) || null : null);
  const UNDER_TEN = 'rgb(134, 142, 150)'; // (an exact count under the lowest tier)
  const commas = RB.commas;

  // What to show for a player: { bot: { score, gap, tier }?, badge: { words, color, exact?, least? }?, roli: tier?, n30?,
  // count? } or null. (badge.least: the faded minimum while the exact count isn't read.)
  function marksOf(id) {
    return summary(RB.marks.get(id));
  }
  // (the same from a mark itself: the Blocked list's, src/rolimons/blocked-list/blocked-stats.js and src/rolimons/blocked-list/blocked-window.js)
  function summary(m) {
    if (!m) return null;
    const out = { n30: m.n30, count: m.count, badgeRead: m.badge !== undefined };
    const roli = tierOf(BADGE_TIERS, m.badge);
    out.roli = roli;
    if (m.count > 0) {
      const tier = tierOf(BADGE_TIERS, m.count);
      out.badge = { words: commas(m.count), color: tier ? tier.color : UNDER_TEN, exact: true };
    } else if (m.n30 > 0 && m.n30 > (roli ? roli.at : 0)) {
      const tier = tierOf(BADGE_TIERS, m.n30);
      out.badge = { words: commas(m.n30) + '+', color: tier ? tier.color : UNDER_TEN, least: m.n30 };
    } else if (roli) {
      out.badge = { words: roli.words, color: roli.color, least: roli.at };
    }
    if (m.roli) {
      const tier = tierOf(BOT_TIERS, m.roli[0]);
      if (tier) out.bot = { score: m.roli[0], gap: m.roli[1], tier };
    }
    return out;
  }

  // The warning triangle: a rounded triangle, the "!" cut out of it.
  const TRIANGLE =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" class="rb-tri">' +
    '<path fill="currentColor" fill-rule="evenodd" d="M10.27 3.5a2 2 0 0 1 3.46 0l8.66 15a2 2 0 0 1-1.73 3H3.34a2 2 0 0 1-1.73-3zM12 8.2a1.25 1.25 0 0 0-1.25 1.32l.3 5.2a.95.95 0 0 0 1.9 0l.3-5.2A1.25 1.25 0 0 0 12 8.2zm0 8.55a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"/></svg>';

  function every(gap) {
    if (!gap || gap <= 0) return null;
    if (gap < 120) return `An ad every ${Math.round(gap)}s`;
    let minutes = Math.round(gap / 60);
    if (minutes < 60) return `An ad every ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    minutes -= hours * 60;
    return `An ad every ${hours} hr` + (minutes > 0 ? ` ${minutes} min` : '');
  }

  // The tooltip's lines: [[words, colour?]], the first the title.
  function tipLines(kind, id) {
    const m = marksOf(id) || {};
    if (kind === 'bot' && m.bot) {
      const lines = [[m.bot.tier.name, m.bot.tier.color], [`${commas(m.bot.score)} potentially botted ads detected recently`]];
      const often = every(m.bot.gap);
      if (often) lines.push([often]);
      return lines;
    }
    if (kind === 'badge' && m.badge && m.badge.exact) {
      const lines = [[`${m.badge.words} trade ad${m.count === 1 ? '' : 's'} created`, m.badge.color]];
      if (m.n30 !== undefined) lines.push([`${commas(m.n30)} in the last 30 days`]);
      return lines;
    }
    if (kind === 'badge' && m.badge) {
      const lines = [[`At least ${commas(m.badge.least)} trade ad${m.badge.least === 1 ? '' : 's'}`, m.badge.color]];
      if (m.n30 !== undefined) lines.push([`${commas(m.n30)} in the last 30 days`]);
      if (m.roli) lines.push([`Rolimon's badge: ${commas(m.roli.at)} trade ads posted`]);
      else lines.push([m.badgeRead ? "Rolimon's badge: none" : "Rolimon's badge: not read yet"]);
      lines.push(['Exact count not read yet']);
      return lines;
    }
    return null;
  }

  // --- the marks ---
  function piece(kind, id, cls, color, label) {
    // (its kind in data-rb-mark, never data-rb-tip: that one gets Rolimon's plain tooltip too (page-ads-and-values.js),
    // which showed the word "badge" for a moment as the mouse left)
    const e = RB.el('span', { class: 'rb-mark ' + cls, 'data-rb-mark': kind, 'data-rb-player': String(id), tabindex: '0', 'aria-label': label });
    e.style.setProperty('--rb-c', color);
    return e;
  }

  function build(id, m) {
    const box = RB.el('span', { class: 'rb-marks' });
    if (m.bot) {
      const b = piece('bot', id, 'rb-mark-bot', m.bot.tier.color, `${m.bot.tier.name}: ${commas(m.bot.score)} potentially botted ads detected recently`);
      b.innerHTML = TRIANGLE; // (the extension's own icon, never words from the page)
      box.append(b);
    }
    if (m.badge) {
      const one = m.badge.exact && m.count === 1;
      const cls = 'rb-mark-count' + (m.badge.exact ? '' : ' rb-mark-least');
      const label = m.badge.exact ? `${m.badge.words} trade ad${one ? '' : 's'}` : `At least ${commas(m.badge.least)} trade ads`;
      const c = piece('badge', id, cls, m.badge.color, label);
      c.textContent = m.badge.words + (one ? ' ad' : ' ads');
      box.append(c);
    }
    return box;
  }

  function draw(ad, p) {
    const all = marksOf(p.id);
    // (only the switched-on ones, before the signature: one switched off is then taken away)
    const m = all && { ...all, badge: RB.isOn('roli-ad-count') ? all.badge : undefined, bot: RB.isOn('roli-bot-warning') ? all.bot : undefined };
    const bot = m && m.bot;
    const sig = m && (m.badge || bot) ? [m.badge ? m.badge.words : '', bot ? bot.tier.at + ':' + bot.score : ''].join('|') : '';
    let el = ad.querySelector('.rb-marks');
    if (!sig) {
      if (el) el.remove();
      if (tip.target && !tip.target.isConnected) hide();
      return;
    }
    const name = ad.querySelector(RB.SEL.adPlayerLink); // (the marks go right after the name)
    if (!name) return;
    if (el && el.dataset.sig === sig && el.previousElementSibling === name) return;
    const fresh = build(p.id, m);
    fresh.dataset.sig = sig;
    if (el) el.remove();
    name.after(fresh);
    if (tip.target && !tip.target.isConnected) hide();
  }

  // --- the tooltip: one for the page, Rolimon's own classes ---
  const tip = { box: null, target: null };
  function show(target) {
    const lines = tipLines(target.dataset.rbMark, Number(target.dataset.rbPlayer));
    if (!lines) return;
    if (!tip.box) {
      tip.box = RB.el('div', { class: 'tooltip bs-tooltip-top rb-tip', role: 'tooltip' }, [RB.el('div', { class: 'arrow' }), RB.el('div', { class: 'tooltip-inner' })]);
    }
    const inner = tip.box.lastChild;
    inner.replaceChildren(
      ...lines.map(([words, color], i) => {
        const line = RB.el('div', { class: i === 0 ? 'rb-tip-title' : 'rb-tip-line', text: words });
        if (color) line.style.color = color;
        return line;
      })
    );
    tip.target = target;
    document.body.append(tip.box);
    const r = target.getBoundingClientRect();
    const b = tip.box.getBoundingClientRect();
    const above = r.top - b.height - 2 >= 0;
    tip.box.classList.toggle('bs-tooltip-top', above);
    tip.box.classList.toggle('bs-tooltip-bottom', !above);
    const left = Math.max(4, Math.min(window.innerWidth - b.width - 4, r.left + r.width / 2 - b.width / 2));
    tip.box.style.left = left + window.scrollX + 'px';
    tip.box.style.top = (above ? r.top - b.height : r.bottom) + window.scrollY + 'px';
    tip.box.querySelector('.arrow').style.left = Math.round(r.left + r.width / 2 - left - 6) + 'px';
    tip.box.classList.add('show');
  }
  function hide() {
    if (tip.box) tip.box.remove();
    tip.target = null;
  }
  const markOf = (e) => (e.target instanceof Element ? e.target.closest('.rb-mark') : null);
  document.addEventListener('mouseover', (e) => {
    const t = markOf(e);
    if (t && t !== tip.target) show(t);
    else if (!t && tip.target) hide();
  });
  document.addEventListener('focusin', (e) => {
    const t = markOf(e);
    if (t) show(t);
  });
  document.addEventListener('focusout', (e) => {
    if (markOf(e)) hide();
  });
  window.addEventListener('scroll', () => tip.target && hide(), { passive: true });

  return { draw, summary, BOT_TIERS, BADGE_TIERS, UNDER_TEN, TRIANGLE, tierOf };
})();
});
