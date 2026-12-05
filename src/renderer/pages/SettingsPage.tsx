import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { SettingsData } from '@shared/types'
import { Button, Input, Select, Field, Card } from '../components/ui'
import i18n from '../i18n'

export default function SettingsPage() {
  const { t, toast, refreshSettings } = useApp()
  const { i18n: i18nInst } = useTranslation()
  const [s, setS] = useState<SettingsData | null>(null)
  const [newMethod, setNewMethod] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => { api.settings.get().then(setS).catch(() => {}) }, [])

  if (!s) return <div className="text-slate-400">{t('common.loading')}</div>
  const set = <K extends keyof SettingsData>(k: K, v: SettingsData[K]) => setS({ ...s, [k]: v })

  const save = async () => {
    setSaving(true)
    try {
      const saved = await api.settings.save(s)
      setS(saved)
      await refreshSettings()
      await i18n.changeLanguage(saved.language)
      localStorage.setItem('lili.lang', saved.language)
      document.documentElement.dir = saved.language === 'ar' ? 'rtl' : 'ltr'
      toast('success', t('settings.saved'))
    } catch (e) { toast('error', (e as Error).message) } finally { setSaving(false) }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold text-slate-800">{t('settings.title')}</h1>

      <Card title={t('settings.store')}>
        <div className="grid md:grid-cols-2 gap-4">
          <Field label={t('settings.storeNameAr')}><Input value={s.storeNameAr} onChange={(e) => set('storeNameAr', e.target.value)} /></Field>
          <Field label={t('settings.storeNameEn')}><Input value={s.storeNameEn} onChange={(e) => set('storeNameEn', e.target.value)} /></Field>
          <Field label={t('settings.storeAddress')}><Input value={s.storeAddress} onChange={(e) => set('storeAddress', e.target.value)} /></Field>
          <Field label={t('settings.storePhone')}><Input value={s.storePhone} onChange={(e) => set('storePhone', e.target.value)} /></Field>
        </div>
      </Card>

      <Card title={t('settings.receipt')}>
        <div className="grid md:grid-cols-2 gap-4">
          <Field label={t('settings.receiptFooter')}><Input value={s.receiptFooter} onChange={(e) => set('receiptFooter', e.target.value)} /></Field>
          <Field label={t('settings.receiptWidth')}>
            <Select value={s.receiptWidth} onChange={(e) => set('receiptWidth', Number(e.target.value) as 58 | 80)}>
              <option value={58}>58mm</option><option value={80}>80mm</option>
            </Select>
          </Field>
          <div className="md:col-span-2">
            <Field label={t('settings.paymentMethods')}>
              <div className="flex flex-wrap gap-2 items-center">
                {s.paymentMethods.map((m) => (
                  <span key={m} className="bg-slate-100 px-3 py-1 rounded-full text-sm flex items-center gap-2">
                    {m}
                    <button onClick={() => set('paymentMethods', s.paymentMethods.filter((x) => x !== m))} className="text-red-500">×</button>
                  </span>
                ))}
                <Input value={newMethod} onChange={(e) => setNewMethod(e.target.value)} placeholder={t('settings.addMethod')} className="w-40" />
                <Button size="sm" variant="secondary" onClick={() => { if (newMethod.trim()) { set('paymentMethods', [...s.paymentMethods, newMethod.trim()]); setNewMethod('') } }}>{t('common.add')}</Button>
              </div>
            </Field>
          </div>
        </div>
      </Card>

      <Card title={t('settings.inventory')}>
        <div className="grid md:grid-cols-2 gap-4">
          <Field label={t('settings.lowStockDefault')}><Input type="number" min="0" step="any" value={s.lowStockDefault} onChange={(e) => set('lowStockDefault', parseFloat(e.target.value) || 0)} /></Field>
          <label className="flex items-center gap-2 text-sm mt-6"><input type="checkbox" checked={s.allowNegativeStock} onChange={(e) => set('allowNegativeStock', e.target.checked)} /> {t('settings.allowNegative')}</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.allowCashierReturns} onChange={(e) => set('allowCashierReturns', e.target.checked)} /> {t('settings.allowReturns')}</label>
        </div>
      </Card>

      <Card title={t('settings.tax')}>
        <div className="grid md:grid-cols-2 gap-4">
          <Field label={t('settings.taxRate')}><Input type="number" min="0" max="100" step="0.01" value={s.taxRate} onChange={(e) => set('taxRate', parseFloat(e.target.value) || 0)} /></Field>
          <Field label={t('settings.taxName')}><Input value={s.taxName} onChange={(e) => set('taxName', e.target.value)} /></Field>
        </div>
      </Card>

      <Card title={t('settings.backup')}>
        <div className="grid md:grid-cols-2 gap-4">
          <Field label={t('settings.backupPath')}><Input value={s.backupPath} onChange={(e) => set('backupPath', e.target.value)} placeholder="C:\Backups" /></Field>
          <Field label={t('settings.backupFrequency')}>
            <Select value={s.backupFrequency} onChange={(e) => set('backupFrequency', e.target.value as never)}>
              <option value="daily">{t('settings.daily')}</option>
              <option value="weekly">{t('settings.weekly')}</option>
              <option value="monthly">{t('settings.monthly')}</option>
              <option value="manual">{t('settings.manual')}</option>
            </Select>
          </Field>
          <Field label={t('settings.backupRetention')}><Input type="number" min="1" value={s.backupRetention} onChange={(e) => set('backupRetention', parseInt(e.target.value) || 30)} /></Field>
        </div>
      </Card>

      <Card title={t('settings.dateTime')}>
        <div className="grid md:grid-cols-3 gap-4">
          <Field label={t('settings.language')}>
            <Select value={s.language} onChange={(e) => set('language', e.target.value as 'ar' | 'en')}>
              <option value="ar">{t('common.arabic')}</option>
              <option value="en">{t('common.english')}</option>
            </Select>
          </Field>
          <Field label={t('settings.currency')}>
            <div className="flex gap-2">
              <Input value={s.currency} onChange={(e) => set('currency', e.target.value)} className="w-24" />
              <Input value={s.currencySymbol} onChange={(e) => set('currencySymbol', e.target.value)} className="w-24" />
            </div>
          </Field>
          <Field label={t('settings.timeFormat')}>
            <Select value={s.timeFormat} onChange={(e) => set('timeFormat', e.target.value as '12h' | '24h')}>
              <option value="24h">{t('settings.24h')}</option>
              <option value="12h">{t('settings.12h')}</option>
            </Select>
          </Field>
        </div>
      </Card>

      <div className="flex justify-end">
        <Button size="lg" onClick={save} disabled={saving}>{saving ? t('common.loading') : t('common.save')}</Button>
      </div>
    </div>
  )
}
