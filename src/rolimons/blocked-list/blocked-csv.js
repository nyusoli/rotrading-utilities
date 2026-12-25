// The blocked list as a .csv file: RB.blockCsv.build writes it, parse reads one. A picked file is never trusted: only
// ids (digits) and Roblox usernames are taken from it, and nothing in it is run or put in the page as HTML.

// In detail:
//
// The blocked list as a .csv file, both ways: Export in the Blocked list writes the list shown, Import adds a file's
// players to the logged-in account's list (src/rolimons/blocked-list/blocked-window.js; the saving is
// RB.store.blockMany).
//
// Import also reads other files: the columns found by their names in a first line (user_id / id / userid, name /
// username, blocked_at / date), or, with no such line, the id first, then the name and the date; separated by commas,
// semicolons or tabs; or just user ids, one a line.
//
// A file picked to import is untrusted: only ids (digits) and plain names are taken from it. A name must be a Roblox
// username (letters, digits and _, at most 20; anything else is left out and the list shows the id until one of their
// ads shows the name). Nothing from it is run or put into the page as HTML (the list writes names as text).

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.blockCsv = (function () {
  const MAX_BYTES = 2 * 1024 * 1024; // (a whole list of 500 is about 20 KB; bigger isn't a blocked list)
  const HEAD = 'user_id,name,blocked_at';
  const NAME = /^[A-Za-z0-9_]{1,20}$/;
  const ID_HEADS = /^(userid|userids|id|ids|robloxid|robloxuserid|playerid|uid)$/;
  const NAME_HEADS = /^(name|names|username|usernames|user|player|playername|robloxname)$/;
  const AT_HEADS = /^(blockedat|blocked|blockedon|dateblocked|date|time|when)$/;
  const FIRST_DAY = 1136073600; // (2006-01-01: no block is older; a date before is a misread)

  const headOf = (cell) => cell.toLowerCase().replace(/[^a-z]/g, '');

  function idOf(cell) {
    const s = cell.trim();
    if (!/^\d{1,19}$/.test(s)) return 0;
    const id = Number(s);
    return Number.isSafeInteger(id) && id > 0 ? id : 0;
  }

  // A plain Roblox username, or '' (then the list shows the id).
  function nameOf(cell) {
    const s = String(cell || '').trim();
    return NAME.test(s) ? s : '';
  }

  // When they were blocked: the file's date ("2026-12-17T14:03:22Z", "2026-12-17 14:03", "2026-12-17", or unix
  // seconds), or now when there's none or it can't be right.
  function atOf(cell, now) {
    const s = String(cell || '').trim();
    let t = NaN;
    if (/^\d{9,10}$/.test(s)) t = Number(s);
    else {
      const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?\s*(?:Z|UTC)?$/i.exec(s);
      if (m) t = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) / 1000;
    }
    return Number.isFinite(t) && t >= FIRST_DAY && t <= now + 86400 ? Math.floor(t) : now;
  }

  // The separator: whichever of , ; and tab the first line has most of, outside quotes (a comma when none).
  function separatorOf(text) {
    const n = { ',': 0, ';': 0, '\t': 0 };
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') quoted = !quoted;
      else if (!quoted && (c === '\n' || c === '\r')) break;
      else if (!quoted && c in n) n[c]++;
    }
    return n[';'] > n[','] && n[';'] >= n['\t'] ? ';' : n['\t'] > n[','] ? '\t' : ',';
  }

  function records(text, sep, multiline) {
    const out = [];
    let row = [];
    let cell = '';
    let quoted = false;
    let opened = false; // (this cell began with a quote)
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            cell += '"';
            i++;
          } else quoted = false;
        } else if (!multiline && (c === '\n' || c === '\r')) {
          quoted = false;
          i--; // (the line ends here after all)
        } else cell += c;
      } else if (c === '"' && cell === '' && !opened) {
        quoted = opened = true;
      } else if (c === sep) {
        row.push(cell);
        cell = '';
        opened = false;
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell);
        out.push(row);
        row = [];
        cell = '';
        opened = false;
      } else cell += c;
    }
    if (quoted && multiline) return records(text, sep, false);
    if (cell !== '' || row.length) {
      row.push(cell);
      out.push(row);
    }
    return out;
  }

  // A picked file's text -> { rows: [{ id, name, at }] in the file's order, each id once, repeats: how many lines named
  // a player again, bad: lines without a readable id } or { error: 'empty' | 'binary' | 'columns' }.
  function parse(text, now) {
    now = now || Math.floor(Date.now() / 1000);
    if (typeof text !== 'string') return { error: 'binary' };
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    if (text.includes('\u0000')) return { error: 'binary' };
    const lines = records(text, separatorOf(text), true).filter((r) => r.some((c) => c.trim() !== ''));
    if (!lines.length) return { error: 'empty' };
    let col = { id: 0, name: 1, at: 2 };
    let start = 0;
    if (!idOf(lines[0][0] || '')) {
      // a first line of column names
      const heads = lines[0].map(headOf);
      const find = (re) => heads.findIndex((h) => re.test(h));
      col = { id: find(ID_HEADS), name: find(NAME_HEADS), at: find(AT_HEADS) };
      if (col.id < 0) return { error: 'columns' };
      start = 1;
    }
    const rows = [];
    const seen = new Set();
    let repeats = 0;
    let bad = 0;
    for (let i = start; i < lines.length; i++) {
      const r = lines[i];
      const id = idOf(r[col.id] || '');
      if (!id) {
        bad++;
        continue;
      }
      if (seen.has(id)) {
        repeats++;
        continue;
      }
      seen.add(id);
      rows.push({ id, name: col.name >= 0 ? nameOf(r[col.name]) : '', at: col.at >= 0 ? atOf(r[col.at], now) : now });
    }
    return { rows, repeats, bad };
  }

  // The list (RB.store.list(): newest first) as the file's text.
  function build(list) {
    const cell = (s) => {
      s = String(s);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // (never a formula, should a name ever start like one)
      return /[",;\t\r\n]/.test(s) || s !== s.trim() ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const day = (t) => (t ? new Date(t * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z') : '');
    const lines = [HEAD];
    for (const e of list) lines.push([String(e.id), cell(e.name === String(e.id) ? '' : e.name), day(e.at)].join(','));
    return '﻿' + lines.join('\r\n') + '\r\n';
  }

  function fileName(account) {
    const who = String((account && account.name) || '').replace(/[^A-Za-z0-9_-]/g, '') || String((account && account.id) || 'list');
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `blocked-${who}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.csv`;
  }

  return { MAX_BYTES, parse, build, fileName };
})();
});
