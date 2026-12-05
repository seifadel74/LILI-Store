# Lili POS — Release Notes

## v1.0.0 — 2026-12-05

First public release.

### Highlights

- Complete offline supermarket POS: products, barcodes, purchases, sales,
  returns, inventory with weighted-average costing, expenses, suppliers,
  financial reports, and audit logs.
- Arabic + English interface with full RTL support.
- Thermal receipt printing (58/80 mm) via any Windows printer.
- Local SQLite database in `%APPDATA%\lili-pos\` — no cloud, no internet
  required at runtime.
- Role-based access: Administrator and Cashier with configurable
  permissions.
- Automatic + manual backups with restore and integrity validation.

### Installer

- `LiliPOS-Setup-1.0.0-x64.exe` — per-user NSIS installer.
  No administrator rights required. Creates Desktop and Start Menu
  shortcuts. Store data is never deleted on uninstall.
- `LiliPOS-win32-x64-1.0.0.zip` — portable version.

### Known limitations

- Not code-signed: Windows SmartScreen may show a warning on first run
  (click **More info → Run anyway**).
- Receipt printing uses the OS print dialog — verified with standard
  Windows printers; dedicated ESC/POS testing pending physical hardware.
- Barcode scanners work as standard USB keyboard-wedge devices; physical
  scanner testing pending.

### Verification

- 59 automated tests passing (business logic, permissions, IPC security,
  performance).
- Installer tested: silent install → launch → DB creation → uninstall →
  data preservation (see `docs/WINDOWS_INSTALLER_TEST_REPORT.md`).
