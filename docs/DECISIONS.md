# Decisions and open threads

The engineering record for Claude Code chats. `CLAUDE.md` holds the rules; `CHANGELOG.md` holds what the user sees. This file records why things are the way they are, and what is still unfinished. Read it at the start of a chat; update it before the chat ends.

## Open threads

- **Live prices are unverified against a real sheet.** The cloud sandbox blocks docs.google.com, so cross-origin fetches of the published CSV were never tested. The user hasn't yet pasted real links (they once saved three empty boxes). If Refresh prices says "Couldn't reach Google Sheets", try Google's other CSV link format (`/gviz/tq?tqx=out:csv&sheet=<tab>`, which needs link sharing on), or an Apps Script web app returning JSON. Don't add a proxy.
- **Untested on a real phone:** Back up now through the share sheet, the back-button order, status bar icon colour per theme, and vibration. The user has installed the APK and reported layout issues only so far.
- **Roadmap items 17, 18 and 19 are untested with the user's real data.** They need: each mortgage split's linked offset and rate history entered (Wealth > tap the loan in Accounts and loans), the building insurer named in the ledger's Edit, and dividends entered or imported. Ask for the headers of the user's dividend sheet tab if the CSV import doesn't read it.
- **Bank import is only tested with NAB CSVs and made-up OFX, QIF and CSV files.** Add built-in profiles for other banks only from real, scrubbed sample exports, and test OFX/QIF against a real bank download when one is available.
- **The first user's own merchant words are still in the built-in rules** (BAKER, BROTHERS, JORGE, ANMF, flagged in `merchants.js`). Review them before selling.
- **Version numbering:** `1.0.<run number>` skips numbers because branch builds use them too. A version set in `package.json` (minor for features, patch for fixes), with `versionCode` still taken from the run number, was suggested but not decided.
- **Node 20 deprecation warnings** in Actions: `actions/upload-artifact@v4`, and `upload-pages-artifact@v3` / `deploy-pages@v4` in `pages.yml`. Bump them when newer majors are available.

## Decisions

### Storage and data
- **IndexedDB through `www/js/storage.js` only**, with the same shapes the original artifact used (config, accounts, months, tx, holdings), so backups from the artifact restore unchanged. `meta` (lastBackup, since) is never exported.
- **Stored category keys stay "Partner…"**, with the display name substituted at render (`pLabel`). Older data that names the partner ("Shonny's card") is mapped to the keys when a month loads (`fixCat`), because real backups came from a version that used the partner's name.
- **Marking a purchase as the partner's** sets `t.partner`. Since 12 Nov 2026 (the user asked: marking didn't flow through to anything) it leaves `spend` and lumpy and is added to `shonnyCard` (also `shonnyTagged`, shown under the stat). The transfer-based share is `transfers − mortgage half − shonnyCard`, so transfers cover marked purchases first and nothing is counted twice. Months saved earlier are recomputed once on load (`sumV: 2`). It keeps its category, but no longer counts in that category's total.
- **Expected pay** (`config.expectedPay {amount, per}`) is used only by Budget. Check-in, Home and cash flow keep actual pay, because they report what happened.
- **Backups**: plain JSON, or AES-GCM 256 with a PBKDF2-SHA-256 key (600,000 iterations) when a passphrase is given. Restore accepts accounts and holdings as arrays or maps, and tx as `rows[]` or `{rows}`.

### Look and behaviour
- **Violet theme, light and dark.** Chosen from a preview by the user. The theme choice is in localStorage (`bm-theme`, per device, not in backups) and applied by `theme.js` before first paint.
- **Fonts and pdf.js are vendored** because the original loaded from Google Fonts and a CDN, which broke the no-third-party rule and offline use.
- **`main` has `overflow-x: clip`**: a sliding page was overflowing 12px, which made Android rescale the layout and bounce the bottom bar.
- **Amounts never wrap**: long values stay on one line and the label wraps; stat tiles scale with container units (`cqi`).

