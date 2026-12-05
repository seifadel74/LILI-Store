import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { User } from '@shared/types'
import { Button, Input, Select, Field, Card, Table, Badge, Spinner, Modal, ConfirmDialog } from '../components/ui'
import { Plus } from 'lucide-react'

export default function UsersPage() {
  const { t, user: me, toast } = useApp()
  const [users, setUsers] = useState<User[] | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editTarget, setEditTarget] = useState<User | null>(null)
  const [form, setForm] = useState({ username: '', displayName: '', password: '', role: 'cashier' as 'admin' | 'cashier', active: true, canReturn: false })
  const [delTarget, setDelTarget] = useState<User | null>(null)
  const [busy, setBusy] = useState(false)

  const load = () => api.users.list().then(setUsers).catch((e) => toast('error', e.message))
  useEffect(() => { load() }, [])

  const openNew = () => { setEditTarget(null); setForm({ username: '', displayName: '', password: '', role: 'cashier', active: true, canReturn: false }); setShowForm(true) }
  const openEdit = (u: User) => { setEditTarget(u); setForm({ username: u.username, displayName: u.displayName, password: '', role: u.role, active: u.active, canReturn: u.canReturn }); setShowForm(true) }

  const save = async () => {
    setBusy(true)
    try {
      const payload: Record<string, unknown> = { username: form.username, displayName: form.displayName, role: form.role, active: form.active, canReturn: form.canReturn }
      if (form.password) payload.password = form.password
      if (editTarget) await api.users.update(editTarget.id, payload)
      else await api.users.create(payload)
      toast('success', t('common.success')); setShowForm(false); load()
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }

  const doDelete = async () => {
    if (!delTarget) return
    try { await api.users.remove(delTarget.id); load() } catch (e) { toast('error', (e as Error).message) }
    setDelTarget(null)
  }

  if (!users) return <Spinner />

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800">{t('users.title')}</h1>
        <Button onClick={openNew}><Plus size={16} /> {t('users.add')}</Button>
      </div>
      <Card>
        <Table head={[t('auth.username'), t('auth.displayName'), t('users.role'), t('users.canReturn'), t('common.status'), t('common.actions')]}>
          {users.map((u) => (
            <tr key={u.id} className="border-b border-slate-100">
              <td className="px-3 py-2 font-medium">{u.username}</td>
              <td className="px-3 py-2">{u.displayName}</td>
              <td className="px-3 py-2"><Badge color={u.role === 'admin' ? 'blue' : 'slate'}>{u.role === 'admin' ? t('users.admin') : t('users.cashier')}</Badge></td>
              <td className="px-3 py-2">{u.canReturn ? t('common.yes') : t('common.no')}</td>
              <td className="px-3 py-2"><Badge color={u.active ? 'green' : 'red'}>{u.active ? t('common.active') : t('common.inactive')}</Badge></td>
              <td className="px-3 py-2">
                <div className="flex gap-1">
                  <Button size="sm" variant="secondary" onClick={() => openEdit(u)}>{t('common.edit')}</Button>
                  {u.id !== me?.id && <Button size="sm" variant="danger" onClick={() => setDelTarget(u)}>{t('common.delete')}</Button>}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      <Modal open={showForm} onClose={() => setShowForm(false)} title={editTarget ? t('users.edit') : t('users.add')}>
        <div className="space-y-3">
          <Field label={t('auth.username')} required><Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} disabled={!!editTarget} /></Field>
          <Field label={t('auth.displayName')} required><Input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></Field>
          <Field label={editTarget ? t('auth.newPassword') : t('auth.password')} required={!editTarget}>
            <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={editTarget ? '••••••' : ''} />
          </Field>
          <Field label={t('users.role')} required>
            <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as never })}>
              <option value="cashier">{t('users.cashier')}</option>
              <option value="admin">{t('users.admin')}</option>
            </Select>
          </Field>
          {form.role === 'cashier' && (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.canReturn} onChange={(e) => setForm({ ...form, canReturn: e.target.checked })} /> {t('users.canReturn')}</label>
          )}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> {t('common.active')}</label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowForm(false)}>{t('common.cancel')}</Button>
            <Button onClick={save} disabled={busy || !form.username || !form.displayName}>{t('common.save')}</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={!!delTarget} message={t('users.confirmDelete')} onConfirm={doDelete} onCancel={() => setDelTarget(null)} danger />
    </div>
  )
}
