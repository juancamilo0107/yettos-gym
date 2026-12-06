import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, PasswordInput, Select, Spinner, Textarea } from '../components/ui';
import { Icon } from '../components/Icon';
import { errorMessage, newIdempotencyKey, supabase } from '../lib/supabase';
import { formatDate, formatDateTime, formatHours, formatMoney, formatTime, fromBogotaInput, parseMoneyInput, toBogotaInput } from '../lib/format';
import { useToday } from '../lib/today';
function lastDay(ym) {
    const [y, m] = ym.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
function periodOf(ym, kind) {
    const end = String(lastDay(ym)).padStart(2, '0');
    if (kind === 'q1')
        return [`${ym}-01`, `${ym}-15`];
    if (kind === 'q2')
        return [`${ym}-16`, `${ym}-${end}`];
    return [`${ym}-01`, `${ym}-${end}`];
}
/** El último periodo quincenal que ya terminó. */
function defaultPeriod(today) {
    const day = Number(today.slice(8, 10));
    if (day > 15)
        return { ym: today.slice(0, 7), kind: 'q1' };
    const d = new Date(today + 'T00:00:00Z');
    d.setUTCDate(0);
    return { ym: d.toISOString().slice(0, 7), kind: 'q2' };
}
export default function TrainersPage() {
    const today = useToday();
    const [trainers, setTrainers] = useState(null);
    const [pins, setPins] = useState({});
    const [sel, setSel] = useState('');
    const loadTrainers = useCallback(async () => {
        const [t, p] = await Promise.all([
            supabase.from('profiles').select('id, full_name, active').eq('role', 'trainer').order('active', { ascending: false }).order('full_name'),
            supabase.rpc('staff_pin_status'),
        ]);
        const list = t.data ?? [];
        setTrainers(list);
        setPins(Object.fromEntries((p.data ?? []).map((x) => [x.profile_id, x.configured])));
        setSel((s) => s || list[0]?.id || '');
    }, []);
    useEffect(() => { loadTrainers(); }, [loadTrainers]);
    if (!trainers || !today)
        return _jsx(Spinner, {});
    const trainer = trainers.find((t) => t.id === sel);
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Entrenadores", subtitle: "Tarifas por hora, turnos y liquidaci\u00F3n." }), trainers.length === 0 ? (_jsx(Card, { children: _jsx("p", { className: "text-sm text-muted", children: "Todav\u00EDa no hay usuarios con rol Entrenador. Cr\u00E9alos en Usuarios y vuelve aqu\u00ED para asignarles PIN y tarifa." }) })) : (_jsxs(_Fragment, { children: [_jsx("div", { className: "mb-5 flex flex-wrap gap-2", role: "tablist", children: trainers.map((t) => (_jsx("button", { role: "tab", "aria-selected": t.id === sel, onClick: () => setSel(t.id), className: `min-h-10 rounded-lg border px-3 text-sm ${t.id === sel ? 'border-accent bg-accent/10 font-semibold text-accent' : 'border-line text-muted hover:text-silver'} ${t.active ? '' : 'opacity-60'}`, children: t.full_name }, t.id))) }), trainer && _jsx(TrainerDetail, { trainer: trainer, hasPin: pins[trainer.id], today: today, onPin: loadTrainers }, trainer.id)] }))] }));
}
function TrainerDetail({ trainer, hasPin, today, onPin }) {
    const [rates, setRates] = useState([]);
    const [payrolls, setPayrolls] = useState([]);
    const [pinOpen, setPinOpen] = useState(false);
    const def = defaultPeriod(today);
    const [ym, setYm] = useState(def.ym);
    const [kind, setKind] = useState(def.kind);
    const [start, end] = periodOf(ym, kind);
    const [shifts, setShifts] = useState(null);
    const [preview, setPreview] = useState(null);
    const [editing, setEditing] = useState(null);
    const [voiding, setVoiding] = useState(null);
    const load = useCallback(async () => {
        const [r, p, s, pv] = await Promise.all([
            supabase.from('trainer_rates').select('*').eq('trainer_id', trainer.id).order('valid_from', { ascending: false }),
            supabase.from('trainer_payrolls').select('*').eq('trainer_id', trainer.id).order('period_start', { ascending: false }).limit(24),
            supabase.from('shift_overview').select('*').eq('trainer_id', trainer.id).gte('shift_date', start).lte('shift_date', end).order('clock_in'),
            supabase.rpc('preview_payroll', { p_trainer_id: trainer.id, p_start: start, p_end: end }),
        ]);
        setRates(r.data ?? []);
        setPayrolls(p.data ?? []);
        setShifts(s.data ?? []);
        setPreview(pv.data ?? null);
    }, [trainer.id, start, end]);
    useEffect(() => { load(); }, [load]);
    const current = rates.find((r) => r.valid_from <= today);
    return (_jsxs("div", { className: "space-y-5", children: [_jsxs("div", { className: "grid gap-5 lg:grid-cols-2", children: [_jsxs(Card, { title: "PIN y tarifa", actions: _jsx(Button, { variant: "secondary", onClick: () => setPinOpen(true), children: hasPin ? 'Cambiar PIN' : 'Asignar PIN' }), children: [_jsx("p", { className: "mb-3 text-sm text-muted", children: hasPin ? 'Tiene PIN para marcar turno.' : 'Todavía no tiene PIN: no puede marcar turno.' }), _jsx("div", { className: "text-xs tracking-wide text-muted uppercase", children: "Tarifa por hora vigente" }), _jsx("div", { className: "font-display text-3xl font-bold text-silver", children: current ? formatMoney(current.hourly_rate) : '—' }), _jsx(RateForm, { trainerId: trainer.id, today: today, onDone: load }), rates.length > 0 && (_jsx("ul", { className: "mt-3 space-y-1 text-xs text-muted", children: rates.map((r) => _jsxs("li", { children: [formatMoney(r.hourly_rate), " desde el ", formatDate(r.valid_from)] }, r.id)) }))] }), _jsx(Card, { title: "Liquidaciones", children: payrolls.length === 0 ? _jsx("p", { className: "text-sm text-muted", children: "Sin liquidaciones." }) : (_jsx("ul", { className: "divide-y divide-line/60 text-sm", children: payrolls.map((p) => (_jsxs("li", { className: "flex items-center justify-between gap-3 py-2", children: [_jsxs("div", { children: [_jsxs("div", { className: "text-silver", children: [formatDate(p.period_start), " al ", formatDate(p.period_end)] }), _jsxs("div", { className: "text-xs text-muted", children: [formatHours(p.hours), " \u00B7 ", p.shifts_count, " turnos \u00B7 ", formatDateTime(p.confirmed_at)] })] }), _jsx("span", { className: "font-semibold text-silver", children: formatMoney(p.amount) })] }, p.id))) })) })] }), _jsxs(Card, { title: "Turnos y liquidaci\u00F3n", actions: _jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx(Input, { type: "month", value: ym, max: today.slice(0, 7), onChange: (e) => e.target.value && setYm(e.target.value), className: "w-40", "aria-label": "Mes" }), _jsxs(Select, { value: kind, onChange: (e) => setKind(e.target.value), className: "w-44", "aria-label": "Periodo", children: [_jsx("option", { value: "q1", children: "1\u00AA quincena (1-15)" }), _jsx("option", { value: "q2", children: "2\u00AA quincena (16-fin)" }), _jsx("option", { value: "month", children: "Mes completo" })] }), _jsxs(Button, { variant: "secondary", onClick: () => setEditing('new'), children: [_jsx(Icon, { name: "plus", className: "h-4 w-4" }), " Agregar turno"] })] }), children: [_jsxs("p", { className: "mb-3 text-sm text-muted", children: ["Del ", formatDate(start), " al ", formatDate(end)] }), !shifts ? _jsx(Spinner, {}) : shifts.length === 0 ? _jsx("p", { className: "text-sm text-muted", children: "Sin turnos en este periodo." }) : (_jsx("ul", { className: "divide-y divide-line/60 text-sm", children: shifts.map((s) => {
                            const pv = preview?.shifts.find((x) => x.id === s.id);
                            return (_jsxs("li", { className: `flex flex-wrap items-center justify-between gap-2 py-2 ${s.status === 'voided' ? 'opacity-50' : ''}`, children: [_jsxs("div", { children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2 text-silver", children: [formatDate(s.shift_date), " \u00B7 ", formatTime(s.clock_in), " \u2192 ", s.clock_out ? formatTime(s.clock_out) : 'en curso', s.needs_review && _jsx(Badge, { tone: "danger", children: "Revisar: m\u00E1s de 12 h" }), s.source === 'manual' && _jsx(Badge, { children: "Manual" }), s.payroll_id && _jsx(Badge, { tone: "income", children: "Liquidado" }), s.status === 'voided' && _jsx(Badge, { tone: "danger", children: "Anulado" })] }), (s.correction_reason || s.void_reason) && _jsx("div", { className: "text-xs text-muted", children: s.void_reason ?? s.correction_reason })] }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsxs("span", { className: "text-muted", children: [formatHours(s.hours), pv?.amount != null && s.status === 'active' && ` · ${formatMoney(pv.amount)}`] }), s.status === 'active' && !s.payroll_id && (_jsxs(_Fragment, { children: [_jsx(Button, { variant: "ghost", onClick: () => setEditing(s), children: "Corregir" }), _jsx(Button, { variant: "ghost", onClick: () => setVoiding(s), children: "Anular" })] }))] })] }, s.id));
                        }) })), preview && _jsx(PayrollBox, { trainer: trainer, start: start, end: end, today: today, preview: preview, onDone: load })] }), pinOpen && _jsx(PinDialog, { trainer: trainer, onClose: () => setPinOpen(false), onDone: () => { setPinOpen(false); onPin(); } }), editing && _jsx(ShiftDialog, { trainer: trainer, shift: editing === 'new' ? null : editing, onClose: () => setEditing(null), onDone: () => { setEditing(null); load(); } }), voiding && _jsx(VoidShiftDialog, { shift: voiding, onClose: () => setVoiding(null), onDone: () => { setVoiding(null); load(); } })] }));
}
function PayrollBox({ trainer, start, end, today, preview, onDone }) {
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const key = useRef(newIdempotencyKey());
    const pending = preview.shifts.filter((s) => !s.paid);
    const notEnded = end >= today;
    async function confirm() {
        if (busy)
            return;
        setBusy(true);
        setError('');
        const { error } = await supabase.rpc('confirm_payroll', { p_trainer_id: trainer.id, p_start: start, p_end: end, p_idempotency_key: key.current });
        setBusy(false);
        setConfirming(false);
        if (error)
            return setError(errorMessage(error));
        key.current = newIdempotencyKey();
        onDone();
    }
    return (_jsxs("div", { className: "mt-4 rounded-lg border border-line bg-bg p-4", children: [_jsxs("div", { className: "flex flex-wrap items-end justify-between gap-3", children: [_jsxs("div", { children: [_jsx("div", { className: "text-xs tracking-wide text-muted uppercase", children: "Por liquidar" }), _jsx("div", { className: "font-display text-3xl font-bold text-silver", children: formatMoney(preview.amount) }), _jsxs("div", { className: "text-sm text-muted", children: [formatHours(preview.hours), " \u00B7 ", pending.length, " turnos"] })] }), _jsx(Button, { disabled: pending.length === 0 || preview.blocked || preview.missing_rate || notEnded, onClick: () => setConfirming(true), children: "Confirmar liquidaci\u00F3n" })] }), notEnded && pending.length > 0 && _jsx("p", { className: "mt-2 text-xs text-muted", children: "Se puede liquidar cuando termine el periodo." }), preview.blocked && _jsx("p", { className: "mt-2 text-xs text-danger", children: "Hay turnos abiertos o de m\u00E1s de 12 horas sin revisar. Corr\u00EDgelos primero." }), preview.missing_rate && _jsx("p", { className: "mt-2 text-xs text-danger", children: "Falta la tarifa por hora para alguna fecha del periodo." }), error && _jsx("div", { className: "mt-3", children: _jsx(Alert, { children: error }) }), confirming && (_jsx(Modal, { title: "Confirmar liquidaci\u00F3n", onClose: () => setConfirming(false), children: _jsxs("div", { className: "space-y-4", children: [_jsxs("p", { className: "text-sm text-silver", children: [trainer.full_name, ": ", formatHours(preview.hours), " del ", formatDate(start), " al ", formatDate(end), " por ", _jsx("strong", { children: formatMoney(preview.amount) }), "."] }), _jsx("p", { className: "text-xs text-muted", children: "Se registra como gasto de entrenadores y los turnos quedan liquidados (ya no se pueden corregir)." }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { variant: "secondary", onClick: () => setConfirming(false), children: "Cancelar" }), _jsx(Button, { loading: busy, onClick: confirm, children: "Confirmar" })] })] }) }))] }));
}
function RateForm({ trainerId, today, onDone }) {
    const [rate, setRate] = useState('');
    const [from, setFrom] = useState(today);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        if (!Number(rate))
            return setError('Escribe la tarifa.');
        setBusy(true);
        const { error } = await supabase.from('trainer_rates').insert({ trainer_id: trainerId, hourly_rate: Number(rate), valid_from: from });
        setBusy(false);
        if (error)
            return setError(/duplicate|unique/i.test(error.message) ? 'Ya hay una tarifa desde esa fecha.' : errorMessage(error));
        setRate('');
        onDone();
    }
    return (_jsxs("form", { onSubmit: submit, className: "mt-4 space-y-2", noValidate: true, children: [_jsxs("div", { className: "flex flex-wrap items-end gap-2", children: [_jsx("div", { className: "w-32", children: _jsx(Field, { label: "Nueva tarifa", children: _jsx(Input, { inputMode: "numeric", value: rate ? formatMoney(rate) : '', placeholder: "$0", onChange: (e) => setRate(parseMoneyInput(e.target.value) ?? '') }) }) }), _jsx("div", { className: "w-40", children: _jsx(Field, { label: "Desde", children: _jsx(Input, { type: "date", value: from, onChange: (e) => setFrom(e.target.value) }) }) }), _jsx(Button, { type: "submit", variant: "secondary", loading: busy, children: "Guardar" })] }), _jsx("p", { className: "text-xs text-muted", children: "Cambiar la tarifa no altera los turnos anteriores a esa fecha." }), error && _jsx(Alert, { children: error })] }));
}
function PinDialog({ trainer, onClose, onDone }) {
    const [pin, setPin] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        if (!/^\d{4,6}$/.test(pin))
            return setError('El PIN debe tener de 4 a 6 números.');
        setBusy(true);
        const { error } = await supabase.rpc('set_staff_pin', { p_profile_id: trainer.id, p_pin: pin });
        if (error) {
            setBusy(false);
            return setError(errorMessage(error));
        }
        onDone();
    }
    return (_jsx(Modal, { title: `PIN de ${trainer.full_name}`, onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx("p", { className: "text-sm text-muted", children: "D\u00EDselo en persona. El entrenador tambi\u00E9n puede cambiarlo en Mi cuenta." }), _jsx(Field, { label: "PIN (4 a 6 n\u00FAmeros)", children: _jsx(PasswordInput, { inputMode: "numeric", autoComplete: "off", maxLength: 6, value: pin, onChange: (e) => setPin(e.target.value.replace(/\D/g, '')), autoFocus: true }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: "Guardar PIN" })] })] }) }));
}
function ShiftDialog({ trainer, shift, onClose, onDone }) {
    const [inAt, setInAt] = useState(toBogotaInput(shift?.clock_in));
    const [outAt, setOutAt] = useState(toBogotaInput(shift?.clock_out));
    const [reason, setReason] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        if (!inAt)
            return setError('Escribe la hora de entrada.');
        if (!shift && !outAt)
            return setError('Escribe la hora de salida.');
        if (outAt && outAt <= inAt)
            return setError('La salida debe ser después de la entrada.');
        if (reason.trim().length < 5)
            return setError('Escribe el motivo.');
        setBusy(true);
        const { error } = shift
            ? await supabase.rpc('correct_shift', { p_id: shift.id, p_clock_in: fromBogotaInput(inAt), p_clock_out: fromBogotaInput(outAt), p_reason: reason })
            : await supabase.rpc('add_shift', { p_trainer_id: trainer.id, p_clock_in: fromBogotaInput(inAt), p_clock_out: fromBogotaInput(outAt), p_reason: reason });
        if (error) {
            setBusy(false);
            return setError(errorMessage(error));
        }
        onDone();
    }
    return (_jsx(Modal, { title: shift ? 'Corregir turno' : `Agregar turno a ${trainer.full_name}`, onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsxs("div", { className: "grid gap-3 sm:grid-cols-2", children: [_jsx(Field, { label: "Entrada", children: _jsx(Input, { type: "datetime-local", value: inAt, onChange: (e) => setInAt(e.target.value) }) }), _jsx(Field, { label: "Salida", hint: shift ? 'Vacía si sigue en turno.' : undefined, children: _jsx(Input, { type: "datetime-local", value: outAt, onChange: (e) => setOutAt(e.target.value) }) })] }), _jsx(Field, { label: "Motivo", children: _jsx(Textarea, { rows: 2, value: reason, onChange: (e) => setReason(e.target.value), placeholder: "Ej.: olvid\u00F3 marcar la salida" }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: "Guardar" })] })] }) }));
}
function VoidShiftDialog({ shift, onClose, onDone }) {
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
        const { error } = await supabase.rpc('void_shift', { p_id: shift.id, p_reason: reason });
        if (error) {
            setBusy(false);
            return setError(errorMessage(error));
        }
        onDone();
    }
    return (_jsx(Modal, { title: "Anular turno", onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsxs("p", { className: "text-sm text-muted", children: [formatDate(shift.shift_date), " \u00B7 ", formatTime(shift.clock_in), " \u2192 ", shift.clock_out ? formatTime(shift.clock_out) : 'en curso'] }), _jsx(Field, { label: "Motivo", children: _jsx(Textarea, { rows: 2, value: reason, onChange: (e) => setReason(e.target.value), autoFocus: true }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", variant: "danger", loading: busy, children: "Anular" })] })] }) }));
}
