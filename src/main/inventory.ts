import { getDb } from './db'
import { audit } from './audit'
import { requirePermission, requireUser } from './session'
import { getSettingBool, getSettingInt } from './settings'
import { roundQty, nowIso, toMajor } from './money'
import type { StockMovement, StockMovementType, Product } from '../shared/types'

interface MovementRow {
  id: number
  product_id: number
  product_name_ar: string
  product_name_en: string | null
  type: StockMovementType
  prev_qty: number
  qty_change: number
  new_qty: number
  reason: string | null
  ref_type: string | null
  ref_id: number | null
  user_id: number | null
  username: string | null
  created_at: string
}

function mapMovement(r: MovementRow): StockMovement {
  return {
    id: r.id,
    productId: r.product_id,
    productNameAr: r.product_name_ar,
    productNameEn: r.product_name_en ?? undefined,
    type: r.type,
    prevQty: r.prev_qty,
    qtyChange: r.qty_change,
    newQty: r.new_qty,
    reason: r.reason,
    refType: r.ref_type,
    refId: r.ref_id,
    userId: r.user_id,
    userName: r.username,
    createdAt: r.created_at
  }
}

/**
 * Apply a stock change inside the caller's transaction.
 * Enforces non-negative stock unless allow_negative_stock is set.
 */
