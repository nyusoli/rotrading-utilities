# How the code works

For anyone who wants to read, check or change RoTrading Utilities.

It's plain JavaScript and CSS. There's no build step, no framework, no dependency and nothing minified: the folder you
load in the browser is the source. Every file starts with a comment that says what it does, what it reads and what it
gives the other files.

**In a hurry?** Read `manifest.json`, then [`src/agree/gate.js`](src/agree/gate.js),
[`src/rolimons/start.js`](src/rolimons/start.js) and the top of
[`src/roblox/trades/trade-values.js`](src/roblox/trades/trade-values.js). Everything else hangs off those.

- [Where the code runs](#where-the-code-runs)
- [The folders](#the-folders)
- [Where to find a feature](#where-to-find-a-feature)
- [How the files work together](#how-the-files-work-together)
- [Messages to the background](#messages-to-the-background)
- [Talking to the page's own world](#talking-to-the-pages-own-world)
- [What's stored](#whats-stored)
- [Data shapes](#data-shapes)
- [Safety rules](#safety-rules)
- [Check it with a few searches](#check-it-with-a-few-searches)
- [Changing something](#changing-something)

## Where the code runs

| Where | Folder | What it can reach |
| --- | --- | --- |
| **The background** (a service worker) | `src/background/` | The four sites in `host_permissions`, storage, alarms and notifications. No page. |
| **On Rolimon's pages** | `src/rolimons/` | The page's elements, storage, and messages to the background. Not Rolimon's own variables. |
| **On Roblox's pages** | `src/roblox/` | The same, on the trades, send-trade, profile and item pages. |
| **In a page's own world** (`"world": "MAIN"`) | `src/rolimons/page-world/`, `src/roblox/page-world/` | The site's own variables and functions. No storage, no messages, nothing of the extension's. |
| **The pop-up and the agree screen** | `src/popup/`, `src/agree/` | Storage and messages. |

`manifest.json` lists which files run on which pages, and in which order. The order matters: a file may use only what an
earlier one made. The background loads its files with `importScripts` in `src/background/service-worker.js`.

## The folders

```
manifest.json
src/
  shared/                    used everywhere
    edition.js               which copy of the extension this is
    settings.js              every setting, in one list
    logos.js                 the logos, as SVG

  agree/                     nothing runs before the person agrees
    gate.js                  RB.whenAgreed and RB.hear: what every other file starts with
    opener.js                opens the screen after installing
    screen.js  .html  .css   the screen itself
    pictures/

  background/                the reads a page can't do
    service-worker.js        starts here: who may ask for what, ad marks, RoUtility's catalog and charts
    roblox-values.js         Rolimon's item list, and what a player's items are worth
    quick-trade-reads.js     a trade's items, quickly, for the trade search
    trade-notifications.js   trades received, sent, completed, declined
    value-alerts.js          value changes and sales
    forget.js                players you looked up, forgotten after a day

  popup/                     the settings, behind the toolbar's icon
    popup.html  .js  .css    the window
    settings-rows.js         its rows, drawn from src/shared/settings.js
    alert-items.js           the items left out of the alerts

  rolimons/                  rolimons.com
    start.js                 starts here: runs every part after each change of the page
    selectors.js             every place in Rolimon's pages the extension uses
    account.js               who is signed in
    look.js                  small shared pieces: elements, tooltips, messages
    rolimons.css             everything's look
    trade-ads/
      ad-buttons.js          Block, Unblock and See ads
      bot-marks.js           the numbers behind the ad count and the bot warning
      bot-marks-ui.js        draws them
      show-blocked.js        the "Show blocked" filter
      duplicates.js          the filter for ads posted twice
      robux-filter.js        the Robux filter
      ad-history.js          your own ads: history, Repost, Remove
    blocked-list/
      blocked-store.js       the list itself, in the browser's sync storage
      blocked-window.js      "Blocked" in the top bar and its window
      blocked-stats.js       each player's ads when blocked and now
      blocked-csv.js         Import and Export
    values/
      usd.js                 USD beside Rolimon's numbers
      usd-chart.js           the USD line's points
      values-switch.js       Rolimon's values or RoUtility's
    items/
      item-page.js  .css     an item's page
      not-for-trade.js       Not For Trade and asking tags
    page-world/              inside Rolimon's own page
      page-ads-and-values.js its list of ads and its value tables
      page-repost.js         fills the ad form in; removes an ad
      page-usd-chart.js      draws the USD line

  roblox/                    roblox.com
    other-extensions.js .css works beside other trading extensions
    trades/
      trade-values.js  .css  starts here: values, totals, win or loss; makes RBX
      trade-reader.js        reads trades from Roblox and keeps them; declines
      trades-list.js  .css   the list: values, how long ago, Decline
      trade-preview.js .css  a trade's items when the mouse rests on it
      trade-search.js  .css  search by item or player
      quick-reads.js         the search's faster reads
      not-owned.js  .css     items a side no longer owns
      proof.js  .css         a completed trade as text
      item-tags.js  .css     rare, projected, hyped...
      own-answers.js         no notification about your own clicks
    send-trade/
      inventory-search.js .css   the search box in both inventories
      already-traded.js  .css    "you already sent them a trade"
    pages/
      roblox-profile.js .css a player's profile
      roblox-item.js  .css   an item's page
    page-world/              inside Roblox's own page
      page-trade-data.js     which item each card shows, and which trade each row is
icons/                       the toolbar's icon
```

## Where to find a feature

| Feature | Start reading at |
| --- | --- |
| Ad bot warning and ad count | `src/rolimons/trade-ads/bot-marks.js`, then `bot-marks-ui.js` for the thresholds (`BOT_TIERS`); the reads: `marksPublic` in `src/background/service-worker.js`. The scores themselves are made on the server ([below](#the-server)) |
| Block button | `onClick` in `src/rolimons/trade-ads/ad-buttons.js` |
| Blocked players' ads hidden, pages still full | `src/rolimons/page-world/page-ads-and-values.js`, told who by `<html data-rb-hide>` |
| Blocked list | `src/rolimons/blocked-list/blocked-store.js` (what's kept), `blocked-window.js` (the window) |
| Importing and exporting it | `src/rolimons/blocked-list/blocked-csv.js`; the file is picked in `blocked-window.js` |
| Rolimon's values or RoUtility's | `src/rolimons/values/values-switch.js` (the switch on Rolimon's), `src/popup/settings-rows.js` (in the pop-up), `src/rolimons/page-world/page-ads-and-values.js` (puts them in) |
| Values and win or loss on trades | `src/roblox/trades/trade-values.js`: `valueOf` (an item), `sums` (a side), `diffs` and `diffWords` (what you win or lose) |
| The trades list's bars, Decline | `src/roblox/trades/trades-list.js`: `press` |
| Trade search | `src/roblox/trades/trade-search.js`; `holdEnd` in `src/roblox/page-world/page-trade-data.js` keeps Roblox from loading the whole list meanwhile, by overriding `scrollHeight` on its scroll box |
| USD on Rolimon's | `src/rolimons/values/usd.js` |
| Trade notifications | `src/background/trade-notifications.js` |
| Value and sale alerts | `src/background/value-alerts.js` |
| Looked-up players forgotten after a day | `src/background/forget.js` |
| A dynamic head's ids | `facesKept` and `playerFaces` in `src/background/roblox-values.js`; made in `readUsd` in `src/background/service-worker.js` |
| A setting | `LIST` in `src/shared/settings.js` |

## How the files work together

**Two shared objects.** The files are plain scripts that share one object: `RB` everywhere, and `RBX` too on Roblox's
trade pages. Each file adds its part (`RB.store`, `RB.marks`, `RBX.trade`) and uses the others'. Anything else a file
declares stays inside its own function.

| Object | Made in | For |
| --- | --- | --- |
| `RB.settings` | `src/shared/settings.js` | the switches: `ready`, `on(key)`, `watch(fn)` |
| `RB.whenAgreed`, `RB.hear` | `src/agree/gate.js` | start only after the person agreed |
| `RB.SEL` | `src/rolimons/selectors.js` | Rolimon's selectors and the attributes' names |
| `RB.store` | `src/rolimons/blocked-list/blocked-store.js` | the blocked list |
| `RB.marks`, `RB.markui` | `src/rolimons/trade-ads/` | ad counts and bot warnings |
| `RB.usd`, `RB.values` | `src/rolimons/values/` | USD, and the values switch |
| `RBX` | `src/roblox/trades/trade-values.js` | values, totals, and the pieces every Roblox trade part uses |
| `RBC` | `src/roblox/other-extensions.js` | telling other extensions' numbers from Roblox's |

**The gate.** Every file wraps what it does in `RB.whenAgreed(() => { ... })`, and the background listens to every event
through `RB.hear(event, fn)`. The two `page-world/` folders can't reach `RB`, so their files wait for `<html data-rb-agreed>`
instead. Until the person agrees nothing in them runs. The style files can't wait for that, so each
of their rules needs one of the extension's own classes or attributes to match anything.

**Passes.** Both sites redraw their pages at any time, so nothing is drawn once and left. A `MutationObserver` asks for a
pass before the next frame (`RB.schedule()` on Rolimon's, `RBX.schedule()` on Roblox's), and in a pass each part looks at
the page and puts right only what's wrong. So:

- a pass on a page that's already right changes nothing, or it would start another one;
- a part that throws is caught and logged, and the others go on;
- everything of ours has a class starting with `rb-`, and each part its own prefix: `rb-hist` (Ad History), `rb-ls` (the trades
  list), `rb-tf` (its search), `rb-rx` (values) and so on. Each style file names its prefix at the top. (Proof and the profile
  pages share `rb-pf`; they're never on the same page.)

`src/roblox/pages/` has no `RBX`: its two files each watch their page themselves.

**Settings.** `LIST` in `src/shared/settings.js` is the only list: the pop-up draws it, and `RB.settings.on(key)` answers
from it. A part draws and asks nothing before `RB.settings.ready`, and takes its things away when it's switched off.

## Messages to the background

`MAY_ASK` in `src/background/service-worker.js` lists every message and which site's pages may send it. Each listener asks
`mayAsk(msg, sender)` first, which looks at the sender's address as the browser gives it.

| Message | From | Answer |
| --- | --- | --- |
| `marks` | Rolimon's | ad counts and bot scores for the ids sent |
| `usd` | both sites | reads RoUtility's catalog if the copy is old; the pages read it from storage |
| `usdHistory` | both sites | a player's or item's daily USD |
| `roliValues` | Roblox | reads Rolimon's item list if the copy is old; the pages read it from storage |
| `roliPlayer` | Roblox | what a player's items are worth |
| `tradeQuick` | Roblox | a trade's items, the quick way |
| `tradeDid` | Roblox | none: you answered this trade yourself, so don't notify |
| `alertItems` | the pop-up | your own items, for the alerts' list |

## Talking to the page's own world

A script in a page's own world can't use storage or messages, and shares only the page's elements with the rest. So they
talk with attributes, which a `MutationObserver` on the other side sees.

On Rolimon's, on `<html>` (names in `src/rolimons/selectors.js`):

| Attribute | Written by | Says |
| --- | --- | --- |
| `data-rb-agreed` | the gate | the person has agreed: you may start |
| `data-rb-settings`, `data-rb-off` | the settings (on Roblox too) | they've been read; the switches that are off |
| `data-rb-hide` | `ad-buttons.js` | the blocked players' ids |
| `data-rb-dupes`, `data-rb-robux` | the two filters | leave out copies; the Robux limits |
| `data-rb-rt-values` | `values-switch.js` | RoUtility's values, while they're chosen |
| `data-rb-usd-chart` | `usd-chart.js` | the USD line's points |
| `data-rb-ad-counts`, `data-rb-player-items`, `data-rb-trade-items`, `data-rb-history-items`, `data-rb-inv-player` | the page's world | what Rolimon's page holds right now |

Repost and Remove go through `window.postMessage` between `ad-history.js` and `page-repost.js`.

On Roblox, `trade-search.js` writes `data-rb-tf` on `<html>` while something is typed, and `data-rb-tf-free` when it wants one more
page of the list. `page-trade-data.js` writes `data-rb-foreign` on another extension's red pill, and on Roblox's own elements: `data-rb-id`, `-kind`, `-ci`, `-rap`, `-serial` on each
item's card; `data-rb-user`, `-robux`, `-mine` on each side; `data-rb-trade…` on the window; `data-rb-row-…` on each row.

**What this means for safety:** the site's own scripts can read and write these attributes too. So nothing private goes in
them but the blocked ids Rolimon's needs to hide. What's read from them is checked first, and can do two things only: change
what's drawn, and start one of the paced reads (an item's chart, whether a trade's items are still owned). Never a change to an account.

## What's stored

**`chrome.storage.sync`** (through your browser's sync, if it's on): `b:<your id>:<their id>`, one entry a blocked player.

**`chrome.storage.local`** (on this computer):

| Key | What |
| --- | --- |
| `agreed:v1` | your answer on the agree screen |
| `settings:v1`, `usd:off`, `values:source`, `serials:off`, `list:sort` | settings |
| `bs:<id>`, `a:<id>` | a blocked player's ads over time; the address of their picture |
| `p:<id>` | an ad poster's marks, for a few minutes |
| `rb_ad_history_<your id>` | your ad history |
| `usd:v2`, `rtval:v1`, `rttag:v1`, `rtacr:v1`, `rtface:v1` | RoUtility's catalog: USD, values, tags, acronyms, heads |
| `rolival:v1`, `roliname:v1`, `roliproj:v1` | Rolimon's item list: values, names, projected items |
| `rolifaces:v1` | not in this copy (the authors' own: [below](#the-server)) |
| `roliplayer:v2` | players' totals: used for 30 minutes, gone after a day |
| `rbtrade:…`, `rbquick:…` | trades already read, in full and the quick way |
| `rbown:…`, `rbrepeat:v1` | who owns what, your recent trades |
| `rbnft:…` | players' Not For Trade items, gone after a day |
| `tradenotify:v1`, `tradenotify:own`, `alerts:v1`, `alerts:items:v1` | what's already been notified; your items, for the alerts |
| `rbwait:…`, `roliplayer:blocked` | how long to leave a site alone |
| `pi:pruned`, `bs:pruned` | when old entries were last cleared |

**`chrome.storage.session`** (gone when the browser closes): the background's waits and counts (`rb:limits`, `roliwait:v1`,
`usdh:wait`, `tradequick:wait`, `alerts:now`, `tradenotify:now`), and short copies of ad marks (`pmarks:…`) and charts (`usdh:…`).
The browser stops a service worker after half a minute with nothing to do, so whatever must outlive that is written there.

**The page's own storage** (rolimons.com's, not the extension's): `rb-chart-lines`, the chart lines left on; and until the tab closes
`rb_no_dupes`, `rb_show_blocked` and `rb_robux_…`, the filters as you left them.

A key ends in its version (`:v2`). When a shape changes, the key gets a new number, and the old
one is removed as the extension is updated.

## Data shapes

**An item's key** is its asset id as text: `"1028606"`.

**A dynamic head has two ids, and every lookup has to know both.** On Roblox it's a bundle. On Rolimon's older pages, and at
RoUtility, it's still the face it once was. In the maps of values it's under `"b<bundle id>"`; `rtface:v1` leads from its bundle
to its old face, and `facesKept()` turns that round. Test every change with one: Super Super Happy Face is bundle 158380697314856 and old
face 494291269.

**A copy of a list.** `{ t, map }`: when it was read (ms), and the values by key.

**A trade.** `{ id, status, offers: [a, b] }`, each offer `{ user, items, robux }`.

**An ad poster's marks.** `{ count, badge, n30, roli: [score, ...] }`: ads in all, Rolimon's badge, ads in 30 days, and
how many ads were lately taken for a bot's. A number that isn't known is missing, never 0.

## The server

`tradedata.soliviolet.link` is the authors'. Its code isn't here. It does what one browser can't: it reads Rolimon's trade ads all
day, counts each poster's, and scores how much they look like a bot's. It also lists the latest value changes at both sites.
The extension reads only its public part, `/v1/public/…`: `marks` (a file with most posters) and `marks/<id>` (one more), `changes`
and `rt/changes`. Everything else comes from Rolimon's, RoUtility and Roblox directly.

**`RB.PUBLIC`** (`src/shared/edition.js`) is always `true` here. The authors' own copy comes from the same files, with a key to more
of that server and some tools for testing; those parts are taken out of this one. What's left of them is `if (!RB.PUBLIC)`, a few
comments, and words like `nokey`: they never run here.

## Safety rules

The extension keeps to these. A change that breaks one doesn't belong in it.

1. **No cookies.** No `cookies` permission, and no code that reads `document.cookie`. A request that needs your login says
   `credentials: 'include'`, and the browser attaches it (your own ads, read on Rolimon's from Rolimon's: `'same-origin'`). The others
   say `'omit'`, or go to another site with nothing said, which sends no cookie either.
2. **Two requests change something**: Decline (`RBX.decline` in `trade-reader.js`) and Remove (`page-repost.js`). Our buttons for both
   take only your own click (`isTrusted`), then a second yes: another click for Decline, Rolimon's own question for Remove. The part
   of Remove in Rolimon's page can't tell who sent it a message, but a script there could send Rolimon's that request by itself anyway.
   Every other request only reads.
3. **Repost never posts.** It fills in Rolimon's form. You press Submit.
4. **No code from outside**: no `eval`, no remote script. The files in this folder are all that runs.
5. **Words from a page or a server are never put in a page as HTML.** `innerHTML` is only for the extension's own drawings, and once
   for turning `&amp;` back into `&`, in a box that's never in the page (`src/rolimons/values/usd.js`).
6. **Nothing before you agree**, not even a request.
7. **Be gentle.** Each kind of read has a limit, and a refusal is followed by a wait.
8. **The extension's server gets ids, never a login**: which ones is in the README.

## Check it with a few searches

In this folder:

```sh
grep -rnE "document\.cookie|chrome\.cookies" src manifest.json                 # nothing
grep -rnE "eval\(|new Function|XMLHttpRequest|sendBeacon|WebSocket" src         # nothing
grep -rn  "method: 'POST'" src                                                  # two: Decline and Remove
grep -rnE "credentials: '(include|same-origin)'" src                            # every request with your login
grep -rnE "\bfetch\(" src                                                       # every request there is
grep -rn  "isTrusted" src                                                       # where only a real click counts
```

## Changing something

1. Load the folder: chrome://extensions, **Developer mode**, **Load unpacked**.
2. Change a file, press the round arrow on the extension's card, then reload the page.
3. The background's console is on the same card ("service worker"); the pages' errors are in their own console. Search it for
   `RoTrading Utilities`.

**Something stopped showing on Rolimon's?** Rolimon's changed its page: fix the selector in `src/rolimons/selectors.js`.
**On Roblox?** Look at `src/roblox/page-world/page-trade-data.js` first: without its attributes nothing else has an item to
show.

**A new switch:** add a line to `LIST` in `src/shared/settings.js`, and use `RB.settings.on('its-key')`. The pop-up draws it by
itself.

**A new part on a page:**

1. Make a file in the folder of its feature, starting with a comment that says what it does.
2. Wrap it in `RB.whenAgreed(() => { ... })`.
3. Give it an `update()` that can run again and again, and call it from `pass()` in `src/rolimons/start.js`, or with
   `RBX.onPass(fn)` on Roblox.
4. Add it to `manifest.json`, after the files it uses.
5. Try it with a dynamic head, with the switch off, and signed out.
