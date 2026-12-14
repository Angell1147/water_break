# Water Break

A small macOS menu-bar app that nudges you to drink water. A cute sticker peeks in from the corner of your screen at a set interval — no noisy notifications.

![Platform](https://img.shields.io/badge/platform-macOS-lightgrey) ![Built with](https://img.shields.io/badge/built%20with-Electron-47848F)

## Features

- **Menu-bar app** — lives in the macOS menu bar (no Dock icon)
- **Corner sticker reminder** — a random sticker peeks in with a "Drink water!" nudge
- **One-click logging** — **Drank** logs your water, **5m** snoozes, **×** dismisses
- **Daily tracking** — tracks today's intake locally (resets automatically each day)
- **Configurable** — reminder interval, drink amount (ml), daily goal, snooze duration, sound, and launch at login
- **Gentle chime** — optional sound when a reminder appears
- **Private** — no accounts, no network calls, no tracking

## Install

1. Download the latest `.dmg` from the [Releases](../../releases/latest) page.
2. Open the `.dmg` and drag **Water Break** into **Applications**.
3. Launch **Water Break** from Applications.

> **First launch (unsigned app):** macOS may block the app because it isn't notarized. Right-click **Water Break** → **Open** → **Open**.  
> If needed: **System Settings → Privacy & Security → Open Anyway**.

## Usage

- Click the **water-drop icon** in the menu bar to see today's progress and quick controls.
- From the menu you can: remind now, pause/resume, change interval/amount/goal/snooze, toggle sound & launch-at-login, or reset today.
- Choose **Settings…** for the full settings window.
- When a reminder appears:
  - **Drank** — logs your configured drink amount and resets the timer
  - **5m** (or your snooze time) — hides the reminder and reminds you again later
  - **×** — dismisses the reminder (next one comes on the normal schedule)

### Defaults

| Setting | Default |
|---|---|
| Reminder interval | 45 minutes |
| Drink amount | 250 ml |
| Daily goal | 2000 ml |
| Snooze | 5 minutes |
| Sound | On |
| Launch at login | On |

## Data & privacy

All data stays on your Mac. State is stored locally at:

```
~/Library/Application Support/water-break/state.json
```

No analytics, no telemetry, no network requests.

## Build from source

**Requirements:** [Node.js](https://nodejs.org/) (npm). macOS to build the `.dmg`. Python 3 + [Pillow](https://pillow.readthedocs.io/) only if you want to regenerate stickers.

```bash
git clone https://github.com/<your-username>/water-break.git
cd water-break
npm install

npm run start   # run in development
npm run pack    # build dist/mac-arm64/Water Break.app
npm run dist    # build a DMG in dist/
```

Build output:
- `dist/mac-arm64/Water Break.app`
- `dist/Water Break-<version>-arm64.dmg`

> Builds are unsigned (no Apple Developer ID), so first launch requires the right-click → Open step noted above.

## Releasing

Releases are built automatically by GitHub Actions (`.github/workflows/release.yml`). To publish a new version:

```bash
npm version patch          # bumps package.json (e.g. 1.0.1), commits, and tags v1.0.1
git push --follow-tags     # pushes the commit and the tag
```

The tag triggers a macOS build on GitHub, which publishes a Release with the DMG attached (takes a few minutes; progress is on the **Actions** tab). Use `npm version minor` or `major` for bigger changes.

To test a build without releasing, open **Actions → Release → Run workflow**. The DMG is attached to that run under **Artifacts**.

## Customizing stickers

Reminder stickers are picked at random from `assets/stickers/`.

- To use your own, add/replace PNGs in `assets/stickers/` and rebuild.
- To generate stickers from raw images in `images/` (auto background-removal/crop):

```bash
pip install pillow numpy
npm run prepare-stickers
```

  Output goes to `images/processed/`. Review it and copy the stickers you want into `assets/stickers/`. The script never modifies `assets/stickers/`.

## License

MIT