export function applyStockChange(
  productId: number,
  qtyChange: number,
  type: StockMovementType,
  opts: { reason?: string | null; refType?: string | null; refId?: number | null; userId?: number | null } = {}
): { prevQty: number; newQty: number } {
  const d = getDb()
  const product = d.prepare('SELECT stock_qty FROM products WHERE id=?').get(productId) as { stock_qty: number } | undefined
  if (!product) throw new Error('Product not found')
  const prevQty = product.stock_qty
  const newQty = roundQty(prevQty + qtyChange)
  if (newQty < -0.0001 && !getSettingBool('allow_negative_stock')) {
    throw new Error(`Insufficient stock for product #${productId}: available ${prevQty}, requested change ${qtyChange}`)
  }
  const finalQty = newQty < 0 && !getSettingBool('allow_negative_stock') ? 0 : newQty
  d.prepare('UPDATE products SET stock_qty=? WHERE id=?').run(finalQty, productId)
  d.prepare(
    `INSERT INTO stock_movements (product_id, type, prev_qty, qty_change, new_qty, reason, ref_type, ref_id, user_id, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(productId, type, prevQty, qtyChange, finalQty, opts.reason ?? null, opts.refType ?? null, opts.refId ?? null, opts.userId ?? null, nowIso())
  return { prevQty, newQty: finalQty }
}

export function adjustStock(input: { productId: number; newQty: number; reason: string; type: 'adjustment' | 'damage' | 'expiry' }): StockMovement {
  const user = requirePermission('inventory.adjust')
  const d = getDb()
  const product = d.prepare('SELECT stock_qty FROM products WHERE id=?').get(input.productId) as { stock_qty: number } | undefined
  if (!product) throw new Error('Product not found')
  const delta = roundQty(input.newQty - product.stock_qty)
  if (delta === 0) throw new Error('No change in quantity')
  d.transaction(() => {
    applyStockChange(input.productId, delta, input.type, { reason: input.reason, userId: user.id })
    audit({ userId: user.id, username: user.username, action: `stock.${input.type}`, entityType: 'product', entityId: input.productId, details: { from: product.stock_qty, to: input.newQty, reason: input.reason } })
  })()
  const row = d
    .prepare(
      `SELECT m.*, p.name_ar AS product_name_ar, p.name_en AS product_name_en, u.username
       FROM stock_movements m JOIN products p ON p.id=m.product_id LEFT JOIN users u ON u.id=m.user_id
       WHERE m.product_id=? ORDER BY m.id DESC LIMIT 1`
    )
    .get(input.productId) as MovementRow
  return mapMovement(row)
}

export function receiveStock(input: { productId: number; qty: number; unitCost?: number; reason?: string | null }): StockMovement {
  const user = requirePermission('inventory.adjust')
  const d = getDb()
  const qty = roundQty(input.qty)
  d.transaction(() => {
    const product = d.prepare('SELECT stock_qty, avg_cost_cents, purchase_price_cents FROM products WHERE id=?').get(input.productId) as
      | { stock_qty: number; avg_cost_cents: number; purchase_price_cents: number }
      | undefined
    if (!product) throw new Error('Product not found')
    const costCents = input.unitCost !== undefined ? Math.round(input.unitCost * 100) : product.purchase_price_cents
    applyStockChange(input.productId, qty, 'purchase', {
      reason: input.reason ?? 'Manual stock receive',
      refType: 'manual_receive',
      userId: user.id
    })
    // weighted average cost update
    const newQty = roundQty(product.stock_qty + qty)
    if (newQty > 0) {
      const newAvg = Math.round((product.stock_qty * product.avg_cost_cents + qty * costCents) / newQty)
      d.prepare('UPDATE products SET avg_cost_cents=? WHERE id=?').run(newAvg, input.productId)
    }
    audit({ userId: user.id, username: user.username, action: 'stock.receive', entityType: 'product', entityId: input.productId, details: { qty, cost: input.unitCost } })
  })()
  const row = d
    .prepare(
      `SELECT m.*, p.name_ar AS product_name_ar, p.name_en AS product_name_en, u.username
       FROM stock_movements m JOIN products p ON p.id=m.product_id LEFT JOIN users u ON u.id=m.user_id
       WHERE m.product_id=? ORDER BY m.id DESC LIMIT 1`
    )
    .get(input.productId) as MovementRow
  return mapMovement(row)
}

export function listMovements(opts: { productId?: number; type?: string; from?: string; to?: string; page?: number; pageSize?: number } = {}): { rows: StockMovement[]; total: number } {
  requirePermission('inventory.view')
  const d = getDb()
  const where: string[] = []
  const params: unknown[] = []
  if (opts.productId) { where.push('m.product_id = ?'); params.push(opts.productId) }
  if (opts.type) { where.push('m.type = ?'); params.push(opts.type) }
  if (opts.from) { where.push('m.created_at >= ?'); params.push(opts.from) }
  if (opts.to) { where.push('m.created_at <= ?'); params.push(opts.to + 'T23:59:59.999Z') }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const page = Math.max(1, opts.page ?? 1)
  const pageSize = Math.min(200, Math.max(1, opts.pageSize ?? 50))
  const total = (d.prepare(`SELECT COUNT(*) AS c FROM stock_movements m ${whereSql}`).get(...(params as never[])) as { c: number }).c
  const rows = d
    .prepare(
      `SELECT m.*, p.name_ar AS product_name_ar, p.name_en AS product_name_en, u.username
       FROM stock_movements m JOIN products p ON p.id=m.product_id LEFT JOIN users u ON u.id=m.user_id
       ${whereSql} ORDER BY m.id DESC LIMIT ? OFFSET ?`
    )
    .all(...(params as never[]), pageSize, (page - 1) * pageSize) as MovementRow[]
  return { rows: rows.map(mapMovement), total }
}

export function inventoryAlerts(): { lowStock: Product[]; outOfStock: Product[]; expiringSoon: Product[] } {
  requirePermission('inventory.view')
  const d = getDb()
  const low = d
    .prepare(
      `SELECT p.*, (SELECT json_group_array(barcode) FROM product_barcodes b WHERE b.product_id=p.id) AS barcodes,
        NULL AS category_name_ar, NULL AS category_name_en
       FROM products p WHERE p.active=1 AND p.min_stock > 0 AND p.stock_qty > 0 AND p.stock_qty <= p.min_stock
       ORDER BY p.stock_qty ASC LIMIT 200`
    )
    .all() as never
  const out = d
    .prepare(
      `SELECT p.*, (SELECT json_group_array(barcode) FROM product_barcodes b WHERE b.product_id=p.id) AS barcodes,
        NULL AS category_name_ar, NULL AS category_name_en
       FROM products p WHERE p.active=1 AND p.stock_qty <= 0 ORDER BY p.name_ar LIMIT 200`
    )
    .all() as never
  // map minimal products
  const mapMin = (rows: { id: number; name_ar: string; name_en: string | null; stock_qty: number; min_stock: number; unit: string; selling_price_cents: number; barcodes: string | null }[]) =>
    rows.map((r) => ({
      id: r.id, nameAr: r.name_ar, nameEn: r.name_en, stockQty: r.stock_qty, minStock: r.min_stock,
      unit: r.unit, sellingPrice: toMajor(r.selling_price_cents), purchasePrice: 0, sku: null,
      categoryId: null, categoryNameAr: null, categoryNameEn: null, isDecimal: false,
      expiryDate: null, description: null, active: true, barcodes: r.barcodes ? JSON.parse(r.barcodes) : [],
      createdAt: '', updatedAt: ''
    })) as unknown as Product[]
  const soon = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  const expiring = d
    .prepare(`SELECT p.*, NULL AS category_name_ar, NULL AS category_name_en, NULL AS barcodes FROM products p WHERE p.active=1 AND p.expiry_date IS NOT NULL AND p.expiry_date <= ? AND p.stock_qty > 0`)
    .all(soon) as never
  return {
    lowStock: mapMin(low as never),
    outOfStock: mapMin(out as never),
    expiringSoon: mapMin(expiring as never)
  }
}

export function inventoryValuation(): { totalValue: number; totalQty: number; byCategory: { name: string; value: number; qty: number }[] } {
  requirePermission('reports.view')
  const d = getDb()
  const rows = d
    .prepare(
      `SELECT COALESCE(c.name_en, c.name_ar, 'Uncategorized') AS cat, SUM(p.stock_qty * p.avg_cost_cents) AS value_cents, SUM(p.stock_qty) AS qty
       FROM products p LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.active = 1 GROUP BY cat ORDER BY value_cents DESC`
    )
    .all() as { cat: string; value_cents: number; qty: number }[]
  return {
    totalValue: toMajor(rows.reduce((s, r) => s + r.value_cents, 0)),
    totalQty: rows.reduce((s, r) => s + r.qty, 0),
    byCategory: rows.map((r) => ({ name: r.cat, value: toMajor(r.value_cents), qty: r.qty }))
  }
}

export { getSettingInt, getDb }
