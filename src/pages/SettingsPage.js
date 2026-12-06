import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../components/ui';
import { Icon } from '../components/Icon';
import { errorMessage, supabase } from '../lib/supabase';
import { formatDate, formatMoney, parseMoneyInput } from '../lib/format';
import { FIELD_TYPE_LABEL } from '../lib/types';
export default function SettingsPage() {
    const [settings, setSettings] = useState(null);
    const [methods, setMethods] = useState([]);
    const [error, setError] = useState('');
    const load = useCallback(async () => {
        const [s, m] = await Promise.all([
            supabase.from('gym_settings').select('*').eq('id', 1).single(),
            supabase.from('payment_methods').select('*').order('active', { ascending: false }).order('sort_order').order('name'),
        ]);
        if (s.error)
            return setError(errorMessage(s.error));
        if (m.error)
            return setError(errorMessage(m.error));
        setSettings(s.data);
        setMethods(m.data);
    }, []);
    useEffect(() => {
        load();
    }, [load]);
    if (error)
        return _jsx(Alert, { children: error });
    if (!settings)
        return _jsx(Spinner, {});
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Configuraci\u00F3n", subtitle: "Datos del gimnasio, horarios, m\u00E9todos de pago, recordatorios y metas." }), _jsxs("div", { className: "grid gap-5 xl:grid-cols-2", children: [_jsx(GymDataCard, { settings: settings, onSaved: load }), _jsx(ScheduleCard, { settings: settings, onSaved: load }), _jsx(PaymentMethodsCard, { methods: methods, onSaved: load }), _jsx(RemindersGoalsCard, { settings: settings, onSaved: load }), _jsx("div", { className: "xl:col-span-2", children: _jsx(TemplateCard, { settings: settings, methods: methods, onSaved: load }) }), _jsx(CustomFieldsCard, {})] })] }));
}
async function saveSettings(patch) {
    const { error } = await supabase.from('gym_settings').update(patch).eq('id', 1);
    if (error)
        throw error;
}
function useSave(onSaved) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [ok, setOk] = useState(false);
    async function run(fn) {
        setBusy(true);
        setError('');
        setOk(false);
        try {
            await fn();
            setOk(true);
            onSaved();
        }
        catch (e) {
            setError(errorMessage(e));
        }
        finally {
            setBusy(false);
        }
    }
    return { busy, error, ok, setError, run };
}
function Feedback({ error, ok }) {
    if (error)
        return _jsx(Alert, { children: error });
    if (ok)
        return _jsx(Alert, { kind: "success", children: "Cambios guardados." });
    return null;
}
function GymDataCard({ settings, onSaved }) {
    const [f, setF] = useState({
        name: settings.name,
        slogan: settings.slogan,
        address: settings.address,
        city: settings.city,
        phone: settings.phone,
        whatsapp: settings.whatsapp,
    });
    const s = useSave(onSaved);
    const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
    function submit(e) {
        e.preventDefault();
        if (!f.name.trim())
            return s.setError('El nombre del gimnasio es obligatorio.');
        const wa = f.whatsapp.replace(/\D/g, '');
        if (wa && wa.length !== 10)
            return s.setError('El WhatsApp debe tener 10 dígitos (celular colombiano, sin +57).');
        s.run(() => saveSettings({ ...f, name: f.name.trim(), whatsapp: wa }));
    }
    return (_jsx(Card, { title: "Datos del gimnasio", children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsx(Field, { label: "Nombre", children: _jsx(Input, { value: f.name, onChange: set('name') }) }), _jsx(Field, { label: "Lema", children: _jsx(Input, { value: f.slogan, onChange: set('slogan') }) })] }), _jsx(Field, { label: "Direcci\u00F3n", children: _jsx(Textarea, { rows: 3, value: f.address, onChange: set('address') }) }), _jsx(Field, { label: "Ciudad", children: _jsx(Input, { value: f.city, onChange: set('city') }) }), _jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsx(Field, { label: "Tel\u00E9fono", children: _jsx(Input, { inputMode: "tel", value: f.phone, onChange: set('phone') }) }), _jsx(Field, { label: "WhatsApp", hint: "10 d\u00EDgitos, sin +57.", children: _jsx(Input, { inputMode: "tel", value: f.whatsapp, onChange: set('whatsapp') }) })] }), _jsx(Feedback, { error: s.error, ok: s.ok }), _jsx(Button, { type: "submit", loading: s.busy, children: "Guardar datos" })] }) }));
}
function ScheduleCard({ settings, onSaved }) {
    const [rows, setRows] = useState(settings.schedule);
    const s = useSave(onSaved);
    function update(i, k, v) {
        setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
    }
    function submit(e) {
        e.preventDefault();
        const clean = rows.map((r) => ({ days: r.days.trim(), hours: r.hours.trim() })).filter((r) => r.days || r.hours);
        if (clean.some((r) => !r.days || !r.hours))
            return s.setError('Cada horario necesita los días y las horas.');
        s.run(() => saveSettings({ schedule: clean }));
    }
    return (_jsx(Card, { title: "Horarios", children: _jsxs("form", { onSubmit: submit, className: "space-y-3", noValidate: true, children: [rows.map((r, i) => (_jsxs("div", { className: "flex items-start gap-2", children: [_jsxs("div", { className: "grid flex-1 gap-2 sm:grid-cols-[10rem_1fr]", children: [_jsx(Input, { "aria-label": "D\u00EDas", placeholder: "D\u00EDas", value: r.days, onChange: (e) => update(i, 'days', e.target.value) }), _jsx(Input, { "aria-label": "Horas", placeholder: "Horas", value: r.hours, onChange: (e) => update(i, 'hours', e.target.value) })] }), _jsx(Button, { type: "button", variant: "ghost", className: "px-2", "aria-label": "Quitar horario", onClick: () => setRows(rows.filter((_, j) => j !== i)), children: _jsx(Icon, { name: "trash", className: "h-4 w-4" }) })] }, i))), _jsxs(Button, { type: "button", variant: "secondary", onClick: () => setRows([...rows, { days: '', hours: '' }]), children: [_jsx(Icon, { name: "plus", className: "h-4 w-4" }), " Agregar horario"] }), _jsx(Feedback, { error: s.error, ok: s.ok }), _jsx("div", { children: _jsx(Button, { type: "submit", loading: s.busy, children: "Guardar horarios" }) })] }) }));
}
function RemindersGoalsCard({ settings, onSaved }) {
    const [days, setDays] = useState(settings.reminder_days.join(', '));
    const [members, setMembers] = useState(settings.active_members_goal?.toString() ?? '');
    const [income, setIncome] = useState(settings.monthly_income_goal ? formatMoney(settings.monthly_income_goal) : '');
    const [ownerWa, setOwnerWa] = useState(settings.owner_whatsapp ?? '');
    const [freezeMax, setFreezeMax] = useState(String(settings.freeze_max_days_year ?? 30));
    const s = useSave(onSaved);
    function submit(e) {
        e.preventDefault();
        const parts = days.split(/[,\s]+/).filter(Boolean);
        const nums = parts.map(Number);
        if (!parts.length || nums.some((n) => !Number.isInteger(n) || n < 0 || n > 60)) {
            return s.setError('Escribe los días separados por coma, entre 0 y 60. Ej.: 3, 2, 0');
        }
        const uniq = [...new Set(nums)].sort((a, b) => b - a);
        const m = members.trim() === '' ? null : Number(members);
        if (m !== null && (!Number.isInteger(m) || m < 0))
            return s.setError('La meta de socios debe ser un número entero.');
        const inc = income.trim() === '' ? null : parseMoneyInput(income);
        const wa = ownerWa.replace(/\D/g, '');
        if (wa && wa.length !== 10)
            return s.setError('El WhatsApp del Dueño debe tener 10 dígitos.');
        const fm = Number(freezeMax);
        if (!Number.isInteger(fm) || fm < 0 || fm > 365)
            return s.setError('El máximo de días congelados debe estar entre 0 y 365.');
        s.run(async () => {
            await saveSettings({ reminder_days: uniq, active_members_goal: m, monthly_income_goal: inc, owner_whatsapp: wa, freeze_max_days_year: fm });
            setDays(uniq.join(', '));
            setIncome(inc ? formatMoney(inc) : '');
        });
    }
    return (_jsx(Card, { title: "Recordatorios, metas y autorizaciones", children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx(Field, { label: "D\u00EDas de recordatorio antes del vencimiento", hint: "0 = el mismo d\u00EDa que vence. Ej.: 3, 2, 0", children: _jsx(Input, { value: days, onChange: (e) => setDays(e.target.value), inputMode: "numeric" }) }), _jsx(Field, { label: "Meta de socios activos", children: _jsx(Input, { value: members, onChange: (e) => setMembers(e.target.value.replace(/\D/g, '')), inputMode: "numeric", placeholder: "Sin meta" }) }), _jsx(Field, { label: "Meta de ingresos del mes", hint: "D\u00E9jala vac\u00EDa si a\u00FAn no hay meta.", children: _jsx(Input, { value: income, onChange: (e) => {
                            const v = parseMoneyInput(e.target.value);
                            setIncome(v ? formatMoney(v) : '');
                        }, inputMode: "numeric", placeholder: "Sin meta" }) }), _jsx(Field, { label: "WhatsApp del Due\u00F1o", hint: "Para avisarle cuando Recepci\u00F3n pide una autorizaci\u00F3n. 10 d\u00EDgitos.", children: _jsx(Input, { value: ownerWa, onChange: (e) => setOwnerWa(e.target.value.replace(/\D/g, '').slice(0, 10)), inputMode: "tel" }) }), _jsx(Field, { label: "M\u00E1ximo de d\u00EDas congelados por socio al a\u00F1o", children: _jsx(Input, { value: freezeMax, onChange: (e) => setFreezeMax(e.target.value.replace(/\D/g, '')), inputMode: "numeric" }) }), _jsx(Feedback, { error: s.error, ok: s.ok }), _jsx(Button, { type: "submit", loading: s.busy, children: "Guardar" })] }) }));
}
const VARIABLES = ['{nombre}', '{plan}', '{fecha_vencimiento}', '{valor}', '{medios_pago}'];
export function paymentMethodsText(methods) {
    return methods
        .filter((m) => m.active)
        .map((m) => `• ${m.name}${m.details ? `: ${m.details}` : ''}`)
        .join('\n');
}
function TemplateCard({ settings, methods, onSaved }) {
    const [text, setText] = useState(settings.whatsapp_template);
    const ref = useRef(null);
    const s = useSave(onSaved);
    function insert(v) {
        const el = ref.current;
        if (!el)
            return setText(text + v);
        const start = el.selectionStart;
        const end = el.selectionEnd;
        const next = text.slice(0, start) + v + text.slice(end);
        setText(next);
        requestAnimationFrame(() => {
            el.focus();
            el.setSelectionRange(start + v.length, start + v.length);
        });
    }
    // Vista previa con valores de muestra (no son datos de socios).
    const preview = text
        .replaceAll('{nombre}', 'Nombre del socio')
        .replaceAll('{plan}', 'Mensualidad sin asesoría')
        .replaceAll('{fecha_vencimiento}', formatDate('2026-01-10'))
        .replaceAll('{valor}', formatMoney(60000))
        .replaceAll('{medios_pago}', paymentMethodsText(methods));
    function submit(e) {
        e.preventDefault();
        if (!text.trim())
            return s.setError('La plantilla no puede quedar vacía.');
        s.run(() => saveSettings({ whatsapp_template: text }));
    }
    return (_jsx(Card, { title: "Plantilla del mensaje de WhatsApp", children: _jsxs("form", { onSubmit: submit, className: "grid gap-5 lg:grid-cols-2", noValidate: true, children: [_jsxs("div", { className: "space-y-3", children: [_jsx("div", { className: "flex flex-wrap gap-2", children: VARIABLES.map((v) => (_jsx("button", { type: "button", onClick: () => insert(v), className: "rounded-md border border-line bg-card-2 px-2 py-1 font-mono text-xs text-accent hover:border-accent", children: v }, v))) }), _jsx(Textarea, { ref: ref, rows: 11, value: text, onChange: (e) => setText(e.target.value), "aria-label": "Plantilla" }), _jsxs("p", { className: "text-xs text-muted", children: ["Toca una variable para insertarla. ", '{medios_pago}', " usa los m\u00E9todos de pago activos."] }), _jsx(Feedback, { error: s.error, ok: s.ok }), _jsx(Button, { type: "submit", loading: s.busy, children: "Guardar plantilla" })] }), _jsxs("div", { children: [_jsx("div", { className: "mb-1.5 text-sm font-medium text-silver", children: "Vista previa" }), _jsx("div", { className: "rounded-xl border border-line bg-[#0b141a] p-4", children: _jsx("div", { className: "ml-auto max-w-[95%] rounded-lg rounded-tr-none bg-[#005c4b] px-3 py-2 text-sm whitespace-pre-wrap text-[#e9edef]", children: preview }) })] })] }) }));
}
function PaymentMethodsCard({ methods, onSaved }) {
    const [editing, setEditing] = useState(null);
    const [error, setError] = useState('');
    async function toggle(m) {
        setError('');
        const { error } = await supabase.from('payment_methods').update({ active: !m.active }).eq('id', m.id);
        if (error)
            setError(errorMessage(error));
        else
            onSaved();
    }
    return (_jsxs(Card, { title: "M\u00E9todos de pago", actions: _jsxs(Button, { variant: "secondary", onClick: () => setEditing('new'), children: [_jsx(Icon, { name: "plus", className: "h-4 w-4" }), " Agregar"] }), children: [error && _jsx("div", { className: "mb-3", children: _jsx(Alert, { children: error }) }), _jsx("ul", { className: "divide-y divide-line/60", children: methods.map((m) => (_jsxs("li", { className: `flex items-center justify-between gap-3 py-3 ${m.active ? '' : 'opacity-50'}`, children: [_jsxs("div", { className: "min-w-0", children: [_jsxs("div", { className: "flex items-center gap-2 text-sm text-silver", children: [m.name, m.is_cash && _jsx(Badge, { tone: "accent", children: "Efectivo" }), !m.active && _jsx(Badge, { tone: "danger", children: "Inactivo" })] }), m.details && _jsx("div", { className: "truncate text-xs text-muted", children: m.details })] }), _jsxs("div", { className: "flex shrink-0 gap-1", children: [_jsx(Button, { variant: "ghost", className: "px-2", "aria-label": `Editar ${m.name}`, onClick: () => setEditing(m), children: _jsx(Icon, { name: "edit", className: "h-4 w-4" }) }), _jsx(Button, { variant: "ghost", className: "px-2 text-xs", onClick: () => toggle(m), children: m.active ? 'Desactivar' : 'Activar' })] })] }, m.id))) }), _jsx("p", { className: "mt-3 text-xs text-muted", children: "Los m\u00E9todos de pago no se borran: se desactivan para conservar el historial." }), editing && _jsx(MethodDialog, { method: editing === 'new' ? null : editing, onClose: () => setEditing(null), onSaved: () => { setEditing(null); onSaved(); } })] }));
}
function MethodDialog({ method, onClose, onSaved }) {
    const [name, setName] = useState(method?.name ?? '');
    const [details, setDetails] = useState(method?.details ?? '');
    const [isCash, setIsCash] = useState(method?.is_cash ?? false);
    const [order, setOrder] = useState(String(method?.sort_order ?? 10));
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        setError('');
        if (name.trim().length < 2)
            return setError('Escribe el nombre del método de pago.');
        setBusy(true);
        const row = { name: name.trim(), details: details.trim(), is_cash: isCash, sort_order: Number(order) || 0 };
        const { error } = method
            ? await supabase.from('payment_methods').update(row).eq('id', method.id)
            : await supabase.from('payment_methods').insert(row);
        setBusy(false);
        if (error) {
            setError(/duplicate key/i.test(error.message) ? 'Ya existe un método de pago con ese nombre.' : errorMessage(error));
            return;
        }
        onSaved();
    }
    return (_jsx(Modal, { title: method ? 'Editar método de pago' : 'Nuevo método de pago', onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx(Field, { label: "Nombre", children: _jsx(Input, { value: name, onChange: (e) => setName(e.target.value), autoFocus: true }) }), _jsx(Field, { label: "Detalle", hint: "N\u00FAmero de cuenta o de celular. Aparece en el mensaje de WhatsApp.", children: _jsx(Input, { value: details, onChange: (e) => setDetails(e.target.value) }) }), _jsx(Field, { label: "Orden", hint: "Los n\u00FAmeros m\u00E1s bajos aparecen primero.", children: _jsx(Input, { value: order, onChange: (e) => setOrder(e.target.value.replace(/\D/g, '')), inputMode: "numeric" }) }), _jsxs("label", { className: "flex items-center gap-2 text-sm text-silver", children: [_jsx("input", { type: "checkbox", checked: isCash, onChange: (e) => setIsCash(e.target.checked), className: "h-4 w-4 accent-[#E08A3C]" }), "Es efectivo (entra en el conteo de la caja)"] }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: "Guardar" })] })] }) }));
}
function CustomFieldsCard() {
    const [fields, setFields] = useState([]);
    const [editing, setEditing] = useState(null);
    const [error, setError] = useState('');
    const load = useCallback(async () => {
        const { data, error } = await supabase.from('member_custom_fields').select('*').order('active', { ascending: false }).order('sort_order').order('label');
        if (error)
            setError(errorMessage(error));
        else
            setFields(data);
    }, []);
    useEffect(() => {
        load();
    }, [load]);
    async function toggle(f) {
        setError('');
        const { error } = await supabase.from('member_custom_fields').update({ active: !f.active }).eq('id', f.id);
        if (error)
            setError(errorMessage(error));
        else
            load();
    }
    return (_jsxs(Card, { title: "Campos extra de los socios", actions: _jsxs(Button, { variant: "secondary", onClick: () => setEditing('new'), children: [_jsx(Icon, { name: "plus", className: "h-4 w-4" }), " Agregar"] }), children: [error && _jsx("div", { className: "mb-3", children: _jsx(Alert, { children: error }) }), fields.length === 0 ? (_jsx("p", { className: "text-sm text-muted", children: "No hay campos extra. Agrega los datos adicionales que quieras pedir a los socios (por ejemplo, EPS u objetivo)." })) : (_jsx("ul", { className: "divide-y divide-line/60", children: fields.map((f) => (_jsxs("li", { className: `flex items-center justify-between gap-3 py-3 ${f.active ? '' : 'opacity-50'}`, children: [_jsxs("div", { className: "flex items-center gap-2 text-sm text-silver", children: [f.label, " ", _jsx(Badge, { children: FIELD_TYPE_LABEL[f.field_type] }), !f.active && _jsx(Badge, { tone: "danger", children: "Inactivo" })] }), _jsxs("div", { className: "flex shrink-0 gap-1", children: [_jsx(Button, { variant: "ghost", className: "px-2", "aria-label": `Editar ${f.label}`, onClick: () => setEditing(f), children: _jsx(Icon, { name: "edit", className: "h-4 w-4" }) }), _jsx(Button, { variant: "ghost", className: "px-2 text-xs", onClick: () => toggle(f), children: f.active ? 'Desactivar' : 'Activar' })] })] }, f.id))) })), editing && _jsx(FieldDialog, { field: editing === 'new' ? null : editing, onClose: () => setEditing(null), onSaved: () => { setEditing(null); load(); } })] }));
}
function FieldDialog({ field, onClose, onSaved }) {
    const [label, setLabel] = useState(field?.label ?? '');
    const [type, setType] = useState(field?.field_type ?? 'text');
    const [order, setOrder] = useState(String(field?.sort_order ?? 10));
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        setError('');
        if (label.trim().length < 2)
            return setError('Escribe el nombre del campo.');
        setBusy(true);
        const row = { label: label.trim(), field_type: type, sort_order: Number(order) || 0 };
        const { error } = field
            ? await supabase.from('member_custom_fields').update(row).eq('id', field.id)
            : await supabase.from('member_custom_fields').insert(row);
        setBusy(false);
        if (error)
            return setError(/duplicate key/i.test(error.message) ? 'Ya existe un campo con ese nombre.' : errorMessage(error));
        onSaved();
    }
    return (_jsx(Modal, { title: field ? 'Editar campo' : 'Nuevo campo', onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx(Field, { label: "Nombre del campo", children: _jsx(Input, { value: label, onChange: (e) => setLabel(e.target.value), autoFocus: true }) }), _jsx(Field, { label: "Tipo", hint: field ? 'Cambiar el tipo no convierte los datos ya guardados.' : undefined, children: _jsx(Select, { value: type, onChange: (e) => setType(e.target.value), children: Object.keys(FIELD_TYPE_LABEL).map((t) => _jsx("option", { value: t, children: FIELD_TYPE_LABEL[t] }, t)) }) }), _jsx(Field, { label: "Orden", children: _jsx(Input, { value: order, onChange: (e) => setOrder(e.target.value.replace(/\D/g, '')), inputMode: "numeric" }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: "Guardar" })] })] }) }));
}
