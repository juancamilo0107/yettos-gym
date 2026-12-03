import type { ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { useAuth } from './auth/AuthProvider'
import { Layout } from './components/Layout'
import { Spinner } from './components/ui'
import { isConfigured } from './lib/supabase'
import { canAccess } from './nav'
import LoginPage from './pages/LoginPage'
import ChangePasswordPage from './pages/ChangePasswordPage'
import HomePage from './pages/HomePage'
import UsersPage from './pages/UsersPage'
import SettingsPage from './pages/SettingsPage'
import AccountPage from './pages/AccountPage'
import InactivePage from './pages/InactivePage'

function Guard({ path, children }: { path: string; children: ReactNode }) {
  const { profile } = useAuth()
  if (!canAccess(path, profile?.role)) return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  const { session, profile, loading, recovering } = useAuth()
  const location = useLocation()

  if (!isConfigured) {
    return <div className="p-8 text-sm text-danger">Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.</div>
  }
  if (loading) return <Spinner />

  if (!session) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace state={{ from: location.pathname }} />} />
      </Routes>
    )
  }

  if (!profile) return <Spinner label="Cargando tu usuario…" />
  if (!profile.active) return <InactivePage />
  if (recovering || profile.must_change_password) return <ChangePasswordPage forced />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="usuarios" element={<Guard path="/usuarios"><UsersPage /></Guard>} />
        <Route path="configuracion" element={<Guard path="/configuracion"><SettingsPage /></Guard>} />
        <Route path="cuenta" element={<AccountPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
