import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import { Button, Input, Select, Card, Table, Spinner, Stat } from '../components/ui'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, PieChart, Pie, Cell } from 'recharts'

const COLORS = ['#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed', '#0891b2', '#db2777', '#65a30d']

type ReportKind = 'sales' | 'financial' | 'byProduct' | 'byCategory' | 'inventory' | 'cash'

export default function ReportsPage() {
  const { t, hasPerm, fmtMoney } = useApp()
  const { i18n } = useTranslation()
  const [kind, setKind] = useState<ReportKind>('financial')
  const [from, setFrom] = useState(() => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10) })
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10))
  const [data, setData] = useState<Record<string, unknown> | null>(null)
  const [loading, setLoading] = useState(false)

  const filter = { from: from || undefined, to: to ? to + 'T23:59:59' : undefined }

  const generate = async () => {
    setLoading(true)
    try {
      let d: Record<string, unknown> = {}
      if (kind === 'sales') d = await api.reports.sales(filter)
      else if (kind === 'financial') d = await api.reports.financial(filter)
      else if (kind === 'byProduct') d = { rows: await api.reports.salesByProduct(filter) }
      else if (kind === 'byCategory') d = { rows: await api.reports.salesByCategory(filter) }
      else if (kind === 'cash') d = await api.reports.cash(filter)
      else if (kind === 'inventory') {
        const [val, mov] = await Promise.all([api.inventory.valuation(), api.inventory.movements({ pageSize: 100 })])
        d = { valuation: val, movements: mov }
      }
      setData(d)
    } catch (e) { /* toast */ } finally { setLoading(false) }
  }

  useEffect(() => { generate() }, [kind])

  const allKinds: { key: ReportKind; label: string; perm?: string }[] = [
    { key: 'financial', label: t('reports.financial'), perm: 'reports.financial' },
    { key: 'sales', label: t('reports.sales'), perm: 'reports.view' },
    { key: 'byProduct', label: t('reports.byProduct'), perm: 'reports.view' },
    { key: 'byCategory', label: t('reports.byCategory'), perm: 'reports.view' },
    { key: 'inventory', label: t('reports.inventory'), perm: 'reports.view' },
    { key: 'cash', label: t('reports.cashFlow'), perm: 'reports.financial' }
  ]
  const kinds = allKinds.filter((k) => !k.perm || hasPerm(k.perm))

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-800">{t('reports.title')}</h1>
      <div className="flex flex-wrap gap-2">
        {kinds.map((k) => (
          <button key={k.key} onClick={() => setKind(k.key)} className={`px-4 py-2 rounded-lg text-sm font-medium ${kind === k.key ? 'bg-brand-600 text-white' : 'bg-white border text-slate-600'}`}>{k.label}</button>
        ))}
      </div>
      {kind !== 'inventory' && (
        <Card>
          <div className="flex flex-wrap items-end gap-3">
            <div><label className="text-xs text-slate-500">{t('common.from')}</label><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" /></div>
            <div><label className="text-xs text-slate-500">{t('common.to')}</label><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" /></div>
            <Button onClick={generate} disabled={loading}>{t('reports.generate')}</Button>
          </div>
        </Card>
      )}

      {loading || !data ? <Spinner /> : (
        <>
          {kind === 'financial' && <FinancialView d={data as never} />}
          {kind === 'sales' && <SalesView d={data as never} />}
          {kind === 'byProduct' && <ProductView d={data as never} />}
          {kind === 'byCategory' && <CategoryView d={data as never} />}
          {kind === 'inventory' && <InventoryView d={data as never} />}
          {kind === 'cash' && <CashView d={data as never} />}
        </>
      )}
    </div>
  )
}

