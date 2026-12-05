import React, { useEffect, useState } from 'react'
import { HashRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import { AppProvider, useApp } from './AppContext'
import { api } from './api'
import { Spinner } from './components/ui'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import SetupPage from './pages/SetupPage'
import DashboardPage from './pages/DashboardPage'
import PosPage from './pages/PosPage'
import ProductsPage from './pages/ProductsPage'
import ProductFormPage from './pages/ProductFormPage'
import InventoryPage from './pages/InventoryPage'
import PurchasesPage from './pages/PurchasesPage'
import PurchaseFormPage from './pages/PurchaseFormPage'
import PurchaseDetailPage from './pages/PurchaseDetailPage'
import SuppliersPage from './pages/SuppliersPage'
import SalesPage from './pages/SalesPage'
import SaleDetailPage from './pages/SaleDetailPage'
import ReturnsPage from './pages/ReturnsPage'
import ExpensesPage from './pages/ExpensesPage'
import ReportsPage from './pages/ReportsPage'
import UsersPage from './pages/UsersPage'
import SettingsPage from './pages/SettingsPage'
import BackupPage from './pages/BackupPage'
import AuditPage from './pages/AuditPage'

function Gate() {
  const { user, loading, settings, hasPerm } = useApp()
  const [hasUsers, setHasUsers] = useState<boolean | null>(null)

  useEffect(() => {
    api.auth.status().then((s) => setHasUsers(s.hasUsers)).catch(() => setHasUsers(false))
  }, [])

  if (loading || hasUsers === null) return <div className="h-screen flex items-center justify-center"><Spinner /></div>
  if (!hasUsers) return <SetupPage />
  if (!user) return <LoginPage />
  if (!settings) return <div className="h-screen flex items-center justify-center"><Spinner /></div>
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={hasPerm('reports.view') ? <DashboardPage /> : <Navigate to="/pos" replace />} />
        <Route path="/pos" element={<PosPage />} />
        <Route path="/products" element={hasPerm('products.view') ? <ProductsPage /> : <Navigate to="/pos" replace />} />
        <Route path="/products/new" element={hasPerm('products.manage') ? <ProductFormPage /> : <Navigate to="/pos" replace />} />
        <Route path="/products/:id" element={hasPerm('products.manage') ? <ProductFormPage /> : <Navigate to="/pos" replace />} />
        <Route path="/inventory" element={hasPerm('inventory.view') ? <InventoryPage /> : <Navigate to="/pos" replace />} />
        <Route path="/purchases" element={hasPerm('purchases.view') ? <PurchasesPage /> : <Navigate to="/pos" replace />} />
        <Route path="/purchases/new" element={hasPerm('purchases.manage') ? <PurchaseFormPage /> : <Navigate to="/pos" replace />} />
        <Route path="/purchases/:id" element={hasPerm('purchases.view') ? <PurchaseDetailPage /> : <Navigate to="/pos" replace />} />
        <Route path="/suppliers" element={hasPerm('suppliers.manage') ? <SuppliersPage /> : <Navigate to="/pos" replace />} />
        <Route path="/sales" element={hasPerm('sales.view') ? <SalesPage /> : <Navigate to="/pos" replace />} />
        <Route path="/sales/:id" element={hasPerm('sales.view') ? <SaleDetailPage /> : <Navigate to="/pos" replace />} />
        <Route path="/returns" element={hasPerm('sales.return') ? <ReturnsPage /> : <Navigate to="/pos" replace />} />
        <Route path="/expenses" element={hasPerm('expenses.manage') ? <ExpensesPage /> : <Navigate to="/pos" replace />} />
        <Route path="/reports" element={hasPerm('reports.view') ? <ReportsPage /> : <Navigate to="/pos" replace />} />
        <Route path="/users" element={hasPerm('users.manage') ? <UsersPage /> : <Navigate to="/pos" replace />} />
        <Route path="/settings" element={hasPerm('settings.manage') ? <SettingsPage /> : <Navigate to="/pos" replace />} />
        <Route path="/backup" element={hasPerm('backup.manage') ? <BackupPage /> : <Navigate to="/pos" replace />} />
        <Route path="/audit" element={hasPerm('audit.view') ? <AuditPage /> : <Navigate to="/pos" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <AppProvider>
      <HashRouter>
        <Gate />
      </HashRouter>
    </AppProvider>
  )
}
