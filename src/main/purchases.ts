import { getDb } from './db'
import { audit } from './audit'
import { requirePermission, requireUser } from './session'
import { toCents, toMajor, roundQty, nowIso } from './money'
import { getSettingInt, setSetting } from './settings'
import { applyStockChange } from './inventory'
import type { PurchaseInvoice, PurchaseItem, Paginated } from '../shared/types'
import type { PurchaseInvoiceInput } from '../shared/schemas'
import { purchaseInvoiceSchema } from '../shared/schemas'

interface PurchaseRow {
  id: number
  invoice_number: string
  supplier_id: number | null
  supplier_name: string | null
  status: 'draft' | 'confirmed'
  subtotal_cents: number
  discount_cents: number
  tax_cents: number
  total_cents: number
  paid_cents: number
  notes: string | null
  created_by: number | null
  created_at: string
  confirmed_at: string | null
}

interface ItemRow {
  id: number
  invoice_id: number
  product_id: number
  product_name_ar: string
  product_name_en: string | null
  qty: number
  unit_cost_cents: number
  discount_cents: number
  line_total_cents: number
}

function mapItem(r: ItemRow): PurchaseItem {
  return {
    id: r.id,
    productId: r.product_id,
    productNameAr: r.product_name_ar,
    productNameEn: r.product_name_en ?? undefined,
    qty: r.qty,
    unitCost: toMajor(r.unit_cost_cents),
    discount: toMajor(r.discount_cents),
    lineTotal: toMajor(r.line_total_cents)
  }
}

function mapInvoice(r: PurchaseRow, items: PurchaseItem[]): PurchaseInvoice {
  return {
    id: r.id,
    invoiceNumber: r.invoice_number,
    supplierId: r.supplier_id,
    supplierName: r.supplier_name,
    status: r.status,
    subtotal: toMajor(r.subtotal_cents),
    discount: toMajor(r.discount_cents),
    tax: toMajor(r.tax_cents),
    total: toMajor(r.total_cents),
    paidAmount: toMajor(r.paid_cents),
    notes: r.notes,
    items,
    createdBy: r.created_by,
    createdAt: r.created_at,
    confirmedAt: r.confirmed_at
  }
}

const INV_SELECT = `
  SELECT pi.*, s.name AS supplier_name
  FROM purchase_invoices pi LEFT JOIN suppliers s ON s.id = pi.supplier_id`

function loadItems(invoiceId: number): PurchaseItem[] {
  const rows = getDb()
    .prepare(
      `SELECT i.*, p.name_ar AS product_name_ar, p.name_en AS product_name_en
       FROM purchase_invoice_items i JOIN products p ON p.id = i.product_id
       WHERE i.invoice_id = ? ORDER BY i.id`
    )
    .all(invoiceId) as ItemRow[]
  return rows.map(mapItem)
}

export function getPurchaseInvoice(id: number): PurchaseInvoice | null {
  requirePermission('purchases.view')
  const row = getDb().prepare(`${INV_SELECT} WHERE pi.id = ?`).get(id) as PurchaseRow | undefined
  return row ? mapInvoice(row, loadItems(id)) : null
}

export function listPurchaseInvoices(opts: { supplierId?: number; from?: string; to?: string; status?: string; page?: number; pageSize?: number } = {}): Paginated<PurchaseInvoice> {
  requirePermission('purchases.view')
  const d = getDb()
  const where: string[] = []
  const params: unknown[] = []
  if (opts.supplierId) { where.push('pi.supplier_id = ?'); params.push(opts.supplierId) }
  if (opts.status) { where.push('pi.status = ?'); params.push(opts.status) }
  if (opts.from) { where.push('pi.created_at >= ?'); params.push(opts.from) }
  if (opts.to) { where.push('pi.created_at <= ?'); params.push(opts.to + 'T23:59:59.999Z') }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const page = Math.max(1, opts.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, opts.pageSize ?? 25))
  const total = (d.prepare(`SELECT COUNT(*) AS c FROM purchase_invoices pi ${whereSql}`).get(...(params as never[])) as { c: number }).c
  const rows = d.prepare(`${INV_SELECT} ${whereSql} ORDER BY pi.id DESC LIMIT ? OFFSET ?`).all(...(params as never[]), pageSize, (page - 1) * pageSize) as PurchaseRow[]
  return { rows: rows.map((r) => mapInvoice(r, [])), total, page, pageSize }
}

function nextInvoiceNumber(d: ReturnType<typeof getDb>, prefix: string, key: string): string {
  const row = d.prepare('SELECT value FROM settings WHERE key=?').get(key) as { value: string } | undefined
  const n = parseInt(row?.value ?? '1', 10)
  d.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, String(n + 1))
  return `${prefix}-${String(n).padStart(6, '0')}`
}

