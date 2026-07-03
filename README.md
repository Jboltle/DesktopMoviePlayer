# MovieWatch

A self-contained **Electron** desktop app that plays movies and TV shows straight from a
folder on your machine. No streaming, no accounts, no media server, and **no network required
for playback**. Point it at a folder and MovieWatch parses each filename to auto-organize your
library into Shows → Seasons → Episodes, plus Movies and an Unsorted bucket — then gives you a
full local player with autoplay, shuffle, autoskip, and watched tracking.

## What it does

- **Filename triage** — classifies every video into TV episodes, movies, or unsorted using
  only the filename and folder layout, and produces clean, title-cased display names.
- **Local player** — play/pause, scrub bar with buffered range, current/total time, volume +
  mute, fullscreen, playback speed (0.5x–2x), and previous/next.
- **Autoplay** — when a video ends, automatically advances within the current queue (a show's
  episodes continuing across season boundaries, the Movies list, or the whole library).
- **Autoskip** — during autoplay only, skips items you've already watched (manual selection
  always plays regardless).
- **Shuffle** — toggle sequential vs. randomized advancement with no immediate repeats.
- **Watched tracking** — auto-marks an item watched once you pass ~90%, plus a manual per-row
  toggle (click the dot or right-click the row).
- **Persistent** — remembers your folder, volume, speed, and all toggles between launches.

## Run it

```bash
npm install
npm start
```

`npm install` fetches Electron (the only runtime toolchain). `npm start` launches the app.
Click **Choose folder**, pick the directory that holds your videos, and the library builds
instantly.

## Build distributables

```bash
npm run dist
```

This runs `electron-builder` and produces installers/packages in `dist/` for the current
platform (macOS `dmg`/`zip`, Windows `nsis`, Linux `AppImage`/`deb`). For a quick unpacked
build without an installer, use `npm run pack` (`electron-builder --dir`).

The app icon lives at `build/icon.png` (1024×1024) — electron-builder's default resources
directory — from which Windows `.ico` and macOS `.icns` are derived automatically. The icon
is generated with zero dependencies by `node tools/generate-icon.js`; rerun it to regenerate.

## Test the parser

The library scanner is a pure module with no Electron dependency, so it can be tested with
plain Node:

```bash
npm test
```

## Supported filename conventions

Extensions scanned recursively: `.mp4 .mkv .avi .mov .webm .m4v .wmv .flv .mpg .mpeg .ts`.
Filenames are matched in this priority order (case-insensitive):

1. **`Show Name S01E02`** / **`Show.Name.S01E02.Episode.Title`** (also accepts `S01x02`).
2. **`Show Name 1x02 Episode Title`**.
3. **`Show Name Season 1 Episode 2`** (verbose).
4. **`Show Name - 102`** (combined single-digit season + 2-digit episode).
5. **Folder structure** — `Show Name/Season 01/…` takes the show from the show folder, the
   season from the season folder, and the episode from any number in the filename.
6. **`Movie Title (Year)`** / **`Movie.Title.Year`** → movie with title + year.
7. Anything left over → **Unsorted**, with a cleaned-up filename as its title.

Titles are cleaned by replacing `.`/`_` with spaces, stripping brackets and release-tag noise
(`1080p`, `720p`, `2160p`, `x264`, `x265`, `HEVC`, `WEB-DL`, `BluRay`, `HDTV`, `AAC`, `DTS`,
`PROPER`, `REPACK`, `EXTENDED`, and similar), collapsing whitespace, and title-casing.

## Where settings & watched history live

MovieWatch stores two JSON files in Electron's per-user `userData` directory:

| File            | Purpose                                                        |
| --------------- | -------------------------------------------------------------- |
| `settings.json` | `lastFolder`, `autoplay`, `skipWatched`, `shuffle`, `volume`, `playbackRate` |
| `watched.json`  | Map of absolute file path → watched                            |

Location by OS:

- **macOS:** `~/Library/Application Support/MovieWatch/`
- **Windows:** `%APPDATA%\MovieWatch\` (e.g. `C:\Users\<you>\AppData\Roaming\MovieWatch\`)
- **Linux:** `~/.config/MovieWatch/`

## Keyboard shortcuts

| Key            | Action                 |
| -------------- | ---------------------- |
| `Space`        | Play / pause           |
| `←` / `→`      | Seek −10s / +10s       |
| `↑` / `↓`      | Volume up / down       |
| `F`            | Fullscreen             |
| `M`            | Mute                   |

## Architecture

- **`main.js`** — Electron main process; owns all filesystem access, the folder picker, and
  JSON persistence via `ipcMain.handle`.
- **`preload.js`** — `contextBridge` API (`contextIsolation: true`, `nodeIntegration: false`).
  Exposes exactly `selectFolder`, `scanLibrary`, `getSettings`, `setSettings`, `getWatched`,
  `setWatched`, and `toFileUrl`. Raw `fs`/`ipcRenderer` are never exposed.
- **`libraryScanner.js`** — pure, Electron-free module exporting `scanFolder(rootPath)` and the
  underlying classifier, independently testable.
- **`index.html` / `renderer.js` / `styles.css`** — the UI and the `<video>` element only.

No database, no API keys, zero configuration beyond `npm install`.
