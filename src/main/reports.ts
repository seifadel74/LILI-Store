import { getDb } from './db'
import { requirePermission } from './session'
import { toMajor, todayStr } from './money'
import { inventoryValuation, listMovements } from './inventory'
import { salesReport, recentSales } from './sales'
import { purchaseReport } from './purchases'
import { returnsTotal } from './returns'
import { expensesTotal } from './expenses'
import type { DashboardData } from '../shared/types'

export function getDashboard(): DashboardData {
  const user = requirePermission('reports.view')
  void user
  const d = getDb()
  const today = todayStr()

  const todayRow = d
    .prepare(`SELECT COUNT(*) AS cnt, COALESCE(SUM(total_cents),0) AS total FROM sales_invoices WHERE status='completed' AND substr(created_at,1,10)=?`)
    .get(today) as { cnt: number; total: number }

  const profitRow = d
    .prepare(
      `SELECT COALESCE(SUM(i.line_total_cents - i.cogs_cents),0) AS profit
       FROM sales_invoice_items i JOIN sales_invoices si ON si.id=i.invoice_id
       WHERE si.status='completed' AND substr(si.created_at,1,10)=?`
    )
    .get(today) as { profit: number }

  const val = inventoryValuation()
  const productCount = (d.prepare("SELECT COUNT(*) AS c FROM products WHERE active=1").get() as { c: number }).c
  const lowStock = (d.prepare('SELECT COUNT(*) AS c FROM products WHERE active=1 AND min_stock>0 AND stock_qty>0 AND stock_qty<=min_stock').get() as { c: number }).c
  const outStock = (d.prepare('SELECT COUNT(*) AS c FROM products WHERE active=1 AND stock_qty<=0').get() as { c: number }).c

  const topProducts = d
    .prepare(
      `SELECT i.product_id AS productId, p.name_ar, p.name_en, SUM(i.qty) AS qty, SUM(i.line_total_cents) AS revenue
       FROM sales_invoice_items i
       JOIN sales_invoices si ON si.id = i.invoice_id
       JOIN products p ON p.id = i.product_id
       WHERE si.status='completed' AND si.created_at >= date('now','-30 days')
       GROUP BY i.product_id ORDER BY revenue DESC LIMIT 10`
    )
    .all() as { productId: number; name_ar: string; name_en: string | null; qty: number; revenue: number }[]

  const salesChart = (() => {
    const rows = d
      .prepare(
        `SELECT substr(si.created_at,1,10) AS date, SUM(si.total_cents) AS total,
          SUM(si.total_cents) - COALESCE((SELECT SUM(i.cogs_cents) FROM sales_invoice_items i WHERE i.invoice_id=si.id),0) AS profit
         FROM sales_invoices si WHERE si.status='completed' AND si.created_at >= date('now','-13 days')
         GROUP BY date ORDER BY date`
      )
      .all() as { date: string; total: number; profit: number }[]
    return rows.map((r) => ({ date: r.date, total: toMajor(r.total), profit: toMajor(r.profit) }))
  })()

  return {
    todaySales: toMajor(todayRow.total),
    todayInvoices: todayRow.cnt,
    todayProfit: toMajor(profitRow.profit),
    inventoryValue: val.totalValue,
    productCount,
    lowStockCount: lowStock,
    outOfStockCount: outStock,
    recentSales: recentSales(8),
    topProducts: topProducts.map((r) => ({
      productId: r.productId,
      nameAr: r.name_ar,
      nameEn: r.name_en ?? '',
      qty: r.qty,
      revenue: toMajor(r.revenue)
    })),
    recentMovements: listMovements({ pageSize: 10 }).rows,
    salesChart
  }
}

