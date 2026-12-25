// "Blocked" in Rolimon's top bar, and the window it opens: search, sort, pages, Unblock, Import and Export. Built from
// Rolimon's own classes, so it looks like Rolimon's own windows. Unblock and Import work on a person's own click only
// (isTrusted).

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.list = (function () {
  let navItem = null;
  let modal = null; // { root, search, bar, count, exportBtn, rows, sub, pager, page } while the list is open
  const pictures = new Map(); // user id -> picture address (this page load)
  const picturing = new Set(); // user ids whose picture is being asked for now (the list is drawn again meanwhile)
  const PAGE_SIZE = 8; // (8 rows and the page buttons fit a laptop's screen without scrolling)
  // The sorts: [key, direction, words in the sort box]. Direction 1: newest, most, most toned down (lowest change) first.
  const SORTS = [
    ['date', 1, 'Newest'],
    ['date', -1, 'Oldest'],
    ['botted', 1, 'Most botted'],
    ['botted', -1, 'Least botted'],
    ['ads', 1, 'Most ads'],
  ];
  // Players whose count the data server hasn't read yet (or that it didn't answer about) are asked about again every
  // RETRY while the list is open, for RETRY_FOR from when they were first seen without one, and drawn "… ads" meanwhile
  // ("? ads" after).
  const RETRY = 16e3; // ms (the data server reads a count every 16 s)
  const RETRY_FOR = 600e3; // ms (some the data server can't count: Rolimon's has none for them; it tries again a day later)
  const unreadSince = new Map(); // user id -> when first seen without a count (this page load)
  const hasCount = (id) => {
    const m = RB.marks.get(id);
    return !!m && m.count !== undefined;
  };
  const waiting = (id) => Date.now() - (unreadSince.get(id) || Date.now()) < RETRY_FOR;
  let sort = { key: 'date', dir: 1 };
  let sortRead = false;
  function ensureNavItem() {
    if (!RB.isOn('roli-blocked-list')) {
      if (navItem && navItem.isConnected) navItem.remove();
      close();
      return;
    }
    const row = document.querySelector(RB.SEL.navbarRow);
    if (!row) return;
    navItem =
      navItem ||
      RB.el('div', { class: 'nav-item navbar_menu_item_outer rb-nav-item' }, [
        RB.el(
          'a',
          {
            class: 'nav-link navbar_menu_item_inner',
            href: '#',
            role: 'button',
            'aria-label': 'Blocked users',
            onclick: (e) => {
              e.preventDefault();
              open();
            },
          },
          [RB.el('div', { class: 'site_navbar_menu_icon_svg', html: RB.ICON_BLOCKED }), RB.el('div', { class: 'navbar_menu_item_title', text: 'Blocked' })]
        ),
      ]);
    const accountInner = document.querySelector(RB.SEL.navbarAccountInner);
    const accountItem = accountInner && accountInner.closest(RB.SEL.navbarItem);
    if (accountItem && accountItem.parentElement === row) {
      if (navItem.nextElementSibling !== accountItem) row.insertBefore(navItem, accountItem);
    } else if (navItem.parentElement !== row) {
      const items = row.querySelectorAll(':scope > ' + RB.SEL.navbarItem);
      row.insertBefore(navItem, items.length ? items[items.length - 1] : null); // (before More)
    }
  }

  function open() {
    if (modal || !RB.isOn('roli-blocked-list')) return;
    const search = RB.el('input', { class: 'rb-search', type: 'search', placeholder: 'Search by name', 'aria-label': 'Search by name', autocomplete: 'off', spellcheck: 'false' });
    search.addEventListener('input', () => {
      if (modal) modal.page = 1; // (a new search starts on its first page)
      render();
    });
    const count = RB.el('div', { class: 'rb-count' });
    // Import and Export (the file picker hidden: Import opens it)
    const file = RB.el('input', { class: 'rb-csv-file', type: 'file', accept: '.csv,.txt,text/csv,text/plain', hidden: '', tabindex: '-1', 'aria-hidden': 'true' });
    file.addEventListener('change', (ev) => {
      if (!ev.isTrusted) return; // (Import: only a file the user picked, never one a script put here)
      const f = file.files && file.files[0];
      file.value = ''; // (the same file can be picked again)
      if (f) importFile(f);
    });
    const pill = 'btn btn-flat-light-blue-sm shadow-none rb-pill rb-csv-btn';
    const importBtn = RB.el('button', { class: pill + ' rb-import-btn', type: 'button', text: 'Import', onclick: () => file.click() });
    const exportBtn = RB.el('button', { class: pill + ' rb-export-btn', type: 'button', text: 'Export', onclick: exportList });
    RB.tip(importBtn, 'Add players from a .csv file');
    RB.tip(exportBtn, 'Save this list as a .csv file');
    // the sort: a box in the pills' look at the left of Import
    const sortBox = RB.el(
      'select',
      { class: 'btn btn-flat-light-blue-sm shadow-none rb-pill rb-sort', 'aria-label': 'Sort by' },
      SORTS.map(([key, dir, words]) => RB.el('option', { value: key + ':' + dir, text: words }))
    );
    sortBox.addEventListener('change', () => {
      const [key, dir] = sortBox.value.split(':');
      setSort(key, Number(dir));
    });
    const csv = RB.el('div', { class: 'rb-csv-btns' }, [importBtn, exportBtn, file]);
    const bar = RB.el('div', { class: 'rb-count-row' }, [count, sortBox, csv]);
    const rows = RB.el('div', { class: 'rb-rows' });
    const pager = RB.el('nav', { class: 'rb-pager simple-pagination dark-theme', 'aria-label': 'Pages' });
    const sub = RB.el('span', { class: 'rb-modal-sub' });
    const dialog = RB.el('div', { class: 'modal-content rb-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'rb-modal-title' }, [
      RB.el('div', { class: 'modal-header modal_header_blue_gradient rb-modal-head' }, [
        RB.el('h5', { class: 'modal-title', id: 'rb-modal-title' }, [document.createTextNode('Blocked users'), sub]),
        RB.el('button', { class: 'close', type: 'button', 'aria-label': 'Close', onclick: close }, [RB.el('span', { class: 'text-white', 'aria-hidden': 'true', text: '×' })]),
      ]),
      RB.el('div', { class: 'modal-body rb-modal-body' }, [search, bar, rows, pager]),
    ]);
    const root = RB.el('div', { class: 'rb-backdrop' }, [dialog]);
    root.addEventListener('mousedown', (e) => {
      if (e.target === root) close();
    });
    modal = { root, search, bar, count, exportBtn, rows, sub, pager, sortBox, page: 1 };
    if (!sortRead) {
      sortRead = true;
      chrome.storage.local
        .get('list:sort')
        .then((got) => {
          const k = got['list:sort'];
          if (k && SORTS.some(([key, dir]) => key === k.key && dir === k.dir)) sort = { key: k.key, dir: k.dir };
          render();
        })
        .catch(() => {});
    }
    document.addEventListener('keydown', onKey, true);
    document.documentElement.classList.add('rb-modal-open');
    document.body.append(root);
    render();
    if (RB.store.account()) search.focus();
  }

  function close() {
    if (!modal) return;
    clearTimeout(modal.retry);
    modal.root.remove();
    modal = null;
    document.removeEventListener('keydown', onKey, true);
    document.documentElement.classList.remove('rb-modal-open');
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  }

  function render() {
    if (!modal) return;
    const { search, bar, count, exportBtn, rows, sub, pager } = modal;
    const account = RB.account;
    sub.textContent = account && account.name ? account.name : '';
    rows.replaceChildren();
    pager.replaceChildren();
    rows.classList.remove('rb-paged');
    if (!account) {
      search.hidden = true;
      bar.hidden = true;
      rows.append(
        RB.el('div', { class: 'rb-empty' }, [
          RB.el('div', { class: 'rb-empty-title', text: "You're not logged in to Rolimon's" }),
          RB.el('div', { class: 'rb-empty-text', text: 'Your blocked list belongs to the Roblox account you log in with. Log in to see it and to block players.' }),
          RB.el('a', { class: 'btn btn-flat-light-blue shadow_md_40 rounded-pill rb-empty-button', href: RB.SEL.verifyPath, role: 'button', text: 'Log in' }),
        ])
      );
      return;
    }
    search.hidden = false;
    bar.hidden = false;
    const all = RB.store.list();
    exportBtn.hidden = all.length === 0; // (Import stays: a new account's list starts empty)
    const typed = search.value.trim().toLowerCase();
    const found = typed ? all.filter((e) => e.name.toLowerCase().includes(typed) || String(e.id) === typed) : all;
    const shown = sorted(found);
    modal.sortBox.value = sort.key + ':' + sort.dir;
    count.textContent = all.length === 0 ? '' : typed ? `${shown.length} of ${all.length}` : `${all.length} blocked`;
    if (shown.length === 0) {
      rows.append(
        RB.el('div', { class: 'rb-empty' }, [
          RB.el('div', {
            class: 'rb-empty-text',
            text: all.length ? 'No one found.' : "No one is blocked yet. Use the Block button on a trade ad to hide a player's ads.",
          }),
        ])
      );
      return;
    }
    // this page's rows (the page stays in range when the list shrinks: unblocking the last one on the last page)
    const pages = Math.ceil(shown.length / PAGE_SIZE);
    modal.page = Math.min(Math.max(1, modal.page), pages);
    const first = (modal.page - 1) * PAGE_SIZE;
    const need = [];
    const page = shown.slice(first, first + PAGE_SIZE);
    for (const e of page) {
      rows.append(row(e));
      if (!pictures.has(e.id) && !picturing.has(e.id)) need.push(e.id);
    }
    numbers(shown, page);
    if (pages > 1) {
      rows.classList.add('rb-paged'); // (as tall as a full page: the page buttons stay in one place)
      drawPager(pager, modal.page, pages);
    }
    if (need.length) {
      // (each picture asked for once: the list is drawn again several times as it opens, before the answer comes)
      need.forEach((id) => picturing.add(id));
      RB.store
        .avatars(need)
        .then((found) => {
          for (const [id, url] of found) pictures.set(id, url);
          if (modal) for (const id of found.keys()) showPicture(id);
        })
        .catch(() => {})
        .finally(() => {
          for (const id of need) {
            picturing.delete(id);
            if (!pictures.has(id)) pictures.set(id, null); // (asked; no picture)
          }
        });
    }
  }

  // The players' numbers: what this computer keeps of them (all, a read of its own storage), then the data server's
  // (RB.marks.ask: only those with no answer in the last 5 minutes): sorted by date the page's rows, and anyone with
  // nothing to start from yet; sorted by a number, everyone. The list is drawn again when something new came.
  function numbers(entries, page) {
    if (!entries.length) return;
    RB.blockStats
      .load(entries.map((e) => e.id))
      .then((loaded) => {
        const ask = sort.key === 'date' ? [...page, ...entries.filter((e) => !RB.blockStats.started(e))] : entries;
        return Promise.all([loaded, RB.marks.ask(ask.map((e) => e.id))]);
      })
      .then((did) => {
        if (modal && did.some(Boolean)) render();
        else again(entries, page);
      })
      .catch(() => {});
  }

  // One timer while the list is open: those asked about with no count yet asked again (RETRY, for RETRY_FOR each).
  function again(entries, page) {
    if (!modal || modal.retry || RB.marks.keyless()) return;
    const asked = sort.key === 'date' ? page : entries;
    const now = Date.now();
    let any = false;
    for (const e of asked) {
      if (hasCount(e.id)) continue;
      if (!unreadSince.has(e.id)) unreadSince.set(e.id, now);
      if (waiting(e.id)) any = true;
    }
    if (any) modal.retry = setTimeout(() => {
      if (!modal) return;
      modal.retry = 0;
      render();
    }, RETRY);
  }

  function setSort(key, dir) {
    sort = { key, dir };
    chrome.storage.local.set({ 'list:sort': sort }).catch(() => {});
    if (modal) modal.page = 1;
    render();
  }

  // The list in the sort's order; players with no number for it last, by date.
  function sorted(list) {
    const by = sort.key;
    const stats = new Map(list.map((e) => [e.id, RB.blockStats.of(e)]));
    const valueOf = (e) => {
      const st = stats.get(e.id);
      if (by === 'botted') return st.now ? st.now.score : null;
      if (by === 'ads') return st.now ? (st.now.count >= 0 ? st.now.count : st.now.least || null) : null;
      return e.at;
    };
    const keyed = list.map((e) => [valueOf(e), e]);
    keyed.sort(([a, ea], [b, eb]) => {
      if (a === null || b === null) return a === null && b === null ? eb.at - ea.at : a === null ? 1 : -1;
      return (b - a) * sort.dir || eb.at - ea.at || ea.name.localeCompare(eb.name);
    });
    return keyed.map(([, e]) => e);
  }

  // --- what a row shows of the numbers ---
  const GREEN = 'rgb(64, 214, 140)';
  const RED = 'rgb(240, 56, 66)';
  const GREY = '#868e96';
  const commas = RB.commas;
  const shortDate = (s) => {
    const d = new Date(s * 1000);
    const o = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    return d.toLocaleDateString('en-US', o);
  };
  function view(e) {
    const st = RB.blockStats.of(e);
    const out = { ads: null, botted: null, word: null, since: null };
    if (st.now) {
      const n = st.now;
      const x = n.count >= 0 ? n.count : n.least;
      const tier = RB.markui.tierOf(RB.markui.BADGE_TIERS, x);
      if (n.count >= 0) out.ads = { words: commas(n.count), color: tier ? tier.color : RB.markui.UNDER_TEN, least: false };
      else if (x > 0) out.ads = { words: commas(x) + '+', color: tier ? tier.color : RB.markui.UNDER_TEN, least: true };
      const bot = RB.markui.tierOf(RB.markui.BOT_TIERS, n.score);
      out.botted = { words: commas(n.score), color: bot ? bot.color : GREY, tier: bot };
    }
    if (!out.ads && !RB.marks.keyless()) out.ads = { words: (waiting(e.id) ? '…' : '?') + ' ads', color: GREY, wait: true };
    if (st.word) {
      const flagColor = out.botted && out.botted.tier ? out.botted.tier.color : GREY;
      const w = {
        stopped: ['Stopped', GREEN],
        down: ['Toned down', GREEN],
        same: st.flagged ? ['Still botting', flagColor] : ['No change', GREY],
        up: st.flagged ? ['Botting more', RED] : ['Posting more', 'rgb(255, 104, 28)'],
      }[st.word];
      out.word = { words: w[0], color: w[1] };
    }
    if (st.start && !st.start.block) out.since = shortDate(st.start.t);
    return out;
  }

  function drawPager(pager, page, pages) {
    const go = (p) => (e) => {
      e.preventDefault();
      if (!modal) return;
      modal.page = p;
      render();
    };
    const item = (p, opts) => {
      const o = opts || {};
      if (o.gap) return RB.el('li', { class: 'disabled' }, [RB.el('span', { class: 'ellipse', text: '…' })]);
      if (o.off || p === page) {
        const cls = 'current' + (o.prev ? ' prev' : o.next ? ' next' : '');
        return RB.el('li', { class: o.off ? 'disabled' : 'active' }, [
          RB.el('span', { class: cls, html: o.html, text: o.html ? undefined : String(p), 'aria-current': o.html ? undefined : 'page', 'aria-label': o.aria }),
        ]);
      }
      const cls = 'page-link' + (o.prev ? ' prev' : o.next ? ' next' : '');
      return RB.el('li', {}, [RB.el('a', { class: cls, href: '#', role: 'button', html: o.html, text: o.html ? undefined : String(p), 'aria-label': o.aria, onclick: go(p) })]);
    };
    const list = RB.el('ul');
    list.append(item(page - 1, { prev: true, html: RB.ARROW_LEFT, aria: 'Previous page', off: page === 1 }));
    for (const p of pageNumbers(page, pages)) list.append(p === '…' ? item(0, { gap: true }) : item(p));
    list.append(item(page + 1, { next: true, html: RB.ARROW_RIGHT, aria: 'Next page', off: page === pages }));
    pager.append(list);
  }

  function pageNumbers(page, pages) {
    if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
    let lo = Math.max(2, page - 1);
    let hi = Math.min(pages - 1, page + 1);
    if (page <= 3) [lo, hi] = [2, 4];
    if (page >= pages - 2) [lo, hi] = [pages - 3, pages - 1];
    const out = [1];
    if (lo > 2) out.push(lo === 3 ? 2 : '…');
    for (let p = lo; p <= hi; p++) out.push(p);
    if (hi < pages - 1) out.push(hi === pages - 2 ? pages - 1 : '…');
    out.push(pages);
    return out;
  }

  function exportList() {
    const a = RB.account;
    const list = RB.store.list();
    if (!modal || !a || a.id !== RB.store.account() || !list.length) return;
    const url = URL.createObjectURL(new Blob([RB.blockCsv.build(list)], { type: 'text/csv;charset=utf-8' }));
    const link = RB.el('a', { href: url, download: RB.blockCsv.fileName(a), hidden: '' });
    modal.root.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); // (not at once: the download reads it after the click)
  }

  // Import: a picked file's players added to the logged-in account's list (only added: no one is unblocked), then a
  // message with how many were added, already there and skipped, and Undo.
  async function importFile(f) {
    const acct = RB.store.account();
    if (!acct) return;
    const no = (text) => RB.toast('Nothing imported', text, null, 6000);
    if (f.size > RB.blockCsv.MAX_BYTES) return no('That file is too big for a blocked list.');
    let text;
    try {
      text = await f.text();
    } catch (e) {
      return no("That file couldn't be read.");
    }
    const p = RB.blockCsv.parse(text);
    if (p.error === 'empty') return no('That file is empty.');
    if (p.error === 'binary') return no("That isn't a .csv or text file.");
    if (p.error === 'columns') return no('That file has no user id column.');
    if (RB.store.account() !== acct) return no('Another account logged in while the file was read.');
    let res;
    try {
      res = await RB.store.blockMany(p.rows);
    } catch (e) {
      return no(RB.saveError(e));
    }
    if (res.switched) return no('Another account logged in while the file was read.');
    const n = (x) => x.toLocaleString('en-US');
    const added = res.added.length;
    const skipped = res.over + p.bad + res.self;
    const why = [];
    if (res.over) why.push(`${n(res.over)} over the ${n(RB.store.MAX)} limit`);
    if (p.bad) why.push(`${n(p.bad)} unreadable`);
    if (res.self) why.push('your own account');
    const text2 = `${n(added)} added, ${n(res.already + p.repeats)} already there, ${n(skipped)} skipped${why.length ? ` (${why.join(', ')})` : ''}.`;
    if (!added) return RB.toast('Nothing imported', text2, null, 8000);
    RB.toast(
      'Blocked list imported',
      text2,
      {
        label: 'Undo',
        run: () =>
          RB.store
            .unblockMany(res.account, res.added)
            .then(() => RB.toast('Import undone', `The ${n(added)} player${added === 1 ? '' : 's'} it added ${added === 1 ? 'is' : 'are'} unblocked again.`))
            .catch((err) => RB.toast('Not undone', /logged in/.test(String(err && err.message)) ? err.message : RB.saveError(err))),
      },
      10000
    );
  }

  function row(e) {
    const avatar = RB.el('div', { class: 'rb-avatar', 'data-rb-user': String(e.id), html: RB.ICON_BLOCKED });
    const v = view(e);
    const name = RB.el('a', { class: 'rb-row-name', href: `/player/${e.id}`, text: e.name });
    RB.tip(name, `${e.name}'s Rolimon's profile`);
    const blocked = e.at ? `Blocked ${RB.formatDate(e.at)}` : 'Blocked';
    const span = (cls, words, color) => {
      const x = RB.el('span', { class: cls, text: words });
      if (color) x.style.color = color;
      return x;
    };
    // the ads' marks after the name (the warning with the botted ads, the trade ads), the word on the line under it
    const marks = RB.el('span', { class: 'rb-marks rb-list-marks' });
    if (v.botted && v.botted.tier) {
      const b = RB.el('span', { class: 'rb-mark rb-mark-bot', 'data-rb-mark': 'bot', 'data-rb-player': String(e.id), tabindex: '0', 'aria-label': `${v.botted.words} botted ads recently` });
      b.style.setProperty('--rb-c', v.botted.color);
      b.innerHTML = RB.markui.TRIANGLE;
      b.append(span('rb-mark-num', v.botted.words));
      marks.append(b);
    }
    if (v.ads && v.ads.wait) {
      const c = RB.el('span', { class: 'rb-mark rb-mark-count rb-mark-wait', text: v.ads.words, 'aria-label': 'Trade ads not read yet' });
      c.style.setProperty('--rb-c', v.ads.color);
      marks.append(c);
    } else if (v.ads) {
      const c = RB.el('span', { class: 'rb-mark rb-mark-count' + (v.ads.least ? ' rb-mark-least' : ''), 'data-rb-mark': 'badge', 'data-rb-player': String(e.id), tabindex: '0', text: v.ads.words + ' ads' });
      c.style.setProperty('--rb-c', v.ads.color);
      marks.append(c);
    }
    const line = RB.el('div', { class: 'rb-row-since' }, [document.createTextNode(blocked)]);
    if (v.word) line.append(span('rb-dot', ' · '), span('rb-word', v.word.words + (v.since ? ` since ${v.since}` : ''), v.word.color));
    const r = RB.el('div', { class: 'rb-row' }, [
      avatar,
      RB.el('div', { class: 'rb-row-words' }, [RB.el('div', { class: 'rb-row-top' }, [name, marks.childNodes.length ? marks : null]), line]),
      // (built like Rolimon's "Trade Ads" button on player pages, its sizes in the same inline style)
      RB.el('button', { class: 'btn btn-flat-light-blue d-flex rb-unblock-btn', type: 'button', style: 'font-size: 16px; padding: 9px 9px 9px 9px;' }, [
        RB.el('div', { class: 'button_icon_svg', html: RB.ICON_UNBLOCK }),
        RB.el('div', { text: 'Unblock' }),
      ]),
    ]);
    r.lastChild.addEventListener('click', (ev) => {
      if (!ev.isTrusted || r.classList.contains('rb-row-out')) return; // (a person's own click only: src/rolimons/trade-ads/ad-buttons.js onClick)
      r.classList.add('rb-row-out'); // (fades out, then the list is drawn again without them)
      setTimeout(() => RB.unblockPlayer(e.id), 180);
    });
    const url = pictures.get(e.id);
    if (url) setPicture(avatar, url);
    return r;
  }

  function showPicture(id) {
    const url = pictures.get(id);
    const box = modal && modal.rows.querySelector(`.rb-avatar[data-rb-user="${id}"]`);
    if (url && box) setPicture(box, url);
  }

  function setPicture(box, url) {
    const img = RB.el('img', { src: url, alt: '', width: '40', height: '40', decoding: 'async' });
    img.addEventListener('error', () => (box.innerHTML = RB.ICON_BLOCKED)); // (the person icon again)
    box.replaceChildren(img);
  }

  RB.blockStats.onChange(() => render());

  return { ensureNavItem, refresh: render, open };
})();
});
