# Water Break

A small macOS menu-bar water reminder. A cute sticker peeks in from the corner of your screen to nudge you to drink water (no notification spam).

## Features
- Menu-bar app with a sticker reminder that peeks in from the bottom-right
- "Drank" button logs water, "5m" snooze, and dismiss (`×`)
- Tracks today's water intake (local, resets daily)
- Configurable: reminder interval, drink amount (ml), daily goal, snooze time, sound, launch at login
- Small chime on reminder

## Install (DMG)
1. Download the latest `.dmg` from the [Releases](../../releases/latest) page.
2. Open the `.dmg` and drag **Water Break** to **Applications**.
3. Open **Water Break** from Applications.
4. First launch (unsigned app): if macOS blocks it, right-click **Water Break** → **Open** → **Open**.  
   (Or System Settings → Privacy & Security → **Open Anyway**.)

## Usage
- The app lives in the **menu bar** (water-drop icon) — no Dock icon.
- Click the menu-bar icon to see today's progress and change settings:
  - Remind now / Pause or Resume
  - Interval (default 45 min), Drink amount (default 250 ml), Daily goal (default 8 glasses), Snooze (default 5 min)
  - Sound, Launch at login, Reset today
- Click **Settings…** for the full settings window.
- When a reminder appears: **Drank** logs your drink, **5m** snoozes, **×** dismisses.

## Data & privacy
- All data is stored locally on your Mac at:
  `~/Library/Application Support/water-break/state.json`
- No accounts, no network calls, no tracking.

## Customize stickers (from source)
Stickers shown in reminders come from `assets/stickers/` (random each reminder).
- Replace/add PNGs in `assets/stickers/` and rebuild, or
- Put source images in `images/` and run `npm run prepare-stickers` (auto background-removal/crop).

## Build from source
Requires Node.js (npm) and Python 3 (Pillow) for sticker prep.

```bash
git clone <your-repo-url>
cd water_break
npm install
npm run start        # run in dev
npm run pack         # build dist/mac-arm64/Water Break.app
npm run dist         # build DMG in dist/
```

Build output:
- `dist/mac-arm64/Water Break.app` (app)
- `dist/Water Break-<version>-arm64.dmg` (installer)

> Note: builds are unsigned (no Apple Developer ID). Recipients may need right-click → Open on first launch.

## Tech
Electron (menu-bar/tray app) + a small transparent overlay window.
