# LILI POS — Offline Supermarket Point of Sale

A complete, offline, single-computer POS and inventory management system for supermarkets.
Built with **Electron + React + TypeScript + SQLite (better-sqlite3)**, packaged as a native Windows application.

## Features

- **Point of Sale**: barcode scanning (USB HID scanners work as keyboard input), product search, cart, discounts, multiple payment methods, change calculation, thermal receipt printing (80mm/58mm) and reprint.
- **Products**: full CRUD, Arabic/English names, multiple barcodes per product, categories, units (piece/box/kg/g/l/pack/bottle/other), decimal quantities for weighted items, CSV import/export.
- **Inventory**: purchases, sales, returns, adjustments, damage/expiry write-offs, manual stock receive — every change recorded in an immutable stock-movement ledger. Weighted-average cost valuation.
- **Purchases**: draft & confirmed invoices, supplier balances, printable records.
- **Suppliers**: balances, payments, statements.
- **Sales returns**: partial/full returns linked to original invoices, restock control, refunds.
- **Expenses**: categorized expense tracking feeding financial reports.
- **Reports**: sales (daily/weekly/monthly/custom), by product/category/cashier/payment method, inventory valuation & movement history, financial report (revenue → COGS → gross profit → expenses → net profit), cash flow.
- **Users & roles**: Administrator (full access) and Cashier (POS only, optional returns permission).
- **Arabic + English UI** with full RTL support, switchable at runtime.
- **Backup & restore**: manual + scheduled SQLite online backups, integrity validation, safe restore with automatic safety snapshot.
- **Audit log**: logins, sales, purchases, stock changes, user/settings changes.
- **100% offline**: no cloud, no accounts server, no internet required at runtime.

## Tech stack

| Layer | Technology |
|---|---|
| Desktop | Electron 33 |
| UI | React 18 + TypeScript + Tailwind CSS |
| Build | Vite 5 + Electron Forge 7 |
| Database | SQLite via better-sqlite3 (WAL mode, foreign keys ON) |
| Auth | scrypt password hashing (Node crypto, per-user salt) |
| Validation | Zod schemas on every IPC boundary |
| Charts | Recharts |
| i18n | i18next (en/ar JSON resources) |
| Tests | Vitest (59 tests: core flows, IPC security, audit, performance) |

## Architecture

```
src/
  main/          Electron main process
    index.ts     app entry, window, IPC registration
    db.ts        SQLite open/migrate/integrity
    schema.sql   full normalized schema (embedded via ?raw)
    ipc.ts       all IPC handlers (permission-checked, zod-validated)
    auth.ts      scrypt hashing
    authService.ts  users, login, permissions
    session.ts   current-session + permission guards
    settings.ts  typed settings store
    audit.ts     audit log writer
    money.ts     cents/major-unit helpers
    products.ts inventory.ts purchases.ts sales.ts returns.ts
    suppliers.ts expenses.ts reports.ts backup.ts
  preload/       contextBridge — exposes window.lili.invoke only
  shared/        types.ts + schemas.ts (used by main, renderer, tests)
  renderer/      React app (pages/, components/, i18n/)
tests/           Vitest suite (runs against a temp SQLite DB)
```

Security model:

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` on the renderer.
- The renderer can only call `window.lili.invoke(channel, ...args)`; every handler validates input with Zod and checks permissions server-side (in the main process).
- All SQL uses prepared statements — no string interpolation of user input.
- Money is stored as integer cents; quantities as REAL with 4-dp rounding.
- Database lives in `%APPDATA%/lili-pos/lilipos.db` (Windows app-data dir), never in the install folder.

## Development

```bash
npm install
npm run rebuild:electron   # build better-sqlite3 for Electron ABI (once)
npm run dev                # electron-forge start (dev)
npm test                   # vitest (auto-rebuilds node-ABI binding first)
npm run typecheck
npm run build              # electron-forge package -> out/LiliPOS-win32-x64
npm run installer:nsis     # NSIS installer -> release/LiliPOS-Setup-<ver>-x64.exe
npm run release            # build + installer in one step
```

> **Native module note**: `better-sqlite3` is a native module. `npm test` rebuilds it for Node.js; the Forge `prePackage` hook automatically rebuilds it for the Electron ABI before every package, so the installer always ships the correct binary — no manual step needed. Prebuilt binaries are downloaded — no C++ toolchain required.
>
> **Packaging note**: on some machines `@electron/packager`'s `extract-zip` stalls while unpacking the Electron archive. The `postinstall` script (`tools/patch-packager-unzip.js`) applies the `tar.exe` workaround automatically on every `npm install`. Also ensure `ELECTRON_RUN_AS_NODE` is **not** set in your environment, or the packaged app will exit silently.
>
> **Customer installer**: `release/LiliPOS-Setup-<version>-x64.exe` is a per-user NSIS installer (no admin rights needed) that creates Desktop/Start Menu shortcuts and never deletes store data on uninstall. See `docs/INSTALL.md` / `docs/INSTALL.ar.md`.

## Database

- Location: `%APPDATA%/lili-pos/lilipos.db` (override with `LILI_POS_DB_PATH` env var — used by tests).
- WAL journal mode, `foreign_keys = ON`, `busy_timeout = 5000`.
- Migrations: sequential versions tracked in `migrations` table; v1 creates the full schema and seeds default units/settings.
- Integrity: `PRAGMA integrity_check` exposed via `db.integrity` IPC and run on demand.

## Costing method

Inventory is valued with a **moving weighted-average cost**:

```
avg_cost = (old_qty * old_avg_cost + received_qty * unit_cost) / (old_qty + received_qty)
```

Each sale line stores its `cogs_cents` at the moment of sale, so historical profit reports never change when purchase prices are updated later. Invoice-level purchase discounts are distributed proportionally across lines before updating the average cost.

Gross profit = net sales revenue − COGS. Net profit = gross profit − operating expenses. Sales returns reduce both revenue (refund) and COGS proportionally.

## Printing

Receipts are rendered as HTML sized to the configured width (58/80 mm) and sent to the OS print dialog via Electron's `webContents.print()`. Any installed Windows printer works — including thermal receipt printers installed with their Windows driver. For direct ESC/POS output, install the printer as a Windows printer and select it in the print dialog.

## Barcode scanners

Any standard USB HID barcode scanner works out of the box — it types the code + Enter like a keyboard. The POS barcode field is always focused; scanning adds the item to the cart instantly.

## Known limitations

- Single store / single terminal (no multi-terminal sync — by design, fully offline).
- No built-in Z-report/day-close drawer count (cash transactions are recorded; counting is manual).
- ESC/POS raw commands are not sent directly; printing goes through the Windows print system (universal compatibility).
- Purchase returns (returning stock to a supplier) are recorded via stock adjustments, not a dedicated purchase-return invoice type.
- Customer database / loyalty not included.

## Documentation

- `docs/ARCHITECTURE.md` — technical architecture details
- `docs/MANUAL.en.md` — user manual (English)
- `docs/MANUAL.ar.md` — user manual (Arabic)
- `docs/INSTALL.md` — installation instructions
