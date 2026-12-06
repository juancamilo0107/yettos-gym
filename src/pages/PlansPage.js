import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { errorMessage, supabase } from '../lib/supabase';
import { formatMoney, parseMoneyInput, planDuration } from '../lib/format';
import { isManager } from '../nav';
export default function PlansPage() {
    const { profile } = useAuth();
    const canEdit = isManager(profile?.role);
    const [plans, setPlans] = useState(null);
    const [error, setError] = useState('');
    const [editing, setEditing] = useState(null);
    const load = useCallback(async () => {
        const { data, error } = await supabase.from('plans').select('*').order('active', { ascending: false }).order('sort_order').order('name');
        if (error)
            setError(errorMessage(error));
        else
            setPlans(data);
    }, []);
    useEffect(() => {
        load();
    }, [load]);
    async function toggle(p) {
        setError('');
        const { error } = await supabase.from('plans').update({ active: !p.active }).eq('id', p.id);
        if (error)
            setError(errorMessage(error));
        else
            load();
    }
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Planes", subtitle: canEdit ? 'Cambiar un precio no altera las ventas ya hechas.' : 'Solo el Dueño y los Administradores cambian los planes.', actions: canEdit && _jsxs(Button, { onClick: () => setEditing('new'), children: [_jsx(Icon, { name: "plus", className: "h-4 w-4" }), " Nuevo plan"] }) }), error && _jsx("div", { className: "mb-4", children: _jsx(Alert, { children: error }) }), _jsx(Card, { children: !plans ? (_jsx(Spinner, {})) : (_jsx("div", { className: "-mx-4 overflow-x-auto sm:-mx-5", children: _jsxs("table", { className: "w-full min-w-[620px] text-sm", children: [_jsx("thead", { children: _jsxs("tr", { className: "border-b border-line text-left text-xs tracking-wider text-muted uppercase", children: [_jsx("th", { className: "px-4 py-2 font-medium sm:px-5", children: "Plan" }), _jsx("th", { className: "px-2 py-2 font-medium", children: "Duraci\u00F3n" }), _jsx("th", { className: "px-2 py-2 text-right font-medium", children: "Precio" }), _jsx("th", { className: "px-2 py-2 font-medium", children: "Detalles" }), canEdit && _jsx("th", { className: "px-4 py-2 sm:px-5" })] }) }), _jsx("tbody", { children: plans.map((p) => (_jsxs("tr", { className: `border-b border-line/60 last:border-0 ${p.active ? '' : 'opacity-50'}`, children: [_jsx("td", { className: "px-4 py-3 text-silver sm:px-5", children: p.name }), _jsx("td", { className: "px-2 py-3 text-muted", children: planDuration(p.duration_unit, p.duration_qty) }), _jsx("td", { className: "px-2 py-3 text-right font-display text-lg font-semibold text-silver", children: formatMoney(p.price) }), _jsx("td", { className: "px-2 py-3", children: _jsxs("div", { className: "flex flex-wrap gap-1", children: [p.includes_coaching && _jsx(Badge, { tone: "accent", children: "Con asesor\u00EDa" }), p.is_day_pass && _jsx(Badge, { children: "Pase del d\u00EDa" }), !p.active && _jsx(Badge, { tone: "danger", children: "Inactivo" })] }) }), canEdit && (_jsx("td", { className: "px-4 py-3 sm:px-5", children: _jsxs("div", { className: "flex justify-end gap-1", children: [_jsx(Button, { variant: "ghost", className: "px-2", "aria-label": `Editar ${p.name}`, onClick: () => setEditing(p), children: _jsx(Icon, { name: "edit", className: "h-4 w-4" }) }), _jsx(Button, { variant: "ghost", className: "px-2 text-xs", onClick: () => toggle(p), children: p.active ? 'Desactivar' : 'Activar' })] }) }))] }, p.id))) })] }) })) }), _jsx("p", { className: "mt-3 text-xs text-muted", children: "Los planes no se borran: se desactivan para conservar el historial." }), editing && _jsx(PlanDialog, { plan: editing === 'new' ? null : editing, onClose: () => setEditing(null), onSaved: () => { setEditing(null); load(); } })] }));
}
function PlanDialog({ plan, onClose, onSaved }) {
    const [name, setName] = useState(plan?.name ?? '');
    const [unit, setUnit] = useState(plan?.duration_unit ?? 'months');
    const [qty, setQty] = useState(String(plan?.duration_qty ?? 1));
    const [price, setPrice] = useState(plan ? formatMoney(plan.price) : '');
    const [coaching, setCoaching] = useState(plan?.includes_coaching ?? false);
    const [dayPass, setDayPass] = useState(plan?.is_day_pass ?? false);
    const [order, setOrder] = useState(String(plan?.sort_order ?? 10));
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        setError('');
        const q = Number(qty);
        const p = parseMoneyInput(price);
        if (name.trim().length < 2)
            return setError('Escribe el nombre del plan.');
        if (!Number.isInteger(q) || q < 1 || q > 366)
            return setError('La cantidad de la duración debe ser un número entre 1 y 366.');
        if (p === null)
            return setError('Escribe el precio.');
        if (dayPass && !(unit === 'days' && q === 1))
            return setError('Un pase del día debe durar 1 día.');
        setBusy(true);
        const row = {
            name: name.trim(), duration_unit: unit, duration_qty: q, price: p,
            includes_coaching: coaching, is_day_pass: dayPass, sort_order: Number(order) || 0,
        };
        const { error } = plan
            ? await supabase.from('plans').update(row).eq('id', plan.id)
            : await supabase.from('plans').insert(row);
        setBusy(false);
        if (error)
            return setError(/duplicate key/i.test(error.message) ? 'Ya existe un plan con ese nombre.' : errorMessage(error));
        onSaved();
    }
    return (_jsx(Modal, { title: plan ? 'Editar plan' : 'Nuevo plan', onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx(Field, { label: "Nombre", children: _jsx(Input, { value: name, onChange: (e) => setName(e.target.value), autoFocus: true }) }), _jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsx(Field, { label: "Duraci\u00F3n", children: _jsx(Input, { value: qty, onChange: (e) => setQty(e.target.value.replace(/\D/g, '')), inputMode: "numeric" }) }), _jsx(Field, { label: "Unidad", children: _jsxs(Select, { value: unit, onChange: (e) => setUnit(e.target.value), children: [_jsx("option", { value: "months", children: "Meses" }), _jsx("option", { value: "days", children: "D\u00EDas" })] }) })] }), _jsx(Field, { label: "Precio", hint: "Cambiar el precio solo afecta los cobros nuevos.", children: _jsx(Input, { value: price, onChange: (e) => { const v = parseMoneyInput(e.target.value); setPrice(v ? formatMoney(v) : ''); }, inputMode: "numeric", placeholder: "$0" }) }), _jsx(Field, { label: "Orden", hint: "Los n\u00FAmeros m\u00E1s bajos aparecen primero.", children: _jsx(Input, { value: order, onChange: (e) => setOrder(e.target.value.replace(/\D/g, '')), inputMode: "numeric" }) }), _jsxs("label", { className: "flex items-center gap-2 text-sm text-silver", children: [_jsx("input", { type: "checkbox", checked: coaching, onChange: (e) => setCoaching(e.target.checked), className: "h-4 w-4 accent-[#E08A3C]" }), "Incluye asesor\u00EDa"] }), _jsxs("label", { className: "flex items-start gap-2 text-sm text-silver", children: [_jsx("input", { type: "checkbox", checked: dayPass, onChange: (e) => setDayPass(e.target.checked), className: "mt-0.5 h-4 w-4 accent-[#E08A3C]" }), _jsxs("span", { children: ["Pase del d\u00EDa ", _jsx("span", { className: "block text-xs text-muted", children: "No genera recordatorios ni cuenta como socio activo." })] })] }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: "Guardar" })] })] }) }));
}
