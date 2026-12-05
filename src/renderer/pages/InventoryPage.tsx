import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { StockMovement, Product } from '@shared/types'
import { Button, Input, Select, Card, Table, Badge, Spinner, Modal, Field, ConfirmDialog } from '../components/ui'
import { PackagePlus, SlidersHorizontal, AlertTriangle } from 'lucide-react'

export default function InventoryPage() {
  const { t, hasPerm, toast } = useApp()
  const { i18n } = useTranslation()
  const [tab, setTab] = useState<'movements' | 'alerts' | 'adjust'>('movements')
  const [movements, setMovements] = useState<{ rows: StockMovement[]; total: number } | null>(null)
  const [alerts, setAlerts] = useState<{ lowStock: Product[]; outOfStock: Product[]; expiringSoon: Product[] } | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [valuation, setValuation] = useState<{ totalValue: number; byCategory: { name: string; value: number }[] } | null>(null)
  const [typeFilter, setTypeFilter] = useState('')
  const [showAdjust, setShowAdjust] = useState(false)
  const [showReceive, setShowReceive] = useState(false)
  const [adjustForm, setAdjustForm] = useState({ productId: '', newQty: 0, reason: '', type: 'adjustment' as 'adjustment' | 'damage' | 'expiry' })
  const [receiveForm, setReceiveForm] = useState({ productId: '', qty: 1, unitCost: '', reason: '' })
  const [busy, setBusy] = useState(false)

  const load = () => {
    api.inventory.movements({ type: typeFilter || undefined, pageSize: 100 }).then(setMovements).catch((e) => toast('error', e.message))
    api.inventory.alerts().then(setAlerts).catch(() => {})
    api.inventory.valuation().then(setValuation).catch(() => {})
    api.products.list({ pageSize: 500 }).then((r) => setProducts(r.rows)).catch(() => {})
  }
  useEffect(() => { load() }, [typeFilter])

  const productName = (p: { productNameAr?: string; productNameEn?: string }) =>
    i18n.language === 'ar' ? (p.productNameAr || '') : (p.productNameEn || p.productNameAr || '')

  const submitAdjust = async () => {
    setBusy(true)
    try {
      await api.inventory.adjust({ productId: Number(adjustForm.productId), newQty: Number(adjustForm.newQty), reason: adjustForm.reason, type: adjustForm.type })
      toast('success', t('common.success')); setShowAdjust(false); load()
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }

  const submitReceive = async () => {
    setBusy(true)
    try {
      await api.inventory.receive({ productId: Number(receiveForm.productId), qty: Number(receiveForm.qty), unitCost: receiveForm.unitCost ? Number(receiveForm.unitCost) : undefined, reason: receiveForm.reason || null })
      toast('success', t('common.success')); setShowReceive(false); load()
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }

  const movementTypes = ['purchase', 'sale', 'sale_return', 'adjustment', 'damage', 'expiry', 'initial']

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-800">{t('inventory.title')}</h1>
        <div className="flex gap-2">
          {hasPerm('inventory.adjust') && <>
            <Button variant="secondary" onClick={() => setShowReceive(true)}><PackagePlus size={16} /> {t('inventory.receive')}</Button>
            <Button onClick={() => setShowAdjust(true)}><SlidersHorizontal size={16} /> {t('inventory.adjust')}</Button>
          </>}
        </div>
      </div>

      <div className="flex gap-2">
        {(['movements', 'alerts'] as const).map((k) => (
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === k ? 'bg-brand-600 text-white' : 'bg-white border text-slate-600'}`}>
            {k === 'movements' ? t('inventory.movements') : t('inventory.alerts')}
          </button>
        ))}
      </div>

      {tab === 'alerts' && alerts && (
        <div className="grid md:grid-cols-3 gap-4">
          <Card title={<span className="text-amber-600 flex items-center gap-2"><AlertTriangle size={16} /> {t('products.lowStock')}</span>}>
            <div className="space-y-1 max-h-72 overflow-auto">
              {alerts.lowStock.map((p) => <div key={p.id} className="flex justify-between text-sm"><span>{i18n.language === 'ar' ? p.nameAr : (p.nameEn || p.nameAr)}</span><span className="font-bold text-amber-600">{p.stockQty} / {p.minStock}</span></div>)}
              {!alerts.lowStock.length && <div className="text-slate-400 text-sm">{t('common.noData')}</div>}
            </div>
          </Card>
          <Card title={<span className="text-red-600 flex items-center gap-2"><AlertTriangle size={16} /> {t('products.outOfStock')}</span>}>
            <div className="space-y-1 max-h-72 overflow-auto">
              {alerts.outOfStock.map((p) => <div key={p.id} className="flex justify-between text-sm"><span>{i18n.language === 'ar' ? p.nameAr : (p.nameEn || p.nameAr)}</span><span className="font-bold text-red-600">{p.stockQty}</span></div>)}
              {!alerts.outOfStock.length && <div className="text-slate-400 text-sm">{t('common.noData')}</div>}
            </div>
          </Card>
          <Card title={t('inventory.expiringSoon')}>
            <div className="space-y-1 max-h-72 overflow-auto">
              {alerts.expiringSoon.map((p) => <div key={p.id} className="flex justify-between text-sm"><span>{i18n.language === 'ar' ? p.nameAr : (p.nameEn || p.nameAr)}</span><span className="font-bold text-red-600">{p.expiryDate}</span></div>)}
              {!alerts.expiringSoon.length && <div className="text-slate-400 text-sm">{t('common.noData')}</div>}
            </div>
          </Card>
        </div>
      )}

      {tab === 'movements' && (
        <Card>
          <div className="flex gap-2 mb-4">
            <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="w-48">
              <option value="">{t('common.all')}</option>
              {movementTypes.map((m) => <option key={m} value={m}>{t(`inventory.${m === 'sale_return' ? 'saleReturn' : m}`)}</option>)}
            </Select>
          </div>
          {!movements ? <Spinner /> : (
            <Table head={[t('common.name'), t('inventory.type'), t('inventory.prevQty'), t('inventory.change'), t('inventory.newQty'), t('inventory.reason'), t('inventory.user'), t('common.date')]}>
              {movements.rows.map((m) => (
                <tr key={m.id} className="border-b border-slate-100">
                  <td className="px-3 py-2">{productName(m)}</td>
                  <td className="px-3 py-2"><Badge color={m.qtyChange > 0 ? 'green' : 'red'}>{m.type}</Badge></td>
                  <td className="px-3 py-2">{m.prevQty}</td>
                  <td className="px-3 py-2 font-medium">{m.qtyChange > 0 ? '+' : ''}{m.qtyChange}</td>
                  <td className="px-3 py-2 font-bold">{m.newQty}</td>
                  <td className="px-3 py-2 text-xs text-slate-500 max-w-40 truncate">{m.reason}</td>
                  <td className="px-3 py-2 text-xs">{m.userName}</td>
                  <td className="px-3 py-2 text-xs text-slate-500">{new Date(m.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {/* Adjust modal */}
      <Modal open={showAdjust} onClose={() => setShowAdjust(false)} title={t('inventory.adjustTitle')}>
        <div className="space-y-4">
          <Field label={t('products.title')} required>
            <Select value={adjustForm.productId} onChange={(e) => setAdjustForm({ ...adjustForm, productId: e.target.value })}>
              <option value="">—</option>
              {products.map((p) => <option key={p.id} value={p.id}>{i18n.language === 'ar' ? p.nameAr : (p.nameEn || p.nameAr)} ({p.stockQty})</option>)}
            </Select>
          </Field>
          <Field label={t('inventory.setNewQty')} required>
            <Input type="number" step="any" value={adjustForm.newQty} onChange={(e) => setAdjustForm({ ...adjustForm, newQty: parseFloat(e.target.value) || 0 })} />
          </Field>
          <Field label={t('inventory.movementType')} required>
            <Select value={adjustForm.type} onChange={(e) => setAdjustForm({ ...adjustForm, type: e.target.value as never })}>
              <option value="adjustment">{t('inventory.adjustment')}</option>
              <option value="damage">{t('inventory.damage')}</option>
              <option value="expiry">{t('inventory.expiry')}</option>
            </Select>
          </Field>
          <Field label={t('inventory.reason')} required>
            <Input value={adjustForm.reason} onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowAdjust(false)}>{t('common.cancel')}</Button>
            <Button onClick={submitAdjust} disabled={busy || !adjustForm.productId || !adjustForm.reason}>{t('common.confirm')}</Button>
          </div>
        </div>
      </Modal>

      {/* Receive modal */}
      <Modal open={showReceive} onClose={() => setShowReceive(false)} title={t('inventory.receiveTitle')}>
        <div className="space-y-4">
          <Field label={t('products.title')} required>
            <Select value={receiveForm.productId} onChange={(e) => setReceiveForm({ ...receiveForm, productId: e.target.value })}>
              <option value="">—</option>
              {products.map((p) => <option key={p.id} value={p.id}>{i18n.language === 'ar' ? p.nameAr : (p.nameEn || p.nameAr)} ({p.stockQty})</option>)}
            </Select>
          </Field>
          <Field label={t('inventory.addQty')} required>
            <Input type="number" min="0" step="any" value={receiveForm.qty} onChange={(e) => setReceiveForm({ ...receiveForm, qty: parseFloat(e.target.value) || 0 })} />
          </Field>
          <Field label={t('inventory.unitCost')}>
            <Input type="number" min="0" step="0.01" value={receiveForm.unitCost} onChange={(e) => setReceiveForm({ ...receiveForm, unitCost: e.target.value })} />
          </Field>
          <Field label={t('inventory.reason')}>
            <Input value={receiveForm.reason} onChange={(e) => setReceiveForm({ ...receiveForm, reason: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowReceive(false)}>{t('common.cancel')}</Button>
            <Button onClick={submitReceive} disabled={busy || !receiveForm.productId}>{t('common.confirm')}</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
