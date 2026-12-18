# FinTrack

A personal expense and debt tracker that runs in the browser and can be added to a phone's Home Screen.

- Add an expense by typing an amount and tapping a type.
- See the month by type and by day, month-on-month trends, and a debt countdown.
- Works without a connection once it has been opened.

## Privacy

This repository holds only the app's code. Every record you enter is stored on your own device, in the browser's database, and is never sent anywhere. Use Settings, Backup to keep a copy.

## Install on an iPhone

1. Open the site in Safari.
2. Tap Share (on iOS 26 it is under the three-dot button next to the address bar), then Add to Home Screen.
3. Leave "Open as Web App" on and tap Add.

## Files

| File | Purpose |
|---|---|
| `index.html` | The whole app: markup, styles and scripts |
| `sw.js` | Keeps the app available offline |
| `manifest.webmanifest`, `icons/` | Name and icon for the Home Screen |
| `fonts/` | Barlow and Barlow Condensed, under the SIL Open Font License (see `fonts/LICENSE.txt`) |
| `next/` | A preview of the next version. It runs on built-in demo records, stores nothing, and does not read the app's records |
