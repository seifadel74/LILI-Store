import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { Supplier, SupplierPayment } from '@shared/types'

type Statement = { supplier: Supplier; purchases: { date: string; invoice: string; total: number; paid: number }[]; payments: SupplierPayment[]; balance: number }
import { Button, Input, Field, Card, Table, Badge, Spinner, Modal, ConfirmDialog } from '../components/ui'
import { Plus, Search } from 'lucide-react'

const empty = { name: '', phone: '', address: '', contactPerson: '', openingBalance: 0, notes: '' }

export default function SuppliersPage() {
  const { t, hasPerm, toast, fmtMoney } = useApp()
  const { i18n } = useTranslation()
  const [data, setData] = useState<{ rows: Supplier[]; total: number } | null>(null)
  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editTarget, setEditTarget] = useState<Supplier | null>(null)
  const [form, setForm] = useState(empty)
  const [payTarget, setPayTarget] = useState<Supplier | null>(null)
  const [payAmount, setPayAmount] = useState(0)
  const [payMethod, setPayMethod] = useState('cash')
  const [stmtTarget, setStmtTarget] = useState<Supplier | null>(null)
  const [statement, setStatement] = useState<Statement | null>(null)
  const [delTarget, setDelTarget] = useState<Supplier | null>(null)
  const [busy, setBusy] = useState(false)

  const load = () => api.suppliers.list({ search, pageSize: 200 }).then(setData).catch((e) => toast('error', e.message))
  useEffect(() => { load() }, [search])

  const openNew = () => { setEditTarget(null); setForm(empty); setShowForm(true) }
  const openEdit = (s: Supplier) => {
    setEditTarget(s)
    setForm({ name: s.name, phone: s.phone || '', address: s.address || '', contactPerson: s.contactPerson || '', openingBalance: s.openingBalance, notes: s.notes || '' })
    setShowForm(true)
  }

  const save = async () => {
    setBusy(true)
    try {
      await api.suppliers.save({ ...(editTarget ? { id: editTarget.id } : {}), ...form, openingBalance: Number(form.openingBalance) || 0 })
      toast('success', t('common.success')); setShowForm(false); load()
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }

  const pay = async () => {
    if (!payTarget) return
    setBusy(true)
    try {
      await api.suppliers.pay({ supplierId: payTarget.id, amount: payAmount, paymentMethod: payMethod })
      toast('success', t('common.success')); setPayTarget(null); load()
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }

  const viewStatement = async (s: Supplier) => {
    setStmtTarget(s)
    try { setStatement(await api.suppliers.statement(s.id)) } catch (e) { toast('error', (e as Error).message) }
  }

  const doDelete = async () => {
    if (!delTarget) return
    try { await api.suppliers.remove(delTarget.id); toast('success', t('common.success')); load() } catch (e) { toast('error', (e as Error).message) }
    setDelTarget(null)
  }

  if (!data) return <Spinner />

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-800">{t('suppliers.title')}</h1>
        {hasPerm('suppliers.manage') && <Button onClick={openNew}><Plus size={16} /> {t('suppliers.add')}</Button>}
      </div>
      <Card>
        <div className="relative mb-4 max-w-sm">
          <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('common.search')} className="ps-9" />
        </div>
        <Table head={[t('common.name'), t('common.phone'), t('suppliers.contactPerson'), t('suppliers.balance'), t('common.status'), t('common.actions')]}>
          {data.rows.map((s) => (
            <tr key={s.id} className="border-b border-slate-100 hover:bg-slate-50">
              <td className="px-3 py-2 font-medium">{s.name}</td>
              <td className="px-3 py-2">{s.phone}</td>
              <td className="px-3 py-2">{s.contactPerson}</td>
              <td className={`px-3 py-2 font-bold ${s.currentBalance > 0 ? 'text-red-600' : s.currentBalance < 0 ? 'text-green-600' : ''}`}>{fmtMoney(s.currentBalance)}</td>
              <td className="px-3 py-2"><Badge color={s.active ? 'green' : 'slate'}>{s.active ? t('common.active') : t('common.inactive')}</Badge></td>
              <td className="px-3 py-2">
                <div className="flex gap-1 flex-wrap">
                  <Button size="sm" variant="secondary" onClick={() => viewStatement(s)}>{t('suppliers.statement')}</Button>
                  {hasPerm('suppliers.manage') && <>
                    <Button size="sm" variant="secondary" onClick={() => setPayTarget(s)}>{t('suppliers.pay')}</Button>
                    <Button size="sm" variant="secondary" onClick={() => openEdit(s)}>{t('common.edit')}</Button>
                    <Button size="sm" variant="ghost" onClick={() => setDelTarget(s)}>{t('common.delete')}</Button>
                  </>}
                </div>
              </td>
            </tr>
          ))}
          {!data.rows.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-400">{t('common.noData')}</td></tr>}
        </Table>
      </Card>

      {/* Supplier form */}
      <Modal open={showForm} onClose={() => setShowForm(false)} title={editTarget ? t('suppliers.edit') : t('suppliers.add')}>
        <div className="space-y-3">
          <Field label={t('common.name')} required><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('common.phone')}><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label={t('suppliers.contactPerson')}><Input value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} /></Field>
          </div>
          <Field label={t('common.address')}><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          {!editTarget && <Field label={t('suppliers.openingBalance')}><Input type="number" step="0.01" value={form.openingBalance} onChange={(e) => setForm({ ...form, openingBalance: parseFloat(e.target.value) || 0 })} /></Field>}
          <Field label={t('common.notes')}><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowForm(false)}>{t('common.cancel')}</Button>
            <Button onClick={save} disabled={busy || !form.name}>{t('common.save')}</Button>
          </div>
        </div>
      </Modal>

      {/* Payment modal */}
      <Modal open={!!payTarget} onClose={() => setPayTarget(null)} title={t('suppliers.pay')}>
        <div className="space-y-3">
          <div className="text-sm text-slate-600">{payTarget?.name} — {t('suppliers.balance')}: <b>{payTarget ? fmtMoney(payTarget.currentBalance) : ''}</b></div>
          <Field label={t('suppliers.amount')} required><Input type="number" min="0" step="0.01" value={payAmount} onChange={(e) => setPayAmount(parseFloat(e.target.value) || 0)} /></Field>
          <Field label={t('pos.paymentMethod')}>
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm">
              <option value="cash">{t('pos.cash')}</option><option value="card">{t('pos.card')}</option><option value="bank">Bank</option>
            </select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPayTarget(null)}>{t('common.cancel')}</Button>
            <Button onClick={pay} disabled={busy || payAmount <= 0}>{t('common.confirm')}</Button>
          </div>
        </div>
      </Modal>

      {/* Statement modal */}
      <Modal open={!!stmtTarget} onClose={() => setStmtTarget(null)} title={`${t('suppliers.statement')}: ${stmtTarget?.name}`} wide>
        {!statement ? <Spinner /> : (
          <div className="space-y-4">
            <div className="text-lg font-bold">{t('suppliers.balance')}: {fmtMoney(statement.balance)}</div>
            <div>
              <h4 className="font-semibold mb-2">{t('suppliers.history')}</h4>
              <Table head={[t('common.date'), t('purchases.invoice'), t('common.total'), t('purchases.paid')]}>
                {statement.purchases.map((p, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className="px-3 py-1.5 text-sm">{new Date(p.date).toLocaleDateString()}</td>
                    <td className="px-3 py-1.5 font-mono text-xs">{p.invoice}</td>
                    <td className="px-3 py-1.5">{fmtMoney(p.total)}</td>
                    <td className="px-3 py-1.5">{fmtMoney(p.paid)}</td>
                  </tr>
                ))}
              </Table>
            </div>
            <div>
              <h4 className="font-semibold mb-2">{t('suppliers.payments')}</h4>
              <Table head={[t('common.date'), t('suppliers.amount'), t('pos.paymentMethod')]}>
                {statement.payments.map((p) => (
                  <tr key={p.id} className="border-b border-slate-100">
                    <td className="px-3 py-1.5 text-sm">{new Date(p.createdAt).toLocaleDateString()}</td>
                    <td className="px-3 py-1.5">{fmtMoney(p.amount)}</td>
                    <td className="px-3 py-1.5">{p.paymentMethod}</td>
                  </tr>
                ))}
              </Table>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog open={!!delTarget} message={t('suppliers.confirmDelete')} onConfirm={doDelete} onCancel={() => setDelTarget(null)} danger />
    </div>
  )
}
