# LILI POS — Installation Guide

## What you need

- A Windows 10 or Windows 11 64-bit computer.
- Nothing else. No internet connection, Node.js, or other software is required.

## Install

1. Run **`LiliPOS-1.0.0 Setup.exe`** (Squirrel installer).
2. The app installs to your user folder and creates shortcuts in the Start Menu.
3. Launch **LILI POS** from the Start Menu.

> If Windows SmartScreen shows a warning (the app is not code-signed), click **More info → Run anyway**.

## First run

1. The **setup wizard** opens automatically.
2. Enter the store name, your administrator name, and a strong password (minimum 8 characters).
3. Choose your language (English or Arabic) — you can switch later in **Settings**.
4. Click **Create account & start**.

All data is stored locally in `%APPDATA%\lili-pos\` — it is never stored inside the program folder, so reinstalling or moving the app does not lose your data.

## Portable alternative

`LiliPOS-win32-x64-1.0.0.zip` contains the same application without an installer. Extract it anywhere and run `LiliPOS.exe`.

## Updating

Re-run the newer `Setup.exe`. Your database is untouched.

## Uninstalling

Use **Windows Settings → Apps → LILI POS → Uninstall**, or the uninstaller created by the installer. Your database in `%APPDATA%\lili-pos\` is kept — delete that folder manually only if you want to erase all data.
