import { ipcMain, dialog, BrowserWindow, app } from 'electron'
import path from 'path'
import fs from 'fs'
import { getDb, openDatabase, closeDatabase, integrityCheck, getDbPath } from './db'
import { setSession, getSession, requireUser, requirePermission } from './session'
import * as auth from './authService'
import * as products from './products'
import * as inventory from './inventory'
import * as purchases from './purchases'
import * as sales from './sales'
import * as returns from './returns'
import * as suppliers from './suppliers'
import * as expenses from './expenses'
import * as reports from './reports'
import * as backup from './backup'
import { getAllSettings, saveSettings, setSetting } from './settings'
import { audit } from './audit'
import { saleSchema, productSchema, purchaseInvoiceSchema, salesReturnSchema, expenseSchema, supplierPaymentSchema, stockAdjustmentSchema, stockReceiveSchema, settingsSchema, userSchema, loginSchema, setupSchema, changePasswordSchema, reportFilterSchema, categorySchema, barcodeSchema } from '../shared/schemas'
import { toCents } from './money'
import type { SettingsInput } from '../shared/schemas'

function normFilter(f: unknown): { from?: string; to?: string } {
  const p = reportFilterSchema.parse(f ?? {})
  return { from: p.from ?? undefined, to: p.to ?? undefined }
}

function handle(channel: string, fn: (...args: never[]) => unknown): void {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return { ok: true, data: await (fn as (...a: unknown[]) => unknown)(...args) }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}

// Authorization logic for settings.save, extracted so it can be unit-tested
// directly (the IPC handler is a thin wrapper around this).
// Non-admin users may change ONLY the interface language; every other setting
// (store info, currency, tax, backup, payment methods, ...) requires
// settings.manage, which only admins hold.
export function saveSettingsAuthorized(input: unknown) {
  const data: SettingsInput = settingsSchema.parse(input)
  const u = requireUser()
  if (!auth.hasPermission(u.id, 'settings.manage' as never)) {
    const cur = getAllSettings()
    const keys = Object.keys(data) as (keyof SettingsInput)[]
    const changed = keys.filter((k) => k !== 'language' && JSON.stringify(data[k]) !== JSON.stringify(cur[k]))
    if (changed.length > 0) throw new Error(`Permission denied: settings.manage (changed: ${changed.join(', ')})`)
    setSetting('language', data.language)
    audit({ userId: u.id, action: 'settings.language_changed' })
    return getAllSettings()
  }
  saveSettings(data)
  audit({ userId: u.id, action: 'settings.updated' })
  return getAllSettings()
}