export function createPurchaseInvoice(input: PurchaseInvoiceInput, asConfirmed = true): PurchaseInvoice {
  const user = requirePermission('purchases.manage')
  const data = purchaseInvoiceSchema.parse(input)
  const d = getDb()

  // validate products exist
  for (const item of data.items) {
    const p = d.prepare('SELECT id FROM products WHERE id=? AND active=1').get(item.productId)
    if (!p) throw new Error(`Product not found: ${item.productId}`)
  }

  const tx = d.transaction(() => {
    const invoiceNumber = nextInvoiceNumber(d, 'PO', 'next_purchase_number')
    let subtotal = 0
    const lines = data.items.map((item) => {
      const lineGross = Math.round(item.qty * item.unitCost * 100)
      const lineDisc = Math.min(toCents(item.discount ?? 0), lineGross)
      const lineTotal = lineGross - lineDisc
      subtotal += lineTotal
      return { ...item, lineGross, lineDisc, lineTotal }
    })
    const discount = Math.min(toCents(data.discount), subtotal)
    const total = subtotal - discount + toCents(data.tax)
    const paid = Math.min(toCents(data.paidAmount), total)

    const info = d
      .prepare(
        `INSERT INTO purchase_invoices (invoice_number, supplier_id, status, subtotal_cents, discount_cents, tax_cents,
          total_cents, paid_cents, notes, created_by, created_at, confirmed_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        invoiceNumber, data.supplierId ?? null, asConfirmed ? 'confirmed' : 'draft',
        subtotal, discount, toCents(data.tax), total, paid, data.notes ?? null,
        user.id, nowIso(), asConfirmed ? nowIso() : null
      )
    const invoiceId = Number(info.lastInsertRowid)

    const insItem = d.prepare(
      `INSERT INTO purchase_invoice_items (invoice_id, product_id, qty, unit_cost_cents, discount_cents, line_total_cents)
       VALUES (?,?,?,?,?,?)`
    )
    for (const l of lines) insItem.run(invoiceId, l.productId, roundQty(l.qty), toCents(l.unitCost), l.lineDisc, l.lineTotal)

    if (asConfirmed) {
      confirmStockAndCosts(d, invoiceId, lines, discount, total, data.supplierId ?? null, user.id)
    }

    audit({
      userId: user.id, username: user.username,
      action: asConfirmed ? 'purchase.confirmed' : 'purchase.draft_created',
      entityType: 'purchase_invoice', entityId: invoiceId,
      details: { invoiceNumber, total: toMajor(total), items: lines.length }
    })
    return invoiceId
  })

  return getPurchaseInvoice(tx())!
}

function confirmStockAndCosts(
  d: ReturnType<typeof getDb>,
  invoiceId: number,
  lines: { productId: number; qty: number; unitCost: number; lineDisc: number; lineTotal: number }[],
  invoiceDiscount: number,
  invoiceTotal: number,
  supplierId: number | null,
  userId: number
): void {
  // distribute invoice-level discount proportionally to line totals
  const grossSum = lines.reduce((s, l) => s + l.lineTotal, 0) || 1
  const items = d.prepare('SELECT id, product_id, qty, unit_cost_cents, discount_cents, line_total_cents FROM purchase_invoice_items WHERE invoice_id=?').all(invoiceId) as {
    id: number; product_id: number; qty: number; unit_cost_cents: number; discount_cents: number; line_total_cents: number
  }[]
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const share = i === items.length - 1 ? invoiceDiscount - lines.slice(0, -1).reduce((s, l, j) => s + Math.round((l.lineTotal / grossSum) * invoiceDiscount), 0) : Math.round((it.line_total_cents / grossSum) * invoiceDiscount)
    const effectiveCostTotal = it.line_total_cents - share
    const effectiveUnitCost = it.qty > 0 ? effectiveCostTotal / it.qty / 100 : 0 // major units per unit

    const prod = d.prepare('SELECT stock_qty, avg_cost_cents FROM products WHERE id=?').get(it.product_id) as { stock_qty: number; avg_cost_cents: number }
    const prevQty = prod.stock_qty
    const addQty = roundQty(it.qty)
    const newQty = roundQty(prevQty + addQty)
    const costCentsPerUnit = Math.round(effectiveUnitCost * 100)
    const newAvg = newQty > 0 ? Math.round((prevQty * prod.avg_cost_cents + addQty * costCentsPerUnit) / newQty) : costCentsPerUnit

    d.prepare('UPDATE products SET stock_qty=?, avg_cost_cents=?, updated_at=strftime(\'%Y-%m-%dT%H:%M:%fZ\',\'now\') WHERE id=?').run(newQty, newAvg, it.product_id)
    d.prepare(
      `INSERT INTO stock_movements (product_id, type, prev_qty, qty_change, new_qty, reason, ref_type, ref_id, user_id, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`
    ).run(it.product_id, 'purchase', prevQty, addQty, newQty, `Purchase ${invoiceId}`, 'purchase_invoice', invoiceId, userId, nowIso())
  }

  // supplier balance: increase amount owed by unpaid portion (total - paid)
  if (supplierId) {
    const paidRow = d.prepare('SELECT paid_cents FROM purchase_invoices WHERE id=?').get(invoiceId) as { paid_cents: number }
    const owed = invoiceTotal - paidRow.paid_cents
    d.prepare('UPDATE suppliers SET balance_cents = balance_cents + ? WHERE id=?').run(owed, supplierId)
  }
}

export function confirmPurchaseInvoice(id: number): PurchaseInvoice {
  const user = requirePermission('purchases.manage')
  const d = getDb()
  const inv = d.prepare('SELECT * FROM purchase_invoices WHERE id=?').get(id) as { status: string } | undefined
  if (!inv) throw new Error('Invoice not found')
  if (inv.status === 'confirmed') throw new Error('Invoice already confirmed')
  const tx = d.transaction(() => {
    const row = d.prepare('SELECT * FROM purchase_invoices WHERE id=?').get(id) as PurchaseRow & { discount_cents: number; tax_cents: number; total_cents: number; supplier_id: number | null }
    const items = d.prepare('SELECT * FROM purchase_invoice_items WHERE invoice_id=?').all(id) as {
      id: number; product_id: number; qty: number; unit_cost_cents: number; discount_cents: number; line_total_cents: number
    }[]
    const lines = items.map((it) => ({
      productId: it.product_id,
      qty: it.qty,
      unitCost: toMajor(it.unit_cost_cents),
      lineDisc: it.discount_cents,
      lineTotal: it.line_total_cents
    }))
    confirmStockAndCosts(d, id, lines, row.discount_cents, row.total_cents, row.supplier_id, user.id)
    d.prepare("UPDATE purchase_invoices SET status='confirmed', confirmed_at=? WHERE id=?").run(nowIso(), id)
    audit({ userId: user.id, username: user.username, action: 'purchase.confirmed', entityType: 'purchase_invoice', entityId: id })
  })
  tx()
  return getPurchaseInvoice(id)!
}

export function deletePurchaseInvoice(id: number): void {
  const user = requirePermission('purchases.manage')
  const d = getDb()
  const inv = d.prepare('SELECT status FROM purchase_invoices WHERE id=?').get(id) as { status: string } | undefined
  if (!inv) throw new Error('Invoice not found')
  if (inv.status === 'confirmed') throw new Error('Cannot delete a confirmed invoice. Create a purchase return instead.')
  d.prepare('DELETE FROM purchase_invoices WHERE id=?').run(id)
  audit({ userId: user.id, username: user.username, action: 'purchase.draft_deleted', entityType: 'purchase_invoice', entityId: id })
}

export function purchaseReport(opts: { from?: string; to?: string } = {}): { totalPurchases: number; totalPaid: number; bySupplier: { name: string; total: number }[] } {
  requirePermission('reports.view')
  const d = getDb()
  const where = ["pi.status='confirmed'"]
  const params: unknown[] = []
  if (opts.from) { where.push('pi.created_at >= ?'); params.push(opts.from) }
  if (opts.to) { where.push('pi.created_at <= ?'); params.push(opts.to + 'T23:59:59.999Z') }
  const w = `WHERE ${where.join(' AND ')}`
  const totals = d.prepare(`SELECT COALESCE(SUM(pi.total_cents),0) AS t, COALESCE(SUM(pi.paid_cents),0) AS p FROM purchase_invoices pi ${w}`).get(...(params as never[])) as { t: number; p: number }
  const bySupplier = d
    .prepare(`SELECT COALESCE(s.name,'No supplier') AS name, SUM(pi.total_cents) AS total FROM purchase_invoices pi LEFT JOIN suppliers s ON s.id=pi.supplier_id ${w} GROUP BY s.name ORDER BY total DESC`)
    .all(...(params as never[])) as { name: string; total: number }[]
  return { totalPurchases: toMajor(totals.t), totalPaid: toMajor(totals.p), bySupplier: bySupplier.map((r) => ({ name: r.name, total: toMajor(r.total) })) }
}

export { setSetting, getSettingInt }
