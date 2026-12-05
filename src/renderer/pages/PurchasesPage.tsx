import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { PurchaseInvoice, Supplier, Product } from '@shared/types'
import { Button, Input, Select, Card, Table, Badge, Spinner } from '../components/ui'
import { Plus, Search } from 'lucide-react'

export default function PurchasesPage() {
  const { t, hasPerm, toast, fmtMoney, fmtDate } = useApp()
  const { i18n } = useTranslation()
  const [data, setData] = useState<{ rows: PurchaseInvoice[]; total: number } | null>(null)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')

  const load = () => {
    api.purchases.list({ status: status || undefined, pageSize: 100 })
      .then(setData).catch((e) => toast('error', e.message))
  }
  useEffect(() => { load() }, [status])

  const filtered = useMemo(() => {
    if (!data) return []
    if (!search) return data.rows
    const s = search.toLowerCase()
    return data.rows.filter((r) => r.invoiceNumber.toLowerCase().includes(s) || (r.supplierName || '').toLowerCase().includes(s))
  }, [data, search])

  if (!data) return <Spinner />
  const lang = i18n.language

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-800">{t('purchases.title')}</h1>
        {hasPerm('purchases.manage') && <Link to="/purchases/new"><Button><Plus size={16} /> {t('purchases.new')}</Button></Link>}
      </div>
      <Card>
        <div className="flex flex-wrap gap-3 mb-4">
          <div className="relative flex-1 min-w-56">
            <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('purchases.searchPlaceholder')} className="ps-9" />
          </div>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-40">
            <option value="">{t('common.all')}</option>
            <option value="draft">{t('purchases.draft')}</option>
            <option value="confirmed">{t('purchases.confirmed')}</option>
          </Select>
        </div>
        <Table head={[t('purchases.invoice'), t('purchases.supplier'), t('common.date'), t('common.total'), t('purchases.paid'), t('common.status'), t('common.actions')]}
          >
          {filtered.map((p) => (
            <tr key={p.id} className="border-b border-slate-100 hover:bg-slate-50">
              <td className="px-3 py-2 font-mono text-xs">{p.invoiceNumber}</td>
              <td className="px-3 py-2">{lang === 'ar' ? (p.supplierName || t('purchases.noSupplier')) : (p.supplierName || t('purchases.noSupplier'))}</td>
              <td className="px-3 py-2 text-sm">{fmtDate(p.createdAt)}</td>
              <td className="px-3 py-2 font-medium">{fmtMoney(p.total)}</td>
              <td className="px-3 py-2">{fmtMoney(p.paidAmount)}</td>
              <td className="px-3 py-2"><Badge color={p.status === 'confirmed' ? 'green' : 'amber'}>{p.status === 'confirmed' ? t('purchases.confirmed') : t('purchases.draft')}</Badge></td>
              <td className="px-3 py-2"><Link to={`/purchases/${p.id}`}><Button size="sm" variant="secondary">{t('common.view')}</Button></Link></td>
            </tr>
          ))}
          {!filtered.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">{t('common.noData')}</td></tr>}
        </Table>
      </Card>
    </div>
  )
}
