import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../components/ui';
import { errorMessage, newIdempotencyKey, supabase } from '../lib/supabase';
import { formatDate, formatMoney, parseMoneyInput } from '../lib/format';
import { useToday } from '../lib/today';
import { EXPENSE_CATEGORIES, monthLabel, monthRange } from '../lib/months';
export default function ExpensesPage() {
    const today = useToday();
    const [ym, setYm] = useState('');
    const [rows, setRows] = useState(null);
    const [names, setNames] = useState({});
    const [voiding, setVoiding] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => { if (today && !ym)
        setYm(today.slice(0, 7)); }, [today, ym]);
    const load = useCallback(async () => {
        if (!ym)
            return;
        const [start, end] = monthRange(ym);
        const [e, p] = await Promise.all([
            supabase.from('expenses').select('*').gte('expense_date', start).lte('expense_date', end).order('expense_date', { ascending: false }).order('created_at', { ascending: false }),
            supabase.from('profiles').select('id, full_name'),
        ]);
        if (e.error)
            return setError(errorMessage(e.error));
        setRows(e.data);
        setNames(Object.fromEntries((p.data ?? []).map((x) => [x.id, x.full_name])));
    }, [ym]);
    useEffect(() => { load(); }, [load]);
    if (!today || !ym)
        return _jsx(Spinner, {});
    const active = rows?.filter((r) => r.status === 'active') ?? [];
    const total = active.reduce((s, r) => s + Number(r.amount), 0);
    const byCat = Object.keys(EXPENSE_CATEGORIES).map((c) => ({ c, t: active.filter((r) => r.category === c).reduce((s, r) => s + Number(r.amount), 0) })).filter((x) => x.t > 0);
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Gastos", actions: _jsx(Input, { type: "month", value: ym, max: today.slice(0, 7), onChange: (e) => e.target.value && setYm(e.target.value), className: "w-44", "aria-label": "Mes" }) }), error && _jsx("div", { className: "mb-4", children: _jsx(Alert, { children: error }) }), _jsxs("div", { className: "grid gap-5 lg:grid-cols-[1fr_22rem]", children: [_jsxs("div", { className: "space-y-5", children: [_jsx(Card, { title: `Total de ${monthLabel(ym)}`, actions: _jsx("span", { className: "font-display text-2xl font-bold text-danger", children: formatMoney(total) }), children: byCat.length === 0 ? _jsx("p", { className: "text-sm text-muted", children: "Sin gastos este mes." }) : (_jsx("ul", { className: "space-y-2 text-sm", children: byCat.map(({ c, t }) => (_jsxs("li", { children: [_jsxs("div", { className: "flex justify-between", children: [_jsx("span", { className: "text-muted", children: EXPENSE_CATEGORIES[c] }), _jsx("span", { className: "text-silver", children: formatMoney(t) })] }), _jsx("div", { className: "mt-1 h-1.5 overflow-hidden rounded-full bg-line", children: _jsx("div", { className: "h-full rounded-full bg-danger/70", style: { width: `${Math.round((t / total) * 100)}%` } }) })] }, c))) })) }), _jsx(Card, { title: "Detalle", children: !rows ? _jsx(Spinner, {}) : rows.length === 0 ? _jsx("p", { className: "text-sm text-muted", children: "Sin gastos este mes." }) : (_jsx("ul", { className: "divide-y divide-line/60 text-sm", children: rows.map((r) => (_jsxs("li", { className: `flex flex-wrap items-center justify-between gap-2 py-2 ${r.status === 'voided' ? 'opacity-50' : ''}`, children: [_jsxs("div", { className: "min-w-0", children: [_jsx("div", { className: "text-silver", children: r.description }), _jsxs("div", { className: "flex flex-wrap items-center gap-2 text-xs text-muted", children: [formatDate(r.expense_date), " \u00B7 ", _jsx(Badge, { children: EXPENSE_CATEGORIES[r.category] }), " \u00B7 ", names[r.created_by] ?? '—', r.status === 'voided' && _jsxs("span", { className: "text-danger", children: ["Anulado: ", r.void_reason] })] })] }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx("span", { className: "font-semibold text-silver", children: formatMoney(r.amount) }), r.status === 'active' && r.category !== 'entrenadores' && _jsx(Button, { variant: "ghost", onClick: () => setVoiding(r), children: "Anular" })] })] }, r.id))) })) })] }), _jsx("div", { className: "lg:sticky lg:top-6 lg:self-start", children: _jsx(ExpenseForm, { today: today, onDone: load }) })] }), voiding && _jsx(VoidDialog, { expense: voiding, onClose: () => setVoiding(null), onDone: () => { setVoiding(null); load(); } })] }));
}
function ExpenseForm({ today, onDone }) {
    const [date, setDate] = useState(today);
    const [category, setCategory] = useState('servicios');
    const [description, setDescription] = useState('');
    const [amount, setAmount] = useState('');
    const [error, setError] = useState('');
    const [ok, setOk] = useState(false);
    const [busy, setBusy] = useState(false);
    const key = useRef(newIdempotencyKey());
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        setOk(false);
        if (!Number(amount))
            return setError('Escribe el valor.');
        if (description.trim().length < 3)
            return setError('Escribe la descripción.');
        setBusy(true);
        const { error } = await supabase.rpc('add_expense', { p_date: date, p_category: category, p_description: description, p_amount: Number(amount), p_idempotency_key: key.current });
        setBusy(false);
        if (error)
            return setError(errorMessage(error));
        key.current = newIdempotencyKey();
        setDescription('');
        setAmount('');
        setOk(true);
        onDone();
    }
    return (_jsx(Card, { title: "Registrar gasto", children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx(Field, { label: "Fecha", children: _jsx(Input, { type: "date", value: date, max: today, onChange: (e) => setDate(e.target.value) }) }), _jsx(Field, { label: "Categor\u00EDa", children: _jsx(Select, { value: category, onChange: (e) => setCategory(e.target.value), children: Object.entries(EXPENSE_CATEGORIES).map(([k, l]) => _jsx("option", { value: k, children: l }, k)) }) }), category === 'entrenadores' && _jsx("p", { className: "text-xs text-muted", children: "Los pagos por horas se registran solos al confirmar la liquidaci\u00F3n en Entrenadores." }), _jsx(Field, { label: "Descripci\u00F3n", children: _jsx(Input, { value: description, onChange: (e) => setDescription(e.target.value), placeholder: "Ej.: recibo de luz" }) }), _jsx(Field, { label: "Valor", children: _jsx(Input, { inputMode: "numeric", value: amount ? formatMoney(amount) : '', placeholder: "$0", onChange: (e) => setAmount(parseMoneyInput(e.target.value) ?? '') }) }), error && _jsx(Alert, { children: error }), ok && _jsx(Alert, { kind: "success", children: "Gasto registrado." }), _jsx(Button, { type: "submit", loading: busy, className: "w-full", children: "Registrar gasto" })] }) }));
}
function VoidDialog({ expense, onClose, onDone }) {
    const [reason, setReason] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        if (reason.trim().length < 5)
            return setError('Escribe el motivo.');
        setBusy(true);
        const { error } = await supabase.rpc('void_expense', { p_id: expense.id, p_reason: reason });
        if (error) {
            setBusy(false);
            return setError(errorMessage(error));
        }
        onDone();
    }
    return (_jsx(Modal, { title: "Anular gasto", onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsxs("p", { className: "text-sm text-muted", children: [expense.description, " \u00B7 ", formatMoney(expense.amount)] }), _jsx(Field, { label: "Motivo", children: _jsx(Textarea, { rows: 2, value: reason, onChange: (e) => setReason(e.target.value), autoFocus: true }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", variant: "danger", loading: busy, children: "Anular" })] })] }) }));
}
