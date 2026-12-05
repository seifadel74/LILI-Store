import { getDb } from './db'
import { audit } from './audit'
import { requirePermission, requireUser } from './session'
import { toCents, toMajor, roundQty, nowIso } from './money'
import { getSettingBool, getSettingInt, getAllSettings } from './settings'
import { applyStockChange } from './inventory'
import { hasPermission } from './authService'
import type { SalesInvoice, SaleItem, Paginated } from '../shared/types'
import type { SaleInput } from '../shared/schemas'
import { saleSchema } from '../shared/schemas'

interface SaleRow {
  id: number
  invoice_number: string
  status: 'completed' | 'voided' | 'returned'
  subtotal_cents: number
  discount_cents: number
  tax_cents: number
  total_cents: number
  payment_method: string
  amount_paid_cents: number
  change_due_cents: number
  cashier_id: number | null
  cashier_name: string | null
  voided_at: string | null
  void_reason: string | null
  created_at: string
}

interface SaleItemRow {
  id: number
  invoice_id: number
  product_id: number
  product_name_ar: string
  product_name_en: string | null
  qty: number
  unit_price_cents: number
  discount_cents: number
  line_total_cents: number
  cogs_cents: number
  returned_qty: number
}

function mapSaleItem(r: SaleItemRow): SaleItem {
  return {
    id: r.id,
    productId: r.product_id,
    productNameAr: r.product_name_ar,
    productNameEn: r.product_name_en ?? undefined,
    qty: r.qty,
    unitPrice: toMajor(r.unit_price_cents),
    discount: toMajor(r.discount_cents),
    lineTotal: toMajor(r.line_total_cents),
    returnedQty: r.returned_qty
  }
}

function mapInvoice(r: SaleRow, items: SaleItem[]): SalesInvoice {
  return {
    id: r.id,
    invoiceNumber: r.invoice_number,
    status: r.status,
    subtotal: toMajor(r.subtotal_cents),
    discount: toMajor(r.discount_cents),
    tax: toMajor(r.tax_cents),
    total: toMajor(r.total_cents),
    paymentMethod: r.payment_method,
    amountPaid: toMajor(r.amount_paid_cents),
    changeDue: toMajor(r.change_due_cents),
    cashierId: r.cashier_id,
    cashierName: r.cashier_name ?? undefined,
    items,
    createdAt: r.created_at
  }
}

const SALE_SELECT = `
  SELECT si.*, u.display_name AS cashier_name
  FROM sales_invoices si LEFT JOIN users u ON u.id = si.cashier_id`

function loadSaleItems(invoiceId: number): SaleItem[] {
  const rows = getDb()
    .prepare(
      `SELECT i.*, p.name_ar AS product_name_ar, p.name_en AS product_name_en
       FROM sales_invoice_items i JOIN products p ON p.id = i.product_id
       WHERE i.invoice_id = ? ORDER BY i.id`
    )
    .all(invoiceId) as SaleItemRow[]
  return rows.map(mapSaleItem)
}

export function getSaleInvoice(id: number): SalesInvoice | null {
  requirePermission('sales.view')
  const row = getDb().prepare(`${SALE_SELECT} WHERE si.id = ?`).get(id) as SaleRow | undefined
  return row ? mapInvoice(row, loadSaleItems(id)) : null
}

export function getSaleByNumber(number: string): SalesInvoice | null {
  requirePermission('sales.view')
  const row = getDb().prepare(`${SALE_SELECT} WHERE si.invoice_number = ?`).get(number) as SaleRow | undefined
  return row ? mapInvoice(row, loadSaleItems(row.id)) : null
}

