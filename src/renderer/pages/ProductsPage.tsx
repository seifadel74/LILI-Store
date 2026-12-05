import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { Product, Category } from '@shared/types'
import { Button, Input, Select, Card, Table, Badge, Spinner, ConfirmDialog } from '../components/ui'
import { Plus, Upload, Download, Archive, ArchiveRestore, Search } from 'lucide-react'

export default function ProductsPage() {
  const { t, hasPerm, toast, fmtMoney } = useApp()
  const { i18n } = useTranslation()
  const [data, setData] = useState<{ rows: Product[]; total: number } | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [search, setSearch] = useState('')
  const [catId, setCatId] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null)
  const [busy, setBusy] = useState(false)

  const load = () => {
    api.products.list({ search, categoryId: catId ? Number(catId) : null, activeOnly: !showArchived, pageSize: 200 })
      .then(setData).catch((e) => toast('error', e.message))
  }
  useEffect(() => { load() }, [search, catId, showArchived])
  useEffect(() => { api.products.categories().then(setCategories).catch(() => {}) }, [])

  const doImport = async () => {
    setBusy(true)
    try {
      const r = await api.products.importCsv()
      if (r.canceled) return
      toast(r.errors.length ? 'error' : 'success', `${t('products.importResult', { imported: r.imported })}${r.errors.length ? ' — ' + r.errors.slice(0, 3).join('; ') : ''}`)
      load()
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }

  const doExport = async () => {
    try { await api.products.exportCsvFile() } catch (e) { toast('error', (e as Error).message) }
  }

  const toggleActive = async (p: Product) => {
    try {
      await api.products.setActive(p.id, !p.active)
      load()
    } catch (e) { toast('error', (e as Error).message) }
  }

  if (!data) return <Spinner />
  const lang = i18n.language

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-800">{t('products.title')} <span className="text-sm font-normal text-slate-400">({data.total})</span></h1>
        <div className="flex gap-2">
          {hasPerm('products.manage') && <>
            <Button variant="secondary" onClick={doImport} disabled={busy}><Upload size={16} /> {t('products.importCsv')}</Button>
            <Button variant="secondary" onClick={doExport}><Download size={16} /> {t('products.exportCsv')}</Button>
            <Link to="/products/new"><Button><Plus size={16} /> {t('products.add')}</Button></Link>
          </>}
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap gap-3 mb-4">
          <div className="relative flex-1 min-w-56">
            <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('common.search')} className="ps-9" />
          </div>
          <Select value={catId} onChange={(e) => setCatId(e.target.value)} className="w-48">
            <option value="">{t('products.noCategory')}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{lang === 'ar' ? c.nameAr : (c.nameEn || c.nameAr)}</option>)}
          </Select>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            {t('common.inactive')}
          </label>
        </div>

        <Table head={[t('products.nameAr'), t('products.sku'), t('products.barcode'), t('products.category'), t('products.unit'), t('products.sellingPrice'), t('products.stock'), t('common.status'), t('common.actions')]}
          >
          {data.rows.map((p) => (
            <tr key={p.id} className={`border-b border-slate-100 hover:bg-slate-50 ${!p.active ? 'opacity-50' : ''}`}>
              <td className="px-3 py-2">
                <div className="font-medium">{lang === 'ar' ? p.nameAr : (p.nameEn || p.nameAr)}</div>
                <div className="text-xs text-slate-400">{lang === 'ar' ? (p.nameEn || '') : p.nameAr}</div>
              </td>
              <td className="px-3 py-2 font-mono text-xs">{p.sku}</td>
              <td className="px-3 py-2 font-mono text-xs">{p.barcodes[0]}</td>
              <td className="px-3 py-2 text-sm">{lang === 'ar' ? p.categoryNameAr : (p.categoryNameEn || p.categoryNameAr)}</td>
              <td className="px-3 py-2 text-sm">{p.unit}</td>
              <td className="px-3 py-2 font-medium">{fmtMoney(p.sellingPrice)}</td>
              <td className="px-3 py-2">
                <span className={p.stockQty <= 0 ? 'text-red-600 font-bold' : p.stockQty <= p.minStock ? 'text-amber-600 font-bold' : ''}>
                  {p.stockQty}
                </span>
                {p.stockQty <= p.minStock && p.minStock > 0 && <Badge color={p.stockQty <= 0 ? 'red' : 'amber'}>{p.stockQty <= 0 ? t('products.outOfStock') : t('products.lowStock')}</Badge>}
              </td>
              <td className="px-3 py-2"><Badge color={p.active ? 'green' : 'slate'}>{p.active ? t('common.active') : t('common.inactive')}</Badge></td>
              <td className="px-3 py-2">
                <div className="flex gap-1">
                  {hasPerm('products.manage') && <>
                    <Link to={`/products/${p.id}`}><Button size="sm" variant="secondary">{t('common.edit')}</Button></Link>
                    <Button size="sm" variant="ghost" onClick={() => setArchiveTarget(p)}>
                      {p.active ? <Archive size={15} /> : <ArchiveRestore size={15} />}
                    </Button>
                  </>}
                </div>
              </td>
            </tr>
          ))}
          {data.rows.length === 0 && <tr><td colSpan={9} className="px-3 py-8 text-center text-slate-400">{t('common.noData')}</td></tr>}
        </Table>
      </Card>

      <ConfirmDialog
        open={!!archiveTarget}
        message={t('products.confirmArchive')}
        onConfirm={async () => { if (archiveTarget) await toggleActive(archiveTarget); setArchiveTarget(null) }}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  )
}
