# zhub

A local desktop hub for sharing apps, games and packs. No accounts, no login, no
profiles: everyone installs zhub, sees the catalog, and flips off the tags they don't
want in Settings.

## Stack

- **Electron 45** + **electron-vite 6** + **Vite 8**
- **React 19** + **TypeScript**
- **lucide-react** for monochrome SVG icons (1.5px stroke)
- **electron-updater** for app updates through GitHub Releases
- **extract-zip** for `.zip` archives
- **electron-builder** for installers (NSIS on Windows)
- Typed IPC between the main process and the renderer, with `sandbox`,
  `contextIsolation` and no `nodeIntegration`

## Get started

```bash
npm install
npm run dev
```

| Command             | What it does                                |
| ------------------- | ------------------------------------------- |
| `npm run dev`       | Dev app with HMR                            |
| `npm run start`     | Preview the latest build                    |
| `npm run build`     | Typecheck + build into `out/`               |
| `npm run dist`      | Build + installer for the current system    |
| `npm run dist:win`  | Windows installer (NSIS) in `dist/`         |
| `npm run typecheck` | Typecheck the main/preload and the renderer |

Requirements: Node.js 20+ and npm.

React, lucide-react and the rest of the renderer deps live in `devDependencies`
because Vite bundles them; that keeps `node_modules` out of `app.asar`.
`electron-updater` and `extract-zip` stay in `dependencies` because they run in the
main process.

## How it works

1. zhub starts with a splash and, if `checkUpdatesOnStartup` is on, checks for updates
   to the **app** and the **list** before opening the store.
2. If there's something new, it asks what to update. The app uses `electron-updater`;
   the list is a remote JSON applied atomically.
3. In the store, items with a disabled tag are **hidden** (not just visually filtered).
4. Each item can be a plain download, a `.zip` extracted automatically, or an install
   script. Scripts are off by default and need opt-in + confirmation on every install.
5. Closing the window keeps ZHUB in the system tray (menu: **Open ZHUB** / **Quit**).
   In the background it checks the app and the list every 2 minutes and uses native
   notifications for downloads and news.

## Catalog

The local catalog lives in `resources/catalog.json` and is validated in the main
process before it reaches the renderer. The remote version is read from
`https://raw.githubusercontent.com/Mrzmiless/zhub/main/resources/catalog.json`.

```jsonc
{
  "schemaVersion": 2,
  "version": "2026.12.06.1",       // list version (independent of the app)
  "updatedAt": "2026-12-06T16:00:00Z",
  "notes": "What's new in this list.",
  "minAppVersion": "0.2.0",        // optional: blocks lists that are too new
  "items": [
    {
      "id": "my-game",             // lowercase, numbers, . _ -
      "name": "My Game",
      "description": "Short description for the card.",
      "version": "1.2.0",
      "kind": "game",              // app | game | tool | pack
      "author": "me",
      "tags": ["games", "beta"],   // the user can hide tags in Settings
      "sizeBytes": 524288000,
      "artifact": {
        "url": "https://example.com/my-game-1.2.0.zip",
        "fileName": "my-game-1.2.0.zip",
        "sha256": "…64 hex characters…"
      },
      "install": { "type": "archive" },
      "launch": { "executable": "MyGame.exe", "args": [] }
    }
  ]
}
```

### Install types

| `install.type` | Behavior |
| -------------- | -------- |
| `download` | Downloads the file to `library/<id>/`. Checksum required for `app`, `game` and `tool`. |
| `archive` | Downloads a `.zip` with a required SHA-256 and extracts it to `library/<id>/`. Protected against path traversal and symlinks. |
| `script` | Downloads a `.ps1`, `.cmd` or `.bat` with a required SHA-256 and runs it. Needs `allowScripts` in Settings and confirmation in the UI. 10-minute timeout and a log in `install.log`. |

- `launch.executable` is relative to the item folder and only opens `.exe` files (or
  opens the folder when there isn't one).
- `launch.args` and `install.args` are string arrays, never a shell line.
- zhub does not run downloaded `.exe`/`.msi` installers.

To publish a new list, edit `resources/catalog.json`, bump the `version`, and push to
`main`. The app uses the user list when its version is equal to or higher than the
bundled one, with an automatic fallback to the bundled list.

## Updates

- **App** — `electron-updater` with GitHub Releases from the
  `Mrzmiless/zhub` repo. `electron-builder.yml` configures `publish` and the workflow
  generates `latest.yml` for the updater.
- **List** — remote JSON with a `version`; the splash asks before applying, unless
  `autoApplyCatalogUpdates` is on. Lists with a `minAppVersion` higher than the
  installed app are blocked.
- You can check manually in **Settings → Updates**.

### Create a release

```bash
npm version patch        # or minor / major: updates package.json
git push && git push --tags
```

The workflow in `.github/workflows/release.yml` runs on `v*` tags, builds on Windows,
and publishes the installer + `latest.yml` with `GITHUB_TOKEN`.

`0.1.0` had no updater: the first `0.2.0` install is manual. From there on, later
versions arrive through the splash. There's no code signing yet, so SmartScreen may
warn.

## Preferences

Stored in `%APPDATA%\zhub\preferences.json`:

- `disabledTags` — tags hidden from the store
- `checkUpdatesOnStartup` — check for updates on startup (on by default)
- `autoApplyCatalogUpdates` — apply new lists without asking (off by default)
- `allowScripts` — allow install scripts (off by default)

## Security

- `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`
- minimal preload: only exposes typed IPC methods
- validation of IDs, URLs, file names, tags, args and paths in the main process
- HTTPS-only downloads (HTTP only for localhost in development)
- SHA-256 required for archives, scripts and `app`/`game`/`tool` items
- writes confined to the app library; never outside it
- `.zip` extraction protected against path traversal and symlinks
- scripts only run with explicit opt-in, UI confirmation, a timeout and a log
- `openPath` only on executables inside the item's install folder
- new windows denied; `https://` links open in the system browser
- permissions (camera, microphone, etc.) denied by default
- CSP injected only in the production build

Before handing it to friends, also consider:

1. **Code signing** the Windows executable (EV/OV certificate). Without it SmartScreen
   will warn. Configure `CSC_LINK`/`CSC_KEY_PASSWORD`.
2. **Signing the remote catalog** (e.g. Ed25519) so nobody can change URLs and
   checksums.
3. **Logs and crash reporting** plus size/rate limits on downloads.

## Local data

- Preferences: `%APPDATA%\zhub\preferences.json`
- Updated catalog: `%APPDATA%\zhub\catalog.json` (backup in `catalog.backup.json`)
- Installed: `%APPDATA%\zhub\installed.json`
- Library: `%APPDATA%\zhub\library\<id>\`

On macOS/Linux paths follow Electron's `app.getPath('userData')`.

## Structure

```
src/
  main/                  main process (Node + Electron)
    services/            catalog, preferences, downloads, updates, install
    ipc/                 validated IPC handlers
  preload/               safe bridge (contextBridge) for the renderer
  renderer/              React + CSS + SVG icons
  shared/                shared types and version comparison
resources/
  catalog.json           bundled list (fallback)
  app-config.json        owner/repo and remote catalog URL
  icon.png               window and installer icon
.github/workflows/       automatic release on v* tags
electron-builder.yml     installer and publish config
```

## Suggested next steps

- [ ] Code signing and catalog signing
- [ ] Version history and a beta channel
- [ ] Automated tests (Vitest for services, Playwright for E2E)
- [ ] Assisted script uninstall support
