import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { SalesInvoice } from '@shared/types'
import { Button, Input, Select, Card, Table, Badge, Spinner, Modal } from '../components/ui'
import { Search } from 'lucide-react'

export default function SalesPage() {
  const { t, hasPerm, toast, fmtMoney, fmtDateTime } = useApp()
  const { i18n } = useTranslation()
  const [data, setData] = useState<{ rows: SalesInvoice[]; total: number } | null>(null)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [voidTarget, setVoidTarget] = useState<SalesInvoice | null>(null)
  const [voidReason, setVoidReason] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () => {
    api.sales.list({ status: status || undefined, from: from || undefined, to: to || undefined, pageSize: 200 })
      .then(setData).catch((e) => toast('error', e.message))
  }
  useEffect(() => { load() }, [status, from, to])

  const filtered = useMemo(() => {
    if (!data) return []
    if (!search) return data.rows
    const s = search.toLowerCase()
    return data.rows.filter((r) => r.invoiceNumber.toLowerCase().includes(s) || (r.cashierName || '').toLowerCase().includes(s))
  }, [data, search])

  const doVoid = async () => {
    if (!voidTarget) return
    setBusy(true)
    try {
      await api.sales.void(voidTarget.id, voidReason)
      toast('success', t('common.success')); setVoidTarget(null); setVoidReason(''); load()
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }

  if (!data) return <Spinner />

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-800">{t('sales.title')}</h1>
      <Card>
        <div className="flex flex-wrap gap-3 mb-4">
          <div className="relative flex-1 min-w-56">
            <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('sales.searchPlaceholder')} className="ps-9" />
          </div>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-36">
            <option value="">{t('common.all')}</option>
            <option value="completed">{t('sales.completed')}</option>
            <option value="voided">{t('sales.voided')}</option>
            <option value="returned">{t('sales.returned')}</option>
          </Select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
        </div>
        <Table head={[t('sales.invoice'), t('sales.cashier'), t('pos.paymentMethod'), t('common.total'), t('common.date'), t('common.status'), t('common.actions')]}>
          {filtered.map((s) => (
            <tr key={s.id} className={`border-b border-slate-100 hover:bg-slate-50 ${s.status === 'voided' ? 'opacity-50' : ''}`}>
              <td className="px-3 py-2 font-mono text-xs">{s.invoiceNumber}</td>
              <td className="px-3 py-2">{s.cashierName}</td>
              <td className="px-3 py-2 text-sm">{s.paymentMethod}</td>
              <td className="px-3 py-2 font-medium">{fmtMoney(s.total)}</td>
              <td className="px-3 py-2 text-sm">{fmtDateTime(s.createdAt)}</td>
              <td className="px-3 py-2"><Badge color={s.status === 'completed' ? 'green' : s.status === 'voided' ? 'red' : 'amber'}>{t(`sales.${s.status}`)}</Badge></td>
              <td className="px-3 py-2">
                <div className="flex gap-1">
                  <Link to={`/sales/${s.id}`}><Button size="sm" variant="secondary">{t('common.view')}</Button></Link>
                  {hasPerm('sales.void') && s.status === 'completed' && (
                    <Button size="sm" variant="danger" onClick={() => setVoidTarget(s)}>{t('sales.void')}</Button>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {!filtered.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">{t('common.noData')}</td></tr>}
        </Table>
      </Card>

      <Modal open={!!voidTarget} onClose={() => setVoidTarget(null)} title={t('sales.void')}>
        <div className="space-y-3">
          <p className="text-sm text-slate-600">{t('sales.confirmVoid')}</p>
          <p className="font-mono text-sm">{voidTarget?.invoiceNumber} — {voidTarget ? fmtMoney(voidTarget.total) : ''}</p>
          <Input placeholder={t('sales.voidReason')} value={voidReason} onChange={(e) => setVoidReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setVoidTarget(null)}>{t('common.cancel')}</Button>
            <Button variant="danger" onClick={doVoid} disabled={busy}>{t('common.confirm')}</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
