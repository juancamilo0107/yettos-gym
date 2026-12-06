import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useAuth } from './auth/AuthProvider';
import { Layout } from './components/Layout';
import { Spinner } from './components/ui';
import { isConfigured } from './lib/supabase';
import { canAccess } from './nav';
import LoginPage from './pages/LoginPage';
import ChangePasswordPage from './pages/ChangePasswordPage';
import HomePage from './pages/HomePage';
import UsersPage from './pages/UsersPage';
import SettingsPage from './pages/SettingsPage';
import AccountPage from './pages/AccountPage';
import InactivePage from './pages/InactivePage';
import PlansPage from './pages/PlansPage';
import MembersPage from './pages/MembersPage';
import MemberPage from './pages/MemberPage';
import MemberFormPage from './pages/MemberFormPage';
import ChargePage from './pages/ChargePage';
import ReceiptPage from './pages/ReceiptPage';
import DuesPage from './pages/DuesPage';
import CashPage from './pages/CashPage';
import ProductsPage from './pages/ProductsPage';
import AttendancePage from './pages/AttendancePage';
import ShiftsPage from './pages/ShiftsPage';
import TrainersPage from './pages/TrainersPage';
import ExpensesPage from './pages/ExpensesPage';
import AccountingPage from './pages/AccountingPage';
import ReportsPage from './pages/ReportsPage';
import AuthorizationsPage from './pages/AuthorizationsPage';
import PromotionsPage from './pages/PromotionsPage';
import { canEditMembers } from './nav';
function Guard({ path, children }) {
    const { profile } = useAuth();
    if (!canAccess(path, profile?.role))
        return _jsx(Navigate, { to: "/", replace: true });
    return _jsx(_Fragment, { children: children });
}
function EditMembersGuard({ children }) {
    const { profile } = useAuth();
    if (!canEditMembers(profile?.role))
        return _jsx(Navigate, { to: "/socios", replace: true });
    return _jsx(_Fragment, { children: children });
}
export default function App() {
    const { session, profile, loading, recovering } = useAuth();
    const location = useLocation();
    if (!isConfigured) {
        return _jsx("div", { className: "p-8 text-sm text-danger", children: "Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY." });
    }
    if (loading)
        return _jsx(Spinner, {});
    if (!session) {
        return (_jsxs(Routes, { children: [_jsx(Route, { path: "/login", element: _jsx(LoginPage, {}) }), _jsx(Route, { path: "*", element: _jsx(Navigate, { to: "/login", replace: true, state: { from: location.pathname } }) })] }));
    }
    if (!profile)
        return _jsx(Spinner, { label: "Cargando tu usuario\u2026" });
    if (!profile.active)
        return _jsx(InactivePage, {});
    if (recovering || profile.must_change_password)
        return _jsx(ChangePasswordPage, { forced: true });
    return (_jsxs(Routes, { children: [_jsxs(Route, { element: _jsx(Layout, {}), children: [_jsx(Route, { index: true, element: _jsx(HomePage, {}) }), _jsx(Route, { path: "socios", element: _jsx(MembersPage, {}) }), _jsx(Route, { path: "socios/nuevo", element: _jsx(EditMembersGuard, { children: _jsx(MemberFormPage, {}) }) }), _jsx(Route, { path: "socios/:id", element: _jsx(MemberPage, {}) }), _jsx(Route, { path: "socios/:id/editar", element: _jsx(EditMembersGuard, { children: _jsx(MemberFormPage, {}) }) }), _jsx(Route, { path: "socios/:id/cobrar", element: _jsx(EditMembersGuard, { children: _jsx(ChargePage, {}) }) }), _jsx(Route, { path: "ventas/:id", element: _jsx(EditMembersGuard, { children: _jsx(ReceiptPage, {}) }) }), _jsx(Route, { path: "vencimientos", element: _jsx(DuesPage, {}) }), _jsx(Route, { path: "asistencia", element: _jsx(AttendancePage, {}) }), _jsx(Route, { path: "turnos", element: _jsx(ShiftsPage, {}) }), _jsx(Route, { path: "gastos", element: _jsx(Guard, { path: "/gastos", children: _jsx(ExpensesPage, {}) }) }), _jsx(Route, { path: "contabilidad", element: _jsx(Guard, { path: "/contabilidad", children: _jsx(AccountingPage, {}) }) }), _jsx(Route, { path: "reportes", element: _jsx(Guard, { path: "/reportes", children: _jsx(ReportsPage, {}) }) }), _jsx(Route, { path: "entrenadores", element: _jsx(Guard, { path: "/entrenadores", children: _jsx(TrainersPage, {}) }) }), _jsx(Route, { path: "vender", element: _jsx(Guard, { path: "/vender", children: _jsx(ChargePage, {}) }) }), _jsx(Route, { path: "productos", element: _jsx(Guard, { path: "/productos", children: _jsx(ProductsPage, {}) }) }), _jsx(Route, { path: "caja", element: _jsx(Guard, { path: "/caja", children: _jsx(CashPage, {}) }) }), _jsx(Route, { path: "autorizaciones", element: _jsx(Guard, { path: "/autorizaciones", children: _jsx(AuthorizationsPage, {}) }) }), _jsx(Route, { path: "promociones", element: _jsx(Guard, { path: "/promociones", children: _jsx(PromotionsPage, {}) }) }), _jsx(Route, { path: "planes", element: _jsx(Guard, { path: "/planes", children: _jsx(PlansPage, {}) }) }), _jsx(Route, { path: "usuarios", element: _jsx(Guard, { path: "/usuarios", children: _jsx(UsersPage, {}) }) }), _jsx(Route, { path: "configuracion", element: _jsx(Guard, { path: "/configuracion", children: _jsx(SettingsPage, {}) }) }), _jsx(Route, { path: "cuenta", element: _jsx(AccountPage, {}) })] }), _jsx(Route, { path: "*", element: _jsx(Navigate, { to: "/", replace: true }) })] }));
}
