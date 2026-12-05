import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import { Button, Input, Field, Card } from '../components/ui'

export default function SetupPage() {
  const { t } = useTranslation()
  const { setUser, refreshUser } = useApp()
  const [form, setForm] = useState({ username: '', displayName: '', password: '', confirm: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (form.password !== form.confirm) { setError(t('auth.passwordsMismatch')); return }
    if (form.password.length < 6) { setError('Password must be at least 6 characters'); return }
    setBusy(true)
    try {
      await api.auth.setup({ username: form.username, password: form.password, displayName: form.displayName })
      await refreshUser()
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="h-screen flex items-center justify-center bg-gradient-to-br from-brand-700 to-slate-900 p-4">
      <Card className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="text-3xl font-bold text-brand-700">{t('app.name')}</div>
          <div className="text-slate-500 text-sm">{t('auth.setupSubtitle')}</div>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <Field label={t('auth.displayName')} required>
            <Input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} required />
          </Field>
          <Field label={t('auth.username')} required>
            <Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
          </Field>
          <Field label={t('auth.password')} required>
            <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={6} />
          </Field>
          <Field label={t('auth.confirmPassword')} required>
            <Input type="password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} required />
          </Field>
          {error && <div className="text-red-600 text-sm">{error}</div>}
          <Button type="submit" className="w-full" size="lg" disabled={busy}>
            {busy ? t('common.loading') : t('auth.createAccount')}
          </Button>
        </form>
      </Card>
    </div>
  )
}
