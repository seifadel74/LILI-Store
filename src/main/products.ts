import { getDb } from './db'
import { audit } from './audit'
import { requirePermission, requireUser } from './session'
import { toCents, toMajor, roundQty } from './money'
import type { Product, PosProduct, Paginated, Category } from '../shared/types'
import type { ProductInput } from '../shared/schemas'
import { productSchema } from '../shared/schemas'

interface ProductRow {
  id: number
  name_ar: string
  name_en: string | null
  sku: string | null
  category_id: number | null
  category_name_ar?: string | null
  category_name_en?: string | null
  unit: string
  purchase_price_cents: number
  selling_price_cents: number
  avg_cost_cents: number
  stock_qty: number
  min_stock: number
  is_decimal: number
  expiry_date: string | null
  description: string | null
  active: number
  created_at: string
  updated_at: string
  barcodes?: string
}

function mapProduct(r: ProductRow): Product {
  let barcodes: string[] = []
  try {
    barcodes = r.barcodes ? JSON.parse(r.barcodes) : []
  } catch { /* ignore */ }
  return {
    id: r.id,
    nameAr: r.name_ar,
    nameEn: r.name_en,
    sku: r.sku,
    categoryId: r.category_id,
    categoryNameAr: r.category_name_ar ?? null,
    categoryNameEn: r.category_name_en ?? null,
    unit: r.unit,
    purchasePrice: toMajor(r.purchase_price_cents),
    sellingPrice: toMajor(r.selling_price_cents),
    stockQty: r.stock_qty,
    minStock: r.min_stock,
    isDecimal: !!r.is_decimal,
    expiryDate: r.expiry_date,
    description: r.description,
    active: !!r.active,
    barcodes,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  }
}

const PRODUCT_SELECT = `
  SELECT p.*, c.name_ar AS category_name_ar, c.name_en AS category_name_en,
    (SELECT json_group_array(barcode) FROM product_barcodes b WHERE b.product_id = p.id) AS barcodes
  FROM products p LEFT JOIN categories c ON c.id = p.category_id`

export function listProducts(opts: {
  search?: string
  categoryId?: number | null
  activeOnly?: boolean
  lowStock?: boolean
  outOfStock?: boolean
  page?: number
  pageSize?: number
} = {}): Paginated<Product> {
  requirePermission('products.view')
  const d = getDb()
  const where: string[] = []
  const params: unknown[] = []
  if (opts.activeOnly !== false) where.push('p.active = 1')
  if (opts.search) {
    where.push(`(p.name_ar LIKE ? OR p.name_en LIKE ? OR p.sku LIKE ? OR EXISTS (
      SELECT 1 FROM product_barcodes b WHERE b.product_id = p.id AND b.barcode LIKE ?))`)
    const s = `%${opts.search}%`
    params.push(s, s, s, s)
  }
  if (opts.categoryId) {
    where.push('p.category_id = ?')
    params.push(opts.categoryId)
  }
  if (opts.lowStock) where.push('p.stock_qty <= p.min_stock AND p.stock_qty > 0')
  if (opts.outOfStock) where.push('p.stock_qty <= 0')
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const page = Math.max(1, opts.page ?? 1)
  const pageSize = Math.min(500, Math.max(1, opts.pageSize ?? 50))
  const total = (d.prepare(`SELECT COUNT(*) AS c FROM products p ${whereSql}`).get(...(params as never[])) as { c: number }).c
  const rows = d
    .prepare(`${PRODUCT_SELECT} ${whereSql} ORDER BY p.name_ar LIMIT ? OFFSET ?`)
    .all(...(params as never[]), pageSize, (page - 1) * pageSize) as ProductRow[]
  return { rows: rows.map(mapProduct), total, page, pageSize }
}

export function getProduct(id: number): Product | null {
  requirePermission('products.view')
  const row = getDb().prepare(`${PRODUCT_SELECT} WHERE p.id = ?`).get(id) as ProductRow | undefined
  return row ? mapProduct(row) : null
}

export function findByBarcode(barcode: string): Product | null {
  requirePermission('products.view')
  const d = getDb()
  const row = d
    .prepare(`${PRODUCT_SELECT} WHERE EXISTS (SELECT 1 FROM product_barcodes b WHERE b.product_id = p.id AND b.barcode = ?) AND p.active = 1`)
    .get(barcode.trim()) as ProductRow | undefined
  return row ? mapProduct(row) : null
}

