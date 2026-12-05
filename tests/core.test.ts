import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { openDatabase, closeDatabase, getDb, integrityCheck } from '../src/main/db'
import * as auth from '../src/main/authService'
import { setSession } from '../src/main/session'
import * as products from '../src/main/products'
import * as purchases from '../src/main/purchases'
import * as sales from '../src/main/sales'
import * as returns from '../src/main/returns'
import * as inventory from '../src/main/inventory'
import * as expenses from '../src/main/expenses'
import * as reports from '../src/main/reports'
import { hashPassword, verifyPassword } from '../src/main/auth'

let tmpDir: string
let dbFile: string

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lili-pos-test-'))
  dbFile = path.join(tmpDir, 'test.db')
  openDatabase(dbFile)
  const admin = auth.setupFirstAdmin({ username: 'admin', password: 'admin123', displayName: 'Admin' })
  const session = auth.login('admin', 'admin123')
  setSession(session)
  void admin
})

afterAll(() => {
  closeDatabase()
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

describe('database & auth', () => {
  it('creates schema with integrity ok', () => {
    expect(integrityCheck().ok).toBe(true)
    const tables = getDb().prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]
    const names = tables.map((t) => t.name)
    for (const t of ['users', 'products', 'sales_invoices', 'stock_movements', 'settings', 'audit_logs']) {
      expect(names).toContain(t)
    }
  })

  it('hashes and verifies passwords', () => {
    const h = hashPassword('secret123')
    expect(h).not.toContain('secret123')
    expect(verifyPassword('secret123', h)).toBe(true)
    expect(verifyPassword('wrong', h)).toBe(false)
  })

  it('rejects bad login', () => {
    expect(() => auth.login('admin', 'wrong')).toThrow()
    expect(() => auth.login('nobody', 'x')).toThrow()
  })
})

describe('core POS scenario (acceptance test)', () => {
  let productId: number
  let barcode: string

  it('creates a product', () => {
    barcode = '6281000000001'
    const p = products.createProduct({
      nameAr: 'حليب', nameEn: 'Milk', sku: 'MLK-1', categoryId: null, unit: 'piece',
      purchasePrice: 20, sellingPrice: 25, minStock: 10, isDecimal: false,
      expiryDate: null, description: null, barcodes: [barcode]
    })
    productId = p.id
    expect(p.stockQty).toBe(0)
  })

  it('rejects duplicate barcode', () => {
    expect(() => products.createProduct({
      nameAr: 'x', nameEn: null, sku: 'X1', categoryId: null, unit: 'piece',
      purchasePrice: 1, sellingPrice: 2, minStock: 0, isDecimal: false,
      expiryDate: null, description: null, barcodes: [barcode]
    })).toThrow(/Barcode/)
  })

  it('receives stock via purchase invoice (weighted avg cost)', () => {
    const inv = purchases.createPurchaseInvoice({
      supplierId: null, discount: 0, tax: 0, paidAmount: 2000,
      notes: null,
      items: [{ productId, qty: 100, unitCost: 20, discount: 0 }]
    })
    expect(inv.status).toBe('confirmed')
    const p = products.getProduct(productId)!
    expect(p.stockQty).toBe(100)
    expect(p.purchasePrice).toBe(20)
  })

  it('sells 2 units via barcode lookup', () => {
    const found = products.findByBarcode(barcode)
    expect(found).not.toBeNull()
    const inv = sales.createSale({
      discount: 0, tax: 0,
      items: [{ productId: found!.id, qty: 2, unitPrice: 25, discount: 0 }],
      payment: { method: 'cash', amountPaid: 50 }
    })
    expect(inv.total).toBe(50)
    expect(inv.changeDue).toBe(0)
    const p = products.getProduct(productId)!
    expect(p.stockQty).toBe(98)
  })

  it('records stock movements for sale', () => {
    const mov = inventory.listMovements({ productId })
    const saleMov = mov.rows.find((m) => m.type === 'sale')
    expect(saleMov).toBeDefined()
    expect(saleMov!.prevQty).toBe(100)
    expect(saleMov!.qtyChange).toBe(-2)
    expect(saleMov!.newQty).toBe(98)
  })

  it('blocks insufficient stock', () => {
    expect(() => sales.createSale({
      discount: 0, tax: 0,
      items: [{ productId, qty: 500, unitPrice: 25, discount: 0 }],
      payment: { method: 'cash', amountPaid: 12500 }
    })).toThrow(/Insufficient stock/)
  })

  it('calculates gross profit correctly', () => {
    const rep = sales.salesReport({})
    // 2 sold at 25, cost 20 -> profit 10
    expect(rep.revenue).toBe(50)
    expect(rep.cogs).toBe(40)
    expect(rep.grossProfit).toBe(10)
  })

  it('data persists after "restart" (reopen db)', () => {
    closeDatabase()
    openDatabase(dbFile)
    const p = products.getProduct(productId)!
    expect(p.stockQty).toBe(98)
    const all = sales.listSalesInvoices({})
    expect(all.total).toBe(1)
    // restore session (users still exist)
    setSession(auth.login('admin', 'admin123'))
  })
})

describe('returns', () => {
  let productId: number
  let invoiceId: number

  it('setup: product + stock + sale', () => {
    const p = products.createProduct({
      nameAr: 'ماء', nameEn: 'Water', sku: 'WTR', categoryId: null, unit: 'bottle',
      purchasePrice: 5, sellingPrice: 10, minStock: 0, isDecimal: false,
      expiryDate: null, description: null, barcodes: []
    })
    productId = p.id
    purchases.createPurchaseInvoice({
      supplierId: null, discount: 0, tax: 0, paidAmount: 0, notes: null,
      items: [{ productId, qty: 50, unitCost: 5, discount: 0 }]
    })
    const inv = sales.createSale({
      discount: 0, tax: 0,
      items: [{ productId, qty: 10, unitPrice: 10, discount: 0 }],
      payment: { method: 'cash', amountPaid: 100 }
    })
    invoiceId = inv.id
    expect(products.getProduct(productId)!.stockQty).toBe(40)
  })

  it('partial return restocks and refunds', () => {
    const detail = sales.getSaleInvoice(invoiceId)!
    const item = detail.items[0]
    const ret = returns.createSalesReturn({
      salesInvoiceId: invoiceId,
      reason: 'Defective',
      refundMethod: 'cash',
      items: [{ salesInvoiceItemId: item.id, qty: 3, restock: true }]
    })
    expect(ret.refundAmount).toBe(30)
    expect(products.getProduct(productId)!.stockQty).toBe(43)
    const inv = sales.getSaleInvoice(invoiceId)!
    expect(inv.items[0].returnedQty).toBe(3)
    expect(inv.status).toBe('completed')
  })

  it('cannot over-return', () => {
    const detail = sales.getSaleInvoice(invoiceId)!
    const item = detail.items[0]
    expect(() => returns.createSalesReturn({
      salesInvoiceId: invoiceId, reason: null, refundMethod: 'cash',
      items: [{ salesInvoiceItemId: item.id, qty: 8, restock: true }]
    })).toThrow(/Cannot return/)
  })

  it('full return marks invoice returned', () => {
    const detail = sales.getSaleInvoice(invoiceId)!
    const item = detail.items[0]
    returns.createSalesReturn({
      salesInvoiceId: invoiceId, reason: null, refundMethod: 'cash',
      items: [{ salesInvoiceItemId: item.id, qty: 7, restock: false }]
    })
    const inv = sales.getSaleInvoice(invoiceId)!
    expect(inv.status).toBe('returned')
    expect(products.getProduct(productId)!.stockQty).toBe(43) // not restocked
  })
})

describe('expenses & reports', () => {
  it('records expense', () => {
    const e = expenses.createExpense({
      category: 'rent', description: 'Shop rent', amount: 5000,
      paymentMethod: 'cash', expenseDate: '2026-12-01', notes: null
    })
    expect(e.amount).toBe(5000)
  })

  it('financial report computes net profit', () => {
    const fin = reports.financialReport({})
    expect(fin.revenue).toBeGreaterThan(0)
    expect(fin.expenses).toBe(5000)
    expect(fin.netProfit).toBe(fin.grossProfit - fin.expenses)
  })
})

describe('permissions', () => {
  it('cashier cannot manage products', () => {
    auth.createUser({ username: 'cash', password: 'cash123', displayName: 'Cashier', role: 'cashier', active: true, canReturn: false })
    const s = auth.login('cash', 'cash123')
    setSession(s)
    expect(() => products.createProduct({
      nameAr: 'x', nameEn: null, sku: null, categoryId: null, unit: 'piece',
      purchasePrice: 1, sellingPrice: 2, minStock: 0, isDecimal: false,
      expiryDate: null, description: null, barcodes: []
    })).toThrow(/Permission/)
    // but can use POS search
    expect(() => products.searchPos('milk')).not.toThrow()
    // restore admin
    setSession(auth.login('admin', 'admin123'))
  })
})

describe('audit log', () => {
  it('records important actions', () => {
    const rows = getDb().prepare('SELECT action FROM audit_logs').all() as { action: string }[]
    const actions = rows.map((r) => r.action)
    expect(actions).toContain('auth.login_success')
    expect(actions).toContain('product.created')
    expect(actions).toContain('sale.completed')
    expect(actions).toContain('sale.returned')
  })
})
