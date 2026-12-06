import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from 'react';
import { Alert, Card, Input, PageHeader, Select, Spinner } from '../components/ui';
import { DueList } from '../components/DueList';
import { errorMessage, supabase } from '../lib/supabase';
import { normalizeSearch } from '../lib/format';
import { fetchToday } from '../lib/today';
function addDays(iso, n) {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}
export default function DuesPage() {
    const [today, setToday] = useState(null);
    const [days, setDays] = useState([3, 2, 0]);
    const [members, setMembers] = useState(null);
    const [tab, setTab] = useState('0');
    const [expiredRange, setExpiredRange] = useState('30');
    const [query, setQuery] = useState('');
    const [error, setError] = useState('');
    useEffect(() => {
        ;
        (async () => {
            try {
                const t = await fetchToday();
                setToday(t);
                const [s, m] = await Promise.all([
                    supabase.from('gym_settings').select('reminder_days').eq('id', 1).single(),
                    supabase.from('member_summary').select('*').not('due_date', 'is', null).lte('due_date', addDays(t, 31)).order('due_date'),
                ]);
                if (s.data)
                    setDays(s.data.reminder_days);
                if (m.error)
                    throw m.error;
                setMembers(m.data);
            }
            catch (e) {
                setError(errorMessage(e));
            }
        })();
    }, []);
    const tabs = useMemo(() => {
        if (!today)
            return [];
        const list = [...days].sort((a, b) => a - b).map((d) => ({
            key: String(d),
            label: d === 0 ? 'Vencen hoy' : d === 1 ? 'Vencen mañana' : `Vencen en ${d} días`,
            test: (due) => due === addDays(today, d),
            empty: d === 0 ? 'Nadie vence hoy.' : `Nadie vence en ${d} días.`,
        }));
        list.push({ key: 'next7', label: 'Próximos 7 días', test: (due) => due > today && due <= addDays(today, 7), empty: 'Nadie vence en los próximos 7 días.' });
        list.push({
            key: 'expired',
            label: 'Vencidos',
            test: (due) => due < today && (expiredRange === 'all' || due >= addDays(today, -Number(expiredRange))),
            empty: 'No hay socios vencidos en ese rango.',
        });
        return list;
    }, [today, days, expiredRange]);
    if (error)
        return _jsx(Alert, { children: error });
    if (!members || !today)
        return _jsx(Spinner, {});
    const q = normalizeSearch(query);
    const filtered = (t) => members.filter((m) => m.due_date && t.test(m.due_date) && (!q || normalizeSearch(`${m.first_names} ${m.last_names} ${m.doc_number ?? ''}`).includes(q)));
    const current = tabs.find((t) => t.key === tab) ?? tabs[0];
    const rows = filtered(current);
    if (current.key === 'expired')
        rows.sort((a, b) => (b.due_date ?? '').localeCompare(a.due_date ?? ''));
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Vencimientos", subtitle: "El bot\u00F3n de WhatsApp abre el chat con el mensaje listo; no env\u00EDa nada solo." }), _jsx("div", { className: "mb-4 flex flex-wrap gap-2", role: "tablist", children: tabs.map((t) => {
                    const n = filtered(t).length;
                    return (_jsxs("button", { role: "tab", "aria-selected": t.key === current.key, onClick: () => setTab(t.key), className: `min-h-10 rounded-lg border px-3 text-sm transition ${t.key === current.key ? 'border-accent bg-accent/10 font-semibold text-accent' : 'border-line text-muted hover:text-silver'}`, children: [t.label, " ", _jsxs("span", { className: t.key === 'expired' && n > 0 ? 'text-danger' : '', children: ["(", n, ")"] })] }, t.key));
                }) }), _jsxs("div", { className: "mb-4 flex flex-wrap gap-3", children: [_jsx("div", { className: "min-w-56 flex-1", children: _jsx(Input, { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Filtrar por nombre o documento", "aria-label": "Filtrar" }) }), current.key === 'expired' && (_jsx("div", { className: "w-48", children: _jsxs(Select, { value: expiredRange, onChange: (e) => setExpiredRange(e.target.value), "aria-label": "Rango de vencidos", children: [_jsx("option", { value: "7", children: "\u00DAltimos 7 d\u00EDas" }), _jsx("option", { value: "30", children: "\u00DAltimos 30 d\u00EDas" }), _jsx("option", { value: "90", children: "\u00DAltimos 90 d\u00EDas" }), _jsx("option", { value: "all", children: "Todos" })] }) }))] }), _jsx(Card, { children: _jsx(DueList, { members: rows, today: today, emptyText: current.empty }) })] }));
}
