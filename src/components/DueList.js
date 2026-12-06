import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Button } from './ui';
import { MemberStatusBadge } from './MemberStatus';
import { errorMessage, supabase } from '../lib/supabase';
import { formatDate, formatDateTime, formatMoney } from '../lib/format';
import { fillTemplate, waLink } from '../lib/whatsapp';
import { canEditMembers } from '../nav';
function daysBetween(from, to) {
    return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000);
}
export function dueLabel(due, today) {
    const d = daysBetween(today, due);
    if (d === 0)
        return 'Vence hoy';
    if (d === 1)
        return 'Vence mañana';
    if (d > 1)
        return `Vence en ${d} días`;
    if (d === -1)
        return 'Venció ayer';
    return `Venció hace ${-d} días`;
}
/** Tabla de socios por vencimiento con botones de Renovar y WhatsApp. */
export function DueList({ members, today, emptyText }) {
    const { profile } = useAuth();
    const navigate = useNavigate();
    const frontDesk = canEditMembers(profile?.role);
    const [ctx, setCtx] = useState(null);
    const [balances, setBalances] = useState({});
    const [reminders, setReminders] = useState([]);
    const [names, setNames] = useState({});
    const [error, setError] = useState('');
    const ids = members.map((m) => m.id).join(',');
    useEffect(() => {
        if (!frontDesk)
            return;
        Promise.all([
            supabase.from('gym_settings').select('*').eq('id', 1).single(),
            supabase.from('payment_methods').select('*').eq('active', true).order('sort_order'),
            supabase.from('plans').select('*'),
            supabase.from('profiles').select('id, full_name'),
        ]).then(([s, m, p, pr]) => {
            if (s.data)
                setCtx({ settings: s.data, methods: m.data ?? [], plans: p.data ?? [] });
            setNames(Object.fromEntries((pr.data ?? []).map((x) => [x.id, x.full_name])));
        });
    }, [frontDesk]);
    useEffect(() => {
        if (!frontDesk || !ids)
            return;
        const list = ids.split(',');
        supabase.from('member_balances').select('member_id, balance').in('member_id', list).then(({ data }) => {
            setBalances(Object.fromEntries((data ?? []).map((x) => [x.member_id, Number(x.balance)])));
        });
        supabase.from('reminders').select('member_id, due_date, prepared_by, prepared_at').in('member_id', list).order('prepared_at', { ascending: false })
            .then(({ data }) => setReminders(data ?? []));
    }, [ids, frontDesk]);
    function lastReminder(m) {
        return reminders.find((r) => r.member_id === m.id && r.due_date === m.due_date);
    }
    async function sendWhatsApp(m) {
        if (!ctx || !m.due_date)
            return;
        setError('');
        const plan = ctx.plans.find((p) => p.name === m.last_plan && p.active);
        const text = fillTemplate(ctx.settings.whatsapp_template, {
            firstName: m.first_names.split(' ')[0],
            plan: m.last_plan ?? '',
            dueDate: m.due_date,
            price: plan?.price ?? null,
        }, ctx.methods);
        // Se abre primero (los navegadores bloquean ventanas abiertas después de esperar).
        if (!m.phone)
            return;
        window.open(waLink(m.phone, text), '_blank', 'noopener');
        const { data, error } = await supabase
            .from('reminders')
            .insert({ member_id: m.id, due_date: m.due_date, days_before: daysBetween(today, m.due_date), message: text })
            .select('member_id, due_date, prepared_by, prepared_at')
            .single();
        if (error)
            setError(`Se abrió WhatsApp, pero no se pudo registrar el recordatorio: ${errorMessage(error)}`);
        else
            setReminders([data, ...reminders]);
    }
    if (members.length === 0)
        return _jsx("p", { className: "py-6 text-center text-sm text-muted", children: emptyText });
    return (_jsxs(_Fragment, { children: [error && _jsx("div", { className: "mb-3", children: _jsx(Alert, { children: error }) }), _jsx("ul", { className: "divide-y divide-line/60", children: members.map((m) => {
                    const rem = lastReminder(m);
                    const overdue = m.due_date !== null && m.due_date <= today;
                    return (_jsxs("li", { className: "flex flex-wrap items-center justify-between gap-3 py-3", children: [_jsxs("button", { type: "button", onClick: () => navigate(`/socios/${m.id}`), className: "min-w-0 text-left", children: [_jsxs("div", { className: "truncate font-medium text-silver hover:text-accent", children: [m.first_names, " ", m.last_names] }), _jsxs("div", { className: "flex flex-wrap items-center gap-x-2 text-xs text-muted", children: [_jsx("span", { children: m.last_plan }), m.due_date && _jsxs("span", { className: overdue ? 'text-danger' : '', children: ["\u00B7 ", dueLabel(m.due_date, today), " (", formatDate(m.due_date), ")"] }), frontDesk && balances[m.id] > 0 && _jsxs("span", { className: "font-semibold text-danger", children: ["\u00B7 Saldo ", formatMoney(balances[m.id])] })] }), rem && _jsxs("div", { className: "text-xs text-income", children: ["Recordatorio preparado por ", names[rem.prepared_by] ?? '—', " \u00B7 ", formatDateTime(rem.prepared_at)] })] }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx(MemberStatusBadge, { status: m.status }), frontDesk && (_jsxs(_Fragment, { children: [_jsx(Button, { variant: "secondary", onClick: () => navigate(`/socios/${m.id}/cobrar`), children: "Renovar" }), _jsx(Button, { variant: "whatsapp", onClick: () => sendWhatsApp(m), disabled: !ctx || !m.phone, title: m.phone ? undefined : 'Sin teléfono registrado', children: "WhatsApp" })] }))] })] }, m.id));
                }) })] }));
}
