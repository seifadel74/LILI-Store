import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { Supplier, Product } from '@shared/types'
import { Button, Input, Select, Field, Card, Spinner } from '../components/ui'
import { Plus, Trash2 } from 'lucide-react'

interface Line { productId: number; productName: string; qty: number; unitCost: number; discount: number }

export default function PurchaseFormPage() {
  const { t, toast, fmtMoney } = useApp()
  const { i18n } = useTranslation()
  const navigate = useNavigate()
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [lines, setLines] = useState<Line[]>([])
  const [supplierId, setSupplierId] = useState('')
  const [discount, setDiscount] = useState(0)
  const [tax, setTax] = useState(0)
  const [paid, setPaid] = useState(0)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [newLine, setNewLine] = useState({ productId: '', qty: 1, unitCost: '', discount: 0 })

  useEffect(() => {
    api.suppliers.list({ pageSize: 500 }).then((r) => setSuppliers(r.rows)).catch(() => {})
    api.products.list({ pageSize: 500 }).then((r) => setProducts(r.rows)).catch(() => {})
  }, [])

  const lang = i18n.language
  const pname = (p: Product) => lang === 'ar' ? p.nameAr : (p.nameEn || p.nameAr)

  const addLine = () => {
    const pid = Number(newLine.productId)
    const p = products.find((x) => x.id === pid)
    if (!p || !newLine.qty) return
    setLines((ls) => [...ls, {
      productId: pid,
      productName: pname(p),
      qty: Number(newLine.qty),
      unitCost: newLine.unitCost ? Number(newLine.unitCost) : p.purchasePrice,
      discount: Number(newLine.discount) || 0
    }])
    setNewLine({ productId: '', qty: 1, unitCost: '', discount: 0 })
  }

  const totals = useMemo(() => {
    const subtotal = lines.reduce((s, l) => s + l.qty * l.unitCost - l.discount, 0)
    const d = Math.min(discount, Math.max(0, subtotal))
    const total = Math.max(0, subtotal - d) + tax
    return { subtotal, discount: d, total }
  }, [lines, discount, tax])

  const submit = async (asDraft: boolean) => {
    if (!lines.length) { toast('error', t('common.required')); return }
    setBusy(true)
    try {
      const payload = {
        supplierId: supplierId ? Number(supplierId) : null,
        discount, tax, paidAmount: paid, notes: notes || null,
        items: lines.map((l) => ({ productId: l.productId, qty: l.qty, unitCost: l.unitCost, discount: l.discount }))
      }
      const inv = asDraft ? await api.purchases.createDraft(payload) : await api.purchases.create(payload)
      toast('success', t('common.success'))
      navigate(`/purchases/${inv.id}`)
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-slate-800">{t('purchases.new')}</h1>
      <Card>
        <div className="grid md:grid-cols-4 gap-4 mb-6">
          <Field label={t('purchases.supplier')}>
            <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">{t('purchases.noSupplier')}</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label={t('purchases.discount')}><Input type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(parseFloat(e.target.value) || 0)} /></Field>
          <Field label={t('purchases.tax')}><Input type="number" min="0" step="0.01" value={tax} onChange={(e) => setTax(parseFloat(e.target.value) || 0)} /></Field>
          <Field label={t('purchases.paid')}><Input type="number" min="0" step="0.01" value={paid} onChange={(e) => setPaid(parseFloat(e.target.value) || 0)} /></Field>
        </div>

        <h3 className="font-semibold mb-2">{t('purchases.items')}</h3>
        <div className="grid grid-cols-12 gap-2 mb-2 text-sm text-slate-500">
          <div className="col-span-5">{t('purchases.item')}</div>
          <div className="col-span-2">{t('purchases.qty')}</div>
          <div className="col-span-2">{t('purchases.unitCost')}</div>
          <div className="col-span-2">{t('purchases.discount')}</div>
          <div className="col-span-1"></div>
        </div>
        <div className="space-y-2 mb-3">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-12 gap-2 items-center bg-slate-50 rounded-lg p-2">
              <div className="col-span-5 font-medium text-sm truncate">{l.productName}</div>
              <div className="col-span-2 text-sm">{l.qty}</div>
              <div className="col-span-2 text-sm">{fmtMoney(l.unitCost)}</div>
              <div className="col-span-2 text-sm">{fmtMoney(l.discount)}</div>
              <div className="col-span-1 flex justify-end">
                <button onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="text-red-500 p-1"><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-12 gap-2 items-end border-t pt-3">
          <div className="col-span-5">
            <Select value={newLine.productId} onChange={(e) => {
              const p = products.find((x) => x.id === Number(e.target.value))
              setNewLine({ ...newLine, productId: e.target.value, unitCost: p ? String(p.purchasePrice) : '' })
            }}>
              <option value="">{t('purchases.item')}...</option>
              {products.map((p) => <option key={p.id} value={p.id}>{pname(p)} ({p.stockQty})</option>)}
            </Select>
          </div>
          <div className="col-span-2"><Input type="number" min="0" step="any" placeholder={t('purchases.qty')} value={newLine.qty} onChange={(e) => setNewLine({ ...newLine, qty: parseFloat(e.target.value) || 0 })} /></div>
          <div className="col-span-2"><Input type="number" min="0" step="0.01" placeholder={t('purchases.unitCost')} value={newLine.unitCost} onChange={(e) => setNewLine({ ...newLine, unitCost: e.target.value })} /></div>
          <div className="col-span-2"><Input type="number" min="0" step="0.01" placeholder={t('purchases.discount')} value={newLine.discount} onChange={(e) => setNewLine({ ...newLine, discount: parseFloat(e.target.value) || 0 })} /></div>
          <div className="col-span-1"><Button size="sm" onClick={addLine} disabled={!newLine.productId}><Plus size={16} /></Button></div>
        </div>

        <div className="flex flex-wrap justify-between items-center gap-4 mt-6">
          <div className="space-y-1 text-sm">
            <div className="flex gap-6"><span className="text-slate-500">{t('purchases.subtotal')}</span><span className="font-medium">{fmtMoney(totals.subtotal)}</span></div>
            <div className="flex gap-6"><span className="text-slate-500">{t('purchases.discount')}</span><span>{fmtMoney(totals.discount)}</span></div>
            <div className="flex gap-6 text-lg font-bold"><span>{t('common.total')}</span><span className="text-brand-700">{fmtMoney(totals.total)}</span></div>
          </div>
          <Field label={t('common.notes')}><Input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-64" /></Field>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => submit(true)} disabled={busy}>{t('purchases.saveDraft')}</Button>
            <Button onClick={() => submit(false)} disabled={busy}>{t('purchases.confirm')}</Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
