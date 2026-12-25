// Which Roblox account is signed in to Rolimon's, read from Rolimon's own top bar. Each account has its own blocked list.
RB.whenAgreed(() => { // (src/agree.js: nothing before the person agrees)
RB.readAccount = function () {
  const link = document.querySelector(RB.SEL.accountProfileLink);
  if (!link || link.classList.contains('d-none')) return null;
  const id = RB.playerIdFromHref(link.getAttribute('href'));
  if (!id) return null;
  const nameEl = document.querySelector(RB.SEL.accountName);
  return { id, name: nameEl ? nameEl.textContent.trim() : '' };
};
});
