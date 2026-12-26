# RoTrading Utilities

A browser extension (Chrome, Brave, Edge and other Chromium browsers) that helps you keep ad bots out of Rolimon's trade
ads. It warns you about accounts that post like a bot, puts a Block button on every ad, and keeps a blocked list. On
Roblox it shows Rolimon's and RoUtility's values on every trade, and what you win or lose.

It's free and non-profit, with no advertising and no tracking. It never reads a cookie or a password, and does nothing
until you agree on its first screen.

Not made by, or connected with, Roblox, Rolimon's or RoUtility.

<p>
<img src="screenshots/ads.png" width="49%" alt="Rolimon's trade ads with a bot warning, ad counts, a Block button and USD values">
<img src="screenshots/blocked.png" width="49%" alt="The Blocked list: each player's ads, bot warnings, when you blocked them, and Unblock">
<img src="screenshots/values.png" width="49%" alt="A Roblox trade with Rolimon's and RoUtility's values on each item, and what you win or lose">
<img src="screenshots/trades-list.png" width="49%" alt="Roblox's list of trades with both sides' values, and a trade's items shown without opening it">
<img src="screenshots/send-trade.png" width="49%" alt="The send page with a search box, values and RoUtility's tags on the items">
</p>

## What it does

**On Rolimon's** (rolimons.com's trade ads, item and player pages):

- **Ad bot warnings:** a warning by the name of accounts that post like a bot, and by every poster's name how many trade
  ads they've made in all.
- **Block:** a button on every trade ad. Click it and that player's ads are hidden on Rolimon's trade ads pages.
- **A blocked list,** under **Blocked** in Rolimon's top bar, with search, Unblock, and Import / Export (a .csv file) to
  move it between your Roblox accounts. Each Roblox account logged in to Rolimon's has its own list.
- **USD values** from RoUtility next to Rolimon's Value and RAP, with charts, and a switch between Rolimon's values and
  RoUtility's.
- **Ad history, Repost and Remove** for your own ads: Repost fills an old ad in again (you press Submit yourself).

**On Roblox** (the trades, send-trade, profile and item pages):

- **Values in every trade**: RAP, Rolimon's value and RoUtility's USD for each item and each side, and what you win or
  lose. On the trades list, both sides' values beside each trade, and the trade's items when you point at it.
- **Search trades** by item names, acronyms or players.
- **Warnings** on items a side no longer owns, and on items RoUtility doesn't value.
- **RoUtility's item tags** (rare, projected, hyped, the value's status) on the items' pictures in trades and on the
  send page.
- **Proof** of a completed trade, as a text you can edit and copy.
- **A search box** in both inventories on the send page, by name or acronym.
- **Profiles and item pages**: a link to the player's or item's Rolimon's page, and their values.
- **Trade notifications**, from the browser, with or without a Roblox tab open: received and completed trades from the
  start, sent and declined ones when you switch them on.
- **Alerts** when an item's value changes: your own items or all of them, from a value you choose, with items to leave
  out.

Nearly every part can be switched off in the extension's pop-up (its icon in the toolbar).

Dynamic heads count as bundles on Roblox and as faces on Rolimon's older pages: the extension knows both.

## Installing

**[Get it from the Chrome Web Store](https://chromewebstore.google.com/detail/rotrading-utilities/lhabgdndkdnopfnhbppaebckegpkbjgc)**
(for Brave and Edge too). New versions then come by themselves.

Or by hand, from GitHub:

1. Download this repository (Code › Download ZIP) and unzip it somewhere it can stay.
2. Open **chrome://extensions** (in Brave: brave://extensions) and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped folder (the one with `manifest.json` in it).
4. A page opens that says what the extension reads, keeps and sends. It does nothing until you click **Agree and start**.
5. Open rolimons.com/trades or roblox.com/trades, or reload them if they're open.

**Updating by hand:** in the folder you installed it from, delete the old files and put the new ones in their place, then click the round
arrow on the extension's card in chrome://extensions. Keep that same folder where it is, and don't remove the extension: moving
the one or removing the other deletes your blocked list and settings on that
computer (export the blocked list first if you do).

## Check it yourself

You don't have to take our word for any of this. All of the extension's code is here, and none of it is hidden or scrambled (our
server's isn't: below is all it's ever sent). Read it,
or give the folder to any AI agent and ask, for example:

> Read every file of this browser extension. Can it read my cookies or passwords, send my data anywhere its README doesn't
> list, run code from the internet, or change anything on my account without my click? Show me the lines.

Good places to start: `manifest.json` (its permissions and the sites it runs on), `src/agree/gate.js` (nothing runs before you
agree), and the five files in `src/background/` (what it asks for when no page is open).

Found a problem? Please tell us before you post about it, so it can be fixed first: the contact is at the end.

## The code

Plain JavaScript and CSS, with no build step and no dependencies. Every file starts by saying what it does.

| Folder | What's in it |
| --- | --- |
| `src/rolimons/` | everything on Rolimon's: `trade-ads/` (Block, bot warnings, filters, Ad history), `blocked-list/`, `values/`, `items/` |
| `src/roblox/` | everything on Roblox: `trades/`, `send-trade/`, `pages/` (profiles and items) |
| `src/background/` | the reads a page can't do, trade notifications and alerts |
| `src/popup/` | the settings |
| `src/agree/` | the first screen, and the gate that keeps everything off until you agree |
| `src/shared/` | the list of settings, and the logos |

**[ARCHITECTURE.md](ARCHITECTURE.md)** is the guide for developers: what each file does, where to find a feature, how the
files work together, what's stored, and how to change something.

## Your account and your data

**What it can't do:** it never reads a cookie (it has no `cookies` permission), it can't see your browser's history or
other sites, and it runs no code from the internet. On pages, it runs only on rolimons.com and on Roblox's trade,
send-trade, profile and item pages. With none of them open it still looks for trade notifications and value changes,
about once a minute (each has a switch in the pop-up).

**Its permissions:** `storage` (your settings, your blocked list, your trades and copies of values, on your computer;
the blocked list also through your browser's sync, if it's on), `alarms` and `notifications` (trade notifications and
alerts; an alarm also forgets the players you looked up, a day after), and four sites its background asks: trades.roblox.com, api.rolimons.com, routility.io and
tradedata.soliviolet.link (below).

**Reads with your login.** Some features read your own trades and items from Roblox, the same requests Roblox's own
pages make. Your browser attaches your login to them itself; the extension never sees it, and it goes only to the site
it belongs to:

- trades.roblox.com: your trade lists (for the trade notifications, about once a minute, and for the send page's
  "already traded" warning), a trade's details (at most 45 a minute, of the 50 Roblox allows; the search reads through
  Roblox's other address for them, faster, and stops while a quarter of Roblox's own limit is left), whether you can
  trade with a player, the items you can trade (for alerts on your own items), the items of a player you have an open
  trade with (do they still own them), and the items a player can trade when you open their profile (to add up their
  value; the same player again only after 30 minutes);
- inventory.roblox.com: whether a trade's side still owns its items (at most 40 a minute in each tab; after Roblox says
  "too many" no tab asks for a while);