export function searchPos(query: string, limit = 30): PosProduct[] {
  requirePermission('products.view')
  const d = getDb()
  const s = `%${query}%`
  const rows = d
    .prepare(
      `SELECT p.id, p.name_ar, p.name_en, p.selling_price_cents, p.stock_qty, p.unit,
        (SELECT barcode FROM product_barcodes b WHERE b.product_id = p.id LIMIT 1) AS barcode
      FROM products p
      WHERE p.active = 1 AND (p.name_ar LIKE ? OR p.name_en LIKE ? OR p.sku LIKE ? OR EXISTS (
        SELECT 1 FROM product_barcodes b WHERE b.product_id = p.id AND b.barcode = ?))
      ORDER BY p.name_ar LIMIT ?`
    )
    .all(s, s, s, s, limit) as {
      id: number; name_ar: string; name_en: string | null; selling_price_cents: number
      stock_qty: number; unit: string; barcode: string | null
    }[]
  return rows.map((r) => ({
    id: r.id,
    nameAr: r.name_ar,
    nameEn: r.name_en ?? '',
    sellingPrice: toMajor(r.selling_price_cents),
    stockQty: r.stock_qty,
    unit: r.unit,
    barcode: r.barcode ?? undefined
  }))
}

function validateUnique(product: ProductInput, excludeId?: number): void {
  const d = getDb()
  if (product.sku) {
    const dup = d.prepare('SELECT id FROM products WHERE sku = ? AND id != ?').get(product.sku, excludeId ?? -1)
    if (dup) throw new Error('SKU already exists')
  }
  const barcodes = [...new Set(product.barcodes.map((b) => b.trim()).filter(Boolean))]
  for (const b of barcodes) {
    const dup = d
      .prepare('SELECT product_id FROM product_barcodes WHERE barcode = ? AND product_id != ?')
      .get(b, excludeId ?? -1)
    if (dup) throw new Error(`Barcode already used by another product: ${b}`)
  }
}

function saveBarcodes(productId: number, barcodes: string[]): void {
  const d = getDb()
  d.prepare('DELETE FROM product_barcodes WHERE product_id = ?').run(productId)
  const ins = d.prepare('INSERT INTO product_barcodes (product_id, barcode, is_primary) VALUES (?,?,?)')
  barcodes.forEach((b, i) => ins.run(productId, b.trim(), i === 0 ? 1 : 0))
}

export function createProduct(input: ProductInput): Product {
  const user = requirePermission('products.manage')
  const data = productSchema.parse(input)
  validateUnique(data)
  const d = getDb()
  const tx = d.transaction(() => {
    const info = d
      .prepare(
        `INSERT INTO products (name_ar, name_en, sku, category_id, unit, purchase_price_cents, selling_price_cents,
          avg_cost_cents, stock_qty, min_stock, is_decimal, expiry_date, description, active)
         VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?,1)`
      )
      .run(
        data.nameAr, data.nameEn ?? null, data.sku ?? null, data.categoryId ?? null, data.unit,
        toCents(data.purchasePrice), toCents(data.sellingPrice), toCents(data.purchasePrice),
        data.minStock ?? 0, data.isDecimal ? 1 : 0, data.expiryDate ?? null, data.description ?? null
      )
    const id = Number(info.lastInsertRowid)
    saveBarcodes(id, data.barcodes)
    audit({ userId: user.id, username: user.username, action: 'product.created', entityType: 'product', entityId: id, details: { nameAr: data.nameAr } })
    return id
  })
  const id = tx()
  return getProduct(id)!
}

