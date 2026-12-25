// Which Roblox account is signed in to Rolimon's: { id, name }, or null. Read from the profile link in Rolimon's own
// top bar, never from a cookie. Each account has its own blocked list.

// In detail:
//
// Nothing is blocked while logged out: the blocked list belongs to the account. The profile link ("/player/<id>") shows
// only when logged in, the name beside it. Rolimon's fills the bar in a script right after the bar itself, before the
// rest of the page (its ads) is read, so the account is known before any ad shows. No cookie is read.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.readAccount = function () {
  const link = document.querySelector(RB.SEL.accountProfileLink);
  if (!link || link.classList.contains('d-none')) return null;
  const id = RB.playerIdFromHref(link.getAttribute('href'));
  if (!id) return null;
  const nameEl = document.querySelector(RB.SEL.accountName);
  return { id, name: nameEl ? nameEl.textContent.trim() : '' };
};
});
