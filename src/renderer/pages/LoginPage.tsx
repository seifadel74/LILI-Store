import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import { Button, Input, Field, Card } from '../components/ui'

export default function LoginPage() {
  const { t } = useTranslation()
  const { setUser, refreshUser } = useApp()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const session = await api.auth.login({ username, password })
      setUser(session)
      await refreshUser()
    } catch (err) {
      setError(t('auth.invalidCredentials'))
    } finally { setBusy(false) }
  }

  return (
    <div className="h-screen flex items-center justify-center bg-gradient-to-br from-brand-700 to-slate-900 p-4">
      <Card className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="text-3xl font-bold text-brand-700">{t('app.name')}</div>
          <div className="text-slate-500 text-sm">{t('auth.welcome')}</div>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <Field label={t('auth.username')} required>
            <Input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" />
          </Field>
          <Field label={t('auth.password')} required>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </Field>
          {error && <div className="text-red-600 text-sm">{error}</div>}
          <Button type="submit" className="w-full" size="lg" disabled={busy}>
            {busy ? t('common.loading') : t('auth.signIn')}
          </Button>
        </form>
      </Card>
    </div>
  )
}