- rolimons.com: your own ads (Ad history), read inside Rolimon's own page.

**Changes to your account, only on your own click** (our buttons never take a script's click for yours):

- **Decline / Cancel** a trade from Roblox's trades list: two clicks.
- **Remove** one of your Rolimon's ads: Rolimon's own "Remove this trade ad?" asks first.

Block and Unblock change only your blocked list. Nothing else changes anything on Roblox or Rolimon's.

**Every address it talks to:**

| Address | What for | What it sends |
| --- | --- | --- |
| trades.roblox.com, inventory.roblox.com | above | your login (by the browser), ids of trades, players and items |
| thumbnails.roblox.com, tr.rbxcdn.com | item and player pictures | item ids |
| api.rolimons.com | Rolimon's item list; Remove (above) | nothing for the list; the ad's id for Remove, with your login |
| www.rolimons.com/playertrades/&lt;your id&gt; | your own ads, for Ad history | your id, with your login |
| www.rolimons.com/player/&lt;id&gt; | a player's Not For Trade items, read signed out | the player's id (yours, on the ad creator) |
| thumbnails.rolimons.com | pictures in your blocked list and Ad history | the blocked players' ids, and yours |
| routility.io | USD values, tags and charts, read signed out | the id of the item or player whose chart or profile you open (a player can be you) |
| tradedata.soliviolet.link | ad counts and bot warnings, value alerts | below |

**tradedata.soliviolet.link** is RoTrading Utilities' own server. It keeps one shared copy of what everyone asks for, ad
counts, bot warnings and value changes. It never gets a login, a cookie or your blocked list as a list. It gets:

- the Roblox ids of ad posters on the Rolimon's pages you open, and of the players in your blocked list while it's open,
  but only those not already in its shared file, one id a request (most posters are in the file, which has no ids from
  you); your own id too, for the ad count by your own ads;
- the requests for files that are the same for everyone (value changes, about once a minute, and the shared file).

A player's value is added up in your own browser, from Roblox.

Like every website, each address above sees your IP address. tradedata.soliviolet.link is behind Cloudflare.
[PRIVACY.md](PRIVACY.md) has the rest.

## Good to know

- Your blocked list is written on Rolimon's own page (the part of the extension that hides blocked players' ads runs
  inside Rolimon's code), so Rolimon's, or a script on its pages, could read who you blocked.
- What it keeps has limits: 3,000 ads of history an account, 5,000 trades and 3,000 more from the search, and 500
  blocked players for all your accounts together.
- When a site says "too many", or can't be reached, the extension leaves it alone for a while. The item lists, ad
  counts, alerts and trade notifications wait longer after each failure (1 minute up to 30), and as long as the site
  asks (its Retry-After) when that's longer. What it reads from inside Roblox's pages waits a set time instead: the
  browser doesn't show an extension there how long Roblox asks for.
- A profile's Rolimon's value needs you signed in to Roblox. There's none when Roblox doesn't show the player's items,
  and a big inventory takes longer.
- When Rolimon's or Roblox change their pages, a part can stop showing until the extension is updated.

## License

MIT: see [LICENSE](LICENSE). Rolimon's and RoUtility's names, logos and tag pictures belong to them and are used with
their permission.

Contact: contact.soli@proton.me
