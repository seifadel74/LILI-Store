import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { DashboardData } from '@shared/types'
import { Stat, Card, Table, Spinner, Badge } from '../components/ui'
import { DollarSign, Receipt, TrendingUp, Package, AlertTriangle } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, CartesianGrid, Legend } from 'recharts'

export default function DashboardPage() {
  const { t } = useTranslation()
  const { fmtMoney, fmtDateTime } = useApp()
  const [data, setData] = useState<DashboardData | null>(null)
  const [err, setErr] = useState('')

  const load = () => api.dashboard.get().then(setData).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])

  if (err) return <div className="text-red-600">{err}</div>
  if (!data) return <Spinner />

  const chartData = data.salesChart.map((d) => ({ ...d, name: d.date.slice(5) }))

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-800">{t('dashboard.title')}</h1>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <Stat label={t('dashboard.todaySales')} value={fmtMoney(data.todaySales)} icon={<DollarSign size={20} />} />
        <Stat label={t('dashboard.todayInvoices')} value={data.todayInvoices} icon={<Receipt size={20} />} />
        <Stat label={t('dashboard.todayProfit')} value={fmtMoney(data.todayProfit)} icon={<TrendingUp size={20} />} color="text-green-600" />
        <Stat label={t('dashboard.inventoryValue')} value={fmtMoney(data.inventoryValue)} icon={<Package size={20} />} />
        <Stat label={t('dashboard.lowStock')} value={data.lowStockCount} icon={<AlertTriangle size={20} />} color="text-amber-500" />
        <Stat label={t('dashboard.outOfStock')} value={data.outOfStockCount} icon={<AlertTriangle size={20} />} color="text-red-500" />
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <Card title={t('dashboard.salesChart')} className="lg:col-span-2">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" fontSize={12} />
              <YAxis fontSize={12} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="total" name={t('dashboard.todaySales')} stroke="#2563eb" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="profit" name={t('dashboard.todayProfit')} stroke="#16a34a" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>

        <Card title={t('dashboard.topProducts')}>
          <div className="space-y-2 max-h-64 overflow-auto">
            {data.topProducts.length === 0 && <div className="text-slate-400 text-sm">{t('common.noData')}</div>}
            {data.topProducts.map((p, i) => (
              <div key={p.productId} className="flex items-center justify-between text-sm">
                <span className="truncate">{i + 1}. {p.nameAr} {p.nameEn && <span className="text-slate-400">({p.nameEn})</span>}</span>
                <span className="font-medium whitespace-nowrap">{fmtMoney(p.revenue)} <span className="text-slate-400 text-xs">×{p.qty}</span></span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card title={t('dashboard.recentSales')}>
          <Table head={[t('sales.invoice'), t('sales.cashier'), t('common.total'), t('common.date'), t('common.status')]}>
            {data.recentSales.map((s) => (
              <tr key={s.id} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="px-3 py-2 font-mono text-xs">{s.invoiceNumber}</td>
                <td className="px-3 py-2">{s.cashierName}</td>
                <td className="px-3 py-2 font-medium">{fmtMoney(s.total)}</td>
                <td className="px-3 py-2 text-slate-500">{fmtDateTime(s.createdAt)}</td>
                <td className="px-3 py-2"><Badge color={s.status === 'completed' ? 'green' : s.status === 'voided' ? 'red' : 'amber'}>{s.status}</Badge></td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title={t('dashboard.recentMovements')}>
          <Table head={[t('common.name'), t('inventory.type'), t('inventory.change'), t('common.date')]}>
            {data.recentMovements.map((m) => (
              <tr key={m.id} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="px-3 py-2">{m.productNameAr}</td>
                <td className="px-3 py-2"><Badge color={m.qtyChange > 0 ? 'green' : 'red'}>{m.type}</Badge></td>
                <td className="px-3 py-2 font-medium">{m.qtyChange > 0 ? '+' : ''}{m.qtyChange}</td>
                <td className="px-3 py-2 text-slate-500">{fmtDateTime(m.createdAt)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </div>
  )
}
