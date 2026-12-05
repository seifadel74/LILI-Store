import { getDb } from './db'
import { audit } from './audit'
import { requirePermission, requireUser } from './session'
import { toMajor, roundQty, nowIso } from './money'
import { applyStockChange } from './inventory'
import type { SalesReturn, SalesReturnItem } from '../shared/types'
import type { SalesReturnInput } from '../shared/schemas'
import { salesReturnSchema } from '../shared/schemas'

interface ReturnRow {
  id: number
  return_number: string
  sales_invoice_id: number
  invoice_number: string
  reason: string | null
  refund_amount_cents: number
  refund_method: string | null
  created_by: number | null
  created_at: string
}

interface ReturnItemRow {
  id: number
  return_id: number
  sales_invoice_item_id: number
  product_id: number
  product_name_ar: string
  product_name_en: string | null
  qty: number
  unit_price_cents: number
  refund_cents: number
  restock: number
}

function mapReturnItem(r: ReturnItemRow): SalesReturnItem {
  return {
    id: r.id,
    salesInvoiceItemId: r.sales_invoice_item_id,
    productId: r.product_id,
    productNameAr: r.product_name_ar,
    productNameEn: r.product_name_en ?? undefined,
    qty: r.qty,
    unitPrice: toMajor(r.unit_price_cents),
    refundAmount: toMajor(r.refund_cents),
    restock: !!r.restock
  }
}

function mapReturn(r: ReturnRow, items: SalesReturnItem[]): SalesReturn {
  return {
    id: r.id,
    returnNumber: r.return_number,
    salesInvoiceId: r.sales_invoice_id,
    salesInvoiceNumber: r.invoice_number,
    reason: r.reason,
    refundAmount: toMajor(r.refund_amount_cents),
    refundMethod: r.refund_method,
    status: 'completed',
    items,
    createdBy: r.created_by,
    createdAt: r.created_at
  }
}

const RET_SELECT = `
  SELECT r.*, si.invoice_number
  FROM sales_returns r JOIN sales_invoices si ON si.id = r.sales_invoice_id`

function loadReturnItems(returnId: number): SalesReturnItem[] {
  const rows = getDb()
    .prepare(
      `SELECT ri.*, p.name_ar AS product_name_ar, p.name_en AS product_name_en
       FROM sales_return_items ri JOIN products p ON p.id = ri.product_id
       WHERE ri.return_id = ? ORDER BY ri.id`
    )
    .all(returnId) as ReturnItemRow[]
  return rows.map(mapReturnItem)
}

export function getSalesReturn(id: number): SalesReturn | null {
  requirePermission('sales.view')
  const row = getDb().prepare(`${RET_SELECT} WHERE r.id = ?`).get(id) as ReturnRow | undefined
  return row ? mapReturn(row, loadReturnItems(id)) : null
}

export function listSalesReturns(opts: { page?: number; pageSize?: number } = {}): { rows: SalesReturn[]; total: number } {
  requirePermission('sales.view')
  const d = getDb()
  const page = Math.max(1, opts.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, opts.pageSize ?? 25))
  const total = (d.prepare('SELECT COUNT(*) AS c FROM sales_returns').get() as { c: number }).c
  const rows = d.prepare(`${RET_SELECT} ORDER BY r.id DESC LIMIT ? OFFSET ?`).all(pageSize, (page - 1) * pageSize) as ReturnRow[]
  return { rows: rows.map((r) => mapReturn(r, [])), total }
}

export function returnsForInvoice(salesInvoiceId: number): SalesReturn[] {
  requirePermission('sales.view')
  const rows = getDb().prepare(`${RET_SELECT} WHERE r.sales_invoice_id = ? ORDER BY r.id`).all(salesInvoiceId) as ReturnRow[]
  return rows.map((r) => mapReturn(r, loadReturnItems(r.id)))
}

function nextReturnNumber(d: ReturnType<typeof getDb>): string {
  const row = d.prepare('SELECT value FROM settings WHERE key=?').get('next_return_number') as { value: string } | undefined
  const n = parseInt(row?.value ?? '1', 10)
  d.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('next_return_number', String(n + 1))
  return `RET-${String(n).padStart(6, '0')}`
}

