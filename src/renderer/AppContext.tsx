import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from './api'
import type { SessionUser, SettingsData } from '@shared/types'
import i18n from './i18n'

interface Toast { id: number; type: 'success' | 'error' | 'info'; message: string }

interface AppState {
  user: SessionUser | null
  settings: SettingsData | null
  loading: boolean
  toasts: Toast[]
  t: (key: string, opts?: Record<string, unknown>) => string
  refreshUser: () => Promise<void>
  refreshSettings: () => Promise<void>
  setUser: (u: SessionUser | null) => void
  toast: (type: Toast['type'], message: string) => void
  hasPerm: (perm: string) => boolean
  fmtMoney: (v: number) => string
  fmtDate: (iso: string) => string
  fmtDateTime: (iso: string) => string
}

const Ctx = createContext<AppState | null>(null)
let toastId = 0

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null)
  const [settings, setSettings] = useState<SettingsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [toasts, setToasts] = useState<Toast[]>([])

  const toast = useCallback((type: Toast['type'], message: string) => {
    const id = ++toastId
    setToasts((t) => [...t, { id, type, message }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000)
  }, [])

  const refreshSettings = useCallback(async () => {
    try {
      const s = await api.settings.get()
      setSettings(s)
      if (s.language && i18n.language !== s.language) {
        await i18n.changeLanguage(s.language)
        document.documentElement.dir = s.language === 'ar' ? 'rtl' : 'ltr'
        document.documentElement.lang = s.language
        localStorage.setItem('lili.lang', s.language)
      } else {
        document.documentElement.dir = i18n.language === 'ar' ? 'rtl' : 'ltr'
      }
    } catch { /* ignore */ }
  }, [])

  const refreshUser = useCallback(async () => {
    try {
      const u = await api.auth.me()
      setUser(u as SessionUser | null)
    } catch { setUser(null) }
  }, [])

  useEffect(() => {
    ;(async () => {
      await refreshSettings()
      await refreshUser()
      setLoading(false)
    })()
  }, [refreshSettings, refreshUser])

  const fmtMoney = useCallback((v: number) => {
    const sym = settings?.currencySymbol || settings?.currency || ''
    return `${v.toFixed(2)} ${sym}`.trim()
  }, [settings])

  const fmtDate = useCallback((iso: string) => {
    if (!iso) return ''
    const d = new Date(iso)
    if (isNaN(d.getTime())) return iso
    return d.toLocaleDateString(i18n.language === 'ar' ? 'ar-EG' : 'en-GB')
  }, [])

  const fmtDateTime = useCallback((iso: string) => {
    if (!iso) return ''
    const d = new Date(iso)
    if (isNaN(d.getTime())) return iso
    return d.toLocaleString(i18n.language === 'ar' ? 'ar-EG' : 'en-GB')
  }, [])

  const hasPerm = useCallback((perm: string) => {
    if (!user) return false
    if (user.role === 'admin') return true
    return user.permissions.includes(perm)
  }, [user])

  return (
    <Ctx.Provider value={{ user, settings, loading, toasts, t: (key, opts) => i18n.t(key, opts) as string, refreshUser, refreshSettings, setUser, toast, hasPerm, fmtMoney, fmtDate, fmtDateTime }}>
      {children}
      <div className="fixed bottom-4 end-4 z-[100] flex flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} className={`px-4 py-2 rounded-lg shadow-lg text-white text-sm ${t.type === 'error' ? 'bg-red-600' : t.type === 'success' ? 'bg-green-600' : 'bg-blue-600'}`}>
            {t.message}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}

export function useApp(): AppState {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useApp outside provider')
  return ctx
}
