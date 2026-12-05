import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { Category } from '@shared/types'
import { Button, Input, Select, Field, Card, Spinner } from '../components/ui'
import { Plus, X } from 'lucide-react'

export default function ProductFormPage() {
  const { id } = useParams()
  const { t, toast } = useApp()
  const { i18n } = useTranslation()
  const navigate = useNavigate()
  const [categories, setCategories] = useState<Category[]>([])
  const [units, setUnits] = useState<{ code: string; nameAr: string; nameEn: string }[]>([])
  const [loading, setLoading] = useState(!!id)
  const [saving, setSaving] = useState(false)
  const [barcodes, setBarcodes] = useState<string[]>([''])
  const [form, setForm] = useState({
    nameAr: '', nameEn: '', sku: '', categoryId: '', unit: 'piece',
    purchasePrice: 0, sellingPrice: 0, minStock: 0, isDecimal: false,
    expiryDate: '', description: ''
  })

  useEffect(() => {
    api.products.categories().then(setCategories).catch(() => {})
    api.products.units().then(setUnits).catch(() => {})
    if (id) {
      api.products.get(Number(id)).then((p) => {
        if (!p) { toast('error', t('errors.notFound')); navigate('/products'); return }
        setForm({
          nameAr: p.nameAr, nameEn: p.nameEn ?? '', sku: p.sku ?? '',
          categoryId: p.categoryId ? String(p.categoryId) : '', unit: p.unit,
          purchasePrice: p.purchasePrice, sellingPrice: p.sellingPrice,
          minStock: p.minStock, isDecimal: p.isDecimal,
          expiryDate: p.expiryDate ?? '', description: p.description ?? ''
        })
        setBarcodes(p.barcodes.length ? p.barcodes : [''])
        setLoading(false)
      }).catch((e) => { toast('error', e.message); navigate('/products') })
    }
  }, [id])

  const set = (k: string, v: unknown) => setForm((f) => ({ ...f, [k]: v }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const payload = {
        nameAr: form.nameAr, nameEn: form.nameEn || null, sku: form.sku || null,
        categoryId: form.categoryId ? Number(form.categoryId) : null, unit: form.unit,
        purchasePrice: Number(form.purchasePrice) || 0, sellingPrice: Number(form.sellingPrice) || 0,
        minStock: Number(form.minStock) || 0, isDecimal: form.isDecimal,
        expiryDate: form.expiryDate || null, description: form.description || null,
        barcodes: barcodes.map((b) => b.trim()).filter(Boolean)
      }
      if (id) await api.products.update(Number(id), payload)
      else await api.products.create(payload)
      toast('success', t('common.success'))
      navigate('/products')
    } catch (err) { toast('error', (err as Error).message) } finally { setSaving(false) }
  }

  if (loading) return <Spinner />
  const lang = i18n.language

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-slate-800">{id ? t('products.edit') : t('products.add')}</h1>
      <Card>
        <form onSubmit={submit} className="grid md:grid-cols-2 gap-4">
          <Field label={t('products.nameAr')} required><Input value={form.nameAr} onChange={(e) => set('nameAr', e.target.value)} required /></Field>
          <Field label={t('products.nameEn')}><Input value={form.nameEn} onChange={(e) => set('nameEn', e.target.value)} /></Field>
          <Field label={t('products.sku')}><Input value={form.sku} onChange={(e) => set('sku', e.target.value)} /></Field>
          <Field label={t('products.category')}>
            <Select value={form.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
              <option value="">{t('products.noCategory')}</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{lang === 'ar' ? c.nameAr : (c.nameEn || c.nameAr)}</option>)}
            </Select>
          </Field>
          <Field label={t('products.unit')} required>
            <Select value={form.unit} onChange={(e) => set('unit', e.target.value)}>
              {units.map((u) => <option key={u.code} value={u.code}>{lang === 'ar' ? u.nameAr : u.nameEn}</option>)}
            </Select>
          </Field>
          <Field label={t('products.expiryDate')}><Input type="date" value={form.expiryDate} onChange={(e) => set('expiryDate', e.target.value)} /></Field>
          <Field label={t('products.purchasePrice')}><Input type="number" min="0" step="0.01" value={form.purchasePrice} onChange={(e) => set('purchasePrice', e.target.value)} /></Field>
          <Field label={t('products.sellingPrice')} required><Input type="number" min="0" step="0.01" value={form.sellingPrice} onChange={(e) => set('sellingPrice', e.target.value)} required /></Field>
          <Field label={t('products.minStock')}><Input type="number" min="0" step="any" value={form.minStock} onChange={(e) => set('minStock', e.target.value)} /></Field>
          <div className="md:col-span-2">
            <Field label={t('products.barcodes')}>
              <div className="space-y-2">
                {barcodes.map((b, i) => (
                  <div key={i} className="flex gap-2">
                    <Input value={b} onChange={(e) => setBarcodes((arr) => arr.map((x, j) => j === i ? e.target.value : x))} placeholder={t('products.barcode')} />
                    {barcodes.length > 1 && <Button type="button" variant="ghost" onClick={() => setBarcodes((arr) => arr.filter((_, j) => j !== i))}><X size={16} /></Button>}
                  </div>
                ))}
                <Button type="button" variant="secondary" size="sm" onClick={() => setBarcodes((arr) => [...arr, ''])}><Plus size={14} /> {t('common.add')}</Button>
              </div>
            </Field>
          </div>
          <div className="md:col-span-2">
            <Field label={t('products.description')}><Input value={form.description} onChange={(e) => set('description', e.target.value)} /></Field>
          </div>
          <label className="md:col-span-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.isDecimal} onChange={(e) => set('isDecimal', e.target.checked)} />
            {t('products.decimalQty')}
          </label>
          <div className="md:col-span-2 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => navigate('/products')}>{t('common.cancel')}</Button>
            <Button type="submit" disabled={saving}>{saving ? t('common.loading') : t('common.save')}</Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
