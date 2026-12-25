// The pages with trade ads: Block or Unblock on every ad, See ads in place of Details, and blocked players' ads hidden.
//
// Blocked players' ads are first taken out of Rolimon's own list, so every page stays full
// (src/rolimons/page-world/page-ads-and-values.js, told who by <html data-rb-hide>). Hiding them here too is the
// fallback. Never on your own ads. Block and Unblock take a person's own click only (isTrusted): see onClick.

// In detail:
//
// The pages with trade ads (the latest ads, an item's, a bundle's, a player's: RB.SEL.adsPage): a Block button on every
// ad, and blocked players' ads hidden, or faded with an Unblock button while "Show blocked" is on. Never on the
// logged-in account's own ads (you can't block yourself). On a player's own trade ads page their ads always show,
// unfaded, with Unblock. Rolimon's draws the ads again on every page and filter change, so this runs again after each
// change (start.js) and only changes what isn't right yet. Blocked players' ads are taken out of Rolimon's list before
// it draws a page (src/rolimons/page-world/page-ads-and-values.js, told who by <html data-rb-hide>), so every page has
// 40 ads of everyone else and the page buttons count only those. Hiding them here as well is the fallback should that
// ever stop working. When every ad of the list (or, in the fallback, of the page) is from blocked players, a line says
// so.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.ads = (function () {
  let note = null;
  let countsText = null;
  let counts = new Map(); // user id -> their ads on every page of this list (src/rolimons/page-world/page-ads-and-values.js), or nothing yet
  let countsTotal = 0;

  // Each player's ads on every page of this list, as Rolimon's own filters leave it (before blocked players' ads are
  // taken out), or null when the page hasn't said (not a page with trade ads, or still loading).
  function readCounts() {
    const text = document.documentElement.getAttribute(RB.SEL.adCountsAttr);
    if (text === null) return null;
    if (text !== countsText) {
      countsText = text;
      counts = new Map();
      countsTotal = 0;
      for (const part of text.split(',')) {
        const [id, n] = part.split(':');
        if (id && n) {
          counts.set(Number(id), Number(n));
          countsTotal += Number(n);
        }
      }
    }
    return counts;
  }

  // How many ads the player has on every page of this list (all 50 pages of rolimons.com/trades, all of an item's);
  // null when the page hasn't said.
  function countOf(id) {
    return readCounts() === null ? null : counts.get(id) || 0;
  }
  const adsText = (n) => `${n.toLocaleString('en-US')} ad${n === 1 ? '' : 's'}`;

  // { id, name, named, avatar }: named false when the ad's name wasn't found (then name is the id, for the words only)
  function playerOf(ad) {
    const link = ad.querySelector(RB.SEL.adPlayerLink) || ad.querySelector(RB.SEL.adPlayerLinkAny);
    const id = link && RB.playerIdFromHref(link.getAttribute('href'));
    if (!id) return null; // (an ad without a player id gets no button)
    const nameLink = ad.querySelector(RB.SEL.adPlayerLink);
    const name = (nameLink ? nameLink.textContent : '').trim();
    const img = ad.querySelector(RB.SEL.adAvatar);
    const avatar = img ? img.getAttribute('data-src') || img.getAttribute('src') : null;
    return { id, name: name || String(id), named: !!name, avatar };
  }

  function setClass(el, cls, on) {
    if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
  }
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }
  const setAttr = RB.setAttr;

  function makeButton(ad) {
    const anchor = ad.querySelector('.rb-see-ads') || ad.querySelector(RB.SEL.adDetailsButton) || ad.querySelector(RB.SEL.adSendTradeButton);
    if (!anchor) return null;
    const btn = RB.el('a', { class: 'rb-block-btn rb-pill btn btn-flat-light-blue-sm shadow-none my-auto', href: '#', role: 'button' });
    btn.addEventListener('click', onClick);
    anchor.parentElement.insertBefore(btn, anchor);
    return btn;
  }

  // Only a person's own click (or Enter on the button) blocks or unblocks: a script's .click or a made-up event is never
  // isTrusted, so nothing else on Rolimon's page can change the blocked list
  function onClick(ev) {
    ev.preventDefault();
    ev.stopPropagation();
    if (!ev.isTrusted) return;
    const ad = ev.currentTarget.closest(RB.SEL.ad);
    const p = ad && playerOf(ad);
    if (!p) return;
    if (!RB.store.account()) {
      RB.toast('Not logged in', "Log in to Rolimon's to block players: your blocked list belongs to the Roblox account you log in with.", {
        label: 'Log in',
        run: () => (location.href = RB.SEL.verifyPath),
      });
      return;
    }
    if (RB.store.has(p.id)) RB.unblockPlayer(p.id);
    else RB.blockPlayer(p.id, p.name, p.avatar);
  }

  function apply() {
    if (!RB.SEL.adsPage.test(location.pathname)) return;
    const account = RB.store.account();
    const show = RB.filter.showing();
    const pagePlayer = RB.pagePlayer(); // (on a player's own trade ads page, the player whose page it is)
    // the players whose ads src/rolimons/page-world/page-ads-and-values.js takes out of Rolimon's pages: the blocked ones, unless Show blocked is on;
    // never the player whose own page it is
    const hideIds = account === null || show ? [] : RB.store.ids().filter((id) => id !== pagePlayer && id !== account);
    const fullPages = RB.isOn('roli-full-pages');
    setAttr(document.documentElement, RB.SEL.hideAttr, fullPages ? hideIds.sort((a, b) => a - b).join(',') : '');
    const blockOn = RB.isOn('roli-block');
    const inList = readCounts() === null ? 0 : countsTotal;
    const hiddenInList = hideIds.reduce((n, id) => n + (counts.get(id) || 0), 0);
    let total = 0;
    let hidden = 0;
    for (const ad of document.querySelectorAll(RB.SEL.ad)) {
      const p = playerOf(ad);
      if (!p) continue;
      total++;
      const mine = account !== null && p.id === account;
      const isBlocked = !mine && RB.store.has(p.id);
      const theirPage = p.id === pagePlayer; // (you came to see their ads: they show, blocked or not)
      if (isBlocked && p.named) RB.store.rename(p.id, p.name); // (never their id in place of the name kept)
      setClass(ad, 'rb-hidden', isBlocked && !show && !theirPage);
      setClass(ad, 'rb-faded', isBlocked && show && !theirPage);
      if (isBlocked && !show && !theirPage) hidden++;

      RB.marks.watch(ad, p.id); // (the ad badge and the bot warning by the name: bot-marks.js, bot-marks-ui.js)
      RB.markui.draw(ad, p);
      let btn = ad.querySelector('.rb-block-btn');
      swapDetails(ad, p, pagePlayer, mine);
      if (mine) {
        // your own ad: Repost by Rolimon's Remove, no Send Trade, See ads or Block
        if (btn) btn.remove();
        RB.history.ownAd(ad);
        continue;
      }
      RB.history.notOwn(ad);
      if (!blockOn && !isBlocked) {
        if (btn) btn.remove(); // (the Block button switched off: Unblock only, on a blocked player's ads)
        continue;
      }
      btn = btn || makeButton(ad);
      if (!btn) continue;
      // Unblock says how many of their ads show again, on every page of the list
      const n = isBlocked && !theirPage ? countOf(p.id) : null; // (on their own page their ads already show)
      setText(btn, !isBlocked ? 'Block' : n ? `Unblock (${adsText(n)})` : 'Unblock');
      setClass(btn, 'rb-red', !isBlocked);
      setClass(btn, 'rb-green', isBlocked);
      setClass(btn, 'rb-logged-out', !account);
      RB.tip(btn, !account ? "Log in to Rolimon's to block players" : isBlocked ? `Show ${p.name}'s trade ads again` : `Hide ${p.name}'s trade ads`);
    }
    showNote(total, hidden, inList, hiddenInList);
    // (no Show blocked on a player's own page: nothing is hidden there)
    RB.filter.update(Math.max(hidden, hiddenInList), pagePlayer !== null);
  }

  // "See ads" in place of Details, leading to the player's own trade ads page, on every ad but yours. Rolimon's Details
  // is only hidden, not removed. On a player's own trade ads page Details stays: See ads would lead back to the same
  // page.
  function swapDetails(ad, p, pagePlayer, mine) {
    const details = ad.querySelector(RB.SEL.adDetailsButton);
    let see = ad.querySelector('.rb-see-ads');
    if (!details || p.id === pagePlayer || mine || !RB.isOn('roli-see-ads')) {
      if (see) see.remove();
      if (details) setClass(details, 'rb-swapped', false);
      return;
    }
    if (!see) {
      see = RB.el('a', { class: 'rb-see-ads rb-pill btn btn-flat-light-blue-sm shadow-none my-auto', text: 'See ads' });
      details.parentElement.insertBefore(see, details);
    }
    setAttr(see, 'href', RB.SEL.playerAdsPath + p.id);
    RB.tip(see, `See all of ${p.name}'s trade ads`);
    setClass(details, 'rb-swapped', true);
  }

  // A line when every ad of the list is from blocked players (Rolimon's then shows no ads at all), or, should the pages
  // still hold blocked players' ads (the fallback), every ad of this page.
  function showNote(total, hidden, inList, hiddenInList) {
    const grid = document.querySelector(RB.SEL.adGrid);
    const all = inList > 0 && hiddenInList === inList;
    if (!grid || (!all && (total === 0 || hidden < total))) {
      if (note && note.isConnected) note.remove();
      return;
    }
    note = note || RB.el('div', { class: 'rb-page-note' });
    // (with Show blocked switched off, what's left to do: Blocked in the top bar, or nothing)
    const showBlocked = RB.isOn('roli-show-blocked');
    const theList = RB.isOn('roli-blocked-list');
    const them = inList === 1 ? 'it' : 'them';
    setText(
      note,
      all
        ? `All ${inList.toLocaleString('en-US')} trade ad${inList === 1 ? ' here is' : 's here are'} from players you blocked.` +
            (showBlocked ? ` Turn on Show blocked in the filters above to see ${them}.` : theList ? ' Unblock players from Blocked in the top bar to see their ads.' : '')
        : `All ${total} trade ads on this page are from players you blocked. Try the next page` +
            (showBlocked ? ', or turn on Show blocked in the filters above.' : '.')
    );
    if (note.nextElementSibling !== grid) grid.parentElement.insertBefore(note, grid);
  }

  return { apply, countOf };
})();