function FinancialView({ d }: { d: {
  revenue: number; returns: number; netRevenue: number; cogs: number; grossProfit: number;
  expenses: number; netProfit: number; purchases: number;
  supplierBalances: { name: string; balance: number }[]
} }) {
  const { t, fmtMoney } = useApp()
  const { i18n } = useTranslation()
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat label={t('reports.revenue')} value={fmtMoney(d.revenue)} />
        <Stat label={t('reports.returns')} value={fmtMoney(d.returns)} />
        <Stat label={t('reports.netRevenue')} value={fmtMoney(d.netRevenue)} />
        <Stat label={t('reports.cogs')} value={fmtMoney(d.cogs)} />
        <Stat label={t('reports.grossProfit')} value={fmtMoney(d.grossProfit)} />
        <Stat label={t('reports.expenses')} value={fmtMoney(d.expenses)} />
        <Stat label={t('reports.netProfit')} value={fmtMoney(d.netProfit)} />
        <Stat label={t('reports.purchases')} value={fmtMoney(d.purchases)} />
      </div>
      <p className="text-xs text-slate-500">{t('reports.profitNote')}</p>
      {d.supplierBalances.length > 0 && (
        <Card title={t('reports.supplierBalances')}>
          <Table head={[t('common.name'), t('suppliers.balance')]}>
            {d.supplierBalances.map((s) => (
              <tr key={s.name} className="border-b border-slate-100"><td className="px-3 py-2">{s.name}</td><td className="px-3 py-2 font-medium">{fmtMoney(s.balance)}</td></tr>
            ))}
          </Table>
        </Card>
      )}
    </div>
  )
}

function SalesView({ d }: { d: {
  revenue: number; cogs: number; grossProfit: number; invoiceCount: number; avgInvoice: number;
  byPaymentMethod: { method: string; total: number; count: number }[];
  byCashier: { name: string; total: number; count: number }[];
  byDay: { date: string; total: number; profit: number }[]
} }) {
  const { t, fmtMoney } = useApp()
  const chart = d.byDay.map((x) => ({ ...x, name: x.date.slice(5) }))
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <Stat label={t('reports.revenue')} value={fmtMoney(d.revenue)} />
        <Stat label={t('reports.cogs')} value={fmtMoney(d.cogs)} />
        <Stat label={t('reports.grossProfit')} value={fmtMoney(d.grossProfit)} />
        <Stat label={t('dashboard.todayInvoices')} value={d.invoiceCount} />
        <Stat label={t('reports.avgInvoice')} value={fmtMoney(d.avgInvoice)} />
      </div>
      <Card title={t('reports.byDay')}>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={chart}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="name" fontSize={11} />
            <YAxis fontSize={11} />
            <Tooltip />
            <Legend />
            <Bar dataKey="total" name={t('reports.revenue')} fill="#2563eb" />
            <Bar dataKey="profit" name={t('reports.grossProfit')} fill="#16a34a" />
          </BarChart>
        </ResponsiveContainer>
      </Card>
      <div className="grid md:grid-cols-2 gap-4">
        <Card title={t('reports.byPayment')}>
          <PieChart width={300} height={220}>
            <Pie data={d.byPaymentMethod} dataKey="total" nameKey="method" cx="50%" cy="50%" outerRadius={80} label={({ method, total }) => `${method}: ${total.toFixed(0)}`}>
              {d.byPaymentMethod.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
            </Pie>
            <Tooltip formatter={(v: number) => fmtMoney(v)} />
          </PieChart>
        </Card>
        <Card title={t('reports.byCashier')}>
          <Table head={[t('sales.cashier'), t('dashboard.todayInvoices'), t('common.total')]}>
            {d.byCashier.map((c) => (
              <tr key={c.name} className="border-b border-slate-100"><td className="px-3 py-2">{c.name}</td><td className="px-3 py-2">{c.count}</td><td className="px-3 py-2 font-medium">{fmtMoney(c.total)}</td></tr>
            ))}
          </Table>
        </Card>
      </div>
    </div>
  )
}

