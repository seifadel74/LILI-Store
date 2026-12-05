# LILI POS — Technical Architecture

## Overview

LILI POS is a single-machine, fully offline desktop application. All data lives in a local SQLite database. There is no network access at runtime.

```
┌──────────────────────────── Electron ────────────────────────────┐
│                                                                  │
│  Renderer (React + TS + Tailwind)        Main process (Node)     │
│  ┌──────────────────────────┐   IPC    ┌───────────────────────┐ │
│  │ pages / components / i18n│◄────────►│ services (business    │ │
│  │ window.lili.invoke()     │ context │ logic, transactions)  │ │
│  │ (contextIsolation=ON,    │ bridge   │ better-sqlite3 (WAL)  │ │
│  │  nodeIntegration=OFF,    │ preload  │ schema.sql migrations │ │
│  │  sandbox=ON)             │          │ audit/settings/backup │ │
│  └──────────────────────────┘          └───────────┬───────────┘ │
│                                                     │             │
│                                          %APPDATA%/lili-pos/     │
│                                          lilipos.db (+WAL)      │
└──────────────────────────────────────────────────────────────────┘
```

## Process boundaries

- **Main process** (`src/main/`): the only process that touches the database or the filesystem. Owns the SQLite connection, all business logic, permissions, and IPC handlers.
- **Preload** (`src/preload/index.ts`): runs in an isolated context and exposes exactly one API — `window.lili.invoke(channel, ...args)` — via `contextBridge`.
- **Renderer** (`src/renderer/`): React UI. Has no Node access. All data flows through validated IPC calls.

## Security model

| Control | Implementation |
|---|---|
| Context isolation | `contextIsolation: true`, `sandbox: true` |
| Node integration | `nodeIntegration: false` |
| IPC surface | single `invoke` bridge; channel allow-list in `ipc.ts` |
| Input validation | Zod schemas (`src/shared/schemas.ts`) on every handler |
| Authorization | permission checks inside main-process services, never trusted from renderer |
| SQL injection | 100% prepared statements (`better-sqlite3` `.prepare()`) |
| Passwords | `scrypt` with per-user random salt (Node `crypto`) |
| Window | `setWindowOpenHandler` denies popups; external links go to OS browser |

## Database

- Engine: SQLite via `better-sqlite3` v12, WAL journal mode, `foreign_keys=ON`, `busy_timeout=5000`.
- Location: `%APPDATA%\lili-pos\lilipos.db` (override: `LILI_POS_DB_PATH`).
- Money: integer cents everywhere (`money.ts` helpers). Quantities: `REAL` rounded to 4 decimals.
- Migrations: `migrations` table tracks applied versions; v1 creates the full normalized schema (users, products, categories, units, product_barcodes, suppliers, purchase/sales invoices + items, sales returns + items, stock_movements, expenses, supplier_payments, cash_transactions, settings, audit_logs).
- Integrity: `PRAGMA integrity_check` exposed via IPC.

## Business logic

All multi-write operations run inside `db.transaction()`:

- **Sale**: validate stock → insert invoice + items → decrement stock → write `stock_movements` (type `sale`) → record cash transaction → audit. Any failure rolls back everything. A `checkout_token` unique constraint prevents duplicate submission.
- **Purchase confirm**: insert invoice + items → increment stock → recompute weighted-average cost per line → stock movements (type `purchase`) → supplier balance if credit → audit. `confirmed` flag prevents double-confirm.
- **Return**: linked to original invoice, per-line quantity caps, optional restock movement, refund recorded, COGS reversed proportionally.
- **Adjustments**: reason-required stock movements (`adjust`, `damage`, `expiry`, `receive`, `return`).

Profit model: each sale/return line snapshots `cogs_cents` at transaction time, so historical reports never change when costs are updated. Gross profit = net revenue − COGS; net profit = gross profit − expenses.

## IPC layer

`src/main/ipc.ts` registers every channel. Pattern:

```ts
ipc.handle('product.create', (e, input) => {
  const data = schemas.productCreate.parse(input)   // Zod
  requirePerm(session, 'products.write')            // authz
  return products.create(data)                       // service
})
```

`session.ts` tracks the logged-in user; `authService.ts` handles login/logout/passwords.

## Build & packaging

- Vite builds three targets: main (`vite.main.config.ts` → `.vite/build/main.js`), preload (`.vite/build/preload.cjs`), renderer (`.vite/renderer/main_window/`).
- Electron Forge packages with `plugin-vite` + `plugin-auto-unpack-natives` (unpacks `better-sqlite3.node` to `app.asar.unpacked`).
- `forge.config.ts` `packageAfterCopy` hook copies the runtime deps (`better-sqlite3`, `bindings`, `file-uri-to-path`) into the asar — required because the Vite plugin's packager ignore ships only `/.vite`.
- `forge.config.ts` `prePackage` hook runs `electron-rebuild -w better-sqlite3` before every package — `npm test` rebuilds the module for the Node.js ABI, and without this the packaged app would ship the wrong ABI and crash on launch.
- Makers: ZIP (portable). The **customer installer is NSIS**, built by `electron-builder` (`npm run installer:nsis`) wrapping the Forge-produced `out/LiliPOS-win32-x64` folder via `--prepackaged`, so the installer always contains exactly what Forge packaged. Config: `electron-builder.yml` (assisted wizard, per-user install, desktop + Start Menu shortcuts, run-after-finish, `deleteAppDataOnUninstall: false`).
- Squirrel.Windows maker remains available via `npm run make` for internal/CI use but is not the customer deliverable.

### Known build-environment quirk

`@electron/packager`'s bundled `extract-zip@2.0.1` stalls mid-extraction on this machine (Node 24 + Windows). `node_modules/@electron/packager/dist/unzip.js` was patched to shell out to `C:\Windows\System32\tar.exe` (bsdtar) instead. If you reinstall dependencies, re-apply the patch or packaging will hang at "Finalizing package".

Also: never set `ELECTRON_RUN_AS_NODE=1` in the user environment — it makes every Electron launch behave as plain Node and the app exits silently.

## Testing

`npm test` (Vitest) runs the services against temp SQLite DBs — no Electron needed. 59 tests cover: purchase→stock, barcode sale→stock decrease, profit math, partial/full returns, permissions, duplicate barcode, insufficient stock, transaction rollback, backup/restore, persistence across "restarts", IPC-level authorization (settings, printing, sensitive channels), audit regressions, and query performance at 3,000 products / 800 sales.

Not covered by automation: real thermal printer output, physical barcode scanner HID input, and the installer UI — these need hardware/manual verification.
