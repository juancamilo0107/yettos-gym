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
import PlansPage from './pages/PlansPage'
import MembersPage from './pages/MembersPage'
import MemberPage from './pages/MemberPage'
import MemberFormPage from './pages/MemberFormPage'
import ChargePage from './pages/ChargePage'
import ReceiptPage from './pages/ReceiptPage'
import DuesPage from './pages/DuesPage'
import CashPage from './pages/CashPage'
import ProductsPage from './pages/ProductsPage'
import AttendancePage from './pages/AttendancePage'
import ShiftsPage from './pages/ShiftsPage'
import TrainersPage from './pages/TrainersPage'
import ExpensesPage from './pages/ExpensesPage'
import AccountingPage from './pages/AccountingPage'
import ReportsPage from './pages/ReportsPage'
import AuthorizationsPage from './pages/AuthorizationsPage'
import PromotionsPage from './pages/PromotionsPage'
import { canCharge, canEditMembers } from './nav'
import HistoryPage from './pages/HistoryPage'

function Guard({ path, children }: { path: string; children: ReactNode }) {
  const { profile } = useAuth()
  if (!canAccess(path, profile?.role)) return <Navigate to="/" replace />
  return <>{children}</>
}

function ChargeGuard({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  if (!canCharge(profile?.role)) return <Navigate to="/socios" replace />
  return <>{children}</>
}

function EditMembersGuard({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  if (!canEditMembers(profile?.role)) return <Navigate to="/socios" replace />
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
        <Route path="socios" element={<MembersPage />} />
        <Route path="socios/nuevo" element={<EditMembersGuard><MemberFormPage /></EditMembersGuard>} />
        <Route path="socios/:id" element={<MemberPage />} />
        <Route path="socios/:id/editar" element={<EditMembersGuard><MemberFormPage /></EditMembersGuard>} />
        <Route path="socios/:id/cobrar" element={<ChargeGuard><ChargePage /></ChargeGuard>} />
        <Route path="ventas/:id" element={<ChargeGuard><ReceiptPage /></ChargeGuard>} />
        <Route path="vencimientos" element={<DuesPage />} />
        <Route path="historial" element={<HistoryPage />} />
        <Route path="asistencia" element={<AttendancePage />} />
        <Route path="turnos" element={<ShiftsPage />} />
        <Route path="gastos" element={<Guard path="/gastos"><ExpensesPage /></Guard>} />
        <Route path="contabilidad" element={<Guard path="/contabilidad"><AccountingPage /></Guard>} />
        <Route path="reportes" element={<Guard path="/reportes"><ReportsPage /></Guard>} />
        <Route path="entrenadores" element={<Guard path="/entrenadores"><TrainersPage /></Guard>} />
        <Route path="vender" element={<Guard path="/vender"><ChargePage /></Guard>} />
        <Route path="productos" element={<Guard path="/productos"><ProductsPage /></Guard>} />
        <Route path="caja" element={<Guard path="/caja"><CashPage /></Guard>} />
        <Route path="autorizaciones" element={<Guard path="/autorizaciones"><AuthorizationsPage /></Guard>} />
        <Route path="promociones" element={<Guard path="/promociones"><PromotionsPage /></Guard>} />
        <Route path="planes" element={<Guard path="/planes"><PlansPage /></Guard>} />
        <Route path="usuarios" element={<Guard path="/usuarios"><UsersPage /></Guard>} />
        <Route path="configuracion" element={<Guard path="/configuracion"><SettingsPage /></Guard>} />
        <Route path="cuenta" element={<AccountPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
