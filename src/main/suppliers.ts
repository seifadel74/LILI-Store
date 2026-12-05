import { getDb } from './db'
import { audit } from './audit'
import { requirePermission, requireUser } from './session'
import { toMajor, nowIso } from './money'
import type { Supplier, SupplierPayment, Paginated } from '../shared/types'
import type { z } from 'zod'
import { supplierSchema, supplierPaymentSchema } from '../shared/schemas'

interface SupplierRow {
  id: number
  name: string
  phone: string | null
  address: string | null
  contact_person: string | null
  opening_balance_cents: number
  balance_cents: number
  notes: string | null
  active: number
  created_at: string
}

function mapSupplier(r: SupplierRow): Supplier {
  return {
    id: r.id,
    name: r.name,
    phone: r.phone,
    address: r.address,
    contactPerson: r.contact_person,
    openingBalance: toMajor(r.opening_balance_cents),
    currentBalance: toMajor(r.opening_balance_cents + r.balance_cents),
    notes: r.notes,
    active: !!r.active,
    createdAt: r.created_at
  }
}

export function listSuppliers(opts: { search?: string; activeOnly?: boolean; page?: number; pageSize?: number } = {}): Paginated<Supplier> {
  requirePermission('suppliers.manage')
  const d = getDb()
  const where: string[] = []
  const params: unknown[] = []
  if (opts.activeOnly !== false) where.push('active = 1')
  if (opts.search) { where.push('name LIKE ?'); params.push(`%${opts.search}%`) }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const page = Math.max(1, opts.page ?? 1)
  const pageSize = Math.min(200, Math.max(1, opts.pageSize ?? 50))
  const total = (d.prepare(`SELECT COUNT(*) AS c FROM suppliers ${whereSql}`).get(...(params as never[])) as { c: number }).c
  const rows = d.prepare(`SELECT * FROM suppliers ${whereSql} ORDER BY name LIMIT ? OFFSET ?`).all(...(params as never[]), pageSize, (page - 1) * pageSize) as SupplierRow[]
  return { rows: rows.map(mapSupplier), total, page, pageSize }
}

export function getSupplier(id: number): Supplier | null {
  requirePermission('suppliers.manage')
  const row = getDb().prepare('SELECT * FROM suppliers WHERE id=?').get(id) as SupplierRow | undefined
  return row ? mapSupplier(row) : null
}

export function saveSupplier(input: z.infer<typeof supplierSchema> & { id?: number }): Supplier {
  const user = requirePermission('suppliers.manage')
  const { id, ...rest } = input
  const data = supplierSchema.parse(rest)
  const d = getDb()
  let supplierId: number
  if (id) {
    d.prepare('UPDATE suppliers SET name=?, phone=?, address=?, contact_person=?, notes=? WHERE id=?')
      .run(data.name, data.phone ?? null, data.address ?? null, data.contactPerson ?? null, data.notes ?? null, id)
    supplierId = id
    audit({ userId: user.id, username: user.username, action: 'supplier.updated', entityType: 'supplier', entityId: id })
  } else {
    const info = d
      .prepare('INSERT INTO suppliers (name, phone, address, contact_person, opening_balance_cents, notes) VALUES (?,?,?,?,?,?)')
      .run(data.name, data.phone ?? null, data.address ?? null, data.contactPerson ?? null, Math.round((data.openingBalance ?? 0) * 100), data.notes ?? null)
    supplierId = Number(info.lastInsertRowid)
    // opening_balance_cents already represents the initial amount owed;
    // currentBalance = opening_balance + balance_cents, so do not add it again.
    audit({ userId: user.id, username: user.username, action: 'supplier.created', entityType: 'supplier', entityId: supplierId })
  }
  return getSupplier(supplierId)!
}