### Android
- **Capacitor 8, project generated in CI** (not committed), so the repo stays the web app plus config. Icons and splash come from `assets/` via `@capacitor/assets`.
- **Signed with one release key held in repo secrets**, so updates install in place and keep data. Signing uses `apksigner` (v2/v3); its folder is added to PATH because Capacitor calls it by name.
- **Plugins via `window.Capacitor.Plugins`**: the native bridge injects them, so no bundler or core script is needed.
- **Body top padding equals the status-bar inset**: without it the sticky header was pushed down over the first card in the app.
- **APK links must be opened in Chrome itself**: the Claude app's in-app browser stalls on APK downloads.

### Bank import (roadmap 1)
- **`www/js/importer.js` (pure, unit tested) reads every file into one shape** `{date, amt, desc, merchant, acct, bal, type, nabCat}`. OFX/QFX and QIF are parsed directly; CSVs go through `resolveMapping`: a built-in profile (matched by required header names, mapped by name so column order doesn't matter), then a saved user profile (matched by `signature`: the lower-cased header row, or column count if there's no header), then `guessMapping` for the user to confirm.
- **Why profiles are optional:** if a bank changes its CSV, the guided mapping still works and the user re-confirms once. The app never depends on a profile being up to date.
- **OFX closing balance** is put on the newest transaction's `bal`, so the existing month-end balance logic (`balancesFromRows`) picks it up unchanged.
- **Accounts:** files are grouped by account number. Unknown numbers ask to be linked, added or ignored (`config.ignoredAccts`); files with no number ask for an account and use its match key (the account id if it has none).
- **Categorising:** user rules → household (partner cards, names, rent) → transfers and loans → `seedCategory` (`www/js/merchants.js`) for Rego/Personal care/Services/Other → the bank's own category (NAB) → `seedCategory` for everything else → Other. This kept the old order for the first user's NAB imports.
- **Partner features are on unless `config.hasPartner === false`** (only the setup walkthrough or the Household setting sets that), so existing data is unchanged.
- **A QIF file is one account.** It has no account field. Card numbers in memos ("Card ending NNNN", several cards can share one account) go in the group's `cards` and each row's `card`, and are added to the account's match keys once it's known. Order: a linked card number, then `guessAccount` (≥3 rows matching saved ones on date, amount and description start, 80% on one account), then ask. Partner cards still match on `t.card`.
- **Full account numbers** (`a.number`) are saved from CSV (`acctNo`, a non-enumerable property on the parsed row, so it's never stored with the transaction) and OFX (`number` on the group) once the account is linked. Matching still uses the last 4 digits.
- **Balance dates:** `months[m].balDates {accountId: date}` records the newest transaction date behind an imported balance. Keying a balance in Check-in removes it, so it shows as the month's last day.
- **The file picker has no type filter** because Android greys out OFX and QIF files it has no type for.

### Spending categories and review (roadmap 3 and 7)
- **`config.spendCats` [{name, icon, color, hidden}]** replaces the fixed list when set; without it the built-in `SPEND_CATS` apply, so older backups are unchanged. Flow categories stay fixed in code.
- **`config.catMap` {old or built-in name: current name}**: `classify()` passes its result through `mapCat`, so built-in merchant rules, the NAB map and code that names categories (Council rates, Home repairs, Insurance in the ledger; lumpy defaults) follow renames and removals. Adding a category with an old name deletes that map entry.
- **Rename and remove both go through `moveCategory`**: every month's transactions, hand-keyed month totals, rules and targets move; the new list is set before totals are worked out again. Hidden categories still count; they only leave the pickers.
- **QIF account choices can be undone.** A card number linked to the wrong account sent every later QIF there silently, and the misfiled rows then made `guessAccount` agree (the user's …2600 purchases ended up on their …4049 account). The import message now names the account, and Wrong account? (`moveImported`) moves that import's rows, drops ones the right account already has (`newOnly`), and moves the card numbers. Rows from earlier imports aren't moved: clean those with Replace with a fresh import on the wrong account.
- **One-off by default is a per-category `oneOff` setting** (18 Nov 2026). It used to be the built-in names Rego and Council rates passed through `catMap`, so removing Rego into another category made that whole category one-off and hid it from Edit targets (user report). `migrateConfig` sets `oneOff` once: true for those names and for a plain rename (same icon and colour as the built-in), false for a merge, and recomputes months with the affected category (`oneOffFix`). Edit targets lists every visible category, with inputs by position.
- **Split with the partner is `t.split`** (the partner's share, 0.5 from the button). The partner's part goes to `shonnyCard` and `shonnyTagged` like a marked purchase; your part stays in the category, lumpy and bill-fund totals. `split` and `partner` are exclusive (the buttons clear each other), carried by Replace and kept by Check for duplicates. A share other than half would only need a way to set it.
- **Review flag is `t.review: true`** on imported rows (and carried by Replace with a fresh import); no flag means reviewed, so existing data needed no migration.

### Recurring charges (roadmap 8)
- **`config.recurring` [{id, name, words, amount, every, next}]**, `every` one of week, fortnight, month, quarter, year. `config.recurringSkip` holds turned-down suggestions as payee plus amount (`NETFLIX SYDNEY 22.99`), matched within 15%; a payee alone turns down all its charges. (1.0.37 saved an amount only when a payee had several amount groups but compared payee only, so Not recurring failed for those.) Both are in backups with the rest of config.
- **Detection (`detectRecurring` in `www/js/recurring.js`)** looks at outgoing spending-category rows across all months (loan accounts left out). Group by `payeeKey` (first two words, no digits, card words or payment prefixes), split each payee by amount (within 15%), then the median gap picks the period. Needs: most gaps (70%) in the period's range, most amounts (75%) within 15% or $2 of the median, 3 charges for monthly (4 weekly/fortnightly, 2 quarterly/yearly), a charge within 1.6 periods of the newest data, and the pattern being at least a third of that payee's purchases. That last rule stops a supermarket throwing up chance pairs.
- **A confirmed charge finds its payments by `words`** (cleaned like the payee key). `chargeStatus` gives the last payment, the next date (a payment from 5 days before the due date counts as paying it), and flags an amount more than 5% or $1 off.
- **Quarterly and yearly charges are "bills you save for"** (`isSavedFor`): a share is set aside monthly (`perMonth`, using 12/26/52 per year), progress is the time elapsed since the previous due date (`setAsideStatus`), and payments matching their words count as one-offs and as `billFund` in the month, so they're paid from the set-aside, not everyday. Changing the list recomputes the affected months (`saveRecurring`). Chosen over keeping a separate yearly bills list, so nothing is counted twice.
- **Migration (`migrateConfig`, on every load):** `config.sinking` (or the old defaults, for setups that never edited them) becomes yearly recurring charges with no due date; `config.goal.cash` becomes the first goal. `billsMoved` and `goals` mark it done, so restoring an older backup migrates again. New setups start with none.
- **Safe to spend** (current month only, `safeToSpend`): pay (expected, else received this month, else last month's) − fixed costs − set-aside for bills − dated goals' monthly amounts − own spending this month excluding bill-fund payments − weekly to monthly charges still due before month end (from `chargeStatus` next dates; ones with no date or payment are skipped).
- **Savings goals** (`config.goals`): target, optional `date` (YYYY-MM), and source `cash` (your share of liquid accounts, as the old goal), `account`, or `manual` with `saved`. A dated goal needs (target − current) / months left, which Budget and safe to spend set aside. Linking a bill to its own savings account was left out: the progress bar works without it.

### Re-importing and corrections
- **Matching compares accounts, not keys** (12 Nov 2026). One account can have several match keys (account number, card numbers), and different file types label the same purchase with different ones, which caused duplicates for the user (…2600 from CSV, …4049 from QIF). `newOnly`, `findDuplicates` and `planReplace` take an `acctOf` function; the app passes `acctResolver()`. `sameShop` compares the first 6 letters after dropping payment prefixes like `SQ`, and two different 6+ digit reference numbers mean different transactions. Check for duplicates now also groups pending/posted pairs, not just identical descriptions.
- **`newOnly()` in `importer.js` decides what's new.** First exact matches on date, amount, account and normalised description (balance ignored, counted so identical same-day purchases both import). Then pending→posted matches: same account and amount, same first 6 description characters, within 3 days, and inside the new file's date range widened by 3 days. Existing transactions are never changed by an import, so their categories stay.
- **Duplicates from older imports** (the old match included the running balance, which differed between NAB downloads) are cleaned up by Spending > Check for duplicates: `findDuplicates()` groups same account, amount and normalised description within 3 days; the user confirms; the kept copy is the one with `userCat` (set whenever a category is changed), tags, or a non-default category.
- **Replace with a fresh import** (`planReplace()`): for each account in the files, every saved transaction between the file's first and last date is replaced by the file's rows. Category, `userCat`, `lumpy` and `partner` are copied from the matching saved copy first (exact match; if saved twice, the highest-scoring copy), then pending→posted matches, including saved copies up to 3 days outside the dates. Recommended over Check for duplicates for cleaning up, because the result matches the bank exactly; Check for duplicates stays for months the bank no longer offers.
- **Known trade-off:** two identical purchases (same shop, same amount) within 3 days of each other, straddling the start of a download, count as one.
- **A category change saves a rule for that shop straight away** (key: description up to the first run of 4+ digits, 24 characters), with "Only this one" to undo it. The old 6-second "Always file?" prompt meant corrections were easily lost.

### Loans, ledger and tax (roadmap 17–19)
- **Pure maths in `www/js/loans.js` and `www/js/tax.js`, unit tested.** `simulate()` runs loans month by month; extras go to the highest-rate loan first; a shared offset is counted once. Freed-up repayments are not rolled into other loans, in either the baseline or the scenario.
- **Loan fields on the account:** `rateType`, `fixedUntil`, `offsetId`, `rateHistory [{date, rate}]` (first entry is the starting rate). `a.rate` stays the current rate; history is only for past months.
- **Rate-change cost** uses actual month-end balances net of the linked offset, against the first rate in the history.
- **House ledger reads month summaries** (`mortgagePaid`, `mortgageInterest`, `spend`), not transactions, so manually keyed months count. Building insurance and the per-loan breakdown read transactions, so all months' tx are loaded once (`ensureAllTx`). Settings live on the property account as `ledger {insurers[], manual[{fy, type, amount}]}`.
- **Loan accounts' own transactions** (12 Nov 2026, the user's ledger showed $0 repayments): rows on a `mortgage`/`loan` account are filed Mortgage/Car loan and skipped for income and spending. Credits are repayments, debits matching INTEREST are interest (`mortgageInterest`). `mortgagePaid` is the larger of the paying side and the loan side, because a repayment seen on both used to cancel out, and either side can be missing (a partner paying directly; a split not imported). Months are recomputed once (`sumV: 3`).
- **The partner's share in the ledger is `1 − mortgageShare` of repayments** (the user's request), not their mortgage transfers; manual past-year repayments get it too unless a manual partner amount exists for that year.
- **Interest vs principal is an estimate:** each month's balance (net of offset) × the rate then ÷ 12, capped at what was paid.
- **Dividends:** `h.divs` is kept as the lump-sum total from before; `h.divPayments [{date, amount, franked, units?}]` are added to it (`totalDivs`). A reinvested dividend also adds a purchase lot (`drp: true`) so the cost base is right. `h.companyTax` (30 or 25) sets the franking rate.
- **Sales:** `h.sales [{date, units, price, fee, method}]`, matched to lots by `matchParcels` (fifo, maxcost or lifo). `h.sold` (older, undated) comes off the oldest lots first with no gain recorded. `hUnits` and `hCost` now come from the parcels still held.
- **CGT:** discount if the sale date is more than 12 months after the purchase date; losses offset non-discount gains first, then discount gains, then 50% off. Financial years are named by their end year (FY 2027 = 2026–27).

### Reminders
- **Planned in `www/js/reminders.js` (pure, unit tested), scheduled in `syncReminders()`.** The next 12 check-in dates are scheduled one by one, because Android can't repeat on "last day of the month", and re-planned on every app open, after a backup and after a restore. IDs 101–112 are check-ins and 201 is the backup reminder; only IDs 101–299 are cancelled.
- **Inexact on purpose** (`isExactNotification: false`, `allowWhileIdle`): otherwise the plugin opens Android's exact-alarm settings screen. A few minutes' delay doesn't matter for a month-end nudge.
- **Settings live in `config.reminders`**, so they come back with a restore. The website shows an explanation instead of controls.
- **Status bar icon** `assets/android-res/drawable/ic_stat_wealth.xml` is copied into the generated project in CI. Without it Android shows a generic info icon.

### Spending and charts
- **The Spending category bar shows shares of the month's spend** (flex per category), not a fraction of card spend or the everyday target, so it always fills the width.
- **Imports happen only in Check-in.** The Spending import card was a duplicate, removed at the user's request.
- **The bar chart reserves a label row under the axis when any month is negative**, so loss labels don't sit on the month names. Month labels skip a regular one that would crowd the last (`showLabel`).

### Releases
- **Notes come from `CHANGELOG.md`**: the Unreleased section becomes the release notes, then CI commits it under the version. `release-notes.yml` re-syncs every release when the changelog changes on main.

## Log

- **1 Dec 2026**: Added Split 50/50 on purchases (part of roadmap 4). Made the safe-to-spend and goal e2e checks use today's date.
- **18 Nov 2026**: Fixed Edit targets missing categories, and categories wrongly counted as one-off after Rego was removed into them; one-off is now a category setting.
- **17 Nov 2026**: Built safe-to-spend (9) with bills you save for (most of the cancelled 13) and savings goals (12), at the user's request, in one release.
- **17 Nov 2026**: Fixed Not recurring for payees with charges at more than one amount (user report).
- **16 Nov 2026**: Built roadmap 8 (recurring charges you can edit), with suggestions detected from the transactions as the user asked. Next: 9, safe-to-spend.
- **12 Nov 2026**: House ledger reads loan accounts' own transactions for repayments and actual interest; partner share is 50% of repayments; loan rows no longer count as income or spending (1.0.35 follow-up).
- **12 Nov 2026**: Built roadmap 3 (review queue) and 7 (editable spending categories). Marking a purchase as the partner's now moves it to their card total. Fixed duplicates from one card imported under two keys. QIF imports name the account they went to, with Wrong account? to move them; the user's duplicates were QIFs misfiled to another account. Done roadmap items are struck through.
- **12 Nov 2026**: Renumbered the roadmap 1–24 and grouped it by function, at the user's request. Log entries before this date use the old numbers; the Roadmap gives each item's old number.
- **11 Nov 2026**: Home Accounts card with account numbers and balance dates (roadmap 7). CSV recommended over QIF in Check-in. QIF imports recognise their account by card numbers or saved transactions (roadmap 10); first tried one account per card, which was wrong: the user's two cards share one account. Added the user's ideas list to the roadmap, with safe-to-spend, review queue and app lock first.
- **10 Nov 2026**: Spending's category bar now fills its width with each category's share of spend (1.0.26). Full-width toasts (1.0.24) came from misreading "the whole bar"; reverted to fit-content bubbles at the user's request (1.0.28), keeping the outline toast button.
- **9 Nov 2026**: Built the PWA from the artifact, deployed to Pages. Partner tagging, expected pay, the new look, motion and swipe, the first Android releases (1.0.4, 1.0.6, 1.0.8).
- **10 Nov 2026**: Release notes from the changelog (1.0.10). Added `CLAUDE.md` and this file. The user plans one Claude Code chat per release, grouped in a Claude project.
- **10 Nov 2026**: The user confirmed on their phone (1.0.13) that reminders work: the permission prompt, delivery, the status bar icon and tap-to-open Check-in. Chart dragging no longer brings up the copy menu, and the Spending and chart fixes are good. Not yet checked: delivery after a phone restart.
- **10 Nov 2026**: Added Replace with a fresh import and Check for duplicates to clean up copies left by older imports (the user had duplicate transfers).
- **10 Nov 2026**: Fixed re-imports losing corrections: looser duplicate matching (incl. pending→posted) and corrections remembered automatically.
- **10 Nov 2026**: Built roadmap item 6 steps 1–5 (any-bank import, merchant rules, optional partner, setup, wording). NAB is the only built-in profile; the user had no other banks' exports.
- **10 Nov 2026**: The user cancelled roadmap item 2 (bills and set-asides). Items 1, 3, 4 and 5 are done. Item 6 is the only one left.
- **10 Nov 2026**: Built roadmap items 3, 4 and 5 (mortgage what-if, house ledger, tax year) in one go, with sample data extended to show them.
- **10 Nov 2026**: Added `docs/ROADMAP.md` (six features, agreed order). Built roadmap item 1, reminder notifications. Removed the Spending import card. Fixed cash flow chart label overlap.
