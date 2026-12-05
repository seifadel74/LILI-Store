# LILI POS — Installation Guide (English)

## What you need

- Windows 10 or Windows 11, **64-bit**.
- A PC with at least 4 GB RAM and ~500 MB free disk space.
- **Nothing else.** No internet connection, Node.js, or any other software is required — everything is included in the installer.

## Install

1. Double-click **`LiliPOS-Setup-1.0.0-x64.exe`**.
2. The installation wizard opens. Click **Next** through the pages:
   - Accept the license.
   - Choose the install folder (the default is fine for most stores).
   - Choose whether to create **Desktop** and **Start Menu** shortcuts.
3. Click **Install**, then **Finish**. You can leave **"Run Lili POS"** checked to start the app immediately.

The app installs to `%LOCALAPPDATA%\Programs\Lili POS\` — **no administrator rights are needed**.

> If Windows SmartScreen shows a warning (the app is not code-signed yet), click **More info → Run anyway**.

## First run

1. The **setup wizard** appears automatically.
2. Enter the **store name**, your **administrator name**, and a **password** (minimum 8 characters).
3. Choose your language (English or Arabic) — you can switch later in **Settings**.
4. Click **Create account & start**.

## Where your data lives

All store data — products, sales, settings, backups — is stored in:

```
%APPDATA%\lili-pos\lilipos.db
```

This is **outside** the program folder, so:

- Reinstalling or upgrading the app **never touches your data**.
- Each Windows user account gets its own separate database.
- To move the store to another PC, copy that folder (or use **Backup & Restore** inside the app).

## Updating

1. Download the newer `LiliPOS-Setup-X.Y.Z-x64.exe`.
2. Run it — it installs over the old version.
3. Your database, products, sales, and settings are preserved automatically.

## Uninstalling

1. Windows **Settings → Apps → Lili POS → Uninstall**, or run **`Uninstall Lili POS.exe`** from the install folder.
2. The program files and shortcuts are removed.

**Your store data is NOT deleted** by the uninstaller. If you want to erase all data permanently:

1. First create a final backup inside the app (**Backup & Restore → Create backup**).
2. Then delete the folder `%APPDATA%\lili-pos\` manually.

## Portable version

`LiliPOS-win32-x64-1.0.0.zip` contains the same app without an installer. Extract it anywhere and run `LiliPOS.exe` — useful for trying the app or running from a USB drive. Data still goes to `%APPDATA%\lili-pos\`.

## Verifying the download

Each release ships a `.sha256` file next to the installer. Verify with PowerShell:

```powershell
Get-FileHash .\LiliPOS-Setup-1.0.0-x64.exe -Algorithm SHA256
```

Compare the hash with the value in `LiliPOS-Setup-1.0.0-x64.exe.sha256`.
