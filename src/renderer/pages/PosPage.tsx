import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { PosProduct, SalesInvoice } from '@shared/types'
import { Button, Input, Card, Modal, Badge } from '../components/ui'
import { Search, Plus, Minus, Trash2, Printer, CheckCircle } from 'lucide-react'
import { saleReceiptHtml } from '../receipt'
import i18n from '../i18n'

interface CartLine {
  product: PosProduct
  qty: number
  price: number
  discount: number
}

export default function PosPage() {
  const { t } = useTranslation()
  const { fmtMoney, settings, toast } = useApp()
  const { i18n: i18nInst } = useTranslation()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PosProduct[]>([])
  const [cart, setCart] = useState<CartLine[]>([])
  const [discount, setDiscount] = useState(0)
  const [method, setMethod] = useState('cash')
  const [paid, setPaid] = useState(0)
  const [busy, setBusy] = useState(false)
  const [lastInvoice, setLastInvoice] = useState<SalesInvoice | null>(null)
  const [showReceipt, setShowReceipt] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const barcodeRef = useRef<HTMLInputElement>(null)
  const [barcodeVal, setBarcodeVal] = useState('')
  const [error, setError] = useState('')

  useEffect(() => { barcodeRef.current?.focus() }, [])

  // live product search
  useEffect(() => {
    if (!query.trim()) { setResults([]); return }
    const h = setTimeout(() => {
      api.products.searchPos(query).then(setResults).catch(() => {})
    }, 150)
    return () => clearTimeout(h)
  }, [query])

  const addProduct = (p: PosProduct, qty = 1) => {
    setError('')
    setCart((c) => {
      const found = c.find((l) => l.product.id === p.id)
      if (found) return c.map((l) => l.product.id === p.id ? { ...l, qty: l.qty + qty } : l)
      return [...c, { product: p, qty, price: p.sellingPrice, discount: 0 }]
    })
    setQuery('')
    setResults([])
    barcodeRef.current?.focus()
  }

  const scanBarcode = async () => {
    const bc = barcodeVal.trim()
    if (!bc) return
    setBarcodeVal('')
    setError('')
    try {
      const p = await api.products.byBarcode(bc)
      if (!p) {
        // try as SKU/text search single result
        const res = await api.products.searchPos(bc)
        if (res.length === 1) {
          const full = await api.products.get(res[0].id)
          if (full) { addProduct({ id: full.id, nameAr: full.nameAr, nameEn: full.nameEn ?? '', sellingPrice: full.sellingPrice, stockQty: full.stockQty, unit: full.unit } as PosProduct); return }
        }
        setError(t('pos.productNotFound'))
        return
      }
      addProduct({ id: p.id, nameAr: p.nameAr, nameEn: p.nameEn ?? '', sellingPrice: p.sellingPrice, stockQty: p.stockQty, unit: p.unit } as PosProduct)
    } catch (e) { setError((e as Error).message) }
  }

  const updateQty = (id: number, delta: number) => {
    setCart((c) => c.map((l) => {
      if (l.product.id !== id) return l
      const nq = l.qty + delta
      return nq <= 0 ? l : { ...l, qty: nq }
    }).filter((l) => l.qty > 0))
  }

  const setLineQty = (id: number, qty: number) => {
    setCart((c) => c.map((l) => l.product.id === id ? { ...l, qty: Math.max(0.001, qty) } : l).filter((l) => l.qty > 0))
  }

  const removeLine = (id: number) => setCart((c) => c.filter((l) => l.product.id !== id))
  const clearCart = () => { setCart([]); setDiscount(0); setPaid(0); setError('') }

  const totals = useMemo(() => {
    const subtotal = cart.reduce((s, l) => s + l.qty * l.price - l.discount, 0)
    const disc = Math.min(discount, Math.max(0, subtotal))
    const taxable = Math.max(0, subtotal - disc)
    const taxRate = (settings?.taxRate ?? 0) / 100
    const tax = taxable * taxRate
    const total = taxable + tax
    const change = paid - total
    return { subtotal, discount: disc, tax, total, change }
  }, [cart, discount, paid, settings])

  const methods = settings?.paymentMethods?.length ? settings.paymentMethods : ['cash', 'card']

  const checkout = async () => {
    if (!cart.length) return
    if (paid < totals.total - 0.001) { setError(`${t('pos.amountPaid')} < ${t('pos.total')}`); return }
    setBusy(true); setError('')
    try {
      const inv = await api.sales.create({
        discount,
        items: cart.map((l) => ({ productId: l.product.id, qty: l.qty, discount: l.discount })),
        payment: { method, amountPaid: paid }
      })
      setLastInvoice(inv)
      setShowReceipt(true)
      clearCart()
      toast('success', `${t('pos.saleCompleted')} - ${inv.invoiceNumber}`)
    } catch (e) {
      setError((e as Error).message)
    } finally { setBusy(false) }
  }

  const printReceipt = async () => {
    if (!lastInvoice) return
    try {
      await api.print.receipt(saleReceiptHtml(lastInvoice, settings, i18nInst.language))
    } catch (e) { toast('error', (e as Error).message) }
  }

  return (
    <div className="h-full flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">{t('pos.title')}</h1>
        <Button variant="secondary" onClick={clearCart}>{t('pos.clearCart')}</Button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-2 text-sm">{error}</div>}

      <div className="flex-1 grid lg:grid-cols-5 gap-4 min-h-0">
        {/* Products panel */}
        <div className="lg:col-span-3 flex flex-col gap-3 min-h-0">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input
                ref={barcodeRef}
                value={barcodeVal}
                onChange={(e) => setBarcodeVal(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); scanBarcode() } }}
                placeholder={t('pos.scanOrSearch')}
                className="ps-10"
              />
              <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
            </div>
            <Input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('pos.search')}
              className="flex-1"
            />
          </div>

          <div className="flex-1 overflow-auto bg-white rounded-xl border border-slate-200">
            {results.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {results.map((p) => (
                  <button key={p.id} onClick={() => addProduct(p)} className="w-full flex items-center justify-between px-4 py-3 hover:bg-brand-50 text-start">
                    <div>
                      <div className="font-medium text-slate-800">{p.nameAr} {p.nameEn && <span className="text-slate-400 text-sm">{p.nameEn}</span>}</div>
                      <div className="text-xs text-slate-500">{p.barcode || p.unit} • {t('pos.qty')}: {p.stockQty}</div>
                    </div>
                    <div className="font-bold text-brand-700">{fmtMoney(p.sellingPrice)}</div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-400">{t('pos.empty')}</div>
            )}
          </div>
        </div>

        {/* Cart panel */}
        <Card className="lg:col-span-2 flex flex-col min-h-0" title={t('pos.cart')}>
          <div className="flex-1 overflow-auto -mx-2 px-2">
            {cart.length === 0 && <div className="text-slate-400 text-center py-8">{t('pos.empty')}</div>}
            <div className="space-y-2">
              {cart.map((l) => (
                <div key={l.product.id} className="border border-slate-200 rounded-lg p-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-sm truncate">{l.product.nameAr}</div>
                      <div className="text-xs text-slate-500">{fmtMoney(l.price)}</div>
                    </div>
                    <button onClick={() => removeLine(l.product.id)} className="text-red-500 hover:text-red-700 p-1"><Trash2 size={15} /></button>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <button onClick={() => updateQty(l.product.id, -1)} className="p-1 rounded bg-slate-100 hover:bg-slate-200"><Minus size={14} /></button>
                    <input
                      type="number" min="0" step="any" value={l.qty}
                      onChange={(e) => setLineQty(l.product.id, parseFloat(e.target.value) || 0)}
                      className="w-16 text-center border rounded px-1 py-0.5 text-sm"
                    />
                    <button onClick={() => updateQty(l.product.id, 1)} className="p-1 rounded bg-slate-100 hover:bg-slate-200"><Plus size={14} /></button>
                    <input
                      type="number" min="0" step="0.01" value={l.discount}
                      onChange={(e) => setCart((c) => c.map((x) => x.product.id === l.product.id ? { ...x, discount: Math.max(0, parseFloat(e.target.value) || 0) } : x))}
                      placeholder={t('pos.discount')}
                      className="w-20 text-center border rounded px-1 py-0.5 text-sm"
                    />
                    <span className="ms-auto font-semibold text-sm">{fmtMoney(l.qty * l.price - l.discount)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3 mt-2 space-y-2">
            <div className="flex justify-between text-sm"><span className="text-slate-500">{t('pos.subtotal')}</span><span>{fmtMoney(totals.subtotal)}</span></div>
            <div className="flex justify-between text-sm"><span className="text-slate-500">{t('pos.discount')}</span>
              <input type="number" min="0" step="0.01" value={discount} onChange={(e) => setDiscount(parseFloat(e.target.value) || 0)} className="w-24 border rounded px-2 py-1 text-sm text-end" />
            </div>
            {(settings?.taxRate ?? 0) > 0 && <div className="flex justify-between text-sm"><span className="text-slate-500">{settings?.taxName} ({settings?.taxRate}%)</span><span>{fmtMoney(totals.tax)}</span></div>}
            <div className="flex justify-between text-lg font-bold border-t pt-2"><span>{t('pos.total')}</span><span className="text-brand-700">{fmtMoney(totals.total)}</span></div>

            <div className="grid grid-cols-2 gap-2">
              <select value={method} onChange={(e) => setMethod(e.target.value)} className="border rounded-lg px-2 py-2 text-sm">
                {methods.map((m) => <option key={m} value={m}>{m === 'cash' ? t('pos.cash') : m === 'card' ? t('pos.card') : m}</option>)}
              </select>
              <input type="number" min="0" step="0.01" value={paid || ''} onChange={(e) => setPaid(parseFloat(e.target.value) || 0)} placeholder={t('pos.amountPaid')} className="border rounded-lg px-3 py-2 text-sm" />
            </div>
            <div className="flex justify-between text-sm"><span className="text-slate-500">{t('pos.change')}</span><span className={totals.change < -0.001 ? 'text-red-600 font-bold' : 'text-green-600 font-bold'}>{fmtMoney(Math.max(0, totals.change))}</span></div>
            <Button size="lg" className="w-full" onClick={checkout} disabled={busy || !cart.length}>
              {busy ? t('common.loading') : t('pos.completeSale')}
            </Button>
          </div>
        </Card>
      </div>

      {/* Receipt modal */}
      <Modal open={showReceipt} onClose={() => setShowReceipt(false)} title={t('pos.receipt')}>
        {lastInvoice && (
          <div className="space-y-3">
            <div className="text-center">
              <CheckCircle className="inline text-green-600" size={40} />
              <div className="text-xl font-bold">{lastInvoice.invoiceNumber}</div>
              <div className="text-slate-500">{fmtMoney(lastInvoice.total)}</div>
            </div>
            <div className="border rounded-lg p-3 max-h-64 overflow-auto font-mono text-xs bg-slate-50" dangerouslySetInnerHTML={{ __html: saleReceiptHtml(lastInvoice, settings, i18nInst.language) }} />
            <div className="flex gap-2">
              <Button className="flex-1" onClick={printReceipt}><Printer size={16} /> {t('common.print')}</Button>
              <Button variant="secondary" className="flex-1" onClick={() => setShowReceipt(false)}>{t('pos.newSale')}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

