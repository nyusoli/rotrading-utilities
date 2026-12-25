// Runs in Rolimon's own page (world: MAIN), where its charts (Highcharts) are: adds the golden USD line to a player's
// value chart and an item's charts, with an entry in the legend that switches it on and off. On a value chart the
// dollars are drawn on Rolimon's Robux axis at one rate for the whole line, so the two can be compared; the tooltip
// shows the dollars. The points come from src/rolimons/values/usd-chart.js.

(function (start) {
  // (The public copy: only once the person has agreed, which src/agree/gate.js says after reading their answer; this world can't
  // read it itself. A page that says so in its place gains nothing: what runs in the page's own world can do only what the
  // page's own scripts can, and the extension's own part still waits for the answer in the browser's storage.)
  if (document.documentElement && document.documentElement.hasAttribute('data-rb-agreed')) return start();
  document.addEventListener('rb-agreed', () => start(), { once: true });
})(function () {
  const page = /^\/(player|item|bundle|history)\/(\d{1,20})(?:\/|$)/.exec(location.pathname);
  if (!page) return;
  const ATTR = 'data-rb-usd-chart'; // (src/rolimons/values/usd-chart.js)
  const ASSET = 'data-rb-usd-asset'; // (src/rolimons/values/usd-chart.js)
  const WANT = 'data-rb-usd-want'; // (src/rolimons/values/usd-chart.js)
  const PLAYER = page[1] === 'player' || page[1] === 'history';
  const CONTAINERS = PLAYER ? ['player_history_chart_container'] : ['history_chart_container', 'value_chart_container'];
  const KIND = { player_history_chart_container: 'player', history_chart_container: 'item-history', value_chart_container: 'item-value' };
  const VALUE_CHART = 'value_chart_container'; // (an item's Value chart: the USD line on Rolimon's Value axis, in Robux)
  const PREFS = 'rb-chart-lines'; // (src/rolimons/values/usd-chart.js reads it too)
  const OFF = 'data-rb-usd-off'; // (src/rolimons/values/usd.js)
  const SETTINGS = 'data-rb-settings'; // (src/shared/settings.js: on <html> once the settings are read)
  const OFF_KEYS = 'data-rb-off'; // (src/shared/settings.js: the switches that are off, by key)
  const SWITCH = 'roli-usd-chart'; // ("USD line on charts")
  const ID = 'rb-usd';
  const AXIS = 'rb-usd-axis';
  const GOLD = '#e0c474';
  const DAY = 864e5;
  const inRobux = (c) => PLAYER || c.renderTo.id === VALUE_CHART; // (the USD line on Rolimon's R$ axis, at today's rate)
  const drawn = new WeakMap(); // chart -> the attribute's words last put in its line
  let read = [null, null, null]; // [the attribute's words, its points, one a day (null: not for this page), the same with today's live]
  let queued = false;
  let H = null;

  // the lines turned on and off, by kind of chart: { player: { Value: true, USD: false, ... }, ... }
  function prefs() {
    try {
      const all = JSON.parse(localStorage.getItem(PREFS));
      return all && typeof all === 'object' ? all : {};
    } catch (e) {
      return {};
    }
  }
  // a chart's own lines (not the navigator's)
  const lines = (c) => c.series.filter((s) => !s.options.isInternal && !/^Navigator/.test(s.name));
  function remember(c) {
    const all = prefs();
    const kind = KIND[c.renderTo.id];
    const mine = Object.assign({}, all[kind]);
    for (const s of lines(c)) mine[s.name] = !!s.visible;
    all[kind] = mine;
    try {
      localStorage.setItem(PREFS, JSON.stringify(all));
    } catch (e) {}
    want(c);
  }
  // the USD line on in a chart: its points asked for
  function want(c) {
    const usd = c.get(ID);
    if (usd && usd.visible && document.documentElement && !document.documentElement.hasAttribute(WANT)) document.documentElement.setAttribute(WANT, '');
  }

  function charts() {
    try {
      H = typeof Highcharts !== 'undefined' ? Highcharts : null; // eslint-disable-line no-undef
    } catch (e) {}
    if (!H || !Array.isArray(H.charts)) return [];
    return H.charts.filter((c) => c && c.renderTo && CONTAINERS.includes(c.renderTo.id) && c.xAxis && c.xAxis[0] && c.yAxis && c.yAxis[0]);
  }
  // Rolimon's lines have their points (its empty first chart: not yet)
  const filled = (c) => lines(c).some((s) => s.options.id !== ID && s.xData && s.xData.length);

  // a face's old asset id, from its bundle's page
  function asset() {
    const html = document.documentElement;
    if (page[1] !== 'bundle' || !html || html.hasAttribute(ASSET)) return;
    let d = null;
    try {
      d = typeof bundle_details_data !== 'undefined' ? bundle_details_data : null; // eslint-disable-line no-undef
    } catch (e) {}
    const id = d && d.migrated_from_asset_id;
    if (Number.isSafeInteger(id) && id > 0) html.setAttribute(ASSET, String(id));
  }

  function fmt(n) {
    if (n == null || !(n > 0)) return '-';
    const cents = Math.max(1, Math.round(n * 100));
    if (cents < 1000) return '$' + (cents / 100).toFixed(2);
    return '$' + Math.round(n).toLocaleString('en-US');
  }

  // the points, one a day from the first to the last, a day RoUtility has none for with the day's before it:
  // [[day, usd, RoUtility's value or null, its RAP or null], ...]
  const robux = (n) => (Number.isFinite(n) && n > 0 && n < 1e12 ? n : null);
  function everyDay(points) {
    const out = [];
    for (const p of points) {
      if (!Array.isArray(p) || !Number.isFinite(p[0]) || p[0] % DAY || !(typeof p[1] === 'number' && p[1] > 0)) continue;
      const last = out.length ? out[out.length - 1] : null;
      if (last && p[0] <= last[0]) continue;
      if (last && p[0] - last[0] < 400 * DAY) for (let d = last[0] + DAY; d < p[0]; d += DAY) out.push([d, last[1], last[2], last[3]]);
      out.push([p[0], p[1], robux(p[2]), robux(p[3])]);
    }
    return out;
  }

  // the same with today's point at the USD in the player's stats (live: [today, usd]; none, or a record that's already past
  // that day: as it is)
  function withLive(rows, live) {
    if (!Array.isArray(live) || !(live[0] >= rows[rows.length - 1][0])) return rows;
    const out = everyDay(rows.filter((p) => p[0] < live[0]).concat([live]));
    return out.length && out[out.length - 1][0] === live[0] ? out : rows;
  }

  // The USD line's heights in Robux: each day's dollars at today's rate, one for the whole line. An item's: its
  // value per dollar on the newest day with both; none on any day: its RAP per dollar on the newest day with both; none:
  // Rolimon's RAP (the page's) per the newest dollars; none: RAP_RATE
  const RAP_RATE = 1000 / 2.5;
  // Rolimon's RAP of the page's item or bundle (its own item_details_data or bundle_details_data), or null
  function pageRap() {
    let d = null;
    try {
      if (page[1] === 'item') d = typeof item_details_data !== 'undefined' ? item_details_data : null; // eslint-disable-line no-undef
      if (page[1] === 'bundle') d = typeof bundle_details_data !== 'undefined' ? bundle_details_data : null; // eslint-disable-line no-undef
    } catch (e) {}
    return d ? robux(d.rap) : null;
  }
  // A player's: their collection's value per dollar on the newest day it's one items go for; none: Rolimon's newest Value
  // on the chart per the newest dollars, if that's one; none: RAP_RATE
  const RATE_LEAST = 1000 / 4; // ($4 a 1k)
  const RATE_MOST = 1000 / 2; // ($2 a 1k)
  const makesSense = (rate) => rate >= RATE_LEAST && rate <= RATE_MOST;
  // (rows: as drawn, today's live; record: RoUtility's own)
  function playerRate(c, rows, record) {
    for (let i = record.length - 1; i >= 0; i--) if (record[i][2] !== null && makesSense(record[i][2] / record[i][1])) return record[i][2] / record[i][1];
    const value = lines(c).find((s) => s.name === 'Value');
    const known = value && value.yData ? value.yData.filter((y) => robux(y) !== null) : [];
    const roli = known.length ? known[known.length - 1] / rows[rows.length - 1][1] : 0;
    return makesSense(roli) ? roli : RAP_RATE;
  }
  function itemRate(rows) {
    const newest = (k) => {
      for (let i = rows.length - 1; i >= 0; i--) if (rows[i][1] !== null && (k === 1 || rows[i][k] !== null)) return rows[i];
      return null;
    };
    const valued = newest(2);
    if (valued) return valued[2] / valued[1];
    const rap = newest(3);
    if (rap) return rap[3] / rap[1];
    const roli = pageRap();
    const today = newest(1);
    return roli !== null && today ? roli / today[1] : RAP_RATE;
  }
  const rates = new WeakMap(); // chart -> the rate its USD line is drawn at (none: no points yet, or in dollars)
  // a chart's USD points: in dollars on an item's History chart, in Robux on the others
  function pointsFor(c, rows, record) {
    if (!inRobux(c)) return rows.map((p) => [p[0], p[1]]);
    const rate = PLAYER ? playerRate(c, rows, record) : itemRate(rows);
    rates.set(c, rate);
    return rows.map(([x, usd]) => [x, usd === null ? null : Math.round(usd * rate)]);
  }
  let dollars = new Map(); // the day -> its USD (the tooltip's, whatever the line's height)

  // Rolimon's tooltip, with the USD line's number in dollars (Rolimon's writes every line's as R$, "25,561", and its
  // Value chart's writes none for a line it doesn't know).
  // On an item's Value chart, also each of Rolimon's lines shown, at its last point on or before the day: its Value,
  // Demand and Trend have a point only where they changed, and a shared tooltip lists only the lines with a point at
  // the very time hovered, which now is nearly always one of the USD line's days (a point each), so it would have
  // shown USD alone; and so the USD line's own day when one of theirs is hovered. (Not on the History chart: a day
  // without sales has no price.)
  const USD_LINE = /(USD(?:<\/span>)?: )(<b>[^<]*<\/b>)?/;
  function held(c, ctx) {
    const points = ctx.points || [];
    if (c.renderTo.id !== VALUE_CHART || typeof ctx.x !== 'number') return ctx;
    const there = new Set(points.map((p) => p.series));
    const more = [];
    for (const s of c.series) {
      if (!s.visible || there.has(s) || s.options.isInternal || /^Navigator/.test(s.name)) continue;
      let last = null;
      for (const p of s.points || []) {
        if (p.x > ctx.x) break;
        if (p.y !== null && p.y !== undefined) last = p;
      }
      if (last && s.options.id === ID && ctx.x - last.x >= DAY) last = null; // (the USD line: that day's, or none)
      if (!last) continue;
      more.push(last.getLabelConfig());
      if (s.state === 'inactive') s.setState(''); // (Highcharts fades the lines not hovered: not one shown in the tooltip)
    }
    if (!more.length) return ctx;
    const all = points.concat(more).sort((a, b) => c.series.indexOf(a.series) - c.series.indexOf(b.series));
    return Object.assign({}, ctx, { points: all });
  }
  function tooltip(c) {
    const own = c.tooltip && c.tooltip.options && c.tooltip.options.formatter;
    if (typeof own !== 'function' || own.rbUsd) return;
    const formatter = function () {
      const ctx = held(c, this);
      let text = own.apply(ctx, arguments);
      const p = (ctx.points || []).find((q) => q.series && q.series.options.id === ID);
      const usd = p ? dollars.get(p.x) : undefined; // (its dollars: the line's height is in Robux, but on an item's History chart)
      if (typeof text === 'string' && typeof usd === 'number') text = text.replace(USD_LINE, (all, words) => words + '<b>' + fmt(usd) + '</b>');
      return text;
    };
    formatter.rbUsd = true;
    c.update({ tooltip: { formatter } }, false);
  }

  // --- the dollars' numbers on a player's chart ---
  const APART = 45; // (px between two of them, at least: at most twice as far; Rolimon's R$ numbers are 60 to 90 apart)
  const TOP = 8; // (px under the plot's top where none is put: Rolimon's own topmost has no number either)
  // the tidy amounts of dollars from min to max (R$), as places on the R$ axis
  function places(axis, rate, min, max) {
    const px = (axis.len * rate) / (max - min); // (px a dollar)
    if (!(px > 0) || !Number.isFinite(px)) return [];
    const ten = Math.pow(10, Math.floor(Math.log10(APART / px)));
    const step = ten * [1, 2, 2.5, 5, 10].find((n) => n * ten * px >= APART - 0.01 || n === 10);
    const out = [];
    for (let n = Math.ceil(min / rate / step - 1e-6); (max / rate - n * step) * px >= TOP; n++) out.push(n * step * rate);
    return out;
  }
  // "$0", "$0.50", "$250", "$2.5k", "$1.25M" (as Rolimon's "2.5k", "1.25M")
  function short(n) {
    const cents = Math.round(n * 100) / 100;
    if (cents < 1000) return '$' + (Number.isInteger(cents) ? cents : cents.toFixed(2));
    const [by, unit] = cents < 1e6 ? [1e3, 'k'] : [1e6, 'M'];
    return '$' + Math.round((cents / by) * 100) / 100 + unit;
  }
  function addNumbers(c, robuxAxis) {
    c.addAxis(
      {
        id: AXIS,
        linkedTo: c.yAxis.indexOf(robuxAxis),
        visible: false, // (until the line is shown with its points: numbers() below)
        title: { text: 'USD' },
        opposite: !robuxAxis.opposite,
        gridLineWidth: 0,
        tickWidth: 1,
        tickLength: 5,
        showLastLabel: true,
        labels: {
          y: 4, // (level with their marks)
          formatter() {
            return short(this.value / rates.get(c));
          },
        },
        tickPositioner(min, max) {
          return rates.has(c) ? places(this, rates.get(c), min, max) : [];
        },
      },
      false,
      false,
      false
    );
  }
  // Shown while the line is, with its points (not drawn yet: the caller redraws, or Highcharts does after a line's turning
  // on or off)
  function numbers(c) {
    const axis = PLAYER && c.get(AXIS);
    const line = c.get(ID);
    const on = !!line && line.visible && rates.has(c);
    if (axis && axis.options.visible !== on) axis.update({ visible: on }, false);
  }
  // Rolimon's "Download CSV" (Highcharts' export-data): the USD column in dollars, not the line's heights
  function csv(c, e) {
    const rows = (e && e.dataRows) || [];
    const at = rows.length ? rows[0].indexOf('USD') : -1;
    if (at < 0 || !rates.has(c)) return;
    for (const row of rows.slice(1)) {
      const usd = row.xValues ? dollars.get(row.xValues[0]) : undefined;
      if (typeof row[at] === 'number' && usd !== undefined) row[at] = usd;
    }
  }

  // A click on the USD line: Rolimon's own click (its plotOptions'; none on an item's charts: undefined), on
  // Rolimon's point nearest the pointer (of its lines shown or not: a point with a number), as Highcharts picks it on
  // Rolimon's lines (the nearest in time); a real one of its points where it has one drawn
  function clickFor(c) {
    const o = c.options.plotOptions;
    const own = o && o.series && o.series.point && o.series.point.events && o.series.point.events.click;
    if (typeof own !== 'function') return undefined;
    return function (e) {
      const at = e && Number.isFinite(e.chartX) ? c.xAxis[0].toValue(e.chartX) : this.x;
      let best = null;
      for (const s of lines(c)) {
        if (s.options.id === ID || !s.xData) continue;
        for (let i = 0; i < s.xData.length; i++) {
          const x = s.xData[i];
          const y = s.yData ? s.yData[i] : null;
          if (y !== null && y !== undefined && Number.isFinite(x) && (best === null || Math.abs(x - at) < Math.abs(best - at))) best = x;
        }
      }
      if (best !== null) {
        let point = null;
        for (const s of lines(c)) if (!point && s.options.id !== ID) point = (s.points || []).find((p) => p.x === best && !p.isNull) || null;
        own.call(point || { x: best }, e);
      }
      return false;
    };
  }

  // --- the USD line where it lies on another line ---
  const NEAR = 2.1; // (px between the two lines' middles: 2 px lines this close touch, nothing between them)
  const DASH = 8; // (px of gold, then px of the other line's colour)
  const STEP = 1; // (px between the spots looked at along the USD line)
  const LEAST = 2 * DASH; // (px: a stretch too short for both colours stays gold)
  const JOIN = 4; // (px: a stretch isn't ended by a parting shorter than this)
  const overs = new WeakMap(); // the USD line -> (another line's colour -> the path drawn over it)
  // a line's pieces as drawn on the screen: [x0, y0, x1, y1] in px from the chart's corner, in order of x (x0 <= x1;
  // a step line as its steps); none over a gap (a null point)
  function pieces(s) {
    const out = [];
    const step = s.options.step;
    let a = null;
    for (const p of s.points || []) {
      if (p.isNull || !Number.isFinite(p.plotX) || !Number.isFinite(p.plotY)) {
        a = null;
        continue;
      }
      const b = [s.xAxis.pos + p.plotX, s.yAxis.pos + p.plotY];
      if (a) {
        if (step === true || step === 'left') out.push([a[0], a[1], b[0], a[1]], [b[0], a[1], b[0], b[1]]);
        else if (step === 'right') out.push([a[0], a[1], a[0], b[1]], [a[0], b[1], b[0], b[1]]);
        else if (step === 'center') {
          const m = (a[0] + b[0]) / 2;
          out.push([a[0], a[1], m, a[1]], [m, a[1], m, b[1]], [m, b[1], b[0], b[1]]);
        } else out.push([a[0], a[1], b[0], b[1]]);
      }
      a = b;
    }
    return out;
  }
  // px from a spot to a piece
  function gap(x, y, q) {
    const dx = q[2] - q[0];
    const dy = q[3] - q[1];
    const l = dx * dx + dy * dy;
    let t = l ? ((x - q[0]) * dx + (y - q[1]) * dy) / l : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(q[0] + t * dx - x, q[1] + t * dy - y);
  }
  // whether a spot lies on a line: px to the nearest of its pieces when that's NEAR or less, else Infinity (its pieces
  // in order of x: the first one that may reach the spot found by halves)
  function away(qs, x, y) {
    let lo = 0;
    let hi = qs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (qs[mid][2] < x - NEAR) lo = mid + 1;
      else hi = mid;
    }
    let best = Infinity;
    for (let i = lo; i < qs.length && qs[i][0] <= x + NEAR; i++) best = Math.min(best, gap(x, y, qs[i]));
    return best <= NEAR ? best : Infinity;
  }
  // The stretches of the USD line lying on another line shown: that line's colour -> an SVG path along them (from the
  // plot's corner, as the line's own). The line is followed spot by spot, STEP px apart, along its flat and its steep
  // parts; a spot lies on the line the one before it did, if it still does, else on the nearest. (Lines only: not the
  // columns of an item's sales.)
  function overlaps(c, line) {
    const out = new Map();
    const others = c.series
      .filter((s) => s !== line && s.visible && s.graph && !s.options.isInternal && !/^Navigator/.test(s.name) && s.xAxis === line.xAxis)
      .map((s) => ({ color: s.color, qs: pieces(s) }))
      .filter((o) => o.qs.length);
    if (!others.length) return out;
    const under = (x, y, before) => {
      if (before && away(before.qs, x, y) <= NEAR) return before;
      let best = null;
      let least = Infinity;
      for (const o of others) {
        const d = away(o.qs, x, y);
        if (d < least) [best, least] = [o, d];
      }
      return best;
    };
    const left = line.xAxis.pos;
    const top = line.yAxis.pos;
    const px = (n) => Math.round(n * 100) / 100;
    let run = null; // { on: the other line, spots: [[x, y, a corner?, px from its start], ...], all: its px, len and n: its px and spots up to the last one on that line }
    const end = () => {
      if (run && run.len >= LEAST) {
        // (cut to whole pairs of gold and colour, so it doesn't end in a speck of it)
        const most = Math.floor(run.len / LEAST) * LEAST + STEP / 2;
        const kept = run.spots.slice(0, run.n).filter((p) => p[3] <= most).filter((p, i, all) => i === 0 || i === all.length - 1 || p[2]);
        const d = kept.map((p, i) => (i ? 'L ' : 'M ') + px(p[0] - left) + ' ' + px(p[1] - top)).join(' ');
        out.set(run.on.color, (out.has(run.on.color) ? out.get(run.on.color) + ' ' : '') + d);
      }
      run = null;
    };
    const mine = pieces(line);
    for (let k = 0; k < mine.length; k++) {
      const q = mine[k];
      const joined = k > 0 && mine[k - 1][2] === q[0] && mine[k - 1][3] === q[1]; // (no gap between them)
      if (!joined) end();
      const len = Math.hypot(q[2] - q[0], q[3] - q[1]);
      const n = Math.max(1, Math.ceil(len / STEP));
      for (let i = joined ? 1 : 0; i <= n; i++) {
        const spot = [q[0] + ((q[2] - q[0]) * i) / n, q[1] + ((q[3] - q[1]) * i) / n, i === n, 0];
        const on = under(spot[0], spot[1], run && run.on);
        if (run) spot[3] = run.all += i ? len / n : 0;
        if (run && on === run.on) {
          run.n = run.spots.push(spot);
          run.len = run.all;
        } else if (run && !on && run.all - run.len <= JOIN) run.spots.push(spot);
        else {
          end();
          spot[3] = 0;
          if (on) run = { on, spots: [spot], all: 0, len: 0, n: 1 };
        }
      }
    }
    end();
    return out;
  }
  // those stretches drawn: one path a colour, in the USD line's own group (cut, faded, hidden and taken away with it)
  function paint(c, line, want) {
    let have = overs.get(line);
    if (!have) overs.set(line, (have = new Map()));
    for (const [color, el] of have) {
      if (want.has(color)) continue;
      el.destroy();
      have.delete(color);
    }
    for (const [color, d] of want) {
      if (!have.has(color)) {
        const look = { stroke: color, 'stroke-width': line.options.lineWidth || 2, 'stroke-dasharray': DASH + ',' + DASH, 'stroke-dashoffset': DASH, fill: 'none', zIndex: 2 };
        have.set(color, c.renderer.path().attr(look).addClass('rb-usd-over').add(line.group)); // (gold first: the offset)
      }
      have.get(color).attr({ d });
    }
  }
  // after each drawing of the chart: at once, or when Highcharts moves the line to its new place (a range button), taken
  // off until it's there (its drawn path is then its new one; at most 2 s)
  const drawings = new WeakMap(); // chart -> its drawings so far
  function dash(c) {
    const turn = (drawings.get(c) || 0) + 1;
    drawings.set(c, turn);
    const until = Date.now() + 2000;
    const look = () => {
      try {
        if (drawings.get(c) !== turn || !c.renderTo || !c.renderTo.isConnected || !c.series) return; // (drawn again since, or destroyed by Rolimon's)
        const line = c.get(ID);
        if (!line || !line.group) return;
        const there = !line.graph || !line.graphPath || line.graph.element.getAttribute('d') === line.graphPath.map((p) => p.join(' ')).join(' ');
        if (there || Date.now() > until) return paint(c, line, line.visible && line.graph ? overlaps(c, line) : new Map());
        paint(c, line, new Map());
        requestAnimationFrame(look);
      } catch (e) {
        console.error('[RoTrading Utilities]', e);
      }
    };
    look();
  }

  // A chart's first time with its points: Rolimon's lines on or off as last left, empty axes hidden, the USD line added
  // (on only if it was left on), each line's turning on or off remembered
  const ready = new WeakSet();
  function turns(c, s) {
    for (const way of ['show', 'hide'])
      H.addEvent(s, way, () => {
        remember(c);
        numbers(c);
      });
  }
  let none = false; // (RoUtility had nothing for this page: no USD line, until points come after all)
  // (a bundle that was never a face: RoUtility knows nothing by it, so no USD line)
  const lineFits = () => !off() && !(page[1] === 'bundle' && !(document.documentElement && document.documentElement.hasAttribute(ASSET)));
  function setUp(c) {
    ready.add(c);
    const x = c.xAxis[0];
    const shown = [x.min, x.max];
    const saved = prefs()[KIND[c.renderTo.id]] || {};
    for (const a of c.yAxis) if (!(c.navigator && c.navigator.yAxis === a) && a.options.showEmpty !== false) a.update({ showEmpty: false }, false);
    for (const s of lines(c)) if (typeof saved[s.name] === 'boolean' && s.visible !== saved[s.name]) s.setVisible(saved[s.name], false);
    for (const s of lines(c)) turns(c, s);
    tooltip(c);
    if (PLAYER) H.addEvent(c, 'exportData', (e) => csv(c, e));
    H.addEvent(c, 'render', () => dash(c));
    if (!none && lineFits()) addLine(c);
    c.redraw(false);
    if (x.min !== shown[0] || x.max !== shown[1]) x.setExtremes(shown[0], shown[1], true, false); // (the range shown stays)
    want(c);
  }

  // The USD line and its axis (not drawn yet: the caller redraws), on only if it was left on
  function addLine(c) {
    const saved = prefs()[KIND[c.renderTo.id]] || {};
    const first = c.yAxis[0].options; // (Rolimon's own first axis: R$)
    // a player's chart, an item's Value chart: on the axis of Rolimon's Value line (its first axis if it has none by that
    // name), in Robux; a player's with the dollars' numbers on the other side
    const valueLine = inRobux(c) ? lines(c).find((s) => s.name === 'Value') || null : null;
    const onAxis = !inRobux(c) ? AXIS : valueLine ? valueLine.yAxis : c.yAxis[0];
    if (PLAYER && !c.get(AXIS)) addNumbers(c, onAxis);
    if (onAxis === AXIS && !c.get(AXIS)) c.addAxis(
      {
        id: AXIS,
        title: { text: first.title && first.title.text ? 'USD' : null },
        opposite: !c.yAxis[0].opposite,
        height: first.height,
        top: first.top,
        min: 0,
        showEmpty: false,
        gridLineWidth: 0,
        labels: {
          enabled: !(first.labels && first.labels.enabled === false),
          formatter() {
            return '$' + this.axis.defaultLabelFormatter.call(this);
          },
        },
      },
      false,
      false,
      false
    );
    const click = clickFor(c);
    c.addSeries(
      Object.assign(
        {
          id: ID,
          name: 'USD',
          type: 'line',
          color: GOLD,
          yAxis: onAxis === AXIS ? AXIS : onAxis.options.id !== undefined ? onAxis.options.id : onAxis.options.index, // (its index)
          data: [],
          showInNavigator: false,
          dataGrouping: { enabled: false },
          marker: { enabled: false },
          visible: saved.USD === true,
        },
        click ? { point: { events: { click } } } : {} // (in place of Rolimon's own on this line: above)
      ),
      false,
      false
    );
    const line = c.get(ID);
    if (line) turns(c, line);
  }

  // no USD line after all (RoUtility had nothing: an empty answer), or the USD line turned off
  function drop(c) {
    const line = c.get(ID);
    const axis = c.get(AXIS);
    drawn.delete(c); // (its points put in again if the line comes back)
    rates.delete(c);
    if (!line && !axis) return;
    if (line) line.remove(false);
    if (axis) axis.remove(false);
    c.redraw(false);
  }

  // the USD line's points, once they're there (rows: [[day, usd, RoUtility's value or null, its RAP or null], ...], as drawn;
  // record: the same without today's live)
  function fill(c, words, rows, record) {
    if (!c.get(ID) && lineFits()) addLine(c); // (taken away when nothing came, and its points came after all)
    const line = c.get(ID);
    if (!line || drawn.get(c) === words) return; // (done)
    drawn.set(c, words);
    const x = c.xAxis[0];
    const shown = [x.min, x.max];
    line.setData(pointsFor(c, rows, record), false, false, false);
    numbers(c);
    c.redraw(false);
    if (x.min !== shown[0] || x.max !== shown[1]) x.setExtremes(shown[0], shown[1], true, false); // (the range shown stays)
  }

  const off = () => {
    const html = document.documentElement;
    return !!html && (html.hasAttribute(OFF) || (html.getAttribute(OFF_KEYS) || '').split(' ').includes(SWITCH));
  };
  const known = () => !!document.documentElement && document.documentElement.hasAttribute(SETTINGS);

  function draw() {
    queued = false;
    if (!known()) return; // (the settings not read yet: whether there's a USD line isn't known)
    asset();
    const all = charts().filter((c) => ready.has(c) || filled(c));
    if (off()) {
      for (const c of all) if (ready.has(c)) drop(c); // (Rolimon's own charts: none set up)
      return;
    }
    for (const c of all) if (!ready.has(c)) setUp(c);
    const html = document.documentElement;
    const words = html && html.getAttribute(ATTR);
    if (!words || !all.length) return;
    if (read[0] !== words) {
      let got = null;
      try {
        got = JSON.parse(words);
      } catch (e) {}
      const data = got && got.page === page[2] && Array.isArray(got.points) ? everyDay(got.points) : [];
      const drawnRows = data.length && page[1] === 'player' ? withLive(data, got.live) : data;
      read = [words, data.length ? data : null, drawnRows];
      dollars = new Map(drawnRows.filter((p) => p[1] !== null).map((p) => [p[0], p[1]]));
    }
    none = !read[1];
    if (none) {
      for (const c of all) drop(c);
      return;
    }
    for (const c of all) fill(c, words, read[2], read[1]);
  }

  function drawNow() {
    try {
      draw();
    } catch (e) {
      console.error('[RoTrading Utilities]', e);
    }
  }
  new MutationObserver((changes) => {
    // (a drawn line's points changed: at once, before the page is next painted. Today's live number comes in the very frame
    // the line is first drawn in, just after it: a frame later the line's end was seen to jump)
    if (changes.some((m) => m.attributeName === ATTR) && charts().some((c) => drawn.has(c))) {
      const later = queued;
      drawNow();
      queued = later; // (a drawing already asked for still comes)
      return;
    }
    if (queued) return;
    queued = true;
    requestAnimationFrame(drawNow);
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: [ATTR, OFF, SETTINGS, OFF_KEYS] }); // (the document,
  //  not <html>: a script run this early may come before <html> exists)
});
