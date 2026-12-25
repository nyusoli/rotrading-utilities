// The agree screen: in its own tab (src/agree/screen.html) and in the pop-up, until the person has agreed.
//
// RB.agreeLook only draws. The code after it is the logic, and knows the look only by its buttons' ids. An answer
// counts only from a person's own click or key press (isTrusted), so no script can agree for them.

// In detail:
//
// What the answer does is src/agree/gate.js's; this file shows the screen and keeps the answer.
//
// The buttons' ids: #agree, #decline, #again (back to the question after a no), #settings (the pop-up's, after a yes). A
// new look can't change what a click does. No button has the focus by itself, so a key pressed as the screen opens
// answers nothing.

RB.agreeLook = (() => {
  function el(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) e.setAttribute(k, v);
    e.append(...kids);
    return e;
  }
  const button = (id, words, kind) => el('button', { type: 'button', id, class: kind }, words);
  // the pictures: src/agree/pictures/
  const TAB = document.body.classList.contains('agree-tab'); // (src/agree/screen.html; else the pop-up, src/popup/)
  const AT = TAB ? 'pictures/' : '../agree/pictures/';
  const pic = (file, size, kind) => el('img', { src: AT + file, width: size, height: size, alt: '', class: kind, draggable: 'false' });
  const word = (w) => (w ? [el('strong', { class: w === 'No.' || w === 'Yes.' ? 'agree-good' : 'agree-note' }, w), ' '] : []);

  // The page with the extension's code, for the "Source code" links (empty: no link)
  const SOURCE = 'https://github.com/nyusoli/rotrading-utilities';
  const source = () => (SOURCE ? [el('a', { href: SOURCE, target: '_blank' }, 'Source code')] : []);

  const COOKIES = [
    "A login cookie keeps you signed in, and anyone who has yours can use your account. Your browser keeps it locked. Opening it takes a permission called \"cookies\", and this extension doesn't have it.",
    "When it asks Roblox for your trades, or Rolimon's for your ads, your browser adds the cookie itself. The extension only gets the answer.",
  ];
  // [picture, question, the answer in a word, the rest of it]
  const QUESTIONS = [
    ['password', 'Can it see my password?', 'No.', "It doesn't run on Roblox's login page, and never asks for it."],
    ['trade', 'Can it trade for me?', 'No.', 'It never accepts, sends or counters a trade. It declines or cancels one, or removes your ad, only when you click and confirm.'],
    ['track', 'Does it track me?', 'No.', 'It has no tracking and no analytics, and your data is never sold.'],
    ['profit', 'Is it non-profit?', 'Yes.', "It's free, has no advertising and earns nothing."],
    ['open', 'Is it open source?', 'Yes.', 'All of its code is public, under the MIT license. None of it is hidden or scrambled.'],
    ['scan', 'Can I check it myself?', 'Yes.', 'Read the code, or give it to any AI agent and ask it to look for security problems.'],
    ['update', 'Will I be told about updates?', 'When it matters.', 'Your browser installs updates by itself, without a notice. If one changes what this extension reads, keeps or sends, this screen comes back, and nothing runs until you agree again.'],
    ['keep', 'What does it keep?', '', 'On this computer: your settings, blocked list, ad history, copies of your trades and your Roblox id. Players you look up are forgotten after a day. The blocked list syncs if your browser does.'],
    ['read', 'What does it read?', '', "Rolimon's pages, and Roblox's trade, profile and item pages, when you open them. Your trades, items and ads, and the items of players you trade with or look up. New trades and value changes, every minute your browser is open."],
  ];
  // [logo, who, whether a cookie goes there, what it gets]
  const WHO = [
    ['roblox', 'Roblox', true, 'Asked for your trades every minute, your items, and those of players you trade with or look up.'],
    ['rolimons', "Rolimon's", true, 'Asked for your ads. Gets the ids of players you block.'],
    ['routility', 'RoUtility', false, 'Gets the ids of players and items you look up.'],
    ['ours', 'Our server', false, 'Gets the ids of ad posters, yours too, and of players you block. Asked for value changes every minute.'],
  ];
  const WHO_NOTE = "An id is the number in a profile's link. Each site sees your IP address, as any site does.";

  const NEW = 'New: players you look up are forgotten after a day.'; // (what this VERSION of the gate's changed, for who agreed before)

  // the question. update: the extension was updated, or its words have changed since a yes
  const ask = ({ update }) => [
    el('div', { class: 'agree-in agree-cookies' },
      el('h1', {}, 'Does RoTrading\u00a0Utilities use cookies?'),
      el('p', { class: 'agree-answer' }, ...word('No.'), 'It never reads, saves or sends a cookie, from any site.'),
      el('div', { class: 'agree-more' }, ...COOKIES.map((t) => el('p', {}, t)))),
    el('div', { class: 'agree-in agree-questions' },
      ...QUESTIONS.map(([name, q, short, rest]) => el('section', {}, pic(name + '.webp', 120, 'agree-pic'),
        el('div', {}, el('h2', {}, q), el('p', {}, ...word(short), rest, ...(name === 'open' && SOURCE ? [' ', ...source()] : [])))))),
    el('div', { class: 'agree-in agree-who' },
      el('h2', {}, 'Who gets what?'),
      el('ul', {}, ...WHO.map(([logo, name, cookie, what]) => el('li', {}, pic(logo + '.svg', 28, 'agree-logo'),
        el('div', {}, el('h3', {}, name), el('p', {}, el('strong', { class: cookie ? 'agree-note' : 'agree-good' }, cookie ? 'Its own cookie, from your browser.' : 'No cookie.'), ' ', what))))),
      el('p', {}, WHO_NOTE)),
    el('div', { class: 'agree-foot' },
      el('div', { class: 'agree-in' },
        button('agree', 'Agree and start', 'agree-yes'), button('decline', 'No thanks', 'agree-no'),
        el('a', { href: '../../PRIVACY.md', target: '_blank' }, 'Privacy policy'), ...source(), // (the pop-up has no room for the second)
        el('p', {}, update ? NEW + ' It stays off until you agree. Your lists and settings are still here.' : 'It does nothing until you agree.'))),
  ];
  const end = (title, words, ...more) => [el('div', { class: 'agree-end' }, el('h1', {}, title), el('p', {}, words), ...more)];
  const declined = ({ popup }) => end('It stays off', popup ? 'Changed your mind? Go back and agree.' : "Changed your mind? Click the extension's icon, any time.", button('again', 'Go back', 'agree-no'));
  const yes = ({ popup }) => end("It's on", "Refresh any Rolimon's or Roblox page you have open.", ...(popup ? [button('settings', 'Open settings', 'agree-yes')] : []));
  const failed = () => el('p', { class: 'agree-failed', role: 'alert' }, "Couldn't save your answer. Try again.");
  return { ask, no: declined, yes, failed };
})();

