import { getDb } from './db'
import { audit } from './audit'
import { requirePermission, requireUser } from './session'
import { toMajor, nowIso } from './money'
import type { Expense, Paginated } from '../shared/types'
import type { z } from 'zod'
import { expenseSchema } from '../shared/schemas'

interface ExpenseRow {
  id: number
  category: string
  description: string
  amount_cents: number
  payment_method: string | null
  expense_date: string
  notes: string | null
  created_by: number | null
  created_at: string
}

export const EXPENSE_CATEGORIES = ['electricity', 'water', 'rent', 'salaries', 'transportation', 'maintenance', 'supplies', 'other']

function mapExpense(r: ExpenseRow): Expense {
  return {
    id: r.id,
    category: r.category,
    description: r.description,
    amount: toMajor(r.amount_cents),
    paymentMethod: r.payment_method,
    expenseDate: r.expense_date,
    notes: r.notes,
    createdBy: r.created_by,
    createdAt: r.created_at
  }
}

export function listExpenses(opts: { from?: string; to?: string; category?: string; page?: number; pageSize?: number } = {}): Paginated<Expense> {
  requirePermission('expenses.manage')
  const d = getDb()
  const where: string[] = []
  const params: unknown[] = []
  if (opts.from) { where.push('expense_date >= ?'); params.push(opts.from) }
  if (opts.to) { where.push('expense_date <= ?'); params.push(opts.to) }
  if (opts.category) { where.push('category = ?'); params.push(opts.category) }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const page = Math.max(1, opts.page ?? 1)
  const pageSize = Math.min(200, Math.max(1, opts.pageSize ?? 50))
  const total = (d.prepare(`SELECT COUNT(*) AS c FROM expenses ${whereSql}`).get(...(params as never[])) as { c: number }).c
  const rows = d.prepare(`SELECT * FROM expenses ${whereSql} ORDER BY expense_date DESC, id DESC LIMIT ? OFFSET ?`).all(...(params as never[]), pageSize, (page - 1) * pageSize) as ExpenseRow[]
  return { rows: rows.map(mapExpense), total, page, pageSize }
}

export function createExpense(input: z.infer<typeof expenseSchema>): Expense {
  const user = requirePermission('expenses.manage')
  const data = expenseSchema.parse(input)
  const d = getDb()
  const tx = d.transaction(() => {
    const info = d
      .prepare('INSERT INTO expenses (category, description, amount_cents, payment_method, expense_date, notes, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(data.category, data.description, Math.round(data.amount * 100), data.paymentMethod ?? null, data.expenseDate, data.notes ?? null, user.id, nowIso())
    if (data.paymentMethod === 'cash') {
      d.prepare(
        `INSERT INTO cash_transactions (type, amount_cents, description, ref_type, ref_id, created_by, created_at)
         VALUES ('expense', ?, ?, 'expense', ?, ?, ?)`
      ).run(-Math.round(data.amount * 100), data.description, Number(info.lastInsertRowid), user.id, nowIso())
    }
    audit({ userId: user.id, username: user.username, action: 'expense.created', entityType: 'expense', entityId: Number(info.lastInsertRowid), details: { amount: data.amount, category: data.category } })
    return Number(info.lastInsertRowid)
  })
  const id = tx()
  return mapExpense(d.prepare('SELECT * FROM expenses WHERE id=?').get(id) as ExpenseRow)
}

export function deleteExpense(id: number): void {
  const user = requirePermission('expenses.manage')
  getDb().prepare('DELETE FROM expenses WHERE id=?').run(id)
  audit({ userId: user.id, username: user.username, action: 'expense.deleted', entityType: 'expense', entityId: id })
}

export function expensesTotal(opts: { from?: string; to?: string } = {}): { total: number; byCategory: { category: string; total: number }[] } {
  requirePermission('reports.view')
  const d = getDb()
  const where: string[] = []
  const params: unknown[] = []
  if (opts.from) { where.push('expense_date >= ?'); params.push(opts.from) }
  if (opts.to) { where.push('expense_date <= ?'); params.push(opts.to) }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const t = d.prepare(`SELECT COALESCE(SUM(amount_cents),0) AS t FROM expenses ${w}`).get(...(params as never[])) as { t: number }
  const byCat = d.prepare(`SELECT category, SUM(amount_cents) AS total FROM expenses ${w} GROUP BY category ORDER BY total DESC`).all(...(params as never[])) as { category: string; total: number }[]
  return { total: toMajor(t.t), byCategory: byCat.map((r) => ({ category: r.category, total: toMajor(r.total) })) }
}
