import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { openDatabase, closeDatabase, getDb } from '../src/main/db'
import * as auth from '../src/main/authService'
import { setSession } from '../src/main/session'
import * as products from '../src/main/products'
import * as sales from '../src/main/sales'
import * as reports from '../src/main/reports'

let tmpDir: string
const N_PRODUCTS = 3000
const N_SALES = 800

function time<T>(label: string, fn: () => T): { result: T; ms: number } {
  const t0 = performance.now()
  const result = fn()
  const ms = performance.now() - t0
  console.log(`  [perf] ${label}: ${ms.toFixed(1)}ms`)
  return { result, ms }
}

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lili-perf-'))
  openDatabase(path.join(tmpDir, 'perf.db'))
  auth.setupFirstAdmin({ username: 'admin', password: 'admin123', displayName: 'Admin' })
  setSession(auth.login('admin', 'admin123'))

  // Seed products in bulk via direct SQL for speed (service path tested elsewhere)
  const d = getDb()
  const ins = d.prepare(
    `INSERT INTO products (name_ar, name_en, sku, category_id, unit, purchase_price_cents, selling_price_cents, avg_cost_cents, stock_qty, min_stock, is_decimal, active, created_at, updated_at)
     VALUES (?, ?, ?, NULL, 'piece', 500, 750, 500, 100, 0, 0, 1, datetime('now'), datetime('now'))`
  )
  const insBar = d.prepare('INSERT INTO product_barcodes (product_id, barcode) VALUES (?, ?)')
  const ids: number[] = []
  const tx = d.transaction(() => {
    for (let i = 0; i < N_PRODUCTS; i++) {
      const r = ins.run(`منتج ${i}`, `Product ${i}`, `SKU-${i}`)
      ids.push(Number(r.lastInsertRowid))
      insBar.run(Number(r.lastInsertRowid), `628100000${String(i).padStart(6, '0')}`)
    }
  })
  tx()

  // Seed sales through the real service path (a subset for realism)
  for (let i = 0; i < N_SALES; i++) {
    sales.createSale({
      discount: 0, tax: 0,
      items: [{ productId: ids[i % N_PRODUCTS], qty: 1 + (i % 3), discount: 0 }],
      payment: { method: 'cash', amountPaid: 99999 }
    })
  }
}, 120000)

afterAll(() => {
  closeDatabase()
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

describe('performance with realistic data', () => {
  it('product search is fast', () => {
    const { ms } = time('searchPos "Product 1"', () => products.searchPos('Product 1'))
    expect(ms).toBeLessThan(500)
  })
  it('barcode lookup is fast', () => {
    const { ms } = time('findByBarcode', () => products.findByBarcode('628100000000042'))
    expect(ms).toBeLessThan(200)
  })
  it('product list page is fast', () => {
    const { ms } = time('listProducts page 1', () => products.listProducts({ page: 1, pageSize: 50 }))
    expect(ms).toBeLessThan(500)
  })
  it('financial report over full history is fast', () => {
    const { ms } = time('financialReport all-time', () => reports.financialReport({ from: '2000-01-01', to: '2100-01-01' }))
    expect(ms).toBeLessThan(2000)
  })
  it('dashboard stats are fast', () => {
    const { ms } = time('getDashboard', () => reports.getDashboard())
    expect(ms).toBeLessThan(1000)
  })
})
