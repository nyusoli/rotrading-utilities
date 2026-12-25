// A player's profile on Roblox: a link to their Rolimon's page, what their items are worth on Rolimon's and RoUtility,
// and a Trade Items button. The worth is added up by the background (`roliPlayer`). Before Trade Items shows, Roblox
// is asked whether you can trade with them (read only).

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
(() => {
  if (globalThis.__rbProfile) return; // (once a page)
  globalThis.__rbProfile = true;

  const ICON_OPEN = // (src/roblox/trades/trade-values.js's: a box with an arrow out of it)
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14 3h7v7h-2.2V6.76l-8.02 ' +
    '8.02-1.56-1.56 8.02-8.02H14V3ZM5.5 5H11v2.2H5.7v11.1h11.1V13H19v5.5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 3 18.5v-11A2.5 2.5 ' +
    '0 0 1 5.5 5Z"/></svg>';
  const PATH = /^\/(?:[a-z]{2}(?:[-_][a-z]{2,4})?\/)?users\/([1-9]\d{0,19})\/profile\/?$/i;
  const NAME = /^@\w{1,20}$/;

  function playerId() {
    const m = PATH.exec(location.pathname);
    return m ? m[1] : null;
  }

  // Roblox's "@username" in the profile's header, or null
  function usernameSpan() {
    const head = document.querySelector('.user-profile-header');
    if (!head) return null;
    const own = head.querySelector('span.stylistic-alts-username');
    if (own && NAME.test((own.textContent || '').trim())) return own;
    // (its class changed: the header's first element that is "@username" and nothing else)
    for (const el of head.querySelectorAll('span, div')) {
      if (!el.children.length && NAME.test((el.textContent || '').trim())) return el;
    }
    return null;
  }

  // --- the settings (src/shared/settings.js): pf-link the ↗, pf-values the pills (RoUtility's only with the USD on for
  // Roblox: RB.settings.usd('pf')), pf-trade Trade Items. Off: not drawn, and nothing asked for it; nothing drawn until
  // they're read. A change shows at once.
  const S = RB.settings;
  const set = { read: false };

  let link = null;
  function place() {
    const id = playerId();
    const at = id && set.read && S.on('pf-link') && usernameSpan();
    if (!at) {
      if (link && link.isConnected) link.remove();
      return;
    }
    if (!link) {
      link = document.createElement('a');
      link.className = 'rb-pf-link';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.innerHTML = ICON_OPEN;
    }
    const href = 'https://www.rolimons.com/player/' + id;
    if (link.getAttribute('href') !== href) link.setAttribute('href', href);
    if (link.getAttribute('aria-label') !== "This player on Rolimon's") link.setAttribute('aria-label', "This player on Rolimon's");
    if (link.previousElementSibling !== at || link.parentElement !== at.parentElement) at.after(link);
    for (const other of document.querySelectorAll('a.rb-pf-link')) if (other !== link) other.remove(); // (one only)
  }

  // --- the pills: what's known of each player (by id), the settings, and the row under the @username ---
  const known = new Map(); // id: { roli: {state, value}, rt: {state, value} }, each read the first time it's to be shown
  const TRIES = 6; // (a busy answer is asked again 20 s later, so many times at most)
  const num = (n) => Math.round(n).toLocaleString('en-US');

  function ask(type, body, done) {
    try {
      chrome.runtime.sendMessage(Object.assign({ type }, body)).then(done, () => done(null));
    } catch (e) {
      done(null); // (the extension was reloaded under the page)
    }
  }

  // one site's number for a player: { state: 'wait' | 'done', value } (value null: none to show)
  function readRoli(id, p) {
    p.tries++;
    ask('roliPlayer', { id, usd: S.usd('pf') }, (r) => {
      if (r && r.ok === true) {
        p.state = 'done';
        p.value = typeof r.value === 'number' && Number.isFinite(r.value) && r.value >= 0 ? r.value : null;
      } else if (r && r.ok === false && r.why === 'busy' && p.tries < TRIES) {
        setTimeout(() => {
          // (asked again only while the pills are on; switched off meanwhile, forgotten, so on again reads it anew)
          if (set.read && S.on('pf-values')) return readRoli(id, p);
          const k = known.get(id);
          if (k && k.roli === p) delete k.roli;
        }, 20e3);
        return;
      } else {
        p.state = 'done';
        p.value = null;
      }
      soon();
    });
  }
  // (asked together with Rolimon's: the background reads the player's items once for both)
  function readRt(id, p) {
    p.tries++;
    ask('roliPlayer', { id, usd: true }, (r) => {
      if (r && r.ok === true && typeof r.usd === 'number' && r.stale !== true) {
        p.state = 'done';
        p.value = r.usd > 0 ? r.usd : null; // (RoUtility prices none of what they own: none to show)
        return soon();
      }
      if (p.state === 'wait') readRecord(id, p);
      if (r && r.ok === false && r.why === 'busy' && p.tries < TRIES)
        setTimeout(() => {
          if (set.read && S.on('pf-values') && S.usd('pf')) readRt(id, p);
        }, 20e3);
    });
  }
  function readRecord(id, p) {
    ask('usdHistory', { kind: 'player', id }, (r) => {
      if (p.state === 'done') return; // (the items' own came meanwhile)
      const last = r && r.ok === true && Array.isArray(r.points) && r.points.length ? r.points[r.points.length - 1] : null;
      const usd = last ? Number(last[1]) : NaN;
      p.state = 'done';
      p.value = Number.isFinite(usd) && usd > 0 ? usd : null;
      soon();
    });
  }
  // a site's number for a player, read the first time it's wanted (RoUtility's not while the USD is off)
  function about(id, src) {
    let k = known.get(id);
    if (!k) known.set(id, (k = {}));
    if (!k[src]) {
      k[src] = { state: 'wait', value: null, tries: 0 };
      (src === 'rt' ? readRt : readRoli)(id, k[src]);
    }
    return k[src];
  }

  let row = null;
  const pills = {};
  function pill(src) {
    if (pills[src]) return pills[src];
    const a = document.createElement('a');
    a.className = 'rb-pf-val';
    a.dataset.src = src;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    const ic = document.createElement('span');
    ic.className = 'rb-pf-ic';
    ic.innerHTML = src === 'rt' ? RB.ICON_ROUTILITY : RB.ICON_ROLIMONS;
    const n = document.createElement('span');
    n.className = 'rb-pf-num';
    a.append(ic, n);
    return (pills[src] = a);
  }
  function setAttr(el, name, value) {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }

  // the row of pills right under the @username's line (its own line in the header's column), or none
  function placeValues(id, at) {
    if (!id || !at || !set.read || !S.on('pf-values')) {
      if (row && row.isConnected) row.remove();
      return;
    }
    const show = { roli: about(id, 'roli'), rt: S.usd('pf') ? about(id, 'rt') : null };
    const order = S.source('pf') === 'routility' ? ['rt', 'roli'] : ['roli', 'rt'];
    const any = order.some((src) => show[src] && (show[src].state === 'wait' || show[src].value != null));
    if (!any) {
      if (row && row.isConnected) row.remove();
      return;
    }
    if (!row) {
      row = document.createElement('div');
      row.className = 'rb-pf-vals';
    }
    let i = 0;
    for (const src of order) {
      const a = pill(src);
      const p = show[src];
      if (!p || (p.state === 'done' && p.value == null)) {
        if (a.isConnected) a.remove();
        continue;
      }
      const text = p.state === 'wait' ? '…' : src === 'rt' ? '$' + num(p.value) : num(p.value);
      const n = a.lastChild;
      if (n.textContent !== text) n.textContent = text;
      setAttr(a, 'data-state', p.state);
      setAttr(a, 'href', src === 'rt' ? 'https://routility.io/player/' + id : 'https://www.rolimons.com/player/' + id);
      const site = src === 'rt' ? 'RoUtility' : "Rolimon's";
      const said = p.state === 'wait' ? 'being read' : text;
      setAttr(a, 'aria-label', 'Their value on ' + site + ': ' + said);
      if (row.children[i] !== a) row.insertBefore(a, row.children[i] || null); // (in the order wanted)
      i++;
    }
    const line = at.parentElement; // (the @username's own line: a <div> in the header's column)
    if (row.previousElementSibling !== line || row.parentElement !== line.parentElement) line.after(row);
    for (const other of document.querySelectorAll('.rb-pf-vals')) if (other !== row) other.remove(); // (one only)
  }

  // --- Trade Items, a button after Roblox's own buttons (Add Friend, Add Trusted Friend…), before its ⋯: a link to
  // Roblox's own trade page for the player (/users/<id>/trade, where its ⋯ › "Trade items" goes), in the look of
  // Roblox's grey buttons (the ⋯'s: bg-action-standard). Whether a trade can be sent is Roblox's own answer, GET
  // trades.roblox.com/v1/users/<id>/can-trade-with ({ canTrade, status }, with the browser's Roblox login, as Roblox's
  // pages ask it): asked once a player a page, again only after a failure (a 429, a server's error: below). Until it
  // answers, and when it says no (or the login is missing), the button is locked: see-through like Roblox's own disabled
  // buttons, a padlock before its words, no link, the reason in its tooltip. None on your own profile (Roblox's
  // user-data says who's logged in, or its answer CannotTradeWithSelf). Roblox draws two copies of its buttons (computer
  // and phone widths, one hidden), each with its ⋯ (the same id twice): one Trade Items in each.
  const newTab = () => S.on('pf-trade-tab');
  const TRADES_API = 'https://trades.roblox.com';
  const MENU_BTN = '#user-profile-header-contextual-menu-button';
  const ICON_LOCK =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a5 5 0 0 1 5 5v3h1a2 2 0 0 1 2 ' +
    '2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h1V7a5 5 0 0 1 5-5Zm0 2.2A2.8 2.8 0 0 0 9.2 7v3h5.6V7A2.8 2.8 0 0 0 12 4.2Z"/></svg>';
  // Roblox's reasons (CanTradeResponse.status: its name, or its number on the docs' list), in plain words
  const WHY = {
    SenderCannotTrade: "Your account can't trade right now",
    ReceiverCannotTrade: "They can't trade right now",
    SenderPrivacyTooStrict: "Your trade settings don't let you trade with them",
    UsersCannotTrade: "Roblox doesn't let you two trade",
    TradeAccepterNeedsFriction: "Roblox doesn't let you send them a trade right now",
    SenderAgeCheckRequired: 'Roblox needs an age check on your account first',
  };
  const STATUS = ['Unknown', 'CanTrade', 'CannotTradeWithSelf', 'SenderCannotTrade', 'ReceiverCannotTrade', 'SenderPrivacyTooStrict', 'UsersCannotTrade', 'TradeAccepterNeedsFriction', 'SenderAgeCheckRequired'];
  const NO_TRADE = "You can't send them a trade";
  // (no answer from Roblox: none at all, too many asks (429) or its server failing (5xx): asked again only after QUIET,
  // twice as long after each more in a row, up to QUIET_MAX)
  const QUIET = 15e3;
  const QUIET_MAX = 5 * 60e3;
  const tradeOn = () => set.read && S.on('pf-trade');
  const trade = new Map(); // id: { state: 'wait' | 'yes' | 'no' | 'self', why, at, asking, later, fails, quietUntil }
  function viewer() {
    const meta = document.querySelector('meta[name="user-data"]');
    const id = meta && meta.getAttribute('data-userid');
    return id && /^\d{1,20}$/.test(id) ? id : null;
  }
  function canTrade(id) {
    let t = trade.get(id);
    if (t) return t;
    t = { state: 'wait', why: '', at: 0, asking: null, later: null, fails: 0, quietUntil: 0 };
    trade.set(id, t);
    if (viewer() === id) {
      t.state = 'self';
      return t;
    }
    readTrade(id, t);
    return t;
  }
  // Roblox's answer, into t (the button shows the one before until it comes); a promise of t. No answer (none, a 429, a
  // 5xx, not its JSON): open while it was still being read (its trade page will say, should it be no), else as it was,
  // and the next ask only after a wait (QUIET)
  function readTrade(id, t) {
    t.at = Date.now();
    t.asking = fetch(TRADES_API + '/v1/users/' + id + '/can-trade-with', { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(15e3) })
      .then(async (res) => {
        if (res.status === 401) return { state: 'no', why: 'Log in to Roblox to trade' };
        if (res.status === 429 || res.status >= 500) return null; // (too many asks, or Roblox failing: no answer)
        if (!res.ok) return { state: 'no', why: NO_TRADE };
        const body = await res.json();
        const status = typeof body.status === 'number' ? STATUS[body.status] : String(body.status || '');
        if (body.canTrade === true) return { state: 'yes', why: '' };
        if (status === 'CannotTradeWithSelf') return { state: 'self', why: '' };
        return { state: 'no', why: WHY[status] || NO_TRADE };
      })
      .catch(() => null)
      .then((r) => {
        if (r) {
          Object.assign(t, r);
          t.fails = 0;
          t.quietUntil = 0;
        } else {
          if (t.state === 'wait') Object.assign(t, { state: 'yes', why: '' });
          t.fails++;
          t.quietUntil = Date.now() + Math.min(QUIET_MAX, QUIET * 2 ** (t.fails - 1));
        }
        t.asking = null;
        soon();
        return t;
      });
    return t.asking;
  }
  const AGAIN_GAP = 3e3;
  function recheck(id) {
    const t = id && trade.get(id);
    if (!t || t.state === 'self' || !tradeOn()) return Promise.resolve(t);
    if (t.asking) return t.asking;
    const wait = Math.max(t.at + AGAIN_GAP, t.quietUntil) - Date.now();
    if (wait > 0) {
      if (!t.later) t.later = new Promise((ok) => setTimeout(ok, wait)).then(() => ((t.later = null), recheck(id)));
      return wait > AGAIN_GAP ? Promise.resolve(t) : t.later;
    }
    return readTrade(id, t);
  }
  const lockedNow = () => [...trades].some((a) => a.isConnected && a.getAttribute('aria-disabled') === 'true');
  document.addEventListener(
    'click',
    (e) => {
      const el = e.target instanceof Element && e.target.closest('button, a, [role="menuitem"], [role="button"]');
      if (!el || el.closest('a.rb-pf-trade') || !tradeOn()) return;
      if (!el.closest('.user-profile-header, [role="dialog"], [role="menu"]')) return;
      const id = playerId();
      setTimeout(() => recheck(id), 1500);
      setTimeout(() => recheck(id), 5000);
    },
    true
  );
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && lockedNow()) recheck(playerId());
  });

  // Roblox's look for a grey button (Foundation's Standard button: the ⋯'s grey), its size from Roblox's own buttons by
  // the ⋯ (their size classes as they are on the page, should they change). Only the size: a button Roblox has turned
  // off is drawn see-through (Foundation's disabled look, opacity-[0.5], with no cursor-pointer or hover shade), as
  // Cancel Request is after Add Friend, and copying all its classes made Trade Items look locked when it wasn't
  const BUTTON_LOOK =
    'foundation-web-button relative clip group/interactable focus-visible:outline-focus disabled:outline-none cursor-pointer flex items-center ' +
    'justify-center stroke-none padding-y-none select-none';
  const SIZE_LOOK = 'radius-medium text-label-medium height-1000 padding-x-medium';
  const SIZE = /^(radius|text-label|height|padding-x)-/;
  function lookOf(row) {
    const theirs = row && row.querySelector('button.foundation-web-button:not(.rb-pf-trade)');
    const size = theirs ? theirs.className.split(/\s+/).filter((c) => SIZE.test(c)) : [];
    return BUTTON_LOOK + ' ' + (size.length ? size.join(' ') : SIZE_LOOK) + ' bg-action-standard content-action-standard rb-pf-trade';
  }
  const trades = new Set(); // the Trade Items buttons on the page now
  let clicked = null; // the player whose locked button was clicked, till Roblox's answer (clicked twice: one page opened)
  function tradeButton() {
    const a = document.createElement('a');
    const layer = document.createElement('div'); // (Roblox's hover and press shade)
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('data-testid', 'foundation-web-state-layer');
    layer.className =
      'absolute inset-[0] transition-colors group-hover/interactable:bg-[var(--color-state-hover)] group-active/interactable:bg-[var(--color-state-press)] group-disabled/interactable:bg-none';
    const inner = document.createElement('span');
    inner.className = 'flex items-center min-width-0 gap-small';
    const lock = document.createElement('span');
    lock.className = 'rb-pf-lock';
    lock.innerHTML = ICON_LOCK;
    const words = document.createElement('span');
    words.className = 'padding-y-xsmall text-no-wrap';
    words.textContent = 'Trade Items';
    inner.append(lock, words);
    a.append(layer, inner);
    const locked = () => a.getAttribute('aria-disabled') === 'true';
    a.addEventListener('pointerenter', () => locked() && recheck(playerId()));
    a.addEventListener('click', (e) => {
      if (!locked()) return;
      e.preventDefault();
      const id = playerId();
      if (clicked === id) return;
      clicked = id;
      recheck(id).then((t) => {
        if (clicked === id) clicked = null;
        if (!t || t.state !== 'yes' || id !== playerId()) return;
        // (a new tab opened after waiting for Roblox's answer can be stopped by the browser's pop-up blocker, the click
        // being a while ago: then this tab goes there, so the click is never lost)
        const w = newTab() ? window.open('/users/' + id + '/trade', '_blank') : null;
        if (w) w.opener = null;
        else location.assign('/users/' + id + '/trade');
      });
    });
    return a;
  }
  function placeTrade(id) {
    const menus = id && tradeOn() ? [...document.querySelectorAll(MENU_BTN)] : [];
    const t = menus.length ? canTrade(id) : null;
    const keep = new Set();
    if (t && t.state !== 'self') {
      for (const menu of menus) {
        const holder = menu.parentElement; // (the ⋯'s own <div>)
        const row = holder && holder.parentElement;
        if (!row) continue;
        const box = holder.previousElementSibling && holder.previousElementSibling.classList.contains('button-container') ? holder.previousElementSibling : null;
        let a = (box || row).querySelector(':scope > a.rb-pf-trade');
        if (!a) a = tradeButton();
        keep.add(a);
        setAttr(a, 'class', lookOf(box || row));
        const locked = t.state !== 'yes';
        setAttr(a, 'aria-disabled', String(locked));
        setAttr(a, 'data-state', t.state);
        if (locked) {
          if (a.hasAttribute('href')) a.removeAttribute('href');
          setAttr(a, 'title', t.state === 'wait' ? 'Checking whether you can trade with them…' : t.why);
        } else {
          setAttr(a, 'href', '/users/' + id + '/trade');
          if (a.hasAttribute('title')) a.removeAttribute('title');
        }
        if (newTab()) {
          setAttr(a, 'target', '_blank');
          setAttr(a, 'rel', 'noopener');
        } else {
          if (a.hasAttribute('target')) a.removeAttribute('target');
          if (a.hasAttribute('rel')) a.removeAttribute('rel');
        }
        // (last in Roblox's box of buttons, so right before the ⋯; or right before the ⋯'s <div> without that box)
        if (box ? box.lastElementChild !== a : a.nextElementSibling !== holder) box ? box.append(a) : holder.before(a);
      }
    }
    for (const a of trades) if (!keep.has(a) && a.isConnected) a.remove();
    for (const a of document.querySelectorAll('a.rb-pf-trade')) if (!keep.has(a)) a.remove(); // (one in each copy only)
    trades.clear();
    for (const a of keep) trades.add(a);
  }

  function draw() {
    place();
    const id = playerId();
    placeValues(id, id && usernameSpan());
    placeTrade(id);
  }

  S.ready.then(() => {
    set.read = true;
    draw();
  });
  S.watch(soon); // (a switch, the USD's or whose values: as the page is now)

  let due = false;
  function soon() {
    if (due) return;
    due = true;
    setTimeout(() => {
      due = false;
      draw();
    }, 150);
  }
  const ours = (n) => n === link || n === row || (row && row.contains(n)) || [...trades].some((a) => a === n || a.contains(n));
  new MutationObserver((records) => {
    // (our own change sets nothing off again)
    if (records.every((r) => ours(r.target) || [...r.addedNodes, ...r.removedNodes].every(ours))) return;
    soon();
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  addEventListener('popstate', soon);
  draw();
})();
});
