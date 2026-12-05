import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { PurchaseInvoice } from '@shared/types'
import { Button, Card, Table, Badge, Spinner, ConfirmDialog } from '../components/ui'

export default function PurchaseDetailPage() {
  const { id } = useParams()
  const { t, hasPerm, toast, fmtMoney, fmtDateTime } = useApp()
  const { i18n } = useTranslation()
  const navigate = useNavigate()
  const [inv, setInv] = useState<PurchaseInvoice | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = () => api.purchases.get(Number(id)).then(setInv).catch((e) => toast('error', e.message))
  useEffect(() => { load() }, [id])

  if (!inv) return <Spinner />
  const lang = i18n.language

  const confirm = async () => {
    setBusy(true)
    try { await api.purchases.confirm(inv.id); toast('success', t('common.success')); load() }
    catch (e) { toast('error', (e as Error).message) } finally { setBusy(false); setConfirmOpen(false) }
  }

  const del = async () => {
    try { await api.purchases.remove(inv.id); navigate('/purchases') } catch (e) { toast('error', (e as Error).message) }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800">{t('purchases.invoice')} {inv.invoiceNumber}</h1>
        <Badge color={inv.status === 'confirmed' ? 'green' : 'amber'}>{inv.status === 'confirmed' ? t('purchases.confirmed') : t('purchases.draft')}</Badge>
      </div>

      <Card>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm mb-4">
          <div><div className="text-slate-500">{t('purchases.supplier')}</div><div className="font-medium">{inv.supplierName || t('purchases.noSupplier')}</div></div>
          <div><div className="text-slate-500">{t('common.date')}</div><div>{fmtDateTime(inv.createdAt)}</div></div>
          <div><div className="text-slate-500">{t('purchases.paid')}</div><div>{fmtMoney(inv.paidAmount)}</div></div>
          <div><div className="text-slate-500">{t('common.notes')}</div><div>{inv.notes}</div></div>
        </div>
        <Table head={[t('purchases.item'), t('purchases.qty'), t('purchases.unitCost'), t('purchases.discount'), t('common.total')]}>
          {inv.items.map((i) => (
            <tr key={i.id} className="border-b border-slate-100">
              <td className="px-3 py-2">{lang === 'ar' ? (i.productNameAr || '') : (i.productNameEn || i.productNameAr || '')}</td>
              <td className="px-3 py-2">{i.qty}</td>
              <td className="px-3 py-2">{fmtMoney(i.unitCost)}</td>
              <td className="px-3 py-2">{fmtMoney(i.discount)}</td>
              <td className="px-3 py-2 font-medium">{fmtMoney(i.lineTotal)}</td>
            </tr>
          ))}
        </Table>
        <div className="flex justify-end gap-6 mt-4 text-sm">
          <span className="text-slate-500">{t('purchases.subtotal')}: <b>{fmtMoney(inv.subtotal)}</b></span>
          <span className="text-slate-500">{t('purchases.discount')}: <b>{fmtMoney(inv.discount)}</b></span>
          <span className="text-slate-500">{t('purchases.tax')}: <b>{fmtMoney(inv.tax)}</b></span>
          <span className="text-lg font-bold">{t('common.total')}: <span className="text-brand-700">{fmtMoney(inv.total)}</span></span>
        </div>
      </Card>

      {hasPerm('purchases.manage') && inv.status === 'draft' && (
        <div className="flex gap-2 justify-end">
          <Button variant="danger" onClick={del}>{t('common.delete')}</Button>
          <Button onClick={() => setConfirmOpen(true)} disabled={busy}>{t('purchases.confirm')}</Button>
        </div>
      )}

      <ConfirmDialog open={confirmOpen} message={t('purchases.confirmInvoice')} onConfirm={confirm} onCancel={() => setConfirmOpen(false)} />
    </div>
  )
}