export function createSalesReturn(input: SalesReturnInput): SalesReturn {
  const user = requirePermission('sales.return')
  const data = salesReturnSchema.parse(input)
  const d = getDb()

  const tx = d.transaction(() => {
    const inv = d.prepare('SELECT id, invoice_number, status, payment_method, subtotal_cents, total_cents FROM sales_invoices WHERE id=?').get(data.salesInvoiceId) as
      | { id: number; invoice_number: string; status: string; payment_method: string; subtotal_cents: number; total_cents: number }
      | undefined
    if (!inv) throw new Error('Original invoice not found')
    if (inv.status === 'voided') throw new Error('Cannot return items from a voided invoice')
    // Ratio distributing invoice-level discount and tax proportionally across lines.
    const invoiceRatio = inv.subtotal_cents > 0 ? inv.total_cents / inv.subtotal_cents : 1

    const returnNumber = nextReturnNumber(d)
    const retInfo = d
      .prepare('INSERT INTO sales_returns (return_number, sales_invoice_id, reason, refund_amount_cents, refund_method, created_by, created_at) VALUES (?,?,?,?,?,?,?)')
      .run(returnNumber, data.salesInvoiceId, data.reason ?? null, 0, data.refundMethod ?? inv.payment_method, user.id, nowIso())
    const returnId = Number(retInfo.lastInsertRowid)

    let refundTotal = 0
    const insRetItem = d.prepare(
      `INSERT INTO sales_return_items (return_id, sales_invoice_item_id, product_id, qty, unit_price_cents, refund_cents, restock)
       VALUES (?,?,?,?,?,?,?)`
    )

    for (const ri of data.items) {
      const sii = d
        .prepare('SELECT id, invoice_id, product_id, qty, unit_price_cents, returned_qty FROM sales_invoice_items WHERE id=?')
        .get(ri.salesInvoiceItemId) as
        | { id: number; invoice_id: number; product_id: number; qty: number; unit_price_cents: number; returned_qty: number }
        | undefined
      if (!sii || sii.invoice_id !== data.salesInvoiceId) throw new Error('Return item does not belong to this invoice')
      const alreadyReturned = sii.returned_qty
      const returnable = roundQty(sii.qty - alreadyReturned)
      const qty = roundQty(ri.qty)
      if (qty <= 0) throw new Error('Return quantity must be positive')
      if (qty > returnable + 0.0001) {
        throw new Error(`Cannot return ${qty}: only ${returnable} remaining of item #${sii.id}`)
      }
      // refund = proportional share of the item's net line total (discount-aware)
      const itemRow = d.prepare('SELECT line_total_cents FROM sales_invoice_items WHERE id=?').get(sii.id) as { line_total_cents: number }
      const netRefund = Math.round((qty / sii.qty) * itemRow.line_total_cents * invoiceRatio)
      refundTotal += netRefund

      insRetItem.run(returnId, sii.id, sii.product_id, qty, sii.unit_price_cents, netRefund, ri.restock ? 1 : 0)
      d.prepare('UPDATE sales_invoice_items SET returned_qty = returned_qty + ? WHERE id=?').run(qty, sii.id)

      if (ri.restock) {
        applyStockChange(sii.product_id, qty, 'sale_return', {
          reason: `Sales return ${returnNumber} (invoice ${inv.invoice_number})`,
          refType: 'sales_return',
          refId: returnId,
          userId: user.id
        })
      }
    }

    d.prepare('UPDATE sales_returns SET refund_amount_cents=? WHERE id=?').run(refundTotal, returnId)

    // cash refund transaction
    if ((data.refundMethod ?? inv.payment_method) === 'cash') {
      d.prepare(
        `INSERT INTO cash_transactions (type, amount_cents, description, ref_type, ref_id, created_by, created_at)
         VALUES ('sale_return', ?, ?, 'sales_return', ?, ?, ?)`
      ).run(-refundTotal, `Return ${returnNumber}`, returnId, user.id, nowIso())
    }

    // mark invoice fully returned if all items fully returned
    const remaining = d
      .prepare('SELECT COUNT(*) AS c FROM sales_invoice_items WHERE invoice_id=? AND returned_qty < qty - 0.0001')
      .get(data.salesInvoiceId) as { c: number }
    if (remaining.c === 0) {
      d.prepare("UPDATE sales_invoices SET status='returned' WHERE id=?").run(data.salesInvoiceId)
    }

    audit({
      userId: user.id, username: user.username, action: 'sale.returned',
      entityType: 'sales_return', entityId: returnId,
      details: { returnNumber, invoice: inv.invoice_number, refund: toMajor(refundTotal), items: data.items.length }
    })
    return returnId
  })

  return getSalesReturn(tx())!
}

export function returnsTotal(opts: { from?: string; to?: string } = {}): number {
  requirePermission('reports.view')
  const d = getDb()
  const where: string[] = []
  const params: unknown[] = []
  if (opts.from) { where.push('r.created_at >= ?'); params.push(opts.from) }
  if (opts.to) { where.push('r.created_at <= ?'); params.push(opts.to + 'T23:59:59.999Z') }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const row = d.prepare(`SELECT COALESCE(SUM(refund_amount_cents),0) AS t FROM sales_returns r ${w}`).get(...(params as never[])) as { t: number }
  return toMajor(row.t)
}