export function updateProduct(id: number, patch: Partial<ProductInput> & { active?: boolean }): Product {
  const user = requirePermission('products.manage')
  const existing = getProduct(id)
  if (!existing) throw new Error('Product not found')
  const merged: ProductInput = {
    nameAr: patch.nameAr ?? existing.nameAr,
    nameEn: patch.nameEn !== undefined ? patch.nameEn : existing.nameEn,
    sku: patch.sku !== undefined ? patch.sku : existing.sku,
    categoryId: patch.categoryId !== undefined ? patch.categoryId : existing.categoryId,
    unit: patch.unit ?? existing.unit,
    purchasePrice: patch.purchasePrice ?? existing.purchasePrice,
    sellingPrice: patch.sellingPrice ?? existing.sellingPrice,
    minStock: patch.minStock ?? existing.minStock,
    isDecimal: patch.isDecimal ?? existing.isDecimal,
    expiryDate: patch.expiryDate !== undefined ? patch.expiryDate : existing.expiryDate,
    description: patch.description !== undefined ? patch.description : existing.description,
    barcodes: patch.barcodes ?? existing.barcodes
  }
  const data = productSchema.parse(merged)
  validateUnique(data, id)
  const d = getDb()
  d.transaction(() => {
    d.prepare(
      `UPDATE products SET name_ar=?, name_en=?, sku=?, category_id=?, unit=?, purchase_price_cents=?,
        selling_price_cents=?, min_stock=?, is_decimal=?, expiry_date=?, description=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id=?`
    ).run(
      data.nameAr, data.nameEn ?? null, data.sku ?? null, data.categoryId ?? null, data.unit,
      toCents(data.purchasePrice), toCents(data.sellingPrice), data.minStock ?? 0, data.isDecimal ? 1 : 0,
      data.expiryDate ?? null, data.description ?? null, id
    )
    saveBarcodes(id, data.barcodes)
    audit({ userId: user.id, username: user.username, action: 'product.updated', entityType: 'product', entityId: id })
  })()
  return getProduct(id)!
}

export function setProductActive(id: number, active: boolean): void {
  const user = requirePermission('products.manage')
  getDb().prepare('UPDATE products SET active=?, updated_at=strftime(\'%Y-%m-%dT%H:%M:%fZ\',\'now\') WHERE id=?').run(active ? 1 : 0, id)
  audit({ userId: user.id, username: user.username, action: active ? 'product.activated' : 'product.archived', entityType: 'product', entityId: id })
}

export function deleteProduct(id: number): void {
  const user = requirePermission('products.manage')
  const d = getDb()
  const refs = d.prepare('SELECT (SELECT COUNT(*) FROM sales_invoice_items WHERE product_id=?) + (SELECT COUNT(*) FROM purchase_invoice_items WHERE product_id=?) AS c').get(id, id) as { c: number }
  if (refs.c > 0) {
    setProductActive(id, false)
    return
  }
  d.prepare('DELETE FROM products WHERE id=?').run(id)
  audit({ userId: user.id, username: user.username, action: 'product.deleted', entityType: 'product', entityId: id })
}

export function listCategories(): Category[] {
  requirePermission('products.view')
  const rows = getDb().prepare('SELECT id, name_ar, name_en FROM categories ORDER BY name_ar').all() as { id: number; name_ar: string; name_en: string | null }[]
  return rows.map((r) => ({ id: r.id, nameAr: r.name_ar, nameEn: r.name_en ?? '' }))
}

export function saveCategory(input: { id?: number; nameAr: string; nameEn?: string | null }): Category {
  const user = requirePermission('products.manage')
  const d = getDb()
  if (input.id) {
    d.prepare('UPDATE categories SET name_ar=?, name_en=? WHERE id=?').run(input.nameAr, input.nameEn ?? null, input.id)
    audit({ userId: user.id, username: user.username, action: 'category.updated', entityType: 'category', entityId: input.id })
  } else {
    const info = d.prepare('INSERT INTO categories (name_ar, name_en) VALUES (?,?)').run(input.nameAr, input.nameEn ?? null)
    audit({ userId: user.id, username: user.username, action: 'category.created', entityType: 'category', entityId: Number(info.lastInsertRowid) })
  }
  const row = (input.id
    ? d.prepare('SELECT id, name_ar, name_en FROM categories WHERE id=?').get(input.id)
    : d.prepare('SELECT id, name_ar, name_en FROM categories ORDER BY id DESC LIMIT 1').get()) as { id: number; name_ar: string; name_en: string | null } | undefined
  if (!row) throw new Error('Category not found')
  return { id: row.id, nameAr: row.name_ar, nameEn: row.name_en ?? '' }
}

export function deleteCategory(id: number): void {
  requirePermission('products.manage')
  getDb().prepare('UPDATE products SET category_id=NULL WHERE category_id=?').run(id)
  getDb().prepare('DELETE FROM categories WHERE id=?').run(id)
}

