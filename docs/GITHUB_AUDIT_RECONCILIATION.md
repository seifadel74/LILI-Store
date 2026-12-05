# GitHub Audit Reconciliation — Lili POS

Date: reconciliation pass after `docs/PRODUCTION_READINESS_REPORT.md`.
Repository: https://github.com/seifadel74/LILI-Store
Branch: `main`

## Confirmed discrepancies found & fixed

| # | Item | Finding | Resolution |
|---|------|---------|------------|
| D1 | Password hashing docs | Report claimed **Argon2id**; implementation is **scrypt** (`scrypt$N$r$p$salt$hash`, Node `crypto.scryptSync`, N=16384 r=8 p=1, 16-byte salt, 64-byte key, `timingSafeEqual` verify). | Docs corrected to scrypt in `PRODUCTION_READINESS_REPORT.md`. README/ARCHITECTURE were already correct. **No code change** — scrypt is an approved "appropriate secure hashing implementation" per spec; migrating hashes would require a rehash-on-login migration for zero security gain. |
| D2 | `print.printers` auth | Handler had **no authentication check** (only `print.receipt` was fixed previously). | Added `requireUser()` before window lookup in `src/main/ipc.ts`. |
| D3 | `settings.save` testability | Authorization logic was inline in the IPC handler — untestable without Electron. | Extracted to exported `saveSettingsAuthorized()`; handler is now a thin wrapper. Behavior unchanged. |
| D4 | `users.update` IPC input | Patch object passed to `updateUser` unvalidated. | Now parsed with `userSchema.partial()` (verified `.partial()` does not inject defaults). Service still whitelists fields. |
| D5 | Minor auth gaps | `db.path`, `db.integrity`, `backup.pickFile` lacked session/permission checks. | `db.*` now `requireUser()`; `backup.pickFile` requires `backup.manage`. |
| D6 | Test count docs | README said "19 tests"; suite now has 59. | README updated. |

## Security fixes verified (this pass)

- Cashier `settings.save` attempts against **storeNameEn, currency, taxRate,
  backupPath, paymentMethods, allowNegativeStock, storePhone** — all rejected
  with `Permission denied`; language-only change succeeds; admin retains full
  access. Tested through the **real registered IPC handler** (electron mocked,
  handlers captured), not a re-implementation.
- `print.receipt` / `print.printers` reject unauthenticated callers.
- `users.create`, `products.searchPos`, `sales.create`, `db.path`,
  `backup.validate`, `reports.financial` all deny cashier/anonymous callers
  at the IPC boundary.
- Service-layer audit: every exported service function in
  `sales/purchases/returns/suppliers/expenses/inventory/products/reports/backup`
  calls `requirePermission`/`requireUser` — authorization is enforced
  server-side, not by UI alone.

## Files changed (this commit)

- `src/main/ipc.ts` — auth on `print.printers`/`db.*`/`backup.pickFile`;
  `users.update` input validation; `settings.save` → `saveSettingsAuthorized()`.
- `tests/ipc.test.ts` — **new**, 20 IPC-level regression tests.
- `README.md` — test count corrected (59).
- `docs/PRODUCTION_READINESS_REPORT.md` — Argon2id → scrypt corrections.
- `docs/GITHUB_AUDIT_RECONCILIATION.md` — this file.

## Tests executed — exact results

```
npx vitest run        → 4 files, 59 tests, 59 passed, 0 failed
npm run typecheck     → tsc --noEmit, clean
npm run build         → electron-forge package, succeeded
                        (out/LiliPOS-win32-x64 produced; postinstall
                        extract-zip patch applied automatically)
```

Breakdown: `core.test.ts` 19 ✓ · `audit.test.ts` 15 ✓ · `ipc.test.ts` 20 ✓ ·
`perf.test.ts` 5 ✓ (3,000 products / 800 sales; worst query 5.2 ms).

## Remaining risks

- Medium: financial-report revenue includes tax when `taxRate > 0` (documented
  in readiness report R1; default tax = 0).
- Medium: manual stock-receive movements use type `'purchase'` with
  `ref_type='manual_receive'` (schema CHECK constraint; documented R2).
- Low: installer wizard, physical receipt printer, and physical barcode
  scanner remain untested on real hardware/clean OS (checklists in
  `PRODUCTION_READINESS_REPORT.md` §6).
- Informational: DB file unencrypted at rest — rely on OS disk encryption
  for sensitive deployments.

## Commit / push

- Commit: see `git log -1` (message: `fix: reconcile production audit and strengthen IPC security`)
- Branch: `main` → pushed to `origin/main` (https://github.com/seifadel74/LILI-Store)

## Final verdict

**Production-ready pending hardware/installer verification.** No Critical or
High issues remain. All audit findings are fixed and covered by 59 automated
tests; docs now match the implementation.