function ProductView({ d }: { d: { rows: { nameAr: string; nameEn: string; qty: number; revenue: number; profit: number }[] } }) {
  const { t, fmtMoney } = useApp()
  const { i18n } = useTranslation()
  return (
    <Card>
      <Table head={[t('common.name'), t('pos.qty'), t('common.total'), t('reports.grossProfit')]}>
        {d.rows.map((r, i) => (
          <tr key={i} className="border-b border-slate-100">
            <td className="px-3 py-2">{i18n.language === 'ar' ? r.nameAr : (r.nameEn || r.nameAr)}</td>
            <td className="px-3 py-2">{r.qty}</td>
            <td className="px-3 py-2 font-medium">{fmtMoney(r.revenue)}</td>
            <td className="px-3 py-2 text-green-700">{fmtMoney(r.profit)}</td>
          </tr>
        ))}
        {!d.rows.length && <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-400">{t('common.noData')}</td></tr>}
      </Table>
    </Card>
  )
}

function CategoryView({ d }: { d: { rows: { name: string; revenue: number; qty: number }[] } }) {
  const { t, fmtMoney } = useApp()
  const chart = d.rows.map((r, i) => ({ ...r, fill: COLORS[i % COLORS.length] }))
  return (
    <div className="space-y-4">
      <Card>
        <ResponsiveContainer width="100%" height={280}>
          <PieChart>
            <Pie data={chart} dataKey="revenue" nameKey="name" cx="50%" cy="50%" outerRadius={90} label={({ name, revenue }) => `${name}: ${revenue.toFixed(0)}`}>
              {chart.map((r, i) => <Cell key={i} fill={r.fill} />)}
            </Pie>
            <Tooltip formatter={(v: number) => fmtMoney(v)} />
          </PieChart>
        </ResponsiveContainer>
      </Card>
      <Card>
        <Table head={[t('products.category'), t('pos.qty'), t('common.total')]}>
          {d.rows.map((r) => (
            <tr key={r.name} className="border-b border-slate-100"><td className="px-3 py-2">{r.name}</td><td className="px-3 py-2">{r.qty}</td><td className="px-3 py-2 font-medium">{fmtMoney(r.revenue)}</td></tr>
          ))}
        </Table>
      </Card>
    </div>
  )
}

function InventoryView({ d }: { d: { valuation: { totalValue: number; totalQty: number; byCategory: { name: string; value: number; qty: number }[] }; movements: { rows: { id: number; productNameAr?: string; productNameEn?: string; type: string; qtyChange: number; newQty: number; createdAt: string }[] } } }) {
  const { t, fmtMoney, fmtDateTime } = useApp()
  const { i18n } = useTranslation()
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <Stat label={t('reports.valuation')} value={fmtMoney(d.valuation.totalValue)} />
        <Stat label={t('pos.qty')} value={d.valuation.totalQty} />
      </div>
      <Card title={t('reports.valuation')}>
        <Table head={[t('products.category'), t('common.total')]}>
          {d.valuation.byCategory.map((c) => (
            <tr key={c.name} className="border-b border-slate-100"><td className="px-3 py-2">{c.name}</td><td className="px-3 py-2 font-medium">{fmtMoney(c.value)}</td></tr>
          ))}
        </Table>
      </Card>
      <Card title={t('reports.stockMovements')}>
        <Table head={[t('common.name'), t('inventory.type'), t('inventory.change'), t('inventory.newQty'), t('common.date')]}>
          {d.movements.rows.map((m) => (
            <tr key={m.id} className="border-b border-slate-100">
              <td className="px-3 py-2">{i18n.language === 'ar' ? m.productNameAr : (m.productNameEn || m.productNameAr)}</td>
              <td className="px-3 py-2 text-sm">{m.type}</td>
              <td className="px-3 py-2">{m.qtyChange > 0 ? '+' : ''}{m.qtyChange}</td>
              <td className="px-3 py-2 font-bold">{m.newQty}</td>
              <td className="px-3 py-2 text-xs text-slate-500">{fmtDateTime(m.createdAt)}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  )
}

function CashView({ d }: { d: { in: number; out: number; net: number; byType: { type: string; amount: number }[] } }) {
  const { t, fmtMoney } = useApp()
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <Stat label={t('reports.revenue')} value={fmtMoney(d.in)} />
        <Stat label={t('reports.expenses')} value={fmtMoney(d.out)} />
        <Stat label={t('reports.netProfit')} value={fmtMoney(d.net)} />
      </div>
      <Card>
        <Table head={[t('inventory.type'), t('common.total')]}>
          {d.byType.map((r) => (
            <tr key={r.type} className="border-b border-slate-100"><td className="px-3 py-2">{r.type}</td><td className="px-3 py-2 font-medium">{fmtMoney(r.amount)}</td></tr>
          ))}
        </Table>
      </Card>
    </div>
  )
}