(function () {
  const A = RB.agreement;
  const POPUP = !document.body.classList.contains('agree-tab');
  if (RB.PUBLIC === false) return;

  let root = null;
  let view = null; // 'ask', 'no' or 'yes'
  let busy = false;

  // the pop-up's settings, made under the screen as the yes is taken: out of reach until it's closed
  function under(on) {
    for (const e of document.body.children) if (e !== root) e.inert = on;
  }
  function show(next, failed) {
    view = next;
    if (!root) {
      root = document.createElement('main');
      root.addEventListener('click', click);
      document.body.append(root);
    }
    root.className = 'agree agree-' + view;
    const update = A.older() || location.hash === '#update';
    root.replaceChildren(...RB.agreeLook[view]({ popup: POPUP, update }), ...(failed ? [RB.agreeLook.failed()] : []));
    under(true);
  }
  function close() {
    under(false);
    root.remove();
    root = view = null;
  }

  function click(ev) {
    if (!ev.isTrusted) return; // (a script's click never answers)
    const button = ev.target.closest('button');
    if (!button || busy) return;
    if (button.id === 'agree') say(true);
    else if (button.id === 'decline') say(false);
    else if (button.id === 'again') show('ask');
    else if (button.id === 'settings') close();
  }
  async function say(yes) {
    busy = true;
    try {
      await A.answer(yes);
      show(yes ? 'yes' : 'no');
    } catch (e) {
      show('ask', true); // (not kept: nothing has started)
    }
    busy = false;
  }

  A.ready.then(() => {
    if (A.state() !== 'yes') show('ask'); // (after an earlier no too: they came back to it)
    else if (!POPUP) show('yes');
  });
  // (answered in the other window: the tab and the pop-up can both be open)
  A.watch((state) => {
    if (busy || !root) return;
    if (state === 'yes' && view !== 'yes') show('yes');
    else if (state === 'no' && view === 'ask') show('no');
    else if (state !== 'yes' && view === 'yes') show('ask');
  });
})();
