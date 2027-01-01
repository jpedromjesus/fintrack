# FinTrack

A personal expense and debt tracker that runs in the browser and can be added to a phone's Home Screen.

- Add an expense by typing an amount and tapping a type; choose how it was paid.
- Payment methods with cashback, cards and loans in a wallet, cash on hand, bank account balances, transfers between accounts.
- On a credit card, each purchase adds its cost less the cashback it earns; a statement balance typed in still replaces the figure.
- Monthly subscriptions, kept in the Expenses tab, that are added on their day.
- The euro rate updates by itself once a day, with an Update now button in Settings.
- Spending and balances also show the other currency, small and in brackets; transfers, withdrawals and payments do not.
- The month by type and by day, month-on-month trends, a year view with each month and the average a month, and a debt countdown.
- A Net worth page in the wallet: what you have, what you owe, the difference, and how it moved month by month.
- With the copy on GitHub on, changes left in the `inbox/` folder of that private repository are taken in when the app opens. A restore point is kept first, and each change can be undone.
- A FinTrack added again, under a new icon or on a new phone, starts empty. The first one hands it the connection by copy and paste, and it loads the records from the copy.
- Expenses written down outside the app, such as by a widget on the Home Screen, are taken in the same way from `inbox/expenses/`.
- The note of each version of the copy also holds the month in figures, so that such a widget can show where the money went.
- A debt plan: with the yearly rate and the instalment of each loan (or of a card paid off over time), the month you are free of debt for any amount a month, the interest that saves, and what to clear first. The amount can be kept as your plan and followed month by month.
- A payment on such a debt counts the interest inside it, so the balance goes down by what is really paid off.
- Every balance on one sheet, to bring them all up to date at once.
- Works without a connection once it has been opened.

## Privacy

This repository holds only the app's code. Every record you enter is stored on your own device, in the browser's database.

Your records never leave the device unless you turn on "Copy on GitHub" in Settings. That copies your records to a private repository of your own, with an access key you type into the app. The key stays in the app's settings on your device. Only "New icon or phone" in Settings puts it on the clipboard, for another FinTrack of yours; that one takes it off again when it is done. The app refuses a public repository.

To keep the euro rate current, the app asks Frankfurter (api.frankfurter.dev), a free service of central bank rates, for the day's euro to riyal rate. That request names only the two currencies; nothing of your records goes with it.

Settings also keeps restore points on the device and can write a backup file.

## Changes left in the repository

A file in `inbox/` of the private repository, ending in `.json`:

```json
{ "app": "FinTrack", "format": 1, "kind": "changes", "title": "What it does, in a few words",
  "changes": [ { "path": "debts/abc", "was": { "name": "Loan" }, "set": { "name": "Car loan" } } ] }
```

`was` is what the record held (`null` when there should be none), `set` is what it should hold (`null` removes it). If any record no longer holds what `was` says, nothing is changed and the app says so. The file is removed once it has been taken in.

An expense is a file of its own in `inbox/expenses/`, named by an id: 6 to 60 letters, digits, `-` or `_`, ending in `.json`.

```json
{ "app": "FinTrack", "format": 1, "kind": "expense", "amount": 12.5, "currency": "SAR", "date": "2027-01-05",
  "type": "groceries", "method": "credit", "methodCurrency": "SAR", "note": "Bread", "at": 1799120000000 }
```

`amount`, `currency` (`SAR` or `EUR`) and `date` are needed. `type` and `method` are an id or a name; `method` can also be a kind, `credit`, `debit` or `cash`, for the account of that kind. `methodCurrency` is the currency of that account, when it is not the expense's: a card in riyals can pay in euros. Without a method the app takes the account of the latest expense in that currency. One that the app does not have is left open, and the note says which. `at` is the moment it was written down, in milliseconds. The same id is never taken in twice. The files are removed once the copy holds the expenses.

The note (commit message) of each version of the copy ends with one line that such a widget can read without opening the records:

```json
{"fintrack":1,"month":"2027-01","currency":"SAR","types":{"eatout":120,"groceries":85.5},"days":[0,85.5,0,0,120],"paid":300,"paidIn":"EUR","rate":4.01,"seen":1799120000000,"accounts":[{"id":"debit","name":"Bank account","kind":"debit","cur":"SAR"}]}
```

`types` and `days` are what was spent this month, by type and by day, in the currency the app shows. `paid` is what went to debts in the same month (`null` when there are none). `rate` is riyals for one euro. `seen` is the moment, in milliseconds, up to which expenses left in `inbox/expenses/` are part of these figures. `accounts` are the ones an expense can be paid with, in the order of the app: `id` goes into `method`, `cur` into `methodCurrency`.

## Install on an iPhone

1. Open the site in Safari.
2. Tap Share (on iOS 26 it is under the three-dot button next to the address bar), then Add to Home Screen.
3. Leave "Open as Web App" on and tap Add.

iPhone keeps the icon of the day it was added. To get a newer one, add the app again beside the old one, tap "New icon or phone" in the old one's Settings, bring the records over, and only then delete the old icon: what it holds goes with it.

## Files

| File | Purpose |
|---|---|
| `index.html` | The whole app: markup, styles and scripts |
| `sw.js` | Keeps the app available offline |
| `fintrack.webmanifest`, `icons/` | Name and icon for the Home Screen, copied from `src/` |
| `next/` | A preview of the next version. It runs on built-in demo records, stores nothing, and does not read the app's records |
| `src/`, `build.py` | The parts the page is made of, and the script that joins them |
| `test/` | The tests, with stand-ins for GitHub and for the rate service. The records in them are made up |

## Build and test

```
python3 build.py          # joins src/ into dist/
python3 test/run.py       # every test on dist/, about 15 minutes; name some to run only those
python3 build.py next     # also copies the page, manifest and icons to next/, the preview
python3 build.py live     # also copies them and the service worker to the root, the live app
```

The version is the one in `src/app1.js`. The icon's master picture is `src/art/icon-1024.png`, and `src/icons/` holds the sizes made from it; a changed one needs new file names, since phones keep the old picture under the old name. The tests need Node, Python with Playwright, Selenium and Pillow, and WebKitGTK with its driver for the ones that end in `_webkit`.
