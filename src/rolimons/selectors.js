// Every place the extension reads or changes on Rolimon's pages, in one list: RB.SEL.
// When Rolimon's changes its page and a button stops showing, the fix is almost always here.
// Also the names of the attributes the two worlds talk with on <html> (src/rolimons/page-world/).

var RB = globalThis.RB || (globalThis.RB = {});

RB.whenAgreed(() => { // (src/agree/gate.js: nothing before the person agrees)
RB.SEL = {
  // --- who is logged in (Rolimon's own top bar; src/rolimons/account.js) ---
  accountName: '#navbar_player_menu_player_name', // the name in the top bar ("Account" when logged out)
  accountProfileLink: '#navbar_player_menu_profile', // href "/player/<id>" when logged in
  verifyPath: '/verify', // Rolimon's log-in (verify) page

  // --- the top bar ---
  navbarRow: '.main-navbar-ul', // the row of Trading, Catalog, …, the account, More
  navbarAccountInner: '#navbarPlayerDropdown', // inside the account item; "Blocked" goes just before that item
  navbarItem: '.navbar_menu_item_outer', // one item of the row
  navbar: 'nav', // the whole top bar (the values switch goes in its top-right corner)
  navbarToggler: '.navbar-toggler', // Rolimon's menu button, shown when the row is folded away (narrow windows)

  // --- the pages with trade ads: the latest ads, one item's, one bundle's, one player's (all built the same way) ---
  adsPage: /^\/(?:trades|itemtrades\/\d+|bundletrades\/\d+|playertrades\/\d+)\/?$/, // rolimons.com/trades, /itemtrades/<id>, …
  playerAdsPage: /^\/playertrades\/(\d+)\/?$/, // one player's trade ads ("Player Trade Ads"), with their user id
  playerAdsPath: '/playertrades/', // + a user id: where "See ads" leads
  adCountsAttr: 'data-rb-ad-counts', // on <html>: each player's ads on every page of the list (src/rolimons/page-world/page-ads-and-values.js)
  hideAttr: 'data-rb-hide', // on <html>: the players whose ads src/rolimons/page-world/page-ads-and-values.js takes out of the pages
  dupesAttr: 'data-rb-dupes', // on <html>: "1" while duplicated ads are excluded (src/rolimons/trade-ads/duplicates.js, src/rolimons/page-world/page-ads-and-values.js)
  dupesCountAttr: 'data-rb-dupes-count', // on <html>: how many copies the list holds (src/rolimons/page-world/page-ads-and-values.js)
  worldAttr: 'data-rb-world', // on <html>: src/rolimons/page-world/page-ads-and-values.js is working on this page
  tipsAttr: 'data-rb-tips', // on <html>: src/rolimons/page-world/page-ads-and-values.js draws the extension's tooltips with Rolimon's own (RB.tip)
  tradeItemsAttr: 'data-rb-trade-items',
  headAssetsAttr: 'data-rb-head-assets',
  invPlayerAttr: 'data-rb-inv-player', // on <html>: the user id whose inventory the trade calculator shows, '' on All Items (src/rolimons/page-world/page-ads-and-values.js, for src/rolimons/items/not-for-trade.js)
  playerItemsAttr: 'data-rb-player-items', // on <html>: "<asset id>:<copies>,…" of the player whose page it is (src/rolimons/page-world/page-ads-and-values.js, for src/rolimons/values/usd.js)
  historyItemsAttr: 'data-rb-history-items',
  robuxAttr: 'data-rb-robux', // on <html>: "<min>,<max>" offered Robux while a limit is set (src/rolimons/trade-ads/robux-filter.js, src/rolimons/page-world/page-ads-and-values.js)
  adGrid: '[data-ref="mix_container"]', // the list of ads (Rolimon's redraws it on every page and filter change)
  ad: '[data-ref="item"]', // one trade ad
  adPlayerLink: '.trade_ad_header a.ad_creator_name[href^="/player/"]', // the player's name, href "/player/<user id>"
  adPlayerLinkAny: '.trade_ad_header a[href^="/player/"]', // (if the name's own class ever changes)
  adAvatar: '.trade_ad_header img.ad_creator_pfp', // the player's picture
  adDetailsButton: '.trade_ad_page_link_button', // "Details"; Block goes just before it
  adSendTradeButton: '.send_trade_button', // "Send Trade"
  adSendTradeLink: '.trade_ad_header a.send_trade_button[href]', // Send Trade only (Rolimon's Remove on your own ads has
  //                                                                the same class, but no link)
  tradeAdPage: /^\/tradead\/(\d+)\/?$/, // one trade ad's own page (rolimons.com/tradead/<ad id>), and Details' link to it
  tradeAdPills: 'a.btn.rounded-pill[href^="/playertrades/"]', // its "More Ads By Player" (its creator's id); Repost and
  //                                                            Remove go after the pills it's in

  // --- the trade ad creator (rolimons.com/tradeadcreate) ---
  createPage: /^\/tradeadcreate\/?$/,
  createOfferTab: '#inventory_nav_link', // "Add to Offer"; "Ad History" goes at the end of its row of tabs
  createOfferPane: '#inventory-pane', // what "Add to Offer" shows; the history's pane goes beside it
  createOfferSlots: '#offer_items', // the Offer box's slots
  createRepostHash: /^#rb-repost=([^#]*)$/, // a Repost link from your own ads: what to fill in (src/rolimons/trade-ads/ad-history.js)

  // --- the filter box (Offer Filters / Request Filters) ---
  filterTagButton: '#trade_ads_request_tags_filter_button',
  filterButtonRow: '.trade_ads_filter_button_row', // (if the tag button's id changes: the last row of filter buttons)
  filterShownRow: '#request_filter_display_tags', // Request Filters' row of filters that are on (Show blocked's chip where there's no Offer row)
  // Rolimon's own filter buttons, each with the parts of that row it shows while that filter is on (its chips: hidden
  // with d-none while off), so the button can turn white then, as the extension's own do
  filterLights: [
    ['#trade_ads_offer_value_filter_button', '#enabled_filter_offer_value_min_container, #enabled_filter_offer_value_max_container'],
    ['#trade_ads_request_value_filter_button', '#enabled_filter_request_value_min_container, #enabled_filter_request_value_max_container'],
    ['#trade_ads_request_tags_filter_button', '.filter_display_tag[id^="filter_display_request_tag_"]'],
  ],
  offerValueButton: '#trade_ads_offer_value_filter_button', // Offer Filters' value button; the Robux and duplicates buttons go after it, "Show blocked" last in its row
  offerShownItem: '#enabled_filter_offer_value_min_container', // in Offer Filters' row of filters that are on (its chip goes there)

  // --- the values switch, Rolimon's or RoUtility's (src/rolimons/values/values-switch.js, src/rolimons/page-world/page-ads-and-values.js) ---
  rtValuesAttr: 'data-rb-rt-values', // on <html>: RoUtility's values as JSON while they're the ones shown
};

// The Roblox user id in a "/player/<id>" link, or null.
RB.playerIdFromHref = function (href) {
  const m = /^\/player\/(\d+)\/?$/.exec(href || '');
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

// On a player's own trade ads page (rolimons.com/playertrades/<id>): that player's user id; on any other page, null.
RB.pagePlayer = function () {
  const m = RB.SEL.playerAdsPage.exec(location.pathname);
  const id = m ? Number(m[1]) : null;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};
});
