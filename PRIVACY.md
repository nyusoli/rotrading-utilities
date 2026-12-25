# Privacy policy: RoTrading Utilities

Last updated: 25 December 2026

RoTrading Utilities is a browser extension for trading Roblox limiteds on Rolimon's and Roblox. This page says what it
reads, what it keeps, what it sends, and to whom. The README's "Your account and your data" lists every address.

In short: it reads your trades, items and trade ads to show values, warnings and notifications. What it keeps stays in
your browser. It sells nothing, shows no ads and tracks nobody. Nothing is read, kept or sent before you agree on the
extension's first screen.

## What it reads

- **On Rolimon's and Roblox's pages:** the trade ads, trades, items, values and players' names shown there, and which
  account you're signed in to (its Roblox id and name).
- **From Roblox, with your login:** your lists of trades (received, sent, completed, declined), what's in each trade and
  who it's with, the items you can trade, the items of a player you trade with or whose Roblox profile you open, whether
  a player still owns an item, and whether you can trade with a player.
- **From Rolimon's, with your login:** your own trade ads.
- **While no Roblox or Rolimon's page is open:** about once a minute it looks at your lists of trades on Roblox (for the
  trade notifications) and at the latest value changes (for the alerts). For alerts about your own items it also reads
  the items you can trade. Both start switched on, and each has a switch in the extension's pop-up.

It never reads a password or a cookie, and it has no `cookies` permission: your browser itself attaches your login to
the requests above. It doesn't read your messages, your browser's history or any other website.

## What it keeps, in your browser

All of this is in the extension's own storage on your computer:

- **Your settings,** and your answer on the first screen. After a "No thanks" that answer is all it keeps. If you had
  agreed before, and say "No thanks" when an update asks again, nothing runs: what it had kept stays as it was until you agree or
  uninstall it.
- **Your blocked list:** the players' ids, names and pictures, the day you blocked them, and their ad numbers over time.
  After you unblock someone, those numbers go after about 30 days; the address of their picture stays.
- **Your trades,** so that each is read only once: both players' ids and names, the items and the Robux. The newest
  5,000, and up to 3,000 more read by the search.
- **What the other players in your trades own,** as far as your trades go: which of the items they offered they still have (a day),
  and who you lately sent trades to.
- **Your trade ads,** removed ones too, so you can post them again: 3,000 for each account.
- **Your Roblox id and the items you can trade,** for the alerts about your items.
- **Players you look up, for a day:** whose Roblox profile you opened, with the time, their value and their total in USD, and whose
  inventory you had open in Rolimon's trade calculator or ad creator, with the time and the items they marked Not For Trade or tagged
  with what they ask. After a day they're deleted, or when the browser next starts if it was closed.
- **Copies of public data:** item values and lists, charts, and the ad counts and bot warnings of players whose ads you
  saw (cleared within two days).

It isn't sent to us, apart from the players' ids told below. Uninstalling the extension deletes it from that computer.
Three things can be left: a file you exported yourself, the copy of your blocked list in your browser's sync (below),
and which lines you left on in Rolimon's charts, which is kept in Rolimon's own page storage.

**Your browser's sync:** if it's on for extensions, your blocked list also goes through it (Google's or Brave's, for
example), so it's on your other computers too. Each entry has the player's id and name, the day, their ad numbers that
day, and your own Roblox id, because each account has its own list. Nothing else is synced.

**Notifications** show the other player's name and what the trade is worth. Your computer may keep them in its list of
notifications.

## What it sends, and to whom

Every website a browser asks for something sees its IP address. These see yours:

**Roblox** (trades.roblox.com, inventory.roblox.com, thumbnails.roblox.com, tr.rbxcdn.com) gets the requests for what's
listed above, with your login where it says so, and the ids of the trades, players and items asked about. It also gets
the trade you decline or cancel.

**Rolimon's** (rolimons.com, api.rolimons.com, thumbnails.rolimons.com) gets, with your login, the request for your own
ads and the ad you remove. Without your login: the request for its item list, the ids of players whose Not For Trade
list is needed, and the ids of the players in your blocked list, for their pictures. Your own id can be among them.

**RoUtility** (routility.io) gets, without your login, the request for its item list, and the id of the item or player
whose USD record is shown. That player can be you.

**RoTrading Utilities' own server** (tradedata.soliviolet.link) gives the ad counts, the bot warnings and the value
changes. It gets no login, no cookie, and none of your trades or items. It gets:

- the Roblox ids of players whose trade ads you're looking at, and of players in your blocked list while that list is
  open. Only those missing from the file it gives to everyone are asked about, each in a request of its own. Your own id
  is asked about too, for the ad count by your own ads;
- the requests for the files that are the same for everyone. For the value changes this is about once a minute, and
  there are two versions, with and without sales, so it can tell whether alerts for sales are on.

It isn't told whose blocked list a player is in, or that they're in one. Its answers are shared copies, up to 10 minutes
old. It writes no line for each request, only how many there were in an hour. If something in it breaks, the line about
the error can hold the player's id that was asked about, but not who asked. To share its answers fairly it counts each
IP address's requests over the last minute. That count is in its memory only: never written down, and gone when newer
addresses take its place or the server restarts. The requests reach it through **Cloudflare**, which sees them too,
under its own privacy policy.

The ad counts and bot warnings are worked out from the public trade ads on Rolimon's, whoever posted them. The server
keeps those ads for 30 days.

Apart from your browser's sync (above), nobody else gets anything. Your data isn't sold, isn't used for ads, tracking or
anything unrelated to the extension's features, and there's no analytics.

## The Chrome Web Store's rules

RoTrading Utilities' use of the data on this page follows the Chrome Web Store User Data Policy, including its Limited
Use requirements. It uses no data from any Google service.

## What the pages themselves can see

Parts of the extension work inside Rolimon's and Roblox's own pages, so what they show or need there is in the page. On
Rolimon's that includes your blocked players' ids, because their ads are hidden there, and their names while the list is
open. On Roblox it includes the open trade. On both it includes which of the extension's switches you changed. Those
sites, or a script on their pages, could read it.

## Changes to your account

Only when you click: declining or cancelling a Roblox trade (you click twice), and removing your own Rolimon's ad (after
Rolimon's asks "Remove this trade ad?"). It never accepts, sends or counters a trade and never posts an ad.

## Files and copies you make

Exporting your blocked list saves a file with the players' ids, names and dates; its name has your account's name or id.
The Proof button copies a trade's items, values, date and both players' names. Both happen only when you click, and go
nowhere by themselves.

## Children

The extension is for people who trade on Roblox and Rolimon's, and follows those sites' age rules. It never asks for a
real name, an age, an address or an email.

## Changes to this policy

A new version of this page comes with the extension's update that needs it, with its date above. Browsers install updates
by themselves. If one changes what the extension reads, keeps or sends, its first screen comes back, and nothing runs
until you agree again.

## Contact

contact.soli@proton.me
