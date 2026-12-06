import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Button, Card, Input, PageHeader, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { errorMessage, supabase } from '../lib/supabase';
import { docText, formatDate, formatMoney, joinParts, normalizeSearch } from '../lib/format';
import { ageOn, useToday } from '../lib/today';
import { canEditMembers } from '../nav';
import { MemberStatusBadge } from '../components/MemberStatus';
const LIMIT = 50;
export default function MembersPage() {
    const { profile } = useAuth();
    const navigate = useNavigate();
    const today = useToday();
    const [query, setQuery] = useState('');
    const [members, setMembers] = useState(null);
    const [balances, setBalances] = useState({});
    const frontDesk = canEditMembers(profile?.role);
    const [error, setError] = useState('');
    useEffect(() => {
        let cancelled = false;
        const t = setTimeout(async () => {
            let q = supabase
                .from('member_summary')
                .select('*')
                .order('first_names')
                .order('last_names')
                .limit(LIMIT);
            // Cada palabra debe aparecer en el nombre, apellido o documento (sin importar tildes).
            for (const word of normalizeSearch(query).split(/\s+/).filter(Boolean)) {
                q = q.ilike('search_text', `%${word.replace(/[%_\\]/g, '')}%`);
            }
            const { data, error } = await q;
            if (cancelled)
                return;
            if (error)
                return setError(errorMessage(error));
            setError('');
            const list = data;
            setMembers(list);
            // El saldo solo lo ve quien maneja dinero (no el Entrenador).
            if (frontDesk && list.length) {
                const { data: b } = await supabase.from('member_balances').select('member_id, balance').in('member_id', list.map((m) => m.id));
                if (!cancelled)
                    setBalances(Object.fromEntries((b ?? []).map((x) => [x.member_id, Number(x.balance)])));
            }
        }, 250);
        return () => {
            cancelled = true;
            clearTimeout(t);
        };
    }, [query, frontDesk]);
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Socios", actions: frontDesk && (_jsxs(Button, { onClick: () => navigate('/socios/nuevo'), children: [_jsx(Icon, { name: "plus", className: "h-4 w-4" }), " Nuevo socio"] })) }), _jsxs("div", { className: "relative mb-4", children: [_jsx(Icon, { name: "search", className: "pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-muted" }), _jsx(Input, { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Buscar por nombre o documento", className: "min-h-12 pl-10 text-base", autoFocus: true, "aria-label": "Buscar socio" })] }), error && _jsx("div", { className: "mb-4", children: _jsx(Alert, { children: error }) }), _jsxs(Card, { children: [!members ? (_jsx(Spinner, {})) : members.length === 0 ? (_jsx("p", { className: "py-8 text-center text-sm text-muted", children: query ? 'No hay socios que coincidan con la búsqueda.' : 'Todavía no hay socios registrados.' })) : (_jsx("ul", { className: "-my-2 divide-y divide-line/60", children: members.map((m) => {
                            const age = today ? ageOn(m.birth_date, today) : null;
                            const minorNoGuardian = age !== null && age < 18 && !m.guardian_name;
                            return (_jsx("li", { children: _jsxs(Link, { to: `/socios/${m.id}`, className: "-mx-2 flex min-h-14 items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-card-2", children: [_jsxs("div", { className: "min-w-0", children: [_jsxs("div", { className: "truncate font-medium text-silver", children: [m.first_names, " ", m.last_names] }), _jsxs("div", { className: "text-xs text-muted", children: [joinParts([docText(m), m.phone]) || 'Faltan datos', age !== null && _jsxs(_Fragment, { children: [" \u00B7 ", age, " a\u00F1os"] })] })] }), _jsxs("div", { className: "flex shrink-0 flex-col items-end gap-1 text-right", children: [_jsxs("div", { className: "flex items-center gap-2", children: [minorNoGuardian && _jsx("span", { className: "text-xs text-danger", children: "Menor sin acudiente" }), _jsx(MemberStatusBadge, { status: m.status })] }), m.due_date && _jsxs("span", { className: `text-xs ${m.status === 'expired' ? 'text-danger' : 'text-muted'}`, children: [m.status === 'expired' ? 'Venció' : 'Vence', " ", formatDate(m.due_date)] }), balances[m.id] > 0 && _jsxs("span", { className: "text-xs font-semibold text-danger", children: ["Saldo ", formatMoney(balances[m.id])] })] })] }) }, m.id));
                        }) })), members && members.length === LIMIT && (_jsxs("p", { className: "mt-3 text-center text-xs text-muted", children: ["Se muestran los primeros ", LIMIT, ". Escribe en el buscador para encontrar a alguien."] }))] })] }));
}
