import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { SalesInvoice, SalesReturn, SaleItem } from '@shared/types'
import { Button, Input, Select, Field, Card, Table, Badge, Spinner, Modal } from '../components/ui'
import { Search, Printer } from 'lucide-react'
import { returnReceiptHtml } from '../receipt'
import i18n from '../i18n'

interface RetLine {
  salesInvoiceItemId: number
  productName: string
  soldQty: number
  returnedQty: number
  unitPrice: number
  qty: number
  restock: boolean
}

export default function ReturnsPage() {
  const { t, hasPerm, toast, fmtMoney, settings } = useApp()
  const { i18n: i18nInst } = useTranslation()
  const [params] = useSearchParams()
  const [tab, setTab] = useState<'new' | 'history'>('new')
  const [search, setSearch] = useState('')
  const [invoices, setInvoices] = useState<SalesInvoice[]>([])
  const [selected, setSelected] = useState<SalesInvoice | null>(null)
  const [lines, setLines] = useState<RetLine[]>([])
  const [reason, setReason] = useState('')
  const [refundMethod, setRefundMethod] = useState('cash')
  const [history, setHistory] = useState<{ rows: SalesReturn[]; total: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [lastReturn, setLastReturn] = useState<SalesReturn | null>(null)

  const lang = i18nInst.language

  useEffect(() => {
    api.sales.list({ status: 'completed', pageSize: 100 }).then((r) => setInvoices(r.rows)).catch(() => {})
    api.returns.list({ pageSize: 100 }).then(setHistory).catch(() => {})
    const invParam = params.get('invoice')
    if (invParam) {
      api.sales.get(Number(invParam)).then((inv) => { if (inv) selectInvoice(inv) }).catch(() => {})
    }
  }, [])

  const filteredInvoices = invoices.filter((i) => !search || i.invoiceNumber.toLowerCase().includes(search.toLowerCase()))

  const selectInvoice = async (inv: SalesInvoice) => {
    const full = await api.sales.get(inv.id)
    if (!full) return
    setSelected(full)
    setLines(full.items.map((i: SaleItem) => ({
      salesInvoiceItemId: i.id,
      productName: lang === 'ar' ? (i.productNameAr || '') : (i.productNameEn || i.productNameAr || ''),
      soldQty: i.qty,
      returnedQty: i.returnedQty,
      unitPrice: i.unitPrice,
      qty: 0,
      restock: true
    })))
  }

  const refundTotal = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0)

  const submit = async () => {
    if (!selected) return
    const items = lines.filter((l) => l.qty > 0).map((l) => ({ salesInvoiceItemId: l.salesInvoiceItemId, qty: l.qty, restock: l.restock }))
    if (!items.length) { toast('error', t('common.required')); return }
    setBusy(true)
    try {
      const ret = await api.returns.create({ salesInvoiceId: selected.id, reason: reason || null, refundMethod, items })
      toast('success', `${t('common.success')} - ${ret.returnNumber}`)
      setLastReturn(ret)
      setSelected(null); setLines([]); setReason('')
      api.returns.list({ pageSize: 100 }).then(setHistory).catch(() => {})
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }

  const printReturn = async () => {
    if (!lastReturn) return
    try { await api.print.receipt(returnReceiptHtml(lastReturn, settings, lang)) } catch (e) { toast('error', (e as Error).message) }
  }

  if (!hasPerm('sales.return')) return <div className="text-red-600">{t('errors.permission')}</div>

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button onClick={() => setTab('new')} className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === 'new' ? 'bg-brand-600 text-white' : 'bg-white border'}`}>{t('returns.new')}</button>
        <button onClick={() => setTab('history')} className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === 'history' ? 'bg-brand-600 text-white' : 'bg-white border'}`}>{t('returns.title')}</button>
      </div>

      {tab === 'new' && (
        <div className="space-y-4">
          {!selected ? (
            <Card title={t('returns.selectInvoice')}>
              <div className="relative mb-4 max-w-sm">
                <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('sales.searchPlaceholder')} className="ps-9" />
              </div>
              <Table head={[t('sales.invoice'), t('common.date'), t('pos.total'), t('common.actions')]}>
                {filteredInvoices.map((i) => (
                  <tr key={i.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono text-xs">{i.invoiceNumber}</td>
                    <td className="px-3 py-2 text-sm">{new Date(i.createdAt).toLocaleString()}</td>
                    <td className="px-3 py-2 font-medium">{fmtMoney(i.total)}</td>
                    <td className="px-3 py-2"><Button size="sm" onClick={() => selectInvoice(i)}>{t('returns.selectInvoice')}</Button></td>
                  </tr>
                ))}
              </Table>
            </Card>
          ) : (
            <Card title={`${t('returns.originalInvoice')}: ${selected.invoiceNumber}`}>
              <Table head={[t('products.title'), t('pos.qty'), t('returns.alreadyReturned'), t('returns.returnable'), t('returns.returnQty'), t('returns.restock'), t('pos.price')]}>
                {lines.map((l, idx) => {
                  const returnable = l.soldQty - l.returnedQty
                  return (
                    <tr key={l.salesInvoiceItemId} className="border-b border-slate-100">
                      <td className="px-3 py-2">{l.productName}</td>
                      <td className="px-3 py-2">{l.soldQty}</td>
                      <td className="px-3 py-2 text-red-600">{l.returnedQty}</td>
                      <td className="px-3 py-2 font-bold">{returnable}</td>
                      <td className="px-3 py-2">
                        <Input type="number" min="0" max={returnable} step="any" value={l.qty || ''} disabled={returnable <= 0}
                          onChange={(e) => setLines((ls) => ls.map((x, j) => j === idx ? { ...x, qty: Math.min(returnable, Math.max(0, parseFloat(e.target.value) || 0)) } : x))}
                          className="w-24" />
                      </td>
                      <td className="px-3 py-2"><input type="checkbox" checked={l.restock} onChange={(e) => setLines((ls) => ls.map((x, j) => j === idx ? { ...x, restock: e.target.checked } : x))} /></td>
                      <td className="px-3 py-2">{fmtMoney(l.unitPrice)}</td>
                    </tr>
                  )
                })}
              </Table>
              <div className="mt-4 space-y-3">
                <Field label={t('returns.reason')}><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
                <div className="flex flex-wrap items-end gap-4">
                  <Field label={t('returns.refundMethod')}>
                    <Select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)} className="w-40">
                      <option value="cash">{t('pos.cash')}</option><option value="card">{t('pos.card')}</option>
                    </Select>
                  </Field>
                  <div className="text-lg font-bold">{t('returns.refund')}: <span className="text-red-600">{fmtMoney(refundTotal)}</span></div>
                  <div className="flex gap-2 ms-auto">
                    <Button variant="secondary" onClick={() => { setSelected(null); setLines([]) }}>{t('common.cancel')}</Button>
                    <Button onClick={submit} disabled={busy}>{t('returns.processReturn')}</Button>
                  </div>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === 'history' && history && (
        <Card>
          <Table head={[t('returns.returnNumber'), t('returns.originalInvoice'), t('common.date'), t('returns.refund'), t('returns.reason')]}>
            {history.rows.map((r) => (
              <tr key={r.id} className="border-b border-slate-100">
                <td className="px-3 py-2 font-mono text-xs">{r.returnNumber}</td>
                <td className="px-3 py-2 font-mono text-xs">{r.salesInvoiceNumber}</td>
                <td className="px-3 py-2 text-sm">{new Date(r.createdAt).toLocaleString()}</td>
                <td className="px-3 py-2 font-medium text-red-600">{fmtMoney(r.refundAmount)}</td>
                <td className="px-3 py-2 text-sm">{r.reason}</td>
              </tr>
            ))}
            {!history.rows.length && <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-400">{t('common.noData')}</td></tr>}
          </Table>
        </Card>
      )}

      <Modal open={!!lastReturn} onClose={() => setLastReturn(null)} title={t('receipt.returnReceipt')}>
        {lastReturn && (
          <div className="space-y-3">
            <div className="text-center font-mono">{lastReturn.returnNumber} — {fmtMoney(lastReturn.refundAmount)}</div>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={printReturn}><Printer size={16} /> {t('common.print')}</Button>
              <Button variant="secondary" className="flex-1" onClick={() => setLastReturn(null)}>{t('common.close')}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
