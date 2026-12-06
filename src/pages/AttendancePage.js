import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Button, Card, Input, PageHeader, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { MemberStatusBadge } from '../components/MemberStatus';
import { errorMessage, supabase } from '../lib/supabase';
import { formatDate, formatMoney, formatTime, normalizeSearch } from '../lib/format';
import { useToday } from '../lib/today';
import { canEditMembers } from '../nav';
export default function AttendancePage() {
    const { profile } = useAuth();
    const frontDesk = canEditMembers(profile?.role);
    const today = useToday();
    const [query, setQuery] = useState('');
    const [results, setResults] = useState([]);
    const [result, setResult] = useState(null);
    const [rows, setRows] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');
    const loadToday = useCallback(async () => {
        if (!today)
            return;
        const { data } = await supabase.from('attendance')
            .select('id, member_id, checked_in_at, member_status, members(first_names, last_names, doc_number)')
            .eq('check_date', today).eq('status', 'active').order('checked_in_at', { ascending: false });
        setRows(data ?? []);
    }, [today]);
    useEffect(() => { loadToday(); }, [loadToday]);
    useEffect(() => {
        const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
        if (!words.length)
            return setResults([]);
        let cancelled = false;
        const t = setTimeout(async () => {
            let q = supabase.from('member_summary').select('*').order('first_names').limit(8);
            for (const w of words)
                q = q.ilike('search_text', `%${w.replace(/[%_\\]/g, '')}%`);
            const { data } = await q;
            if (!cancelled)
                setResults(data ?? []);
        }, 200);
        return () => { cancelled = true; clearTimeout(t); };
    }, [query]);
    async function checkIn(m) {
        if (busy)
            return;
        setBusy(m.id);
        setError('');
        const { data, error } = await supabase.rpc('check_in', { p_member_id: m.id });
        setBusy('');
        if (error)
            return setError(errorMessage(error));
        setResult({ ...data, memberId: m.id });
        setQuery('');
        setResults([]);
        loadToday();
    }
    const bad = result && (result.status === 'expired' || result.status === 'none');
    const owes = result && result.balance !== null && Number(result.balance) > 0;
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Asistencia", subtitle: "Busca al socio por nombre o documento y registra su entrada.", actions: _jsx(ExportButton, { today: today }) }), _jsxs("div", { className: "relative mb-4", children: [_jsx(Icon, { name: "search", className: "pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-muted" }), _jsx(Input, { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Nombre o documento", className: "min-h-12 pl-10 text-base", autoFocus: true, "aria-label": "Buscar socio" })] }), results.length > 0 && (_jsx(Card, { className: "mb-4", children: _jsx("ul", { className: "-my-2 divide-y divide-line/60", children: results.map((m) => (_jsxs("li", { className: "flex items-center justify-between gap-3 py-2", children: [_jsxs("div", { className: "min-w-0", children: [_jsxs("div", { className: "truncate font-medium text-silver", children: [m.first_names, " ", m.last_names] }), _jsxs("div", { className: "flex flex-wrap items-center gap-2 text-xs text-muted", children: [m.doc_number ?? '', " ", _jsx(MemberStatusBadge, { status: m.status })] })] }), _jsx(Button, { className: "min-h-11 shrink-0", loading: busy === m.id, onClick: () => checkIn(m), children: "Registrar entrada" })] }, m.id))) }) })), error && _jsx("div", { className: "mb-4", children: _jsx(Alert, { children: error }) }), result && (_jsxs("div", { className: `mb-5 rounded-xl border p-5 ${bad ? 'border-danger/60 bg-danger/10' : owes ? 'border-accent/60 bg-accent/10' : 'border-income/50 bg-income/10'}`, role: "status", children: [_jsx("div", { className: "font-display text-2xl font-bold text-silver uppercase", children: result.name }), _jsx("div", { className: `mt-1 text-lg font-semibold ${bad ? 'text-danger' : 'text-income'}`, children: result.status === 'expired' ? `Membresía vencida${result.due_date ? ` desde el ${formatDate(result.due_date)}` : ''}`
                            : result.status === 'none' ? 'No tiene membresía'
                                : result.status === 'day_pass' ? 'Rutina del día pagada'
                                    : `Al día · vence el ${formatDate(result.due_date)}` }), result.frozen_until && _jsxs("div", { className: "mt-1 text-sm text-accent", children: ["Tiene la membres\u00EDa congelada hasta el ", formatDate(result.frozen_until), "."] }), owes && _jsxs("div", { className: "mt-1 text-lg font-semibold text-accent", children: ["Saldo pendiente ", formatMoney(result.balance)] }), _jsx("div", { className: "mt-2 text-sm text-muted", children: result.already ? `Ya había entrado hoy a las ${formatTime(result.checked_in_at)}.` : `Entrada registrada a las ${formatTime(result.checked_in_at)}.` }), frontDesk && (bad || owes) && (_jsx(Link, { to: `/socios/${result.memberId}/cobrar`, className: "mt-3 inline-block", children: _jsx(Button, { children: bad ? 'Renovar' : 'Cobrar saldo' }) }))] })), _jsx(Card, { title: `Entradas de hoy${rows ? ` (${rows.length})` : ''}`, children: !rows ? _jsx(Spinner, {}) : rows.length === 0 ? _jsx("p", { className: "text-sm text-muted", children: "Nadie ha entrado hoy." }) : (_jsx("ul", { className: "divide-y divide-line/60 text-sm", children: rows.map((r) => (_jsxs("li", { className: "flex items-center justify-between gap-3 py-2", children: [_jsxs(Link, { to: `/socios/${r.member_id}`, className: "min-w-0 truncate text-silver hover:text-accent", children: [r.members?.first_names, " ", r.members?.last_names] }), _jsxs("span", { className: "flex shrink-0 items-center gap-2 text-muted", children: [(r.member_status === 'expired' || r.member_status === 'none') && _jsx(MemberStatusBadge, { status: r.member_status }), formatTime(r.checked_in_at)] })] }, r.id))) })) })] }));
}
const STATUS_TEXT = { active: 'Al día', expired: 'Vencida', day_pass: 'Rutina del día', none: 'Sin membresía' };
function ExportButton({ today }) {
    const [open, setOpen] = useState(false);
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [busy, setBusy] = useState(false);
    async function download() {
        if (!from || !to)
            return;
        setBusy(true);
        const { data } = await supabase.from('attendance')
            .select('check_date, checked_in_at, member_status, members(first_names, last_names, doc_type, doc_number)')
            .gte('check_date', from).lte('check_date', to).eq('status', 'active').order('checked_in_at').limit(20000);
        setBusy(false);
        const esc = (v) => `"${v.replace(/"/g, '""')}"`;
        const lines = [['Fecha', 'Hora', 'Nombres', 'Apellidos', 'Documento', 'Estado'].join(';')];
        for (const r of data ?? []) {
            lines.push([r.check_date, formatTime(r.checked_in_at), r.members?.first_names ?? '', r.members?.last_names ?? '',
                `${r.members?.doc_type ?? ''} ${r.members?.doc_number ?? ''}`, STATUS_TEXT[r.member_status] ?? r.member_status].map(esc).join(';'));
        }
        const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `asistencia_${from}_a_${to}.csv`;
        a.click();
        URL.revokeObjectURL(a.href);
    }
    if (!open)
        return _jsx(Button, { variant: "secondary", onClick: () => { setOpen(true); setFrom(today ?? ''); setTo(today ?? ''); }, children: "Exportar" });
    return (_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx(Input, { type: "date", value: from, max: to, onChange: (e) => setFrom(e.target.value), "aria-label": "Desde", className: "w-40" }), _jsx(Input, { type: "date", value: to, min: from, onChange: (e) => setTo(e.target.value), "aria-label": "Hasta", className: "w-40" }), _jsx(Button, { loading: busy, onClick: download, children: "Descargar" })] }));
}