export function listSalesInvoices(opts: { from?: string; to?: string; cashierId?: number; status?: string; page?: number; pageSize?: number } = {}): Paginated<SalesInvoice> {
  requirePermission('sales.view')
  const d = getDb()
  const where: string[] = []
  const params: unknown[] = []
  if (opts.from) { where.push('si.created_at >= ?'); params.push(opts.from) }
  if (opts.to) { where.push('si.created_at <= ?'); params.push(opts.to + 'T23:59:59.999Z') }
  if (opts.cashierId) { where.push('si.cashier_id = ?'); params.push(opts.cashierId) }
  if (opts.status) { where.push('si.status = ?'); params.push(opts.status) }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const page = Math.max(1, opts.page ?? 1)
  const pageSize = Math.min(200, Math.max(1, opts.pageSize ?? 25))
  const total = (d.prepare(`SELECT COUNT(*) AS c FROM sales_invoices si ${whereSql}`).get(...(params as never[])) as { c: number }).c
  const rows = d.prepare(`${SALE_SELECT} ${whereSql} ORDER BY si.id DESC LIMIT ? OFFSET ?`).all(...(params as never[]), pageSize, (page - 1) * pageSize) as SaleRow[]
  return { rows: rows.map((r) => mapInvoice(r, [])), total, page, pageSize }
}

export function recentSales(limit = 10): SalesInvoice[] {
  requirePermission('sales.view')
  const rows = getDb()
    .prepare(`${SALE_SELECT} WHERE si.status='completed' ORDER BY si.id DESC LIMIT ?`)
    .all(limit) as SaleRow[]
  return rows.map((r) => mapInvoice(r, []))
}

function nextSaleNumber(d: ReturnType<typeof getDb>): string {
  const row = d.prepare('SELECT value FROM settings WHERE key=?').get('next_sale_number') as { value: string } | undefined
  const n = parseInt(row?.value ?? '1', 10)
  d.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('next_sale_number', String(n + 1))
  return `INV-${String(n).padStart(6, '0')}`
}

