import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Spinner, Textarea } from '../components/ui';
import { errorMessage, newIdempotencyKey, supabase } from '../lib/supabase';
import { formatDate, formatDateTime, formatMoney, formatTime, parseMoneyInput } from '../lib/format';
import { useToday } from '../lib/today';
import { isManager } from '../nav';
export default function CashPage() {
    const { profile } = useAuth();
    const manager = isManager(profile?.role);
    const today = useToday();
    const [report, setReport] = useState(null);
    const [openId, setOpenId] = useState(undefined);
    const [movements, setMovements] = useState([]);
    const [names, setNames] = useState({});
    const [error, setError] = useState('');
    const [closing, setClosing] = useState(false);
    const [voiding, setVoiding] = useState(null);
    const load = useCallback(async () => {
        const { data, error } = await supabase.from('cash_sessions').select('id').eq('status', 'open').maybeSingle();
        if (error)
            return setError(errorMessage(error));
        const id = data?.id ?? null;
        setOpenId(id);
        if (!id)
            return setReport(null);
        const [r, mv, ps] = await Promise.all([
            supabase.rpc('cash_report', { p_session_id: id }),
            supabase.from('cash_movements').select('*').eq('session_id', id).order('created_at', { ascending: false }),
            supabase.from('profiles').select('id, full_name'),
        ]);
        if (r.error)
            return setError(errorMessage(r.error));
        setReport(r.data);
        setMovements(mv.data ?? []);
        setNames(Object.fromEntries((ps.data ?? []).map((p) => [p.id, p.full_name])));
    }, []);
    useEffect(() => { load(); }, [load]);
    if (error)
        return _jsx(Alert, { children: error });
    if (openId === undefined)
        return _jsx(Spinner, {});
    const s = report?.sessions[0];
    const digital = report?.by_method.filter((m) => !m.is_cash) ?? [];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Caja", subtitle: s ? `Turno abierto por ${s.opened_by} · ${formatDateTime(s.opened_at)}` : 'No hay caja abierta.' }), !openId ? (_jsx(OpenForm, { onDone: load })) : s && (_jsxs("div", { className: "grid gap-5 lg:grid-cols-[1fr_22rem]", children: [_jsxs("div", { className: "space-y-5", children: [_jsxs(Card, { title: "Efectivo del turno", children: [_jsxs("dl", { className: "space-y-2 text-sm", children: [_jsx(Row, { label: "Base", children: formatMoney(s.opening_amount) }), _jsx(Row, { label: "Cobros en efectivo", children: _jsxs("span", { className: "text-income", children: ["+", formatMoney(s.cash_sales)] }) }), _jsx(Row, { label: "Entradas de caja", children: _jsxs("span", { className: "text-income", children: ["+", formatMoney(s.cash_in)] }) }), _jsx(Row, { label: "Salidas de caja", children: _jsxs("span", { className: "text-danger", children: ["-", formatMoney(s.cash_out)] }) }), _jsx("div", { className: "border-t border-line pt-2", children: _jsx(Row, { label: "Debe haber en caja", children: _jsx("span", { className: "font-display text-2xl font-bold text-silver", children: formatMoney(s.expected_cash) }) }) })] }), _jsx(Button, { className: "mt-4 w-full min-h-12", onClick: () => setClosing(true), children: "Cerrar caja" })] }), _jsx(Card, { title: "Pagos digitales", actions: _jsx("span", { className: "text-xs text-muted", children: "No entran en el conteo" }), children: digital.length === 0 ? _jsx("p", { className: "text-sm text-muted", children: "Sin pagos digitales en este turno." }) : (_jsxs("dl", { className: "space-y-2 text-sm", children: [digital.map((m) => _jsx(Row, { label: `${m.method} (${m.count})`, children: formatMoney(m.total) }, m.method)), _jsx("div", { className: "border-t border-line pt-2", children: _jsx(Row, { label: "Total digital", children: _jsx("span", { className: "font-semibold text-silver", children: formatMoney(s.digital_sales) }) }) })] })) }), _jsx(Card, { title: "Movimientos de caja", children: movements.length === 0 ? _jsx("p", { className: "text-sm text-muted", children: "Sin entradas ni salidas." }) : (_jsx("ul", { className: "divide-y divide-line/60 text-sm", children: movements.map((m) => (_jsxs("li", { className: `flex flex-wrap items-center justify-between gap-2 py-2 ${m.status === 'voided' ? 'opacity-50' : ''}`, children: [_jsxs("div", { children: [_jsx("div", { className: "text-silver", children: m.reason }), _jsxs("div", { className: "text-xs text-muted", children: [formatDateTime(m.created_at), " \u00B7 ", names[m.created_by] ?? '—', m.status === 'voided' && _jsxs("span", { className: "text-danger", children: [" \u00B7 Anulado: ", m.void_reason] })] })] }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsxs("span", { className: m.kind === 'in' ? 'text-income' : 'text-danger', children: [m.kind === 'in' ? '+' : '-', formatMoney(m.amount)] }), manager && m.status === 'active' && _jsx(Button, { variant: "ghost", onClick: () => setVoiding(m), children: "Anular" })] })] }, m.id))) })) })] }), _jsx("div", { className: "lg:sticky lg:top-6 lg:self-start", children: _jsx(MovementForm, { onDone: load }) })] })), today && _jsx(DayClose, { today: today, refreshKey: report }), closing && s && _jsx(CloseDialog, { session: s, onClose: () => setClosing(false), onDone: () => { setClosing(false); load(); } }), voiding && _jsx(VoidMovementDialog, { movement: voiding, onClose: () => setVoiding(null), onDone: () => { setVoiding(null); load(); } })] }));
}
function OpenForm({ onDone }) {
    const [base, setBase] = useState('');
    const [notes, setNotes] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        setBusy(true);
        const { error } = await supabase.rpc('open_cash_session', { p_opening: Number(base || 0), p_notes: notes });
        setBusy(false);
        if (error)
            return setError(errorMessage(error));
        onDone();
    }
    return (_jsx(Card, { title: "Abrir caja", className: "max-w-md", children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx(Field, { label: "Base (efectivo con el que arranca el turno)", children: _jsx(Input, { inputMode: "numeric", value: base ? formatMoney(base) : '', placeholder: "$0", onChange: (e) => setBase(parseMoneyInput(e.target.value) ?? ''), autoFocus: true }) }), _jsx(Field, { label: "Notas (opcional)", children: _jsx(Input, { value: notes, onChange: (e) => setNotes(e.target.value) }) }), error && _jsx(Alert, { children: error }), _jsx(Button, { type: "submit", loading: busy, className: "w-full min-h-12", children: "Abrir caja" })] }) }));
}
function MovementForm({ onDone }) {
    const [kind, setKind] = useState('out');
    const [amount, setAmount] = useState('');
    const [reason, setReason] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const key = useRef(newIdempotencyKey());
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        if (!Number(amount))
            return setError('Escribe el valor.');
        if (reason.trim().length < 3)
            return setError('Escribe el motivo.');
        setBusy(true);
        const { error } = await supabase.rpc('add_cash_movement', { p_kind: kind, p_amount: Number(amount), p_reason: reason, p_idempotency_key: key.current });
        setBusy(false);
        if (error)
            return setError(errorMessage(error));
        key.current = newIdempotencyKey();
        setAmount('');
        setReason('');
        onDone();
    }
    return (_jsx(Card, { title: "Entrada o salida", children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx("div", { className: "grid grid-cols-2 gap-2", children: [['out', 'Salida'], ['in', 'Entrada']].map(([k, label]) => (_jsx("button", { type: "button", "aria-pressed": kind === k, onClick: () => setKind(k), className: `min-h-11 rounded-lg border text-sm ${kind === k ? 'border-accent bg-accent/10 font-semibold text-accent' : 'border-line text-muted hover:text-silver'}`, children: label }, k))) }), _jsx(Field, { label: "Valor", children: _jsx(Input, { inputMode: "numeric", value: amount ? formatMoney(amount) : '', placeholder: "$0", onChange: (e) => setAmount(parseMoneyInput(e.target.value) ?? '') }) }), _jsx(Field, { label: "Motivo", children: _jsx(Input, { value: reason, onChange: (e) => setReason(e.target.value), placeholder: kind === 'out' ? 'Ej.: compra de agua' : 'Ej.: sencillo' }) }), error && _jsx(Alert, { children: error }), _jsxs(Button, { type: "submit", variant: "secondary", loading: busy, className: "w-full", children: ["Registrar ", kind === 'out' ? 'salida' : 'entrada'] })] }) }));
}
function CloseDialog({ session, onClose, onDone }) {
    const [counted, setCounted] = useState('');
    const [notes, setNotes] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const diff = counted === '' ? null : Number(counted) - Number(session.expected_cash);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        if (counted === '')
            return setError('Escribe el efectivo que contaste.');
        if (diff !== 0 && notes.trim().length < 3)
            return setError('Hay diferencia: escribe una nota explicándola.');
        setBusy(true);
        const { error } = await supabase.rpc('close_cash_session', { p_session_id: session.id, p_counted: Number(counted), p_notes: notes });
        if (error) {
            setBusy(false);
            return setError(errorMessage(error));
        }
        onDone();
    }
    return (_jsx(Modal, { title: "Cerrar caja", onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsxs("p", { className: "text-sm text-muted", children: ["Cuenta solo el efectivo. Debe haber ", _jsx("span", { className: "font-semibold text-silver", children: formatMoney(session.expected_cash) }), "."] }), _jsx(Field, { label: "Efectivo contado", children: _jsx(Input, { inputMode: "numeric", value: counted !== '' ? formatMoney(counted) : '', placeholder: "$0", onChange: (e) => setCounted(parseMoneyInput(e.target.value) ?? ''), autoFocus: true }) }), diff !== null && (_jsx("p", { className: `text-sm font-semibold ${diff === 0 ? 'text-income' : 'text-danger'}`, children: diff === 0 ? 'Cuadra exacto.' : diff > 0 ? `Sobran ${formatMoney(diff)}` : `Faltan ${formatMoney(-diff)}` })), _jsx(Field, { label: "Notas", children: _jsx(Textarea, { rows: 2, value: notes, onChange: (e) => setNotes(e.target.value) }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: "Cerrar caja" })] })] }) }));
}
function VoidMovementDialog({ movement, onClose, onDone }) {
    const [reason, setReason] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        if (reason.trim().length < 5)
            return setError('Escribe el motivo de la anulación.');
        setBusy(true);
        const { error } = await supabase.rpc('void_cash_movement', { p_id: movement.id, p_reason: reason });
        if (error) {
            setBusy(false);
            return setError(errorMessage(error));
        }
        onDone();
    }
    return (_jsx(Modal, { title: "Anular movimiento", onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsxs("p", { className: "text-sm text-muted", children: [movement.kind === 'in' ? 'Entrada' : 'Salida', " de ", formatMoney(movement.amount), ": ", movement.reason] }), _jsx(Field, { label: "Motivo", children: _jsx(Textarea, { rows: 2, value: reason, onChange: (e) => setReason(e.target.value), autoFocus: true }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", variant: "danger", loading: busy, children: "Anular" })] })] }) }));
}
function DayClose({ today, refreshKey }) {
    const [date, setDate] = useState(today);
    const [report, setReport] = useState(null);
    useEffect(() => {
        supabase.rpc('cash_report', { p_date: date }).then(({ data }) => setReport(data));
    }, [date, refreshKey]);
    const sum = (k) => report?.sessions.reduce((a, s) => a + Number(s[k] ?? 0), 0) ?? 0;
    const closed = report?.sessions.filter((s) => s.status === 'closed') ?? [];
    return (_jsx(Card, { title: "Cierre del d\u00EDa", className: "mt-5", actions: _jsx(Input, { type: "date", value: date, max: today, onChange: (e) => setDate(e.target.value), "aria-label": "Fecha", className: "w-44" }), children: !report ? _jsx(Spinner, {}) : report.sessions.length === 0 ? (_jsxs("p", { className: "text-sm text-muted", children: ["No hubo turnos el ", formatDate(date), "."] })) : (_jsxs(_Fragment, { children: [_jsx("div", { className: "-mx-1 overflow-x-auto", children: _jsxs("table", { className: "w-full min-w-[40rem] text-sm", children: [_jsx("thead", { children: _jsxs("tr", { className: "text-left text-xs tracking-wide text-muted uppercase", children: [_jsx("th", { className: "px-1 py-2 font-medium", children: "Turno" }), _jsx("th", { className: "px-1 py-2 text-right font-medium", children: "Base" }), _jsx("th", { className: "px-1 py-2 text-right font-medium", children: "Efectivo" }), _jsx("th", { className: "px-1 py-2 text-right font-medium", children: "Digital" }), _jsx("th", { className: "px-1 py-2 text-right font-medium", children: "Esperado" }), _jsx("th", { className: "px-1 py-2 text-right font-medium", children: "Contado" }), _jsx("th", { className: "px-1 py-2 text-right font-medium", children: "Diferencia" })] }) }), _jsx("tbody", { className: "divide-y divide-line/60", children: report.sessions.map((s) => (_jsxs("tr", { children: [_jsxs("td", { className: "px-1 py-2", children: [_jsx("div", { className: "text-silver", children: s.opened_by }), _jsxs("div", { className: "text-xs text-muted", children: [formatTime(s.opened_at), s.status === 'closed' && ` → ${formatTime(s.closed_at)}`] }), s.status === 'open' && _jsx(Badge, { tone: "accent", children: "Abierta" }), s.close_notes && _jsx("div", { className: "text-xs text-muted", children: s.close_notes })] }), _jsx("td", { className: "px-1 py-2 text-right", children: formatMoney(s.opening_amount) }), _jsx("td", { className: "px-1 py-2 text-right", children: formatMoney(Number(s.cash_sales) + Number(s.cash_in) - Number(s.cash_out)) }), _jsx("td", { className: "px-1 py-2 text-right", children: formatMoney(s.digital_sales) }), _jsx("td", { className: "px-1 py-2 text-right", children: formatMoney(s.expected_cash) }), _jsx("td", { className: "px-1 py-2 text-right", children: s.counted_cash === null ? '—' : formatMoney(s.counted_cash) }), _jsx("td", { className: `px-1 py-2 text-right font-semibold ${Number(s.difference) === 0 ? 'text-income' : s.difference === null ? '' : 'text-danger'}`, children: s.difference === null ? '—' : formatMoney(s.difference) })] }, s.id))) })] }) }), _jsxs("dl", { className: "mt-4 grid gap-2 border-t border-line pt-4 text-sm sm:grid-cols-2", children: [_jsx(Row, { label: "Cobros en efectivo", children: formatMoney(sum('cash_sales')) }), _jsx(Row, { label: "Cobros digitales", children: formatMoney(sum('digital_sales')) }), _jsxs(Row, { label: "Entradas / salidas", children: [formatMoney(sum('cash_in')), " / -", formatMoney(sum('cash_out'))] }), _jsx(Row, { label: "Total cobrado del d\u00EDa", children: _jsx("span", { className: "font-semibold text-income", children: formatMoney(sum('cash_sales') + sum('digital_sales')) }) }), closed.length > 0 && _jsx(Row, { label: "Diferencia de los cierres", children: _jsx("span", { className: closed.reduce((a, s) => a + Number(s.difference), 0) === 0 ? 'text-income' : 'text-danger', children: formatMoney(closed.reduce((a, s) => a + Number(s.difference), 0)) }) })] }), report.by_method.length > 0 && (_jsx("div", { className: "mt-4 flex flex-wrap gap-2", children: report.by_method.map((m) => _jsxs(Badge, { children: [m.method, ": ", formatMoney(m.total)] }, m.method)) }))] })) }));
}
function Row({ label, children }) {
    return (_jsxs("div", { className: "flex items-center justify-between gap-3", children: [_jsx("dt", { className: "text-muted", children: label }), _jsx("dd", { children: children })] }));
}