export function financialReport(opts: { from?: string; to?: string } = {}): {
  revenue: number
  returns: number
  netRevenue: number
  cogs: number
  grossProfit: number
  expenses: number
  netProfit: number
  purchases: number
  supplierBalances: { name: string; balance: number }[]
} {
  requirePermission('reports.financial')
  const sales = salesReport(opts)
  const returnsAmt = returnsTotal(opts)
  const exp = expensesTotal(opts)
  const purch = purchaseReport(opts)
  const d = getDb()
  const suppliers = d
    .prepare('SELECT name, opening_balance_cents + balance_cents AS bal FROM suppliers WHERE active=1 ORDER BY bal DESC LIMIT 20')
    .all() as { name: string; bal: number }[]

  const netRevenue = sales.revenue - returnsAmt
  const grossProfit = netRevenue - sales.cogs
  return {
    revenue: sales.revenue,
    returns: returnsAmt,
    netRevenue,
    cogs: sales.cogs,
    grossProfit,
    expenses: exp.total,
    netProfit: grossProfit - exp.total,
    purchases: purch.totalPurchases,
    supplierBalances: suppliers.map((s) => ({ name: s.name, balance: toMajor(s.bal) }))
  }
}

export function salesByProduct(opts: { from?: string; to?: string; limit?: number } = {}): { nameAr: string; nameEn: string; qty: number; revenue: number; profit: number }[] {
  requirePermission('reports.view')
  const d = getDb()
  const where = ["si.status='completed'"]
  const params: unknown[] = []
  if (opts.from) { where.push('si.created_at >= ?'); params.push(opts.from) }
  if (opts.to) { where.push('si.created_at <= ?'); params.push(opts.to + 'T23:59:59.999Z') }
  const rows = d
    .prepare(
      `SELECT p.name_ar, p.name_en, SUM(i.qty) AS qty, SUM(i.line_total_cents) AS revenue, SUM(i.line_total_cents - i.cogs_cents) AS profit
       FROM sales_invoice_items i JOIN sales_invoices si ON si.id=i.invoice_id JOIN products p ON p.id=i.product_id
       WHERE ${where.join(' AND ')}
       GROUP BY i.product_id ORDER BY revenue DESC LIMIT ?`
    )
    .all(...(params as never[]), opts.limit ?? 50) as { name_ar: string; name_en: string | null; qty: number; revenue: number; profit: number }[]
  return rows.map((r) => ({ nameAr: r.name_ar, nameEn: r.name_en ?? '', qty: r.qty, revenue: toMajor(r.revenue), profit: toMajor(r.profit) }))
}

export function salesByCategory(opts: { from?: string; to?: string } = {}): { name: string; revenue: number; qty: number }[] {
  requirePermission('reports.view')
  const d = getDb()
  const where = ["si.status='completed'"]
  const params: unknown[] = []
  if (opts.from) { where.push('si.created_at >= ?'); params.push(opts.from) }
  if (opts.to) { where.push('si.created_at <= ?'); params.push(opts.to + 'T23:59:59.999Z') }
  const rows = d
    .prepare(
      `SELECT COALESCE(c.name_en, c.name_ar, 'Uncategorized') AS name, SUM(i.line_total_cents) AS revenue, SUM(i.qty) AS qty
       FROM sales_invoice_items i
       JOIN sales_invoices si ON si.id=i.invoice_id
       JOIN products p ON p.id=i.product_id
       LEFT JOIN categories c ON c.id=p.category_id
       WHERE ${where.join(' AND ')}
       GROUP BY name ORDER BY revenue DESC`
    )
    .all(...(params as never[])) as { name: string; revenue: number; qty: number }[]
  return rows.map((r) => ({ name: r.name, revenue: toMajor(r.revenue), qty: r.qty }))
}

export function cashReport(opts: { from?: string; to?: string } = {}): { in: number; out: number; net: number; byType: { type: string; amount: number }[] } {
  requirePermission('reports.financial')
  const d = getDb()
  const where: string[] = []
  const params: unknown[] = []
  if (opts.from) { where.push('created_at >= ?'); params.push(opts.from) }
  if (opts.to) { where.push('created_at <= ?'); params.push(opts.to + 'T23:59:59.999Z') }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const rows = d.prepare(`SELECT type, SUM(amount_cents) AS total FROM cash_transactions ${w} GROUP BY type`).all(...(params as never[])) as { type: string; total: number }[]
  const inn = rows.filter((r) => r.total > 0).reduce((s, r) => s + r.total, 0)
  const out = rows.filter((r) => r.total < 0).reduce((s, r) => s + -r.total, 0)
  return { in: toMajor(inn), out: toMajor(out), net: toMajor(inn - out), byType: rows.map((r) => ({ type: r.type, amount: toMajor(r.total) })) }
}

export { getDashboard as dashboard }