export function registerIpc(getMainWindow: () => BrowserWindow | null): void {
  // ---- Auth ----
  handle('auth.status', () => ({ hasUsers: auth.hasUsers(), user: getSession() }))
  handle('auth.setup', (input: unknown) => {
    const data = setupSchema.parse(input)
    const u = auth.setupFirstAdmin(data)
    const session = auth.login(data.username, data.password)
    setSession(session)
    return u
  })
  handle('auth.login', (input: unknown) => {
    const data = loginSchema.parse(input)
    const session = auth.login(data.username, data.password)
    setSession(session)
    return session
  })
  handle('auth.logout', () => { setSession(null); return true })
  handle('auth.changePassword', (input: unknown) => {
    const data = changePasswordSchema.parse(input)
    const u = requireUser()
    auth.changePassword(u.id, data.currentPassword, data.newPassword)
    return true
  })
  handle('auth.me', () => getSession())

  // ---- Dashboard / Reports ----
  handle('dashboard.get', () => reports.getDashboard())
  handle('reports.sales', (f: unknown) => sales.salesReport(normFilter(f)))
  handle('reports.financial', (f: unknown) => reports.financialReport(normFilter(f)))
  handle('reports.salesByProduct', (f: unknown) => reports.salesByProduct(normFilter(f)))
  handle('reports.salesByCategory', (f: unknown) => reports.salesByCategory(normFilter(f)))
  handle('reports.cash', (f: unknown) => reports.cashReport(normFilter(f)))
  handle('reports.purchases', (f: unknown) => purchases.purchaseReport(normFilter(f)))
  handle('reports.returnsTotal', (f: unknown) => returns.returnsTotal(normFilter(f)))
  handle('reports.expenses', (f: unknown) => expenses.expensesTotal(normFilter(f)))

  // ---- Products ----
  handle('products.list', (opts: unknown) => products.listProducts((opts as object) ?? {}))
  handle('products.get', (id: number) => products.getProduct(id))
  handle('products.searchPos', (q: string) => products.searchPos(String(q ?? '')))
  handle('products.byBarcode', (bc: string) => products.findByBarcode(String(bc ?? '')))
  handle('products.create', (input: unknown) => products.createProduct(productSchema.parse(input)))
  handle('products.update', (id: number, patch: unknown) => products.updateProduct(id, patch as never))
  handle('products.setActive', (id: number, active: boolean) => { products.setProductActive(id, !!active); return true })
  handle('products.delete', (id: number) => { products.deleteProduct(id); return true })
  handle('products.categories', () => products.listCategories())
  handle('products.saveCategory', (input: unknown) => products.saveCategory(categorySchema.parse(input) as never))
  handle('products.deleteCategory', (id: number) => { products.deleteCategory(id); return true })
  handle('products.units', () => products.listUnits())
  handle('products.exportCsv', () => products.exportProductsCsv())
  handle('products.importCsv', async () => {
    const win = getMainWindow()
    if (!win) throw new Error('No window')
    const res = await dialog.showOpenDialog(win, {
      title: 'Import products CSV',
      filters: [{ name: 'CSV', extensions: ['csv', 'txt'] }],
      properties: ['openFile']
    })
    if (res.canceled || !res.filePaths[0]) return { imported: 0, errors: [], canceled: true }
    const csv = fs.readFileSync(res.filePaths[0], 'utf8')
    // strip BOM
    const clean = csv.replace(/^﻿/, '')
    return products.importProductsCsv(clean)
  })
  handle('products.exportCsvFile', async () => {
    const win = getMainWindow()
    if (!win) throw new Error('No window')
    const res = await dialog.showSaveDialog(win, {
      title: 'Export products CSV',
      defaultPath: 'products.csv',
      filters: [{ name: 'CSV', extensions: ['csv'] }]
    })
    if (res.canceled || !res.filePath) return { canceled: true }
    fs.writeFileSync(res.filePath, '﻿' + products.exportProductsCsv(), 'utf8')
    return { canceled: false, path: res.filePath }
  })

  // ---- Inventory ----
  handle('inventory.movements', (opts: unknown) => inventory.listMovements((opts as object) ?? {}))
  handle('inventory.alerts', () => inventory.inventoryAlerts())
  handle('inventory.valuation', () => inventory.inventoryValuation())
  handle('inventory.adjust', (input: unknown) => inventory.adjustStock(stockAdjustmentSchema.parse(input)))
  handle('inventory.receive', (input: unknown) => inventory.receiveStock(stockReceiveSchema.parse(input)))

  // ---- Purchases ----
  handle('purchases.list', (opts: unknown) => purchases.listPurchaseInvoices((opts as object) ?? {}))
  handle('purchases.get', (id: number) => purchases.getPurchaseInvoice(id))
  handle('purchases.create', (input: unknown) => purchases.createPurchaseInvoice(purchaseInvoiceSchema.parse(input), true))
  handle('purchases.createDraft', (input: unknown) => purchases.createPurchaseInvoice(purchaseInvoiceSchema.parse(input), false))
  handle('purchases.confirm', (id: number) => purchases.confirmPurchaseInvoice(id))
  handle('purchases.delete', (id: number) => { purchases.deletePurchaseInvoice(id); return true })

  // ---- Sales / POS ----
  handle('sales.create', (input: unknown) => sales.createSale(saleSchema.parse(input)))
  handle('sales.list', (opts: unknown) => sales.listSalesInvoices((opts as object) ?? {}))
  handle('sales.get', (id: number) => sales.getSaleInvoice(id))
  handle('sales.byNumber', (n: string) => sales.getSaleByNumber(String(n)))
  handle('sales.recent', (limit?: number) => sales.recentSales(limit ?? 10))
  handle('sales.void', (id: number, reason: string) => { sales.voidSale(id, String(reason ?? '')); return true })

  // ---- Returns ----
  handle('returns.create', (input: unknown) => returns.createSalesReturn(salesReturnSchema.parse(input)))
  handle('returns.list', (opts: unknown) => returns.listSalesReturns((opts as object) ?? {}))
  handle('returns.get', (id: number) => returns.getSalesReturn(id))
  handle('returns.forInvoice', (id: number) => returns.returnsForInvoice(id))

  // ---- Suppliers ----
  handle('suppliers.list', (opts: unknown) => suppliers.listSuppliers((opts as object) ?? {}))
  handle('suppliers.get', (id: number) => suppliers.getSupplier(id))
  handle('suppliers.save', (input: unknown) => suppliers.saveSupplier(input as never))
  handle('suppliers.delete', (id: number) => { suppliers.deleteSupplier(id); return true })
  handle('suppliers.pay', (input: unknown) => suppliers.recordSupplierPayment(supplierPaymentSchema.parse(input)))
  handle('suppliers.payments', (id: number) => suppliers.listSupplierPayments(id))
  handle('suppliers.statement', (id: number) => suppliers.supplierStatement(id))

  // ---- Expenses ----
  handle('expenses.list', (opts: unknown) => expenses.listExpenses((opts as object) ?? {}))
  handle('expenses.create', (input: unknown) => expenses.createExpense(expenseSchema.parse(input)))
  handle('expenses.delete', (id: number) => { expenses.deleteExpense(id); return true })

  // ---- Users ----
  handle('users.list', () => auth.listUsers())
  handle('users.create', (input: unknown) => auth.createUser(userSchema.parse(input) as never))
  handle('users.update', (id: number, patch: unknown) => { auth.updateUser(id, userSchema.partial().parse(patch) as never); return true })
  handle('users.delete', (id: number) => { auth.deleteUser(id, requireUser().id); return true })

  // ---- Settings ----
  handle('settings.get', () => getAllSettings())
  handle('settings.save', (input: unknown) => saveSettingsAuthorized(input))

  // ---- Audit ----
  handle('audit.list', (opts: unknown) => {
    const { hasPermission } = auth
    const u = requireUser()
    if (!hasPermission(u.id, 'audit.view' as never)) throw new Error('Permission denied')
    const o = (opts ?? {}) as { page?: number; pageSize?: number }
    const d = getDb()
    const page = Math.max(1, o.page ?? 1)
    const pageSize = Math.min(200, Math.max(1, o.pageSize ?? 50))
    const total = (d.prepare('SELECT COUNT(*) AS c FROM audit_logs').get() as { c: number }).c
    const rows = d.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ? OFFSET ?').all(pageSize, (page - 1) * pageSize) as Record<string, unknown>[]
    return {
      rows: rows.map((r) => ({
        id: r.id, userId: r.user_id, username: r.username, action: r.action,
        entityType: r.entity_type, entityId: r.entity_id, details: r.details, createdAt: r.created_at
      })),
      total, page, pageSize
    }
  })

  // ---- Backup ----
  handle('backup.create', (kind?: string) => backup.createBackup((kind as 'manual' | 'auto' | 'pre-migration') ?? 'manual'))
  handle('backup.list', () => backup.listBackups())
  handle('backup.validate', (p: string) => backup.validateBackup(String(p)))
  handle('backup.restore', async (p: string) => {
    const res = await backup.restoreBackup(String(p))
    if (res.ok && res.restartRequired) {
      // give renderer a moment then restart
      setTimeout(() => {
        closeDatabase()
        app.relaunch()
        app.exit(0)
      }, 800)
    }
    return res
  })
  handle('backup.pickFile', async () => {
    requirePermission('backup.manage')
    const win = getMainWindow()
    if (!win) throw new Error('No window')
    const res = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'SQLite DB', extensions: ['db', 'sqlite', 'sqlite3'] }] })
    return res.canceled ? null : res.filePaths[0]
  })

  // ---- Printing ----
  handle('print.receipt', async (html: string) => {
    requireUser()
    const win = getMainWindow()
    if (!win) throw new Error('No window')
    const printWin = new BrowserWindow({ show: false, width: 400, height: 700, webPreferences: { sandbox: true, contextIsolation: true } })
    await printWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    await new Promise<void>((resolve, reject) => {
      printWin.webContents.print({ printBackground: true }, (success, failureReason) => {
        printWin.close()
        if (success) resolve()
        else reject(new Error(failureReason || 'Print failed'))
      })
    })
    return true
  })
  handle('print.printers', async () => {
    requireUser()
    const win = getMainWindow()
    if (!win) return []
    const printers = await win.webContents.getPrintersAsync()
    return printers.map((p) => ({ name: p.name, isDefault: p.isDefault }))
  })

  // ---- DB info ----
  handle('db.integrity', () => { requireUser(); return integrityCheck() })
  handle('db.path', () => { requireUser(); return getDbPath() })
  handle('app.version', () => app.getVersion())
}

export function initDatabase(): void {
  const dbPath = process.env.LILI_POS_DB_PATH || path.join(app.getPath('userData'), 'lilipos.db')
  openDatabase(dbPath)
  backup.maybeAutoBackup()
}

export { closeDatabase, toCents }
