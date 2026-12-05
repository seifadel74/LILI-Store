import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { Expense } from '@shared/types'
import { Button, Input, Select, Field, Card, Table, Spinner, Modal } from '../components/ui'
import { Plus } from 'lucide-react'

const CATS = ['electricity', 'water', 'rent', 'salaries', 'transportation', 'maintenance', 'supplies', 'other']

export default function ExpensesPage() {
  const { t, hasPerm, toast, fmtMoney } = useApp()
  const { i18n } = useTranslation()
  const [data, setData] = useState<{ rows: Expense[]; total: number } | null>(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [cat, setCat] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ category: 'other', description: '', amount: 0, paymentMethod: 'cash', expenseDate: new Date().toISOString().slice(0, 10), notes: '' })
  const [busy, setBusy] = useState(false)

  const load = () => api.expenses.list({ from: from || undefined, to: to || undefined, category: cat || undefined, pageSize: 200 }).then(setData).catch((e) => toast('error', e.message))
  useEffect(() => { load() }, [from, to, cat])

  const save = async () => {
    setBusy(true)
    try {
      await api.expenses.create({ ...form, amount: Number(form.amount), paymentMethod: form.paymentMethod || null, notes: form.notes || null })
      toast('success', t('common.success')); setShowForm(false); load()
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }

  if (!data) return <Spinner />
  const lang = i18n.language
  const catLabel = (c: string) => t(`expenses.${c}`)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-800">{t('expenses.title')}</h1>
        {hasPerm('expenses.manage') && <Button onClick={() => setShowForm(true)}><Plus size={16} /> {t('expenses.add')}</Button>}
      </div>
      <Card>
        <div className="flex flex-wrap gap-3 mb-4">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
          <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-44">
            <option value="">{t('common.all')}</option>
            {CATS.map((c) => <option key={c} value={c}>{catLabel(c)}</option>)}
          </Select>
        </div>
        <Table head={[t('expenses.date'), t('expenses.category'), t('expenses.description'), t('pos.paymentMethod'), t('common.total'), t('common.actions')]}>
          {data.rows.map((e) => (
            <tr key={e.id} className="border-b border-slate-100">
              <td className="px-3 py-2 text-sm">{e.expenseDate}</td>
              <td className="px-3 py-2"><span className="bg-slate-100 px-2 py-0.5 rounded text-xs">{catLabel(e.category)}</span></td>
              <td className="px-3 py-2">{e.description}</td>
              <td className="px-3 py-2 text-sm">{e.paymentMethod}</td>
              <td className="px-3 py-2 font-bold text-red-600">{fmtMoney(e.amount)}</td>
              <td className="px-3 py-2">
                {hasPerm('expenses.manage') && <Button size="sm" variant="danger" onClick={async () => { try { await api.expenses.remove(e.id); load() } catch (err) { toast('error', (err as Error).message) } }}>{t('common.delete')}</Button>}
              </td>
            </tr>
          ))}
          {!data.rows.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-400">{t('common.noData')}</td></tr>}
        </Table>
      </Card>

      <Modal open={showForm} onClose={() => setShowForm(false)} title={t('expenses.add')}>
        <div className="space-y-3">
          <Field label={t('expenses.category')} required>
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {CATS.map((c) => <option key={c} value={c}>{catLabel(c)}</option>)}
            </Select>
          </Field>
          <Field label={t('expenses.description')} required><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('expenses.amount')} required><Input type="number" min="0" step="0.01" value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: parseFloat(e.target.value) || 0 })} /></Field>
            <Field label={t('expenses.date')} required><Input type="date" value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} /></Field>
          </div>
          <Field label={t('pos.paymentMethod')}>
            <Select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>
              <option value="cash">{t('pos.cash')}</option><option value="card">{t('pos.card')}</option><option value="bank">Bank</option>
            </Select>
          </Field>
          <Field label={t('common.notes')}><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowForm(false)}>{t('common.cancel')}</Button>
            <Button onClick={save} disabled={busy || !form.description || form.amount <= 0}>{t('common.save')}</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
