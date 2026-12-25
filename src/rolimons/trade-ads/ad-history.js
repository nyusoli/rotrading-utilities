// Your own trade ads: the Ad History tab in Rolimon's ad creator, and Repost and Remove on your ads.
//
// The history is your own ads page on Rolimon's (it keeps 30 days), and the ads read earlier, kept on this computer.
// Repost only fills in Rolimon's form: you press Submit. Remove works on a person's own click only (isTrusted), then
// Rolimon's own question. Both are done in the page's world (src/rolimons/page-world/page-repost.js), asked with
// postMessage.

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.history = (function () {
  const ME = 'rolimons-blocker';
  // the ads' request tags, numbered as on the ads pages (generate_item_slot_img_url, tradeads8.js)
  const AD_TAGS = [null, 'demand', 'rares', 'robux', 'any', 'upgrade', 'downgrade', 'rap', 'wishlist', 'projecteds', 'adds'];
  const TAG_LABEL = { demand: 'Demand', rares: 'Rares', robux: 'Robux', any: 'Any', upgrade: 'Upgrade', downgrade: 'Downgrade', rap: 'RAP', wishlist: 'Wishlist', projecteds: 'Projecteds', adds: 'Adds' };
  const EMPTY_SLOT = '/images/empty_trade_slot.png';
  const PER_PAGE = 10;
  const KEEP = 3000; // ads kept per account
  const FRESH = 60e3; // the ads page is read again after this, when the tab opens
  const KEY = (id) => 'rb_ad_history_' + id;

  // ---------- talking to src/rolimons/page-world/page-repost.js (the page's own world) ----------
  // A job's answer is waited for ms, not counting the time Rolimon's own "Replace this trade ad?" or "Remove this trade
  // ad?" box is open: the page says when it opens ({ hold: true }) and when it's answered ({ hold: false }: the ms again,
  // from then). Past ms the job is taken as not answered ({ error: 'no-answer' }: the page's half isn't working); should
  // its answer still come, it goes to late(answer).
  let asked = 0;
  const waiting = new Map(); // n -> { done, late, missed, timer, start }
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.rbAnswer !== ME || !waiting.has(d.n)) return;
    const w = waiting.get(d.n);
    clearTimeout(w.timer);
    if (d.hold === true) return; // (Rolimon's box is open: no time limit while you choose)
    if (d.hold === false) {
      if (!w.missed) w.start();
      return;
    }
    waiting.delete(d.n);
    if (!w.missed) w.done(d.answer || {});
    else if (w.late) w.late(d.answer || {});
  });
  function ask(job, ms, late) {
    const n = ++asked;
    return new Promise((resolve) => {
      const w = { done: resolve, late, missed: false, timer: 0 };
      w.start = () => {
        w.timer = setTimeout(() => {
          w.missed = true;
          if (!late) waiting.delete(n);
          resolve({ error: 'no-answer' });
        }, ms || 15000);
      };
      waiting.set(n, w);
      w.start();
      window.postMessage({ rbAsk: ME, n, job }, location.origin);
    });
  }

  // ---------- the history ---------- ad: { id, ts (posted, unix s), offer: [asset ids], robux, request: [asset ids],
  // tags: ['any', …], removed } items: { <asset id>: [name, acronym, rap, value, thumbnail, projected, hyped, rare] }
  // (as when last read)
  let acct = null; // the account the history below is for
  let ads = new Map();
  let items = {};
  let localRead = null; // (a promise: the copy kept here, read once per account, when first needed: kept())
  let status = 'idle'; // 'idle' | 'loading' | 'ready' | 'failed'
  let readAt = 0;
  let reading = null;
  let listed = null; // the ads Rolimon's listed at the last read (null: not read yet)
  let avatar = null; // the account's picture (Rolimon's avatar bust, as on its pages: src/rolimons/blocked-list/blocked-store.js)
  const MONTH = 30 * 86400; // (how long Rolimon's lists an ad)

  // An ad still up: not removed, and listed by Rolimon's at the last read (before one: posted in the last 30 days). An
  // ad older than Rolimon's 30 days has expired: Remove leaves it alone.
  function up(a) {
    if (a.removed) return false;
    return listed ? listed.has(a.id) : a.ts >= Date.now() / 1000 - MONTH;
  }

  function forAccount(id) {
    if (acct === id) return;
    acct = id;
    ads = new Map();
    items = {};
    status = 'idle';
    readAt = 0;
    reading = null;
    listed = null;
    avatar = null;
    avatarAsked = false;
    localRead = null;
    page = 1;
    draw();
  }

  // The copy kept here, read once per account when first needed (on the trade ad creator with Ad History on, for a
  // Repost link there, or when an ad is removed)
  function kept() {
    if (!localRead) localRead = acct ? readLocal(acct) : Promise.resolve();
    return localRead;
  }

  // The account's picture, for Ad History's cards only: asked once per account, on the trade ad creator while Ad History
  // is on (update)
  let avatarAsked = false;
  function askAvatar() {
    const id = acct;
    if (!id || avatarAsked) return;
    avatarAsked = true;
    RB.store.avatars([id]).then((found) => {
      if (acct !== id || !found.get(id)) return;
      avatar = found.get(id);
      if (pane) for (const img of pane.querySelectorAll('img.ad_creator_pfp')) img.src = avatar;
    }).catch(() => {});
  }

  async function readLocal(id) {
    try {
      const got = await chrome.storage.local.get(KEY(id));
      const saved = got[KEY(id)];
      if (acct !== id || !saved || !Array.isArray(saved.ads)) return;
      for (const a of saved.ads) {
        if (!Array.isArray(a) || !Number.isSafeInteger(a[0])) continue;
        if (!ads.has(a[0])) ads.set(a[0], { id: a[0], ts: a[1] | 0, offer: a[2] || [], robux: a[3] | 0, request: a[4] || [], tags: a[5] || [], removed: !!a[6] });
      }
      items = Object.assign(saved.items || {}, items);
    } catch (e) {
      console.warn('[RoTrading Utilities] ad history:', e);
    }
  }

  async function saveLocal(id) {
    const list = [...ads.values()].sort((a, b) => b.ts - a.ts).slice(0, KEEP);
    const used = new Set(list.flatMap((a) => a.offer.concat(a.request)).map(String));
    const keep = {};
    for (const k of Object.keys(items)) if (used.has(k)) keep[k] = items[k];
    try {
      await chrome.storage.local.set({
        [KEY(id)]: { v: 1, ads: list.map((a) => [a.id, a.ts, a.offer, a.robux, a.request, a.tags, a.removed ? 1 : 0]), items: keep },
      });
    } catch (e) {
      console.warn('[RoTrading Utilities] ad history not saved:', e);
    }
  }

  // A page variable's JSON ("var trade_ads = [...]") out of the page's HTML, or null
  function readVar(text, name) {
    const m = new RegExp('var\\s+' + name + '\\s*=\\s*').exec(text);
    if (!m) return null;
    const start = m.index + m[0].length;
    if (text[start] !== '[' && text[start] !== '{') return null;
    let depth = 0;
    let str = false;
    let esc = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (str) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') str = false;
      } else if (c === '"') str = true;
      else if (c === '[' || c === '{') depth++;
      else if (c === ']' || c === '}') {
        if (--depth === 0) {
          try {
            return JSON.parse(text.slice(start, i + 1));
          } catch (e) {
            return null;
          }
        }
      }
    }
    return null;
  }

  const ints = (list) => (Array.isArray(list) ? list.filter((n) => Number.isSafeInteger(n) && n > 0) : []);
  // A side's items as kept here: each its asset id, or "b<bundle id>" for a dynamic head.
  function refs(side) {
    const ids = Array.isArray(side.items) ? side.items : [];
    const types = Array.isArray(side.item_types) ? side.item_types : [];
    const out = [];
    ids.forEach((n, i) => {
      if (!Number.isSafeInteger(n) || n <= 0) return;
      const t = types[i];
      if (t === 2) out.push('b' + n);
      else if (t == null || t === 1) out.push(n);
    });
    return out;
  }
  // an item_details key as the items are kept here (null: another type)
  function keptKey(k) {
    const m = /^(\d):(\d{1,20})$/.exec(k);
    if (!m) return k;
    return m[1] === '1' ? m[2] : m[1] === '2' ? 'b' + m[2] : null;
  }

  // Your ads as Rolimon's lists them now (each [ad id, posted, player id, name, {items, robux}, {items, tags}])
  async function fetchAds(id) {
    const res = await fetch(RB.SEL.playerAdsPath + id, { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    const list = readVar(text, 'trade_ads');
    const details = readVar(text, 'item_details');
    if (!Array.isArray(list) || !details || typeof details !== 'object') throw new Error('no ads in the page'); // (a check page)
    const out = [];
    for (const a of list) {
      if (!Array.isArray(a) || !Number.isSafeInteger(a[0]) || a[2] !== id) continue;
      const o = a[4] || {};
      const r = a[5] || {};
      out.push({
        id: a[0],
        ts: a[1] | 0,
        offer: refs(o),
        robux: Number.isSafeInteger(o.robux) && o.robux > 0 ? o.robux : 0,
        request: refs(r),
        tags: ints(r.tags).map((t) => AD_TAGS[t]).filter(Boolean),
      });
    }
    const info = {};
    for (const [key, d] of Object.entries(details)) {
      const k = keptKey(key);
      if (k && Array.isArray(d)) info[k] = [String(d[0] || ''), d[1] || null, d[2] == null ? null : +d[2], d[3] == null ? null : +d[3], d[8] || null, d[5] ? 1 : 0, d[6] ? 1 : 0, d[7] ? 1 : 0];
    }
    return { list: out, info };
  }

  // Reads your ads page (at most once a minute unless forced) and merges it into what's kept here
  function load(force) {
    const id = acct;
    if (!id) return Promise.resolve();
    if (reading) return reading;
    if (!force && status === 'ready' && Date.now() - readAt < FRESH) return Promise.resolve();
    status = 'loading';
    draw();
    reading = (async () => {
      await kept();
      try {
        const fresh = await fetchAds(id);
        if (acct !== id) return;
        const seen = new Set();
        for (const a of fresh.list) {
          const old = ads.get(a.id);
          ads.set(a.id, Object.assign(a, { removed: !!(old && old.removed) }));
          seen.add(a.id);
        }
        // an ad kept here, as new as the oldest Rolimon's still lists, that it no longer lists, was removed
        const oldest = fresh.list.length ? Math.min(...fresh.list.map((a) => a.ts)) : Date.now() / 1000 - 29 * 86400;
        for (const a of ads.values()) if (!seen.has(a.id) && a.ts >= oldest) a.removed = true;
        Object.assign(items, fresh.info);
        listed = seen;
        status = 'ready';
        readAt = Date.now();
        await saveLocal(id);
      } catch (e) {
        console.warn('[RoTrading Utilities] ad history not read:', e);
        if (acct === id) status = 'failed';
      } finally {
        if (acct === id) reading = null;
        draw();
      }
    })();
    return reading;
  }

  // One card per ad, newest first, as Rolimon's lists them: an ad posted again is a card of its own. { ad, live: whether
  // it's up }
  function groups() {
    return [...ads.values()].sort((a, b) => b.ts - a.ts || b.id - a.id).map((a) => ({ ad: a, live: up(a) }));
  }

  const nameOf = (id) => (items[id] ? items[id][0] : null);
  const fmt = RB.commas;

  // Rolimon's way of saying when ("12 minutes ago": relative_time_string_from_unix_ts, tradeads8.js)
  function ago(ts) {
    const d = Math.max(0, Math.floor(Date.now() / 1000) - ts);
    for (const [s, unit] of [[31536000, 'year'], [2592000, 'month'], [604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']]) {
      if (d >= s) {
        const n = Math.floor(d / s);
        return `${n} ${unit}${n > 1 ? 's' : ''} ago`;
      }
    }
    return d >= 1 ? `${d} second${d === 1 ? '' : 's'} ago` : 'A moment ago';
  }

  // ---------- Repost and Remove ----------
  let busy = false;

  async function repost(ad) {
    if (busy) return;
    if (!acct) {
      RB.toast('Not logged in', "Log in to Rolimon's to repost your trade ads.");
      return;
    }
    busy = true;
    busyLook();
    const job = {
      do: 'fill',
      ad: {
        offer: ad.offer.map((id) => ({ id, name: nameOf(id) })),
        robux: ad.robux,
        request: ad.request.map((id) => ({ id, name: nameOf(id) })),
        tags: ad.tags,
      },
    };
    const res = await ask(job, 60000, tellFilled);
    busy = false;
    busyLook();
    tellFilled(res);
  }

  function tellFilled(res) {
    if (res.cancelled) return;
    if (res.error === 'logged-out') return RB.toast('Not logged in', "Log in to Rolimon's to repost your trade ads.");
    if (!res.ok) return RB.toast("Couldn't fill in the ad", "Rolimon's page didn't answer. Reload it and try again.");
    const slots = document.querySelector(RB.SEL.createOfferSlots);
    if (slots) slots.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const notes = [];
    const offerLeft = res.left.filter((l) => l.side === 'offer');
    const requestLeft = res.left.filter((l) => l.side === 'request');
    const names = (list) => list.map((l) => (l.tag ? TAG_LABEL[l.tag] || l.tag : l.name || `item ${l.id}`)).join(', ');
    if (offerLeft.length) {
      const unlisted = offerLeft.filter((l) => l.why === 'unlisted');
      const rest = offerLeft.filter((l) => l.why !== 'unlisted');
      const why = res.inventory === 'ready' ? "not in your inventory now" : res.inventory === 'private' ? 'your inventory is private' : "your inventory didn't load";
      if (rest.length) notes.push(`Left out, ${why}: ${names(rest)}.`);
      if (unlisted.length) notes.push(`Left out, no longer on Rolimon's: ${names(unlisted)}.`);
    }
    if (requestLeft.length) notes.push(`Left out of Request: ${names(requestLeft)}.`);
    if (res.robuxOver) notes.push(`The ${fmt(res.robux)} Robux is more than half of the offer's RAP now (at most ${fmt(res.most)}): lower it to Submit.`);
    if (res.wait === 'cooldown') notes.push("Rolimon's ad cooldown is still running: Submit comes on when it ends.");
    else if (res.wait === 'off') notes.push("Rolimon's has trade ads switched off just now: Submit stays off.");
    if (!notes.length) RB.toast('Ad filled in', 'Check it, then press Submit to post it.');
    else RB.toast(res.slots ? 'Ad filled in, with changes' : "Ad couldn't be filled in", notes.join(' '), null, 9000);
  }

  async function remove(g) {
    if (busy || !g.live) return;
    busy = true;
    busyLook();
    const res = await ask({ do: 'remove', ids: [g.ad.id] }, 120000, removedLate);
    busy = false;
    if (res.removed && res.removed.length) await markRemoved(res.removed);
    draw();
    if (res.error === 'logged-out') RB.toast('Not logged in', "Log in to Rolimon's to remove your trade ads.");
    else if (res.error === 'no-answer') RB.toast("Couldn't remove the ad", "Rolimon's page didn't answer. Reload it and try again.");
    else if (res.removed && res.removed.length && !res.error) {
      RB.toast('Trade ad removed', 'You can still repost it from here.');
    }
    return res;
  }

  // (an answer that came after "didn't answer": the ad was removed all the same)
  function removedLate(res) {
    if (!res.removed || !res.removed.length) return;
    markRemoved(res.removed).then(draw);
    RB.toast('Trade ad removed', 'You can still repost it from here.');
  }

  async function markRemoved(ids) {
    const id = acct;
    if (!id) return;
    await kept();
    let changed = false;
    for (const adId of ids) {
      const a = ads.get(adId);
      if (a && !a.removed) {
        a.removed = true;
        changed = true;
      }
    }
    if (changed) await saveLocal(id);
  }

  // ---------- the Ad History tab ----------
  let page = 1;
  let search = '';
  let pane = null;
  let list = null;
  let cards = null; // (inside list: the cards alone, as Rolimon's own box of trade ads)
  let note = null;
  let pagersTop = null;
  let pagersBottom = null;
  let box = null; // (the search box)

  function ensureTab() {
    const offerTab = document.querySelector(RB.SEL.createOfferTab);
    const offerPane = document.querySelector(RB.SEL.createOfferPane);
    if (!offerTab || !offerPane) return;
    const row = offerTab.closest('ul');
    let link = document.getElementById('rb_history_nav_link');
    if (!link && row) {
      link = RB.el('a', { class: 'nav-link rounded-0', id: 'rb_history_nav_link', href: '#rb-history-pane', 'data-toggle': 'tab', role: 'tab', text: 'Ad History', onclick: () => load() });
      row.append(RB.el('li', { class: 'nav-item', id: 'rb_history_nav_item' }, [link]));
    }
    if (!pane || !pane.isConnected) {
      pane = document.getElementById('rb-history-pane') || buildPane();
      if (pane.parentElement !== offerPane.parentElement) offerPane.parentElement.append(pane);
      draw();
    }
  }

  // Ad History switched off: its tab and pane taken away (Add to Offer shown first if it was the one open)
  function dropTab() {
    const item = document.getElementById('rb_history_nav_item');
    const link = document.getElementById('rb_history_nav_link');
    const open = (link && link.classList.contains('active')) || (pane && pane.classList.contains('active'));
    if (open) {
      const offerTab = document.querySelector(RB.SEL.createOfferTab);
      if (offerTab) offerTab.click(); // (Rolimon's own tab switch, as a click on it)
    }
    if (item) item.remove();
    if (pane) pane.remove();
    pane = null;
    list = null;
    search = '';
    page = 1;
  }

  function buildPane() {
    box = RB.el('input', {
      class: 'form-control form-control-lg rounded-0 shadow border-0 rb-history-search',
      type: 'search',
      placeholder: 'Search your ad history',
      'aria-label': 'Search your ad history',
      autocomplete: 'off',
      oninput: () => {
        search = box.value.trim().toLowerCase();
        page = 1;
        draw();
      },
    });
    note = RB.el('div', { class: 'rb-history-note' });
    pagersTop = RB.el('div', { class: 'pagination-control mt-3 pb-0 dark-theme simple-pagination rb-history-pages' });
    list = RB.el('div', { class: 'rb-history-list' });
    cards = RB.el('div', { class: 'rb-hist-cards' });
    pagersBottom = RB.el('div', { class: 'pagination-control mt-3 pb-3 dark-theme simple-pagination rb-history-pages' });
    return RB.el('div', { class: 'tab-pane shadow px-3 rb-history', id: 'rb-history-pane', role: 'tabpanel' }, [
      RB.el('div', { class: 'pt-3' }, [box]),
      // (the count, the page buttons and the ads on the main site's background, as on its trade ads pages: on the tab's
      // grey, which Rolimon's page buttons have too, the buttons hardly showed)
      RB.el('div', { class: 'rb-history-body' }, [note, pagersTop, list, pagersBottom]),
    ]);
  }

  function shown() {
    let rows = groups();
    if (search) {
      rows = rows.filter((g) =>
        g.ad.offer.concat(g.ad.request).some((id) => {
          const it = items[id];
          return it && (it[0].toLowerCase().includes(search) || (it[1] && String(it[1]).toLowerCase().includes(search)));
        }) || g.ad.tags.some((t) => (TAG_LABEL[t] || t).toLowerCase().includes(search))
      );
    }
    return rows;
  }

  // A redraw keeps every card that would come out the same, and the list round them: a card built again has new
  // pictures, blank until the browser has decoded them, so each redraw made every picture blink. Same: the card's markup
  // as built, its time and picture left out (those two are changed in place). Busy is set on the buttons in place
  // (busyLook).
  let built = new Map(); // ad id -> its card on screen (.rbSig: the markup it was built with)

  function sigOf(el) {
    const time = el.querySelector('.rb-hist-time');
    const pfp = el.querySelector('img.ad_creator_pfp');
    const t = time ? time.textContent : '';
    const src = pfp ? pfp.getAttribute('src') : '';
    if (time) time.textContent = '';
    if (pfp) pfp.setAttribute('src', '');
    const sig = el.outerHTML;
    if (time) time.textContent = t;
    if (pfp) pfp.setAttribute('src', src);
    return sig;
  }

  function keep(g) {
    const fresh = card(g);
    const sig = sigOf(fresh);
    const old = built.get(g.ad.id);
    if (!old || old.rbSig !== sig) {
      fresh.rbSig = sig;
      return fresh;
    }
    const time = old.querySelector('.rb-hist-time');
    const t = fresh.querySelector('.rb-hist-time').textContent;
    if (time && time.textContent !== t) time.textContent = t;
    const pfp = old.querySelector('img.ad_creator_pfp');
    const src = fresh.querySelector('img.ad_creator_pfp').getAttribute('src');
    if (pfp && pfp.getAttribute('src') !== src) pfp.setAttribute('src', src);
    return old;
  }

  // parent's children become nodes, in order, moving none that's already in its place
  function place(parent, nodes) {
    nodes.forEach((n, i) => {
      if (parent.children[i] !== n) parent.insertBefore(n, parent.children[i] || null);
    });
    while (parent.children.length > nodes.length) parent.lastElementChild.remove();
  }

  function busyLook() {
    if (!cards) return;
    for (const b of cards.querySelectorAll('.rb-hist-btn')) if (b.classList.contains('disabled') !== busy) b.classList.toggle('disabled', busy);
  }

  function draw() {
    if (!pane || !list) return;
    pagersTop.textContent = '';
    pagersBottom.textContent = '';
    const message = (el) => {
      built = new Map();
      cards.textContent = '';
      list.replaceChildren(el);
    };
    const say = (text, link) => {
      note.textContent = '';
      message(RB.el('div', { class: 'rb-history-empty' }, [RB.el('span', { text }), link]));
    };
    box.disabled = !acct;
    if (!acct) {
      note.textContent = '';
      return say("Your ad history can't be shown until you ", RB.el('a', { href: RB.SEL.verifyPath, text: 'verify your account' }));
    }
    const rows = shown();
    if (!ads.size) {
      note.textContent = '';
      if (status === 'loading' || status === 'idle') return message(RB.el('div', { class: 'rb-history-empty' }, [RB.el('div', { class: 'spinner-lg rb-history-spinner' })]));
      if (status === 'failed') return say("Couldn't read your trade ads from Rolimon's, try again later. ", retryButton());
      return say("You haven't posted any trade ads in the last 30 days.");
    }
    const total = ads.size;
    let text = `${fmt(total)} ad${total === 1 ? '' : 's'}`;
    if (status === 'loading') text += ' · checking Rolimon\'s for new ones…';
    if (status === 'failed') text += " · couldn't read Rolimon's just now: these are the ones kept here";
    note.textContent = text;
    if (status === 'failed') note.append(' ', retryButton());
    if (!rows.length) return say(`No ads with "${box.value.trim()}".`);
    const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
    page = Math.min(Math.max(1, page), pages);
    const next = new Map();
    place(cards, rows.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((g) => {
      const el = keep(g);
      next.set(g.ad.id, el);
      return el;
    }));
    built = next;
    if (list.childNodes.length !== 1 || list.firstChild !== cards) list.replaceChildren(cards);
    busyLook();
    marks();
    if (pages > 1) {
      pagersTop.append(pager(pages));
      pagersBottom.append(pager(pages));
    }
  }

  function retryButton() {
    return RB.el('button', { class: 'btn btn-flat-light-blue-sm shadow-none rb-pill rb-history-retry', type: 'button', text: 'Try again', onclick: () => load(true) });
  }

  // Rolimon's own page buttons: simplePagination's markup and its way of choosing which numbers show, with Rolimon's
  // trade ads pages' settings (3 numbers around the page, 1 when the window is under 410 px wide; 1 at each end; at
  // least 5): page 1 "1 2 3 4 5 … 102", page 6 "1 … 5 6 7 … 102".
  function pager(pages) {
    const ul = RB.el('ul');
    const goTo = (n) => {
      page = Math.min(Math.max(1, n), pages);
      draw();
      pane.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    const go = (n) => (e) => {
      e.preventDefault();
      goTo(n);
    };
    const arrow = (prev) => RB.el('span', { html: prev ? RB.ARROW_LEFT : RB.ARROW_RIGHT }).firstChild;
    const item = (n, label, cls) => {
      if (n === page && !cls) return RB.el('li', { class: 'active' }, [RB.el('span', { class: 'current', text: String(n) })]);
      if (n < 1 || n > pages) return RB.el('li', { class: 'disabled' }, [RB.el('span', { class: 'current ' + cls }, [label])]);
      return RB.el('li', {}, [RB.el('a', { href: '#page-' + n, class: 'page-link' + (cls ? ' ' + cls : ''), onclick: go(n) }, [label || String(n)])]);
    };
    const ellipse = () => {
      const span = RB.el('span', { class: 'ellipse clickable', text: '…' });
      span.addEventListener('click', (e) => {
        e.preventDefault();
        if (span.querySelector('input')) return;
        const before = parseInt(span.parentElement.previousElementSibling.textContent, 10) || 0;
        const box = RB.el('input', { type: 'number', min: '1', max: String(pages), step: '1', value: String(before + 1) });
        let done = false;
        const back = () => {
          done = true;
          span.textContent = '…';
        };
        box.addEventListener('click', (ev) => ev.stopPropagation());
        box.addEventListener('keyup', (ev) => {
          if (done) return;
          const v = box.value;
          if (ev.key === 'Enter' && v !== '') {
            if (v > 0 && v <= pages) {
              done = true;
              goTo(Number(v));
            }
          } else if (ev.key === 'Escape') {
            back();
          }
        });
        box.addEventListener('blur', () => {
          if (done) return;
          const v = box.value;
          back();
          if (v !== '') goTo(Number(v));
        });
        span.replaceChildren(box);
        box.focus();
      });
      return RB.el('li', { class: '' }, [span]);
    };
    // (simplePagination's _getInterval and _draw, 0-based as there)
    const shown = window.innerWidth >= 410 ? 3 : 1;
    const half = shown / 2;
    const cur = page - 1;
    const least = pages < shown + 2 ? pages : shown + 2;
    const start = Math.ceil(cur > half ? Math.max(Math.min(cur - half, pages - shown), 0) : 0);
    const end = Math.max(Math.ceil(cur > half ? Math.min(cur + half, pages) : Math.min(shown, pages)), least);
    const edges = 1;
    ul.append(item(page - 1, arrow(true), 'prev'));
    if (start > 0) {
      for (let i = 0; i < Math.min(edges, start); i++) ul.append(item(i + 1));
      if (edges < start && start - edges !== 1) ul.append(ellipse());
      else if (start - edges === 1) ul.append(item(edges + 1));
    }
    for (let i = start; i < end; i++) ul.append(item(i + 1));
    if (end < pages) {
      if (pages - edges > end && pages - edges - end !== 1) ul.append(ellipse());
      else if (pages - edges - end === 1) ul.append(item(end + 1));
      for (let i = Math.max(pages - edges, end); i < pages; i++) ul.append(item(i + 1));
    }
    ul.append(item(page + 1, arrow(false), 'next'));
    return ul;
  }

  // ---------- the cards: Rolimon's own trade ad card, as its trade ads pages draw it (its generator's markup, its
  // /playertrades page's rules copied into rolimons.css), with the buttons your own ads have there (Remove, Repost,
  // Details) ----------

  // Rolimon's Robux sign, the trade ads pages' own (its svg_robux)
  const ROLI_ROBUX =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 1 23 22" fill-rule="evenodd" clip-rule="evenodd" stroke-linejoin="round" stroke-miterlimit="2" aria-hidden="true">' +
    '<path d="M19.78 4.897A4.369 4.369 0 0122 8.69v6.62a4.37 4.37 0 01-2.22 3.792l-5.812 3.311a4.487 4.487 0 01-4.437 0l-5.813-3.31A4.37 4.37 0 011.5 15.31V8.69c0-1.565.846-3.011 2.218-3.793l5.813-3.31a4.487 4.487 0 014.437 0l5.813 3.31zM10.31 3.09L4.648 6.313a2.836 2.836 0 00-1.44 2.463v6.448c0 1.015.548 1.954 1.44 2.463l5.66 3.223c.892.508 1.99.508 2.882 0l5.66-3.223a2.838 2.838 0 001.442-2.463V8.776c0-1.017-.55-1.955-1.441-2.463L13.19 3.09a2.914 2.914 0 00-2.882 0zm2.624 1.801l4.466 2.543a2.33 2.33 0 011.184 2.024v5.087a2.33 2.33 0 01-1.184 2.023l-4.466 2.544a2.394 2.394 0 01-2.367 0L6.1 16.568a2.33 2.33 0 01-1.183-2.023V9.458c0-.835.451-1.606 1.183-2.024l4.466-2.543a2.394 2.394 0 012.367 0zM9.188 14.53h5.124V9.473H9.189v5.057z" fill="currentColor"/></svg>';
  const BLANK = '/images/transparent-square-110.png'; // (Rolimon's own placeholder)
  const FLAGS = [[5, 'projected', 'Projected'], [6, 'hyped', 'Hyped'], [7, 'rare', 'Rare']];
  const dash = (n) => (n ? fmt(n) : '-'); // (Rolimon's: "-" for a total of 0)
  // an item's Value: Rolimon's, or RoUtility's while the values switch says so (src/rolimons/values/values-switch.js; null: none)
  const valueOf = (id, it) => (RB.values ? RB.values.of(id, it[3]) : it[3]);

  // One slot (n 1 to 4): its tag icons (Rolimon's order: rare, hyped, projected on the offer; projected, hyped, rare on
  // the request) and the picture, with Rolimon's tooltip (name, Value, RAP)
  function slot(n, kind, entry) {
    const icons = [];
    let src = EMPTY_SLOT;
    let lines = null;
    if (entry && entry.tag) {
      src = `/images/tradetag${entry.tag}-420.png`;
    } else if (entry) {
      const it = items[entry.id];
      src = (it && it[4]) || EMPTY_SLOT;
      const v = it && valueOf(entry.id, it);
      lines = it ? [it[0], 'Value ' + fmt(v != null ? v : it[2] || 0), 'RAP ' + fmt(it[2] || 0)] : [`Item ${entry.id}`];
      const flags = kind === 'Offer' ? FLAGS.slice().reverse() : FLAGS;
      for (const [i, cls, word] of flags) {
        if (!it || !it[i]) continue;
        const icon = RB.el('div', { class: `system_item_tag_icon ${cls}_tag_icon` });
        RB.tip(icon, word);
        icons.push(icon);
      }
    }
    const img = RB.el('img', {
      class: `ad_item_img ad_item_img_${n} rb-hist-img`,
      width: '118',
      height: '118',
      decoding: 'async',
      loading: 'lazy',
      src,
      alt: kind + ' Slot Thumbnail',
    });
    if (entry && !entry.tag) img.setAttribute('data-rb-item', String(entry.id)); // (its USD: src/rolimons/values/usd.js)
    if (entry && !entry.tag && entry.id in items) {
      // (a click opens its pop-up, as on Rolimon's trade ads pages: itemClick below, Bootstrap's own data-toggle)
      img.setAttribute('data-toggle', 'modal');
      img.setAttribute('data-target', '#item_select_modal');
      img.classList.add('rb-hist-open');
    }
    if (lines) {
      RB.tip(img, lines.join('\n'));
      img.setAttribute('data-rb-tip-lines', '');
    }
    return RB.el('div', { class: 'position-relative' }, [RB.el('div', { class: 'system_item_tag_container_' + n }, icons), img]);
  }

  // ---------- an item's pop-up: Rolimon's own (its trade ads pages' #item_select_modal: the name, the picture, Value,
  // RAP, Trade Ads, Item Profile and Sales; USD added by src/rolimons/values/usd.js as there), opened by a click on an
  // item's picture as on those pages. The ad creator has none of its own: made here with Rolimon's markup, its look from
  // its trade ads pages' styles (rolimons.css, .rb-item-modal); Bootstrap opens it (data-toggle="modal" on the picture),
  // filled just before, as Rolimon's item_select_handler fills it. ----------
  const MODAL =
    '<div class="modal-dialog modal-dialog-centered" role="document"><div class="modal-content"><div class="modal-header modal_header_blue_gradient">' +
    '<h5 class="modal-title" id="item_select_modal_item_name"></h5><button class="close" type="button" data-dismiss="modal" aria-label="Close"><span class="text-white" aria-hidden="true">×</span></button></div>' +
    '<div class="modal-body"><div class="d-flex"><div class="d-flex text-center"><img class="my-auto" id="item_select_modal_item_image" src="/images/transparent-square-110.png" width="150" height="150" decoding="async" alt="Item thumbnail"></div>' +
    '<div class="d-flex flex-wrap ml-4 ml-sm-4 mr-3"><div class="w-100 d-flex flex-nowrap"><div class="mr-2"><div class="item_select_modal_stat_title">Value </div><div class="item_select_modal_stat_title">RAP </div></div>' +
    '<div><div class="item_select_modal_stat_value" id="item_select_modal_item_value"></div><div class="item_select_modal_stat_rap" id="item_select_modal_item_rap"></div></div></div>' +
    '<div class="mt-3 w-100"><a class="btn btn-block btn-flat-light-blue rounded-pill" id="item_select_modal_item_trade_ads_button" role="button">Trade Ads</a></div>' +
    '<div class="mt-3 w-100"><a class="btn btn-block btn-flat-light-blue rounded-pill" id="item_select_modal_item_profile_button" role="button">Item Profile</a></div>' +
    '<div class="mt-3 w-100"><a class="btn btn-block btn-flat-light-blue rounded-pill" id="item_select_modal_item_sales_button" role="button">Sales</a></div></div></div></div></div></div>';
  function itemClick(e) {
    const img = e.target instanceof Element ? e.target.closest('img.rb-hist-open[data-rb-item]') : null;
    const id = img && img.getAttribute('data-rb-item');
    const it = id && items[id];
    if (!it) return;
    let modal = document.getElementById('item_select_modal');
    if (!modal) {
      modal = RB.el('div', { class: 'modal rb-item-modal', id: 'item_select_modal', tabindex: '-1', role: 'dialog', 'aria-hidden': 'true', html: MODAL });
      document.body.append(modal);
    }
    const set = (sel, f) => {
      const el = modal.querySelector(sel);
      if (el) f(el);
    };
    set('#item_select_modal_item_name', (el) => (el.textContent = it[0]));
    set('#item_select_modal_item_image', (el) => (el.src = it[4] || '/images/transparent-square-110.png'));
    // (Rolimon's words for an item with no value)
    const v = valueOf(id, it);
    set('#item_select_modal_item_value', (el) => (el.textContent = v == null ? 'Not Assigned' : fmt(v)));
    set('#item_select_modal_item_rap', (el) => (el.textContent = fmt(it[2] || 0)));
    const b = /^b(\d{1,20})$/.exec(id);
    const page = (kind) => (b ? '/bundle' + kind + '/' + b[1] : '/item' + kind + '/' + id);
    set('#item_select_modal_item_trade_ads_button', (el) => el.setAttribute('href', page('trades')));
    set('#item_select_modal_item_profile_button', (el) => el.setAttribute('href', page('')));
    set('#item_select_modal_item_sales_button', (el) => el.setAttribute('href', page('sales')));
  }
  document.addEventListener('click', itemClick, true); // (first: Bootstrap opens the pop-up as the click reaches the page)

  function side(where, title, kind, entries, robux) {
    const slots = [1, 2, 3, 4].map((n) => slot(n, kind, entries[n - 1]));
    let value = 0;
    let rap = 0;
    for (const e of entries) {
      const it = !e.tag && items[e.id];
      if (!it) continue;
      rap += it[2] || 0;
      const v = valueOf(e.id, it);
      value += v != null ? v : it[2] || 0;
    }
    const stats = [
      RB.el('div', { class: 'stat_title', text: 'Value' }),
      RB.el('div', { class: 'stat_value', text: dash(value) }),
      RB.el('div', { class: 'stat_title', text: 'RAP' }),
      RB.el('div', { class: 'stat_rap', text: dash(rap) }),
    ];
    if (robux) {
      const icon = RB.el('div', { class: 'ad_stat_svg_container', html: ROLI_ROBUX });
      RB.tip(icon, 'Robux included in the trade offer');
      const amount = RB.el('span', { text: fmt(robux) });
      RB.tip(amount, fmt(robux) + '\n' + fmt(Math.floor(0.7 * robux)));
      amount.setAttribute('data-rb-tip-robux', '');
      stats.push(icon, RB.el('div', { class: 'stat_robux' }, [amount]));
    }
    return RB.el('div', { class: 'ad_side_' + where }, [
      RB.el('div', { class: 'ad_side_header', text: title }),
      RB.el('div', { class: 'd-flex flex-wrap flex-lg-nowrap justify-content-center' }, [
        RB.el('div', { class: 'd-flex' }, slots.slice(0, 2)),
        RB.el('div', { class: 'd-flex' }, slots.slice(2, 4)),
      ]),
      RB.el('div', { class: 'ad_side_details' }, stats),
    ]);
  }

  function card(g) {
    const a = g.ad;
    const gone = !g.live; // (removed, or past Rolimon's 30 days: Repost alone)
    const player = '/player/' + acct;
    const name = (RB.account && RB.account.id === acct && RB.account.name) || String(acct);
    const buttons = [];
    if (!gone) {
      buttons.push(RB.el('a', {
        class: 'send_trade_button my-auto btn btn-danger shadow-none rb-hist-btn rb-hist-remove',
        style: 'padding-top: 5px; padding-bottom: 5px;',
        role: 'button',
        'aria-pressed': 'true',
        text: 'Remove',
        onclick: (ev) => ev.isTrusted && remove(g), // (a person's own click only, then Rolimon's own "Remove this trade ad?")
      }));
    }
    const repostBtn = RB.isOn('roli-repost')
      ? RB.el('a', {
          class: 'rb-repost-btn rb-pill btn btn-flat-light-blue-sm shadow-none my-auto rb-hist-btn rb-hist-repost',
          role: 'button',
          href: hashFor(a, a.id),
          text: 'Repost',
          onclick: (e) => {
            e.preventDefault(); // (here: filled in on this page)
            repost(a);
          },
        })
      : null;
    if (repostBtn) {
      RB.tip(repostBtn, 'Fill in this ad again, to Submit it');
      buttons.push(repostBtn);
    }
    if (!gone) {
      buttons.push(RB.el('a', {
        href: '/tradead/' + a.id,
        class: 'trade_ad_page_link_button my-auto btn btn-flat-light-blue-sm shadow-none rb-own-last rb-hist-btn rb-hist-details',
        role: 'button',
        'aria-pressed': 'true',
        text: 'Details',
      }));
    } else if (repostBtn) {
      repostBtn.classList.add('rb-own-last');
    }
    const time = RB.el('span', { class: 'trade-ad-timestamp small text-truncate rb-hist-time', text: ago(a.ts) });
    return RB.el('div', { class: 'shadow_md_15 rb-hist-card rb-hist-ad', style: 'background-color: #24262a;' }, [
      RB.el('div', { class: 'trade_ad_header d-flex flex-wrap' }, [
        RB.el('div', { class: 'text-truncate w-100 py-0 pl-2 my-auto d-flex justify-content-between flex-wrap' }, [
          RB.el('div', { class: 'd-flex' }, [
            RB.el('div', {}, [RB.el('a', { href: player }, [RB.el('img', { class: 'ad_creator_pfp', width: '38', height: '38', decoding: 'async', src: avatar || BLANK, alt: 'Player Thumbnail' })])]),
            RB.el('div', { class: 'ml-2' }, [
              RB.el('div', { style: 'margin-top: 3px; line-height: 1.35em;' }, [RB.el('a', { href: player, class: 'ad_creator_name my-auto', text: name })]),
              RB.el('div', { style: 'line-height: 1em; padding-bottom: 3px;' }, [time]),
            ]),
          ]),
          RB.el('div', { class: 'py-1 my-auto ml-auto' }, buttons),
        ]),
      ]),
      RB.el('div', { class: 'd-flex flex-nowrap' }, [
        side('left', 'Offering', 'Offer', a.offer.map((id) => ({ id })), a.robux),
        side('right', 'Requesting', 'Request', a.request.map((id) => ({ id })).concat(a.tags.map((tag) => ({ tag }))), 0),
      ]),
    ]);
  }

  // The ad badge and the bot warning by your name, as on Rolimon's pages (src/rolimons/trade-ads/bot-marks.js,
  // src/rolimons/trade-ads/bot-marks-ui.js: asked of the data server here too, and drawn again when the answer comes)
  function marks() {
    if (!pane || !acct || !RB.marks || !RB.markui) return;
    const p = { id: acct, name: (RB.account && RB.account.name) || String(acct) };
    for (const c of pane.querySelectorAll('.rb-hist-card')) {
      RB.marks.watch(c, acct);
      RB.markui.draw(c, p);
    }
  }

  // ---------- Repost from your own ads elsewhere: #rb-repost=o:1.2;x:500;r:3;t:any.adds;a:<ad id> ----------
  // (with Repost switched off the link is taken out of the address and left alone: never filled in later, when it's on
  // again, over an ad being made)
  let hashDone = false;
  async function fromHash() {
    if (hashDone) return;
    const m = RB.SEL.createRepostHash.exec(location.hash);
    if (!m) return;
    hashDone = true;
    history.replaceState(history.state, '', location.pathname + location.search); // (so a reload doesn't fill it in again)
    if (!RB.isOn('roli-repost')) return;
    const ad = { offer: [], robux: 0, request: [], tags: [], id: null };
    for (const part of decodeURIComponent(m[1]).split(';')) {
      const [k, v] = part.split(':');
      const nums = String(v || '').split('.').map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
      // (items: asset ids, "b<bundle id>" a dynamic head)
      const its = String(v || '').split('.').filter((t) => /^b?\d{1,20}$/.test(t)).map((t) => (t[0] === 'b' ? t : Number(t)))
        .filter((t) => typeof t === 'string' || (Number.isSafeInteger(t) && t > 0));
      if (k === 'o') ad.offer = its.slice(0, 4);
      else if (k === 'r') ad.request = its.slice(0, 4);
      else if (k === 'x') ad.robux = nums[0] || 0;
      else if (k === 'a') ad.id = nums[0] || null;
      else if (k === 't') ad.tags = String(v || '').split('.').filter((t) => TAG_LABEL[t]).slice(0, 4);
    }
    if (!acct) return RB.toast('Not logged in', "Log in to Rolimon's to repost your trade ads.");
    await kept();
    if (!ad.offer.length && ad.id) {
      // (only the ad's id came: find it in your history)
      if (!ads.has(ad.id)) await load(true);
      const found = ads.get(ad.id);
      if (!found) return RB.toast("Couldn't find that ad", "It isn't in your ad history. Open Ad History to repost another one.");
      return repost(found);
    }
    if (!ad.offer.length) return;
    repost(ad);
  }

  function hashFor(c, id) {
    const parts = ['o:' + c.offer.join('.')];
    if (c.robux) parts.push('x:' + c.robux);
    if (c.request.length) parts.push('r:' + c.request.join('.'));
    if (c.tags.length) parts.push('t:' + c.tags.join('.'));
    parts.push('a:' + id);
    return '/tradeadcreate#rb-repost=' + parts.join(';');
  }

  // Repost on one of your ads in a list (called by src/rolimons/trade-ads/ad-buttons.js for each of yours), Send Trade hidden
  const wanted = new Map(); // ad id -> its Repost links waiting for the ad's contents
  let wantQueued = false;
  function ownAd(ad) {
    const send = ad.querySelector(RB.SEL.adSendTradeLink);
    if (send && !send.classList.contains('rb-gone')) send.classList.add('rb-gone');
    const details = ad.querySelector(RB.SEL.adDetailsButton);
    const m = details && RB.SEL.tradeAdPage.exec(details.getAttribute('href') || '');
    let btn = ad.querySelector('.rb-repost-btn');
    if (!m) {
      if (btn) btn.remove();
      return;
    }
    if (details.classList.contains('rb-swapped')) details.classList.remove('rb-swapped');
    if (!details.classList.contains('rb-own-last')) details.classList.add('rb-own-last');
    if (!RB.isOn('roli-repost')) {
      if (btn) btn.remove(); // (Repost switched off: Rolimon's Remove, then Details)
      return;
    }
    const id = Number(m[1]);
    if (!btn) {
      btn = RB.el('a', { class: 'rb-repost-btn rb-pill btn btn-flat-light-blue-sm shadow-none my-auto', role: 'button', text: 'Repost' });
      RB.tip(btn, 'Fill in this ad again, to Submit it');
    }
    if (btn.nextElementSibling !== details) details.parentElement.insertBefore(btn, details);
    if (btn.getAttribute('data-rb-ad') !== String(id)) {
      btn.setAttribute('data-rb-ad', String(id));
      btn.setAttribute('href', '/tradeadcreate#rb-repost=a:' + id); // (until its contents come)
      if (!wanted.has(id)) wanted.set(id, []);
      wanted.get(id).push(btn);
      if (!wantQueued) {
        wantQueued = true;
        setTimeout(askContents, 0);
      }
    }
  }

  async function askContents() {
    wantQueued = false;
    const ids = [...wanted.keys()];
    if (!ids.length) return;
    const res = await ask({ do: 'contents', ids }, 5000);
    for (const id of ids) {
      const c = res.ads && res.ads[id];
      const links = wanted.get(id) || [];
      wanted.delete(id);
      if (!c || !c.offer.length) continue;
      for (const a of links) if (a.getAttribute('data-rb-ad') === String(id)) a.setAttribute('href', hashFor(c, id));
    }
  }

  // Undoes ownAd (the ad isn't yours: another account logged in)
  function notOwn(ad) {
    const btn = ad.querySelector('.rb-repost-btn');
    if (btn) btn.remove();
    const send = ad.querySelector('.rb-gone');
    if (send) send.classList.remove('rb-gone');
    const details = ad.querySelector('.rb-own-last');
    if (details) details.classList.remove('rb-own-last');
  }

  // ---------- one of your ads' own page (rolimons.com/tradead/<id>) ----------
  // (Repost and Remove, each on its own: Repost only while its switch is on, Remove until the ad is removed)
  let adPills = null; // { rp, rm, removed } for the ad on this page
  function tradeAdPage(adId) {
    const more = document.querySelector(RB.SEL.tradeAdPills);
    const owner = more && RB.SEL.playerAdsPage.exec(more.getAttribute('href') || '');
    const mine = acct && owner && Number(owner[1]) === acct;
    if (!mine) {
      if (adPills) [adPills.rp, adPills.rm].forEach((p) => p && p.remove());
      adPills = null;
      return;
    }
    if (!adPills) adPills = { rp: null, rm: null, removed: false };
    const repostOn = RB.isOn('roli-repost');
    if (!repostOn && adPills.rp) {
      adPills.rp.remove();
      adPills.rp = null;
    }
    const wantRp = repostOn && !(adPills.rp && adPills.rp.isConnected);
    const wantRm = !adPills.removed && !(adPills.rm && adPills.rm.isConnected);
    if (!wantRp && !wantRm) return;
    const after = more.parentElement.lastElementChild;
    if (wantRp) {
      const rp = RB.el('a', { class: 'btn btn-flat-light-blue-sm rounded-pill shadow mt-2 ml-2 rb-repost-btn', href: '/tradeadcreate#rb-repost=a:' + adId, role: 'button', text: 'Repost' });
      RB.tip(rp, 'Fill in this ad again, to Submit it');
      // (first, as it always was: Repost, then Remove)
      if (adPills.rm && adPills.rm.isConnected) adPills.rm.before(rp);
      else more.parentElement.append(rp);
      adPills.rp = rp;
      ask({ do: 'contents', ids: [adId] }, 5000).then((res) => {
        const c = res.ads && res.ads[adId];
        if (c && c.offer.length) rp.setAttribute('href', hashFor(c, adId));
      });
    }
    if (!wantRm) return;
    const rm = RB.el('button', { class: 'btn btn-flat-light-blue-sm rounded-pill shadow mt-2 ml-2 rb-remove-btn', type: 'button', text: 'Remove' });
    RB.tip(rm, 'Take this ad down');
    const gone = (res) => {
      if (!res.removed || !res.removed.length) return false;
      rm.remove();
      if (adPills) adPills.removed = true;
      markRemoved(res.removed);
      RB.toast('Trade ad removed', 'You can still repost it.');
      return true;
    };
    rm.addEventListener('click', async (ev) => {
      if (!ev.isTrusted || rm.disabled) return; // (a person's own click only, then Rolimon's own "Remove this trade ad?")
      rm.disabled = true;
      const res = await ask({ do: 'remove', ids: [adId] }, 120000, gone); // (a late answer: removed all the same)
      rm.disabled = false;
      if (!gone(res) && res.error === 'no-answer') RB.toast("Couldn't remove the ad", "Rolimon's page didn't answer. Reload it and try again.");
    });
    if (adPills.rp && adPills.rp.isConnected) adPills.rp.after(rm);
    else after.after(rm);
    adPills.rm = rm;
  }

  // ---------- each pass (src/rolimons/start.js) ----------
  let valuesDrawn = null; // (the values switch, and Repost's, as the cards were drawn: src/rolimons/values/values-switch.js)
  function update() {
    forAccount(RB.account ? RB.account.id : null);
    if (RB.SEL.createPage.test(location.pathname)) {
      if (RB.isOn('roli-ad-history')) {
        if (acct) kept();
        askAvatar();
        ensureTab();
      } else if (pane || document.getElementById('rb_history_nav_item')) {
        dropTab();
      }
      const values = (RB.values ? RB.values.stamp() : '') + '|' + RB.isOn('roli-repost');
      if (values !== valuesDrawn) {
        const first = valuesDrawn === null;
        valuesDrawn = values;
        if (!first && pane && list) draw(); // (its Values and totals: each card whose numbers changed made again)
      }
      if (document.querySelector(RB.SEL.createOfferSlots)) fromHash();
      marks();
    }
    const t = RB.SEL.tradeAdPage.exec(location.pathname);
    if (t) tradeAdPage(Number(t[1]));
  }

  return { update, ownAd, notOwn };
})();
});
