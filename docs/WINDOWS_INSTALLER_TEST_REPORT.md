# Windows Installer Test Report — Lili POS v1.0.0

Date: 2026-12-05
Installer: `release/LiliPOS-Setup-1.0.0-x64.exe` (88.3 MB)
SHA-256: `608c2e728c23fa3c3e3d8d464d5bf2bd7a70de7d7be142dd959b39f86d0df546`

## Installer technology decision

The existing setup used Electron Forge's **Squirrel.Windows** maker
(`Setup.exe` + MSI). It was inspected and rejected as the customer
deliverable because it offers no installation wizard, no install-location
choice, no "launch after install" option, and produces an inconsistent
artifact name.

Chosen approach: **NSIS via electron-builder 26.18.1**, wrapping the
Forge-produced `out/LiliPOS-win32-x64` folder with `--prepackaged`.
This reuses the already-verified Forge package (asar, unpacked native
module, Vite bundles) — there is no second packaging pipeline that could
drift from what was tested. Config: `electron-builder.yml`.

Installer properties:

- Assisted wizard (license → directory → shortcuts → finish)
- Per-user install to `%LOCALAPPDATA%\Programs\Lili POS` — **no admin rights**
- Desktop shortcut: `Lili POS.lnk`
- Start Menu folder: `Lili POS`
- "Run Lili POS" checkbox on the finish page
- `deleteAppDataOnUninstall: false` — store data is never removed
- Uninstaller registered in Windows Apps & Features as "Lili POS 1.0.0"

## Test environment

- Host: Windows 11 (build 10.0.26300), 64-bit — **the development machine,
  not a clean VM**. See "Not yet verified" below.
- Node.js present on host (not required by the installed app).
- Tests run against isolated paths (`LILI_POS_DB_PATH`) so no real store
  data was touched; the dev database at `%APPDATA%\lili-pos\lilipos.db`
  was only used to verify uninstall preservation.

## Test results

| # | Test | Result |
|---|------|--------|
| 1 | `electron-builder --win nsis --prepackaged` produces single .exe | ✅ `release/LiliPOS-Setup-1.0.0-x64.exe` |
| 2 | Silent install `/S` to default per-user dir | ✅ installed to `%LOCALAPPDATA%\Programs\Lili POS` |
| 3 | Install contents | ✅ `LiliPOS.exe`, `resources\app.asar`, `app.asar.unpacked` (native module), all Electron/Chromium runtime DLLs, `Uninstall Lili POS.exe` |
| 4 | Desktop shortcut created | ✅ `Lili POS.lnk` on Desktop |
| 5 | Start Menu shortcut created | ✅ `Start Menu\Programs\Lili POS` |
| 6 | Registry uninstall entry | ✅ present in `HKCU\...\Uninstall` |
| 7 | Launch installed app (fresh DB via `LILI_POS_DB_PATH`) | ✅ window "LILI POS" opened; `test.db` + WAL + `backups\` created — first-run setup path exercised |
| 8 | **Critical bug found & fixed**: packaged `better_sqlite3.node` had Node ABI (137) instead of Electron ABI (130) → app crashed on launch | ✅ Fixed via Forge `prePackage` hook running `electron-rebuild`; rebuilt + retested — app launches and creates DB |
| 9 | Uninstall `/S` | ✅ program files, Desktop shortcut removed; `%APPDATA%\lili-pos\lilipos.db` **preserved** |
| 10 | Reinstall after uninstall | ✅ clean install works; data folder untouched |
| 11 | SHA-256 integrity | ✅ computed, recorded above and in release notes |
| 12 | Data isolation | ✅ DB lives in `%APPDATA%\lili-pos\` (per Windows user), never inside install dir; each customer PC gets its own DB; `LILI_POS_DB_PATH` override supported |
| 13 | No dev files in installer | ✅ installer contains only packaged app (asar + runtime); no source, tests, docs, or node_modules dev deps |
| 14 | Offline operation | ✅ no runtime network calls; all assets bundled (verified by code audit — no remote URLs/fonts/CDN) |

## Bug found during installer testing (important)

The first NSIS build **failed to launch**: `better_sqlite3.node` inside
`app.asar.unpacked` had been compiled for the Node.js ABI because
`npm test` (`npm run rebuild:node`) had run after the last Electron
rebuild, and `packageAfterCopy` blindly copied `node_modules`.

**Fix**: `forge.config.ts` now has a `prePackage` hook that runs
`electron-rebuild -f -w better-sqlite3` before every package, making the
Electron ABI guaranteed regardless of what ran before. This also makes
`npm run release` safe to run after `npm test`.

## Not yet verified — requires a clean Windows VM

The following could **not** be tested on this development machine and
must be verified on a clean Windows 10/11 VM before commercial release:

1. Full interactive wizard walkthrough (Next/Back, license page, custom
   directory, shortcut options, "Run Lili POS" checkbox).
2. First-run admin account creation through the GUI.
3. Upgrade install over a previous version (data preservation was
   verified logically — userData is outside the install dir — but not
   via an actual v1.0.0→v1.0.1 upgrade).
4. Behavior with antivirus/SmartScreen on a machine without developer
   tools (expected: SmartScreen "Run anyway" prompt since unsigned).
5. Running with networking fully disabled (code audit shows no runtime
   network use; not hardware-verified).

## Release artifact checklist

- [x] `release/LiliPOS-Setup-1.0.0-x64.exe` (88.3 MB)
- [x] SHA-256 recorded (`608c2e72…df546`)
- [x] Portable zip also produced by `npm run make` (`out/make/zip/…`)
- [x] Release notes: `docs/RELEASE_NOTES.md`
- [x] Install guides EN + AR: `docs/INSTALL.md`, `docs/INSTALL.ar.md`
- [ ] Code signing certificate (not yet purchased — SmartScreen warning expected)
- [ ] Clean-VM verification (pending, see above)

## Supported platforms & requirements

- Windows 10/11 **64-bit** (x64). Windows 7/8 and 32-bit are not supported
  (Electron 33 requirement).
- Min: 4 GB RAM, ~500 MB disk, any GPU with DirectX 11 (SwiftShader fallback
  included for VMs without GPU).
- Per-user install — no admin rights needed.
