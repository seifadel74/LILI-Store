import React, { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { SalesInvoice, SalesReturn } from '@shared/types'
import { Button, Card, Table, Badge, Spinner } from '../components/ui'
import { Printer, RotateCcw } from 'lucide-react'
import { saleReceiptHtml } from '../receipt'
import i18n from '../i18n'

export default function SaleDetailPage() {
  const { id } = useParams()
  const { t, hasPerm, toast, fmtMoney, fmtDateTime, settings } = useApp()
  const { i18n: i18nInst } = useTranslation()
  const [inv, setInv] = useState<SalesInvoice | null>(null)
  const [returns, setReturns] = useState<SalesReturn[]>([])

  const load = () => {
    api.sales.get(Number(id)).then(setInv).catch((e) => toast('error', e.message))
    api.returns.forInvoice(Number(id)).then(setReturns).catch(() => {})
  }
  useEffect(() => { load() }, [id])

  if (!inv) return <Spinner />
  const lang = i18nInst.language

  const print = async () => {
    try { await api.print.receipt(saleReceiptHtml(inv, settings, lang)) } catch (e) { toast('error', (e as Error).message) }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800">{t('sales.invoice')} {inv.invoiceNumber}</h1>
        <div className="flex gap-2">
          <Badge color={inv.status === 'completed' ? 'green' : inv.status === 'voided' ? 'red' : 'amber'}>{t(`sales.${inv.status}`)}</Badge>
          <Button variant="secondary" onClick={print}><Printer size={16} /> {t('common.print')}</Button>
          {hasPerm('sales.return') && inv.status !== 'voided' && (
            <Link to={`/returns?invoice=${inv.id}`}><Button><RotateCcw size={16} /> {t('returns.new')}</Button></Link>
          )}
        </div>
      </div>

      <Card>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm mb-4">
          <div><div className="text-slate-500">{t('sales.cashier')}</div><div>{inv.cashierName}</div></div>
          <div><div className="text-slate-500">{t('common.date')}</div><div>{fmtDateTime(inv.createdAt)}</div></div>
          <div><div className="text-slate-500">{t('pos.paymentMethod')}</div><div>{inv.paymentMethod}</div></div>
          <div><div className="text-slate-500">{t('common.status')}</div><div>{t(`sales.${inv.status}`)}</div></div>
        </div>
        <Table head={[t('products.title'), t('pos.qty'), t('pos.price'), t('pos.discount'), t('common.total'), t('returns.returnQty'), t('returns.restock')] }>
          {inv.items.map((i) => (
            <tr key={i.id} className="border-b border-slate-100">
              <td className="px-3 py-2">{lang === 'ar' ? (i.productNameAr || '') : (i.productNameEn || i.productNameAr || '')}</td>
              <td className="px-3 py-2">{i.qty}</td>
              <td className="px-3 py-2">{fmtMoney(i.unitPrice)}</td>
              <td className="px-3 py-2">{fmtMoney(i.discount)}</td>
              <td className="px-3 py-2 font-medium">{fmtMoney(i.lineTotal)}</td>
              <td className="px-3 py-2 text-red-600 font-medium">{i.returnedQty > 0 ? `-${i.returnedQty}` : ''}</td>
              <td className="px-3 py-2 text-xs text-slate-400">{i.returnedQty > 0 ? '✓' : ''}</td>
            </tr>
          ))}
        </Table>
        <div className="flex justify-end gap-6 mt-4 text-sm">
          <span className="text-slate-500">{t('pos.subtotal')}: <b>{fmtMoney(inv.subtotal)}</b></span>
          <span className="text-slate-500">{t('pos.discount')}: <b>{fmtMoney(inv.discount)}</b></span>
          <span className="text-slate-500">{t('pos.tax')}: <b>{fmtMoney(inv.tax)}</b></span>
          <span className="text-lg font-bold">{t('pos.total')}: <span className="text-brand-700">{fmtMoney(inv.total)}</span></span>
          <span className="text-slate-500">{t('pos.amountPaid')}: <b>{fmtMoney(inv.amountPaid)}</b></span>
          <span className="text-slate-500">{t('pos.change')}: <b>{fmtMoney(inv.changeDue)}</b></span>
        </div>
      </Card>

      {returns.length > 0 && (
        <Card title={t('returns.title')}>
          <Table head={[t('returns.returnNumber'), t('common.date'), t('common.total'), t('common.status')]}>
            {returns.map((r) => (
              <tr key={r.id} className="border-b border-slate-100">
                <td className="px-3 py-2 font-mono text-xs">{r.returnNumber}</td>
                <td className="px-3 py-2 text-sm">{fmtDateTime(r.createdAt)}</td>
                <td className="px-3 py-2 font-medium text-red-600">{fmtMoney(r.refundAmount)}</td>
                <td className="px-3 py-2"><Badge color="green">completed</Badge></td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </div>
  )
}