export function createSale(input: SaleInput): SalesInvoice {
  const user = requireUser() // cashiers allowed
  const data = saleSchema.parse(input)
  if (!data.items.length) throw new Error('Cart is empty')

  const settings = getAllSettings()
  const taxRate = settings.taxRate / 100

  const d = getDb()
  const tx = d.transaction(() => {
    // load products & validate stock
    const lines: {
      productId: number; qty: number; unitPriceCents: number; discountCents: number;
      lineTotalCents: number; cogsCents: number; stockQty: number; nameAr: string
    }[] = []
    let subtotal = 0

    for (const item of data.items) {
      const p = d.prepare('SELECT id, name_ar, stock_qty, selling_price_cents, avg_cost_cents, is_decimal FROM products WHERE id=? AND active=1').get(item.productId) as
        | { id: number; name_ar: string; stock_qty: number; selling_price_cents: number; avg_cost_cents: number; is_decimal: number }
        | undefined
      if (!p) throw new Error(`Product not found: ${item.productId}`)
      const qty = roundQty(item.qty)
      if (qty <= 0) throw new Error('Quantity must be positive')
      // Custom unit prices are a privileged operation (price override).
      const overrideCents = item.unitPrice !== undefined ? toCents(item.unitPrice) : null
      if (overrideCents !== null && overrideCents !== p.selling_price_cents && !hasPermission(user.id, 'pos.price_override' as never)) {
        throw new Error('Permission denied: custom price requires pos.price_override')
      }
      const unitPriceCents = overrideCents ?? p.selling_price_cents
      const gross = Math.round(qty * unitPriceCents)
      const disc = Math.min(toCents(item.discount ?? 0), gross)
      const lineTotal = gross - disc
      // stock check
      if (!getSettingBool('allow_negative_stock') && p.stock_qty + 0.0001 < qty) {
        throw new Error(`Insufficient stock for ${p.name_ar}: available ${p.stock_qty}, requested ${qty}`)
      }
      // COGS at time of sale using weighted-average cost
      const cogs = Math.round(qty * p.avg_cost_cents)
      subtotal += lineTotal
      lines.push({ productId: p.id, qty, unitPriceCents, discountCents: disc, lineTotalCents: lineTotal, cogsCents: cogs, stockQty: p.stock_qty, nameAr: p.name_ar })
    }

    const invoiceDiscount = Math.min(toCents(data.discount), subtotal)
    const taxable = subtotal - invoiceDiscount
    const tax = Math.round(taxable * taxRate)
    const total = taxable + tax
    const allowedMethods = settings.paymentMethods?.length ? settings.paymentMethods : ['cash', 'card']
    if (!allowedMethods.includes(data.payment.method)) {
      throw new Error(`Payment method not enabled: ${data.payment.method}`)
    }
    const amountPaid = toCents(data.payment.amountPaid)
    if (amountPaid < total) throw new Error(`Amount paid (${toMajor(amountPaid)}) is less than total (${toMajor(total)})`)
    const change = amountPaid - total

    const invoiceNumber = nextSaleNumber(d)
    const info = d
      .prepare(
        `INSERT INTO sales_invoices (invoice_number, status, subtotal_cents, discount_cents, tax_cents, total_cents,
          payment_method, amount_paid_cents, change_due_cents, cashier_id, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        invoiceNumber, 'completed', subtotal, invoiceDiscount, tax, total,
        data.payment.method, amountPaid, change, user.id, nowIso()
      )
    const invoiceId = Number(info.lastInsertRowid)

    const insItem = d.prepare(
      `INSERT INTO sales_invoice_items (invoice_id, product_id, qty, unit_price_cents, discount_cents, line_total_cents, cogs_cents)
       VALUES (?,?,?,?,?,?,?)`
    )
    for (const l of lines) insItem.run(invoiceId, l.productId, l.qty, l.unitPriceCents, l.discountCents, l.lineTotalCents, l.cogsCents)

    // stock decrease + movements
    for (const l of lines) {
      applyStockChange(l.productId, -l.qty, 'sale', {
        reason: `Sale ${invoiceNumber}`,
        refType: 'sales_invoice',
        refId: invoiceId,
        userId: user.id
      })
    }

    // cash transaction for cash payments
    if (data.payment.method === 'cash') {
      d.prepare(
        `INSERT INTO cash_transactions (type, amount_cents, description, ref_type, ref_id, created_by, created_at)
         VALUES ('sale', ?, ?, 'sales_invoice', ?, ?, ?)`
      ).run(total, `Sale ${invoiceNumber}`, invoiceId, user.id, nowIso())
    }

    audit({
      userId: user.id, username: user.username, action: 'sale.completed',
      entityType: 'sales_invoice', entityId: invoiceId,
      details: { invoiceNumber, total: toMajor(total), items: lines.length, payment: data.payment.method }
    })
    return invoiceId
  })

  const id = tx()
  return getSaleInvoice(id)!
}

export function voidSale(id: number, reason: string): void {
  const user = requirePermission('sales.void')
  const d = getDb()
  const inv = d.prepare('SELECT * FROM sales_invoices WHERE id=?').get(id) as
    | { status: string; invoice_number: string; payment_method: string; total_cents: number }
    | undefined
  if (!inv) throw new Error('Invoice not found')
  if (inv.status !== 'completed') throw new Error('Only completed invoices can be voided')

  d.transaction(() => {
    // restore stock for items not already returned
    const items = d
      .prepare('SELECT product_id, qty, returned_qty FROM sales_invoice_items WHERE invoice_id=?')
      .all(id) as { product_id: number; qty: number; returned_qty: number }[]
    for (const it of items) {
      const restockQty = roundQty(it.qty - it.returned_qty)
      if (restockQty > 0) {
        applyStockChange(it.product_id, restockQty, 'sale_return', {
          reason: `Void ${inv.invoice_number}: ${reason}`,
          refType: 'sales_invoice_void',
          refId: id,
          userId: user.id
        })
      }
    }
    if (inv.payment_method === 'cash') {
      d.prepare(
        `INSERT INTO cash_transactions (type, amount_cents, description, ref_type, ref_id, created_by, created_at)
         VALUES ('sale', ?, ?, 'sales_invoice_void', ?, ?, ?)`
      ).run(-inv.total_cents, `Void ${inv.invoice_number}`, id, user.id, nowIso())
    }
    d.prepare("UPDATE sales_invoices SET status='voided', voided_at=?, voided_by=?, void_reason=? WHERE id=?").run(nowIso(), user.id, reason, id)
    audit({ userId: user.id, username: user.username, action: 'sale.voided', entityType: 'sales_invoice', entityId: id, details: { reason } })
  })()
}

export function salesReport(opts: { from?: string; to?: string } = {}): {
  revenue: number
  cogs: number
  grossProfit: number
  invoiceCount: number
  avgInvoice: number
  byPaymentMethod: { method: string; total: number; count: number }[]
  byCashier: { name: string; total: number; count: number }[]
  byDay: { date: string; total: number; profit: number }[]
} {
  requirePermission('reports.view')
  const d = getDb()
  const dateConds = (alias: string) => {
    const conds: string[] = [`${alias}.status='completed'`]
    const p: unknown[] = []
    if (opts.from) { conds.push(`${alias}.created_at >= ?`); p.push(opts.from) }
    if (opts.to) { conds.push(`${alias}.created_at <= ?`); p.push(opts.to + 'T23:59:59.999Z') }
    return { sql: conds.join(' AND '), params: p }
  }

  const rev = dateConds('si')
  const totals = d
    .prepare(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(si.total_cents),0) AS revenue FROM sales_invoices si WHERE ${rev.sql}`
    )
    .get(...(rev.params as never[])) as { cnt: number; revenue: number }

  // COGS = sold cost minus cost of returned (restocked or not, goods left the shelf economics-wise we reverse proportionally)
  const cogsRow = d
    .prepare(
      `SELECT COALESCE(SUM(i.cogs_cents),0) AS cogs FROM sales_invoice_items i
       JOIN sales_invoices si ON si.id = i.invoice_id WHERE ${rev.sql}`
    )
    .get(...(rev.params as never[])) as { cogs: number }

  const retConds = dateConds('sr')
  const returnedCogs = d
    .prepare(
      `SELECT COALESCE(SUM(ROUND(ri.qty / NULLIF(sii.qty,0) * sii.cogs_cents)),0) AS cogs
       FROM sales_return_items ri
       JOIN sales_invoice_items sii ON sii.id = ri.sales_invoice_item_id
       JOIN sales_returns sr ON sr.id = ri.return_id
       JOIN sales_invoices si ON si.id = sr.sales_invoice_id
       WHERE ${retConds.sql.replace(/sr\./g, 'si.')}`
    )
    .get(...(retConds.params as never[])) as { cogs: number }

  const revenue = toMajor(totals.revenue)
  const cogs = toMajor(Math.max(0, cogsRow.cogs - returnedCogs.cogs))

  const byPayment = d
    .prepare(`SELECT si.payment_method AS method, SUM(si.total_cents) AS total, COUNT(*) AS count FROM sales_invoices si WHERE ${rev.sql} GROUP BY si.payment_method`)
    .all(...(rev.params as never[])) as { method: string; total: number; count: number }[]

  const byCashier = d
    .prepare(`SELECT COALESCE(u.display_name,'Unknown') AS name, SUM(si.total_cents) AS total, COUNT(*) AS count FROM sales_invoices si LEFT JOIN users u ON u.id=si.cashier_id WHERE ${rev.sql} GROUP BY si.cashier_id ORDER BY total DESC`)
    .all(...(rev.params as never[])) as { name: string; total: number; count: number }[]

  const byDay = d
    .prepare(
      `SELECT substr(si.created_at,1,10) AS date, SUM(si.total_cents) AS total,
        SUM(si.total_cents) - COALESCE((SELECT SUM(i.cogs_cents) FROM sales_invoice_items i WHERE i.invoice_id=si.id),0) AS profit
       FROM sales_invoices si WHERE ${rev.sql} GROUP BY date ORDER BY date`
    )
    .all(...(rev.params as never[])) as { date: string; total: number; profit: number }[]

  return {
    revenue,
    cogs,
    grossProfit: revenue - cogs,
    invoiceCount: totals.cnt,
    avgInvoice: totals.cnt ? revenue / totals.cnt : 0,
    byPaymentMethod: byPayment.map((r) => ({ method: r.method, total: toMajor(r.total), count: r.count })),
    byCashier: byCashier.map((r) => ({ name: r.name, total: toMajor(r.total), count: r.count })),
    byDay: byDay.map((r) => ({ date: r.date, total: toMajor(r.total), profit: toMajor(r.profit) }))
  }
}

export { getSettingInt, getAllSettings }
