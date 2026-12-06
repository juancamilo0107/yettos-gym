import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Card, PageHeader, Spinner } from '../components/ui';
import { DueList } from '../components/DueList';
import { errorMessage, supabase } from '../lib/supabase';
import { formatMoney } from '../lib/format';
import { canEditMembers, isManager } from '../nav';
function addDays(iso, n) {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export default function HomePage() {
    const { profile } = useAuth();
    const frontDesk = canEditMembers(profile?.role);
    const [stats, setStats] = useState(null);
    const [upcoming, setUpcoming] = useState(null);
    const [error, setError] = useState('');
    const [pendingAuth, setPendingAuth] = useState(0);
    const [cashOpen, setCashOpen] = useState(null);
    useEffect(() => {
        if (isManager(profile?.role)) {
            supabase.from('authorization_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending')
                .then(({ count }) => setPendingAuth(count ?? 0));
        }
        if (canEditMembers(profile?.role)) {
            supabase.from('cash_sessions').select('id').eq('status', 'open').maybeSingle().then(({ data }) => setCashOpen(Boolean(data)));
        }
        ;
        (async () => {
            const { data, error } = await supabase.rpc('dashboard_stats');
            if (error)
                return setError(errorMessage(error));
            const s = data;
            setStats(s);
            const { data: m, error: e2 } = await supabase
                .from('member_summary')
                .select('*')
                .gte('due_date', s.today)
                .lte('due_date', addDays(s.today, Math.max(s.due_soon_days, 7)))
                .order('due_date')
                .limit(30);
            if (e2)
                return setError(errorMessage(e2));
            setUpcoming(m);
        })();
    }, [profile?.role]);
    const first = profile?.full_name.split(' ')[0] ?? '';
    if (error)
        return _jsx(Alert, { children: error });
    if (!stats)
        return _jsx(Spinner, {});
    const month = MONTHS[Number(stats.today.slice(5, 7)) - 1];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: `Hola, ${first}`, subtitle: "Yettos Gym \u00B7 Salud y Vida" }), pendingAuth > 0 && (_jsxs(Link, { to: "/autorizaciones", className: "mb-4 block rounded-xl border border-accent/50 bg-accent/10 p-4 text-sm font-semibold text-accent", children: ["Tienes ", pendingAuth === 1 ? '1 solicitud' : `${pendingAuth} solicitudes`, " de autorizaci\u00F3n pendiente", pendingAuth === 1 ? '' : 's', ". Toca para revisar."] })), cashOpen === false && (_jsxs(Link, { to: "/caja", className: "mb-4 block rounded-xl border border-line bg-card p-4 text-sm text-muted hover:text-silver", children: ["La caja est\u00E1 cerrada. ", _jsx("span", { className: "text-accent", children: "\u00C1brela" }), " para poder cobrar."] })), _jsxs("div", { className: "grid grid-cols-2 gap-3 lg:grid-cols-4", children: [_jsx(Stat, { label: "Socios activos", value: stats.active_members, to: "/socios", goal: stats.active_goal }), _jsx(Stat, { label: "Vencen hoy", value: stats.due_today, to: "/vencimientos", tone: stats.due_today > 0 ? 'accent' : undefined }), _jsx(Stat, { label: `Próximos ${stats.due_soon_days} días`, value: stats.due_soon, to: "/vencimientos" }), _jsx(Stat, { label: "Vencidos", value: stats.expired, to: "/vencimientos", tone: stats.expired > 0 ? 'danger' : undefined })] }), frontDesk && stats.income_month !== undefined && (_jsxs("div", { className: "mt-3 grid gap-3 sm:grid-cols-2", children: [_jsx(Stat, { label: `Ingresos de ${month}`, value: formatMoney(stats.income_month), tone: "income", goal: stats.income_goal ? Number(stats.income_goal) : null, current: Number(stats.income_month), goalText: stats.income_goal ? `Meta ${formatMoney(stats.income_goal)}` : undefined, note: `${stats.sales_month ?? 0} cobros este mes` }), _jsx(Stat, { label: "Saldos pendientes", value: formatMoney(stats.pending_balance ?? 0), tone: Number(stats.pending_balance) > 0 ? 'danger' : undefined, note: `${stats.members_with_balance ?? 0} socios deben` })] })), _jsx(Card, { title: "Pr\u00F3ximos vencimientos", className: "mt-5", actions: _jsx(Link, { to: "/vencimientos", className: "text-sm text-accent hover:underline", children: "Ver todos" }), children: upcoming ? _jsx(DueList, { members: upcoming, today: stats.today, emptyText: "Nadie vence en los pr\u00F3ximos d\u00EDas." }) : _jsx(Spinner, {}) })] }));
}
function Stat({ label, value, to, tone, goal, current, goalText, note }) {
    const color = tone === 'accent' ? 'text-accent' : tone === 'danger' ? 'text-danger' : tone === 'income' ? 'text-income' : 'text-silver';
    const cur = current ?? (typeof value === 'number' ? value : 0);
    const pct = goal ? Math.min(100, Math.round((cur / goal) * 100)) : null;
    const body = (_jsxs("div", { className: "h-full rounded-xl border border-line bg-card p-4 transition hover:border-muted", children: [_jsx("div", { className: "text-xs tracking-wide text-muted uppercase", children: label }), _jsx("div", { className: `mt-1 font-display text-3xl font-bold sm:text-4xl ${color}`, children: value }), pct !== null && (_jsxs("div", { className: "mt-2", children: [_jsx("div", { className: "h-1.5 overflow-hidden rounded-full bg-line", role: "progressbar", "aria-valuenow": pct, "aria-valuemin": 0, "aria-valuemax": 100, children: _jsx("div", { className: "h-full rounded-full bg-accent", style: { width: `${pct}%` } }) }), _jsxs("div", { className: "mt-1 text-xs text-muted", children: [goalText ?? `Meta ${goal}`, " \u00B7 ", pct, "%"] })] })), note && _jsx("div", { className: "mt-1 text-xs text-muted", children: note })] }));
    return to ? _jsx(Link, { to: to, className: "block", children: body }) : body;
}