// Block and unblock, with the message at the bottom right and its Undo (also used by the Blocked list). (their numbers
// from the data server as they're blocked, the ones by their name on this ad, are kept with the block: the Blocked list
// shows whether they toned down since; src/rolimons/blocked-list/blocked-stats.js.)
RB.blockPlayer = async function (id, name, avatar) {
  try {
    await RB.store.block(id, name, 0, RB.isOn('roli-blocked-list') ? RB.blockStats.numbersOf(RB.marks.get(id)) : null);
  } catch (e) {
    RB.toast('Not blocked', RB.saveError(e));
    return;
  }
  if (avatar) RB.store.rememberAvatar(id, avatar);
  const text =
    id === RB.pagePlayer()
      ? `${name}'s trade ads are hidden everywhere except here, on their own trade ads page.`
      : RB.filter.showing()
        ? `${name}'s trade ads are faded while Show blocked is on.`
        : `${name}'s trade ads are hidden.`;
  RB.toast('Player blocked', text, {
    label: 'Undo',
    run: () => RB.unblockPlayer(id, true),
  });
};

RB.unblockPlayer = async function (id, quiet) {
  const e = RB.store.get(id);
  if (!e) return;
  try {
    await RB.store.unblock(id);
  } catch (err) {
    RB.toast('Not unblocked', RB.saveError(err));
    return;
  }
  if (quiet) return;
  const n = id === RB.pagePlayer() ? null : RB.ads.countOf(id); // (on their own page their ads showed already)
  RB.toast('Player unblocked', n ? `${e.name}'s ${n.toLocaleString('en-US')} trade ad${n === 1 ? '' : 's'} on this list ${n === 1 ? 'shows' : 'show'} again.` : `${e.name}'s trade ads show again.`, {
    label: 'Undo',
    run: () => RB.store.block(id, e.name, e.at, e.base).catch((err) => RB.toast('Not blocked', RB.saveError(err))),
  });
};
});
