// Runs in Rolimon's own page (world: MAIN): Repost and Remove for your own ads, asked for by
// src/rolimons/trade-ads/ad-history.js with window.postMessage.
//
// `fill` puts an ad's items, Robux and tags in the ad creator's boxes, with Rolimon's own functions and rules. It
// never posts an ad. `remove` shows Rolimon's own "Remove this trade ad?" and, after your yes, sends Rolimon's own
// request for that ad. It's the only request in this folder.

(function (start) {
  // (The public copy: only once the person has agreed, which src/agree/gate.js says after reading their answer; this world can't
  // read it itself. A page that says so in its place gains nothing: what runs in the page's own world can do only what the
  // page's own scripts can, and the extension's own part still waits for the answer in the browser's storage.)
  if (document.documentElement && document.documentElement.hasAttribute('data-rb-agreed')) return start();
  document.addEventListener('rb-agreed', () => start(), { once: true });
})(function () {
  const ME = 'rolimons-blocker';
  const REMOVE_URL = 'https://api.rolimons.com/tradeads/v1/removead/';
  // the ads' tag numbers (generate_item_slot_img_url, tradeads8.js) -> names
  const AD_TAGS = [null, 'demand', 'rares', 'robux', 'any', 'upgrade', 'downgrade', 'rap', 'wishlist', 'projecteds', 'adds'];
  const SWAL = { background: '#22282b' }; // (Rolimon's own boxes)

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.rbAsk !== ME || !d.job) return;
    const say = (o) => window.postMessage(Object.assign({ rbAnswer: ME, n: d.n }, o), location.origin);
    run(d.job, (on) => say({ hold: on }))
      .catch((err) => ({ error: 'failed', text: String((err && err.message) || err) }))
      .then((answer) => say({ answer }));
  });

  // (hold(true) as Rolimon's box opens, hold(false) once it's answered: above)
  async function run(job, hold) {
    if (job.do === 'fill') return fill(job.ad || {}, hold);
    if (job.do === 'remove') return remove(Array.isArray(job.ids) ? job.ids : [], hold);
    if (job.do === 'contents') return contents(Array.isArray(job.ids) ? job.ids : []);
    return { error: 'unknown' };
  }

  // Rolimon's own variables and functions, read by name (some are "let", which aren't on window: only a plain name
  // reaches them; one not there, or not yet set, reads as undefined)
  /* global trade_object, mixer_item_click_handler, jwt_player_id, live_player_assets, item_details,
     inventory_asset_item_key_map, CLICK_MODE_IDLE, generate_trade_html, calculate_trade_object_totals,
     display_trade_totals, update_robux_limit_warnings, generate_trade_ad_data_from_trade_object,
     update_submit_button_state, robux_input_change_handler, Swal, trade_ads_full, cooldown_active,
     trade_ads_currently_disabled, TAG_ID_ANY, TAG_ID_DEMAND,
     TAG_ID_RARES, TAG_ID_ROBUX, TAG_ID_UPGRADE, TAG_ID_DOWNGRADE, TAG_ID_RAP, TAG_ID_WISHLIST, TAG_ID_PROJECTEDS,
     TAG_ID_ADDS */
  const PAGE = {
    trade_object: () => trade_object,
    mixer_item_click_handler: () => mixer_item_click_handler,
    jwt_player_id: () => jwt_player_id,
    live_player_assets: () => live_player_assets,
    item_details: () => item_details,
    inventory_asset_item_key_map: () => inventory_asset_item_key_map,
    CLICK_MODE_IDLE: () => CLICK_MODE_IDLE,
    generate_trade_html: () => generate_trade_html,
    calculate_trade_object_totals: () => calculate_trade_object_totals,
    display_trade_totals: () => display_trade_totals,
    update_robux_limit_warnings: () => update_robux_limit_warnings,
    generate_trade_ad_data_from_trade_object: () => generate_trade_ad_data_from_trade_object,
    update_submit_button_state: () => update_submit_button_state,
    robux_input_change_handler: () => robux_input_change_handler,
    Swal: () => Swal,
    trade_ads_full: () => trade_ads_full,
    cooldown_active: () => cooldown_active,
    trade_ads_currently_disabled: () => trade_ads_currently_disabled,
    TAG_ID_ANY: () => TAG_ID_ANY,
    TAG_ID_DEMAND: () => TAG_ID_DEMAND,
    TAG_ID_RARES: () => TAG_ID_RARES,
    TAG_ID_ROBUX: () => TAG_ID_ROBUX,
    TAG_ID_UPGRADE: () => TAG_ID_UPGRADE,
    TAG_ID_DOWNGRADE: () => TAG_ID_DOWNGRADE,
    TAG_ID_RAP: () => TAG_ID_RAP,
    TAG_ID_WISHLIST: () => TAG_ID_WISHLIST,
    TAG_ID_PROJECTEDS: () => TAG_ID_PROJECTEDS,
    TAG_ID_ADDS: () => TAG_ID_ADDS,
  };
  const get = (name) => {
    try {
      return PAGE[name] ? PAGE[name]() : undefined;
    } catch (e) {
      return undefined; // (not on this page)
    }
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // --- fill ---

  function creator() {
    const t = get('trade_object');
    return t && Array.isArray(t.item_slots) && typeof get('mixer_item_click_handler') === 'function' ? t : null;
  }

  // 'ready' once Rolimon's has read the inventory; else why it can't: 'logged-out', 'private', 'terminated', 'failed'
  async function inventory(ms) {
    const start = Date.now();
    for (;;) {
      if (get('jwt_player_id') == null) return 'logged-out';
      const a = get('live_player_assets');
      if (a && typeof a === 'object') {
        if (a.playerTerminated) return 'terminated';
        if (a.playerPrivacyEnabled) return 'private';
        if (a.playerAssets) {
          await sleep(0); // (Rolimon's builds its counts right after)
          return 'ready';
        }
      }
      // (where Rolimon's says the inventory can't load: its id here, as RB.SEL can't be reached from this world)
      const center = document.getElementById('inventory_mix_container_center');
      if (center && !center.classList.contains('spinner-lg') && document.readyState === 'complete' && Date.now() - start > 3000) return 'failed';
      if (Date.now() - start > ms) return 'failed';
      await sleep(150);
    }
  }

  // asset id -> the creator's key ("1:1028606")
  function keys() {
    const map = new Map();
    const details = get('item_details') || {};
    const fromInventory = get('inventory_asset_item_key_map');
    if (fromInventory && typeof fromInventory === 'object') for (const [a, k] of Object.entries(fromInventory)) map.set(String(a), k);
    for (const [k, d] of Object.entries(details)) if (Array.isArray(d) && d[11] != null && !map.has(String(d[11]))) map.set(String(d[11]), k);
    return map;
  }

  function tagId(name) {
    const fixed = { any: 1, demand: 2, rares: 3, robux: 4, upgrade: 5, downgrade: 6, rap: 7, wishlist: 8, projecteds: 9, adds: 10 };
    const own = get('TAG_ID_' + String(name).toUpperCase());
    return typeof own === 'number' ? own : fixed[name] || null;
  }

  function redraw(t) {
    for (const f of ['generate_trade_html', 'calculate_trade_object_totals', 'display_trade_totals', 'update_robux_limit_warnings',
      'generate_trade_ad_data_from_trade_object', 'update_submit_button_state']) {
      const fn = get(f);
      if (typeof fn === 'function') fn(t);
    }
  }

  async function fill(ad, hold) {
    let t = creator();
    for (let i = 0; !t && i < 100; i++) {
      await sleep(150); // (a Repost link from another page: Rolimon's scripts may still be loading)
      t = creator();
    }
    if (!t) return { error: 'not-creator' };
    if (get('jwt_player_id') == null) return { error: 'logged-out' };
    const inv = await inventory(20000);
    const box = document.getElementById('offer_robux_textbox');
    const busy = t.item_slots.some((s) => s != null) || Number(box && box.value) > 0;
    if (busy) {
      const ok = await ask('Replace this trade ad?', 'The items in Offer and Request will be swapped for the ones of the ad you repost.', 'Replace', hold);
      if (!ok) return { cancelled: true };
    }
    t.item_slots = t.item_slots.map(() => null);
    t.selected_slot = null;
    t.ui_input_mode = typeof get('CLICK_MODE_IDLE') === 'number' ? get('CLICK_MODE_IDLE') : 0;
    const click = get('mixer_item_click_handler');
    const map = keys();
    const details = get('item_details') || {};
    const filled = () => t.item_slots.filter((s) => s != null).length;
    const left = [];
    const add = (key, side) => {
      const before = filled();
      if (key != null) click(key, side);
      return filled() > before;
    };
    const keyOf = (id) => {
      const s = String(id);
      const b = /^b(\d{1,20})$/.exec(s);
      if (b) return details['2:' + b[1]] ? '2:' + b[1] : null;
      return map.get(s) || (details['1:' + s] ? '1:' + s : null);
    };
    for (const it of ad.offer || []) {
      const key = keyOf(it.id);
      if (add(key, 0)) continue;
      left.push({ side: 'offer', id: it.id, name: it.name || (key && details[key] ? details[key][0] : null),
        why: !key ? 'unlisted' : inv === 'ready' ? 'not-owned' : 'inventory' });
    }
    for (const it of ad.request || []) {
      const key = keyOf(it.id);
      if (add(key, 1)) continue;
      left.push({ side: 'request', id: it.id, name: it.name || (key && details[key] ? details[key][0] : null), why: !key ? 'unlisted' : 'full' });
    }
    for (const name of ad.tags || []) {
      if (add(tagId(name), 1)) continue;
      left.push({ side: 'request', tag: name, why: 'full' });
    }
    const robux = Number.isSafeInteger(ad.robux) && ad.robux > 0 ? ad.robux : 0;
    if (box) {
      box.value = robux ? String(robux) : '';
      const changed = get('robux_input_change_handler');
      if (typeof changed === 'function') changed();
    }
    redraw(t);
    const most = Math.floor((t.offer_rap_total || 0) / 2);
    const wait = get('cooldown_active') ? 'cooldown' : get('trade_ads_currently_disabled') ? 'off' : null; // (Submit off for now)
    return { ok: true, left, inventory: inv, robux, robuxOver: robux > most, most, slots: filled(), wait };
  }

  // --- remove ---

  // Rolimon's own box, asking; while it's open, hold(true) (the time you take isn't counted: above)
  async function ask(title, text, button, hold) {
    hold(true);
    try {
      const swal = get('Swal');
      if (!swal || typeof swal.fire !== 'function') {
        await sleep(0); // (the hold message delivered before the browser's own box stops the page)
        return window.confirm(title + '\n\n' + text);
      }
      const r = await swal.fire({
        title: "<h2 style='color:#dddddd; margin-bottom: 0;'>" + title + '</h2>',
        type: 'warning',
        showCancelButton: true,
        background: SWAL.background,
        confirmButtonColor: '#3085d6',
        html: '<span style="color: #ddd;">' + text + '</span>',
        confirmButtonText: button,
      });
      return !!(r && r.value);
    } finally {
      hold(false);
    }
  }

  function showError(text) {
    const swal = get('Swal');
    if (!swal || typeof swal.fire !== 'function') return window.alert('Error! ' + text);
    swal.fire({ type: 'error', background: SWAL.background, title: '<span style="color: #ddd;">Error!</span>', html: '<span style="color: #ddd;">' + text + '</span>' });
  }

  // Rolimon's own words for each answer (remove_trade_ad, tradeads8.js)
  function errorText(r) {
    if (r.network || r.code == null) return r.status >= 200 && r.status < 300
      ? 'Error while removing trade ad, please try again later'
      : "There was a network error, or you're sending too many requests. Try again later.";
    switch (r.code) {
      case 1: return 'Trade ad ID is invalid';
      case 4: case 5: return "Verification problem, make sure you're verified or try logging out and re-verifying";
      case 6: return "You're submitting requests too quickly, please try again in a while";
      case 10: return "Server couldn't complete the operation, try again later";
      default: return 'Unexpected error, please try again later';
    }
  }

  async function post(id) {
    try {
      const res = await fetch(REMOVE_URL + encodeURIComponent(id), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' } });
      let body = null;
      try {
        body = await res.json();
      } catch (e) {}
      if (res.ok && body && body.success == 1) return { ok: true }; // eslint-disable-line eqeqeq
      return { ok: false, status: res.status, code: body && body.code != null ? body.code : null };
    } catch (e) {
      return { ok: false, network: true };
    }
  }

  async function remove(ids, hold) {
    ids = ids.filter((id) => Number.isSafeInteger(id) && id > 0);
    if (!ids.length) return { removed: [] };
    if (get('jwt_player_id') == null) return { error: 'logged-out' };
    const ok = await ask('Remove this trade ad?', 'It will no longer be visible in pages that list trade ads.', 'Remove', hold);
    if (!ok) return { cancelled: true };
    const removed = [];
    for (const id of ids) {
      if (removed.length) await sleep(400); // (one at a time, not too fast: Rolimon's refuses bursts)
      const r = await post(id);
      if (r.ok || r.code === 3 || r.code === 13) { // (3: doesn't exist, 13: already removed: gone either way)
        removed.push(id);
        continue;
      }
      const text = errorText(r);
      showError(text);
      return { removed, error: text };
    }
    return { removed };
  }

  // --- contents ---

  function contents(ids) {
    const want = new Set(ids.map(Number));
    const list = get('trade_ads_full');
    const out = {};
    if (!Array.isArray(list)) return { ads: out };
    for (const ad of list) {
      if (!ad || !want.has(ad.ad_id)) continue;
      const items = (slots) =>
        (slots || []).filter((s) => !s.is_tag).map((s) => {
          const m = /^2:(\d{1,20})$/.exec(String(s.item_id_string || ''));
          return m ? 'b' + m[1] : s.item_id;
        });
      out[ad.ad_id] = {
        offer: items(ad.offer_slots),
        robux: ad.offer_robux > 0 ? ad.offer_robux : 0,
        request: items(ad.request_slots),
        tags: (ad.request_slots || []).filter((s) => s.is_tag).map((s) => AD_TAGS[s.item_id]).filter(Boolean),
      };
    }
    return { ads: out };
  }
});
