import React, { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  LayoutDashboard, ShoppingCart, Package, Boxes, ShoppingBag, Truck,
  Receipt, RotateCcw, Wallet, BarChart3, Users, Settings, Database,
  ScrollText, LogOut, Menu, X, ChevronDown, Store
} from 'lucide-react'
import { useApp } from '../AppContext'
import { api } from '../api'

interface NavItem { to: string; label: string; icon: React.ReactNode; perm?: string }

export default function Layout() {
  const { t, i18n } = useTranslation()
  const { user, hasPerm, settings, setUser } = useApp()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [showPw, setShowPw] = useState(false)

  const items: NavItem[] = [
    { to: '/', label: t('nav.dashboard'), icon: <LayoutDashboard size={18} />, perm: 'reports.view' },
    { to: '/pos', label: t('nav.pos'), icon: <ShoppingCart size={18} />, perm: 'pos.use' },
    { to: '/products', label: t('nav.products'), icon: <Package size={18} />, perm: 'products.view' },
    { to: '/inventory', label: t('nav.inventory'), icon: <Boxes size={18} />, perm: 'inventory.view' },
    { to: '/purchases', label: t('nav.purchases'), icon: <ShoppingBag size={18} />, perm: 'purchases.view' },
    { to: '/suppliers', label: t('nav.suppliers'), icon: <Truck size={18} />, perm: 'suppliers.manage' },
    { to: '/sales', label: t('nav.sales'), icon: <Receipt size={18} />, perm: 'sales.view' },
    { to: '/returns', label: t('nav.returns'), icon: <RotateCcw size={18} />, perm: 'sales.return' },
    { to: '/expenses', label: t('nav.expenses'), icon: <Wallet size={18} />, perm: 'expenses.manage' },
    { to: '/reports', label: t('nav.reports'), icon: <BarChart3 size={18} />, perm: 'reports.view' },
    { to: '/users', label: t('nav.users'), icon: <Users size={18} />, perm: 'users.manage' },
    { to: '/settings', label: t('nav.settings'), icon: <Settings size={18} />, perm: 'settings.manage' },
    { to: '/backup', label: t('nav.backup'), icon: <Database size={18} />, perm: 'backup.manage' },
    { to: '/audit', label: t('nav.audit'), icon: <ScrollText size={18} />, perm: 'audit.view' }
  ].filter((i) => !i.perm || hasPerm(i.perm))

  const logout = async () => {
    await api.auth.logout()
    setUser(null)
    navigate('/')
  }

  return (
    <div className="flex h-screen bg-slate-100">
      {/* Sidebar */}
      <aside className={`fixed lg:static inset-y-0 z-40 w-60 bg-slate-900 text-slate-200 flex flex-col transition-transform ${open ? 'translate-x-0' : i18n.language === 'ar' ? 'translate-x-full lg:translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="flex items-center gap-2 px-5 h-16 border-b border-slate-800">
          <Store size={22} className="text-brand-400" />
          <div>
            <div className="font-bold text-white">{settings?.storeNameAr || settings?.storeNameEn || 'LILI POS'}</div>
            <div className="text-xs text-slate-400">{t('app.tagline')}</div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto py-3">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-5 py-2.5 text-sm transition ${isActive ? 'bg-brand-600 text-white' : 'hover:bg-slate-800'}`
              }
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-800 p-3">
          <div className="px-2 py-1 text-sm text-slate-300">{user?.displayName}</div>
          <div className="px-2 pb-2 text-xs text-slate-500">{user?.role === 'admin' ? t('users.admin') : t('users.cashier')}</div>
          <button onClick={logout} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-red-400 hover:bg-slate-800">
            <LogOut size={16} /> {t('nav.logout')}
          </button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 bg-black/40 z-30 lg:hidden" onClick={() => setOpen(false)} />}

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 flex items-center justify-between px-4 lg:px-6">
          <button className="lg:hidden p-2" onClick={() => setOpen(true)}><Menu size={20} /></button>
          <div className="flex items-center gap-3 ms-auto">
            <select
              className="border border-slate-300 rounded-lg px-2 py-1.5 text-sm"
              value={i18n.language}
              onChange={async (e) => {
                await i18n.changeLanguage(e.target.value)
                localStorage.setItem('lili.lang', e.target.value)
                document.documentElement.dir = e.target.value === 'ar' ? 'rtl' : 'ltr'
                document.documentElement.lang = e.target.value
                await api.settings.save({ ...(await api.settings.get()), language: e.target.value as 'ar' | 'en' }).catch(() => {})
              }}
            >
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
            <button onClick={() => setShowPw(!showPw)} className="text-sm text-slate-600 hover:text-brand-600 flex items-center gap-1">
              <ChevronDown size={16} className={showPw ? 'rotate-180' : ''} /> {t('auth.changePassword')}
            </button>
          </div>
        </header>
        {showPw && <PasswordModal onClose={() => setShowPw(false)} />}
        <main className="flex-1 overflow-auto p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

function PasswordModal({ onClose }: { onClose: () => void }) {
  const { toast } = useApp()
  const { t } = useTranslation()
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [err, setErr] = useState('')
  const submit = async () => {
    try {
      await api.auth.changePassword({ currentPassword: cur, newPassword: next })
      toast('success', t('common.success'))
      onClose()
    } catch (e) { setErr((e as Error).message) }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-xl p-5 w-96" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-semibold mb-3">{t('auth.changePassword')}</h3>
        <input type="password" placeholder={t('auth.currentPassword')} value={cur} onChange={(e) => setCur(e.target.value)} className="w-full border rounded-lg px-3 py-2 mb-2 text-sm" />
        <input type="password" placeholder={t('auth.newPassword')} value={next} onChange={(e) => setNext(e.target.value)} className="w-full border rounded-lg px-3 py-2 mb-3 text-sm" />
        {err && <div className="text-red-600 text-sm mb-2">{err}</div>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-1.5 text-sm text-slate-600">{t('common.cancel')}</button>
          <button onClick={submit} className="px-4 py-1.5 text-sm bg-brand-600 text-white rounded-lg">{t('common.save')}</button>
        </div>
      </div>
    </div>
  )
}