export function deleteSupplier(id: number): void {
  requirePermission('suppliers.manage')
  const d = getDb()
  const refs = d.prepare('SELECT (SELECT COUNT(*) FROM purchase_invoices WHERE supplier_id=?) + (SELECT COUNT(*) FROM supplier_payments WHERE supplier_id=?) AS c').get(id, id) as { c: number }
  if (refs.c > 0) {
    d.prepare('UPDATE suppliers SET active=0 WHERE id=?').run(id)
    return
  }
  d.prepare('DELETE FROM suppliers WHERE id=?').run(id)
}

export function recordSupplierPayment(input: z.infer<typeof supplierPaymentSchema>): SupplierPayment {
  const user = requirePermission('suppliers.manage')
  const data = supplierPaymentSchema.parse(input)
  const d = getDb()
  const supplier = d.prepare('SELECT id FROM suppliers WHERE id=?').get(data.supplierId)
  if (!supplier) throw new Error('Supplier not found')
  const tx = d.transaction(() => {
    const info = d
      .prepare('INSERT INTO supplier_payments (supplier_id, amount_cents, payment_method, notes, created_by, created_at) VALUES (?,?,?,?,?,?)')
      .run(data.supplierId, Math.round(data.amount * 100), data.paymentMethod ?? null, data.notes ?? null, user.id, nowIso())
    d.prepare('UPDATE suppliers SET balance_cents = balance_cents - ? WHERE id=?').run(Math.round(data.amount * 100), data.supplierId)
    if (data.paymentMethod === 'cash') {
      d.prepare(
        `INSERT INTO cash_transactions (type, amount_cents, description, ref_type, ref_id, created_by, created_at)
         VALUES ('supplier_payment', ?, ?, 'supplier_payment', ?, ?, ?)`
      ).run(-Math.round(data.amount * 100), `Payment to supplier #${data.supplierId}`, Number(info.lastInsertRowid), user.id, nowIso())
    }
    audit({ userId: user.id, username: user.username, action: 'supplier.payment', entityType: 'supplier', entityId: data.supplierId, details: { amount: data.amount } })
    return Number(info.lastInsertRowid)
  })
  const id = tx()
  const row = d.prepare('SELECT * FROM supplier_payments WHERE id=?').get(id) as Record<string, unknown>
  return {
    id,
    supplierId: row.supplier_id as number,
    amount: toMajor(row.amount_cents as number),
    paymentMethod: row.payment_method as string | null,
    notes: row.notes as string | null,
    createdBy: row.created_by as number | null,
    createdAt: row.created_at as string
  }
}

export function listSupplierPayments(supplierId: number): SupplierPayment[] {
  requirePermission('suppliers.manage')
  const rows = getDb().prepare('SELECT * FROM supplier_payments WHERE supplier_id=? ORDER BY id DESC').all(supplierId) as Record<string, unknown>[]
  return rows.map((r) => ({
    id: r.id as number,
    supplierId: r.supplier_id as number,
    amount: toMajor(r.amount_cents as number),
    paymentMethod: r.payment_method as string | null,
    notes: r.notes as string | null,
    createdBy: r.created_by as number | null,
    createdAt: r.created_at as string
  }))
}

export function supplierStatement(supplierId: number): {
  supplier: Supplier
  purchases: { date: string; invoice: string; total: number; paid: number }[]
  payments: SupplierPayment[]
  balance: number
} {
  requirePermission('suppliers.manage')
  const supplier = getSupplier(supplierId)
  if (!supplier) throw new Error('Supplier not found')
  const d = getDb()
  const purchases = d
    .prepare(`SELECT created_at, invoice_number, total_cents, paid_cents FROM purchase_invoices WHERE supplier_id=? AND status='confirmed' ORDER BY id`)
    .all(supplierId) as { created_at: string; invoice_number: string; total_cents: number; paid_cents: number }[]
  return {
    supplier,
    purchases: purchases.map((p) => ({ date: p.created_at, invoice: p.invoice_number, total: toMajor(p.total_cents), paid: toMajor(p.paid_cents) })),
    payments: listSupplierPayments(supplierId),
    balance: supplier.currentBalance
  }
}