export function listUnits(): { code: string; nameAr: string; nameEn: string }[] {
  requirePermission('products.view')
  const rows = getDb().prepare('SELECT code, name_ar, name_en FROM units ORDER BY code').all() as { code: string; name_ar: string; name_en: string }[]
  return rows.map((r) => ({ code: r.code, nameAr: r.name_ar, nameEn: r.name_en }))
}

// ---- CSV import/export ----

function parseCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQ = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ }
      else if (ch === '"') inQ = false
      else cur += ch
    } else if (ch === '"') inQ = true
    else if (ch === ',') { out.push(cur); cur = '' }
    else cur += ch
  }
  out.push(cur)
  return out.map((s) => s.trim())
}

export function importProductsCsv(csv: string): { imported: number; errors: string[] } {
  const user = requirePermission('products.manage')
  const lines = csv.split(/\r?\n/).filter((l) => l.trim())
  if (!lines.length) return { imported: 0, errors: ['Empty file'] }
  const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase())
  const col = (names: string[]) => header.findIndex((h) => names.includes(h))
  const idx = {
    nameAr: col(['name_ar', 'name ar', 'name', 'الاسم', 'اسم']),
    nameEn: col(['name_en', 'name en', 'english name']),
    sku: col(['sku', 'code']),
    barcode: col(['barcode', 'bar code']),
    purchasePrice: col(['purchase_price', 'cost', 'purchase price', 'سعر الشراء']),
    sellingPrice: col(['selling_price', 'price', 'selling price', 'سعر البيع']),
    stockQty: col(['stock', 'quantity', 'qty', 'stock_qty']),
    minStock: col(['min_stock', 'min stock']),
    unit: col(['unit'])
  }
  if (idx.nameAr < 0 || idx.sellingPrice < 0) {
    return { imported: 0, errors: ['CSV must contain at least name and selling price columns'] }
  }
  let imported = 0
  const errors: string[] = []
  const d = getDb()
  const tx = d.transaction(() => {
    for (let i = 1; i < lines.length; i++) {
      const f = parseCsvLine(lines[i])
      try {
        const num = (ix: number) => (ix >= 0 && f[ix] !== '' ? parseFloat(f[ix]) : undefined)
        const input: ProductInput = {
          nameAr: f[idx.nameAr] || `Product ${i}`,
          nameEn: idx.nameEn >= 0 ? f[idx.nameEn] || null : null,
          sku: idx.sku >= 0 ? f[idx.sku] || null : null,
          categoryId: null,
          unit: idx.unit >= 0 && f[idx.unit] ? f[idx.unit] : 'piece',
          purchasePrice: num(idx.purchasePrice) ?? 0,
          sellingPrice: num(idx.sellingPrice) ?? 0,
          minStock: num(idx.minStock) ?? 0,
          isDecimal: false,
          expiryDate: null,
          description: null,
          barcodes: idx.barcode >= 0 && f[idx.barcode] ? [f[idx.barcode]] : []
        }
        createProduct(input)
        imported++
      } catch (e) {
        errors.push(`Row ${i + 1}: ${(e as Error).message}`)
      }
    }
  })
  void user
  tx()
  return { imported, errors }
}

export function exportProductsCsv(): string {
  requirePermission('products.view')
  const rows = getDb()
    .prepare(
      `SELECT p.*, (SELECT group_concat(barcode, '|') FROM product_barcodes b WHERE b.product_id=p.id) AS bc
       FROM products p ORDER BY p.name_ar`
    )
    .all() as (ProductRow & { bc: string | null })[]
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const header = 'name_ar,name_en,sku,barcode,unit,purchase_price,selling_price,stock_qty,min_stock,active,expiry_date'
  const lines = rows.map((r) =>
    [
      r.name_ar, r.name_en, r.sku, r.bc ? r.bc.split('|')[0] : '', r.unit,
      toMajor(r.purchase_price_cents).toFixed(2), toMajor(r.selling_price_cents).toFixed(2),
      r.stock_qty, r.min_stock, r.active ? 1 : 0, r.expiry_date
    ].map(esc).join(',')
  )
  return [header, ...lines].join('\n')
}
