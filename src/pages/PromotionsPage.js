import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { errorMessage, supabase } from '../lib/supabase';
import { formatDate, formatMoney, parseMoneyInput } from '../lib/format';
import { useToday } from '../lib/today';
const KIND_LABEL = {
    percent: 'Porcentaje',
    fixed: 'Valor fijo',
    plan_price: 'Plan promocional (precio especial)',
};
function describe(p, plans) {
    const plan = plans.find((x) => x.id === p.plan_id)?.name;
    const v = p.kind === 'percent' ? `${Number(p.value)}% de descuento` : p.kind === 'fixed' ? `${formatMoney(p.value)} de descuento` : `precio especial ${formatMoney(p.value)}`;
    return `${v}${plan ? ` en ${plan}` : ' en todos los planes'}`;
}
export default function PromotionsPage() {
    const today = useToday();
    const [promos, setPromos] = useState(null);
    const [plans, setPlans] = useState([]);
    const [editing, setEditing] = useState(null);
    const [error, setError] = useState('');
    const load = useCallback(async () => {
        const [p, pl] = await Promise.all([
            supabase.from('promotions').select('*').order('end_date', { ascending: false }),
            supabase.from('plans').select('*').order('sort_order').order('name'),
        ]);
        if (p.error)
            return setError(errorMessage(p.error));
        setPromos(p.data);
        setPlans(pl.data ?? []);
    }, []);
    useEffect(() => { load(); }, [load]);
    async function toggle(p) {
        const { error } = await supabase.from('promotions').update({ active: !p.active }).eq('id', p.id);
        if (error)
            setError(errorMessage(error));
        load();
    }
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Promociones", subtitle: "Se escogen al cobrar y quedan copiadas en la venta.", actions: _jsxs(Button, { onClick: () => setEditing('new'), children: [_jsx(Icon, { name: "plus", className: "h-4 w-4" }), " Nueva promoci\u00F3n"] }) }), error && _jsx("div", { className: "mb-4", children: _jsx(Alert, { children: error }) }), _jsx(Card, { children: !promos ? _jsx(Spinner, {}) : promos.length === 0 ? _jsx("p", { className: "py-6 text-center text-sm text-muted", children: "Todav\u00EDa no hay promociones." }) : (_jsx("ul", { className: "-my-2 divide-y divide-line/60", children: promos.map((p) => {
                        const live = p.active && today && p.start_date <= today && today <= p.end_date;
                        return (_jsxs("li", { className: `flex flex-wrap items-center justify-between gap-3 py-3 ${p.active ? '' : 'opacity-60'}`, children: [_jsxs("div", { children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2 font-medium text-silver", children: [p.name, live ? _jsx(Badge, { tone: "income", children: "Vigente" }) : !p.active ? _jsx(Badge, { children: "Inactiva" }) : today && p.end_date < today ? _jsx(Badge, { children: "Termin\u00F3" }) : _jsx(Badge, { tone: "accent", children: "Programada" })] }), _jsxs("div", { className: "text-xs text-muted", children: [describe(p, plans), " \u00B7 ", formatDate(p.start_date), " al ", formatDate(p.end_date)] })] }), _jsxs("div", { className: "flex gap-2", children: [_jsxs(Button, { variant: "ghost", onClick: () => setEditing(p), children: [_jsx(Icon, { name: "edit", className: "h-4 w-4" }), " Editar"] }), _jsx(Button, { variant: "secondary", onClick: () => toggle(p), children: p.active ? 'Desactivar' : 'Activar' })] })] }, p.id));
                    }) })) }), editing && today && (_jsx(PromoForm, { promo: editing === 'new' ? null : editing, plans: plans.filter((p) => p.active), today: today, onClose: () => setEditing(null), onDone: () => { setEditing(null); load(); } }))] }));
}
function PromoForm({ promo, plans, today, onClose, onDone }) {
    const [name, setName] = useState(promo?.name ?? '');
    const [kind, setKind] = useState(promo?.kind ?? 'percent');
    const [value, setValue] = useState(promo ? String(Number(promo.value)) : '');
    const [planId, setPlanId] = useState(promo?.plan_id ?? '');
    const [start, setStart] = useState(promo?.start_date ?? today);
    const [end, setEnd] = useState(promo?.end_date ?? today);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        const v = Number(value);
        if (name.trim().length < 3)
            return setError('Escribe el nombre de la promoción.');
        if (!v || v <= 0)
            return setError('Escribe el valor.');
        if (kind === 'percent' && v > 100)
            return setError('El porcentaje no puede ser mayor que 100.');
        if (kind === 'plan_price' && !planId)
            return setError('Escoge el plan que tiene el precio especial.');
        if (end < start)
            return setError('La fecha de fin debe ser igual o posterior a la de inicio.');
        setBusy(true);
        const row = { name: name.trim(), kind, value: v, plan_id: planId || null, start_date: start, end_date: end };
        const { error } = promo
            ? await supabase.from('promotions').update(row).eq('id', promo.id)
            : await supabase.from('promotions').insert(row);
        if (error) {
            setBusy(false);
            return setError(errorMessage(error));
        }
        onDone();
    }
    return (_jsx(Modal, { title: promo ? 'Editar promoción' : 'Nueva promoción', onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx(Field, { label: "Nombre", children: _jsx(Input, { value: name, onChange: (e) => setName(e.target.value), placeholder: "Ej.: Diciembre 20%", autoFocus: true }) }), _jsx(Field, { label: "Tipo", children: _jsx(Select, { value: kind, onChange: (e) => { setKind(e.target.value); setValue(''); }, children: Object.entries(KIND_LABEL).map(([k, l]) => _jsx("option", { value: k, children: l }, k)) }) }), _jsx(Field, { label: kind === 'percent' ? 'Porcentaje' : kind === 'fixed' ? 'Valor del descuento' : 'Precio especial por periodo', children: kind === 'percent' ? (_jsx(Input, { inputMode: "numeric", value: value, onChange: (e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 3)), placeholder: "Ej.: 20" })) : (_jsx(Input, { inputMode: "numeric", value: value ? formatMoney(value) : '', onChange: (e) => setValue(parseMoneyInput(e.target.value) ?? ''), placeholder: "$0" })) }), _jsx(Field, { label: "Plan", hint: kind === 'plan_price' ? undefined : 'Déjalo en "Todos" para que aplique a cualquier plan.', children: _jsxs(Select, { value: planId, onChange: (e) => setPlanId(e.target.value), children: [kind !== 'plan_price' && _jsx("option", { value: "", children: "Todos los planes" }), kind === 'plan_price' && _jsx("option", { value: "", children: "Escoge un plan" }), plans.map((p) => _jsxs("option", { value: p.id, children: [p.name, " (", formatMoney(p.price), ")"] }, p.id))] }) }), _jsxs("div", { className: "grid gap-3 sm:grid-cols-2", children: [_jsx(Field, { label: "Desde", children: _jsx(Input, { type: "date", value: start, onChange: (e) => setStart(e.target.value) }) }), _jsx(Field, { label: "Hasta", children: _jsx(Input, { type: "date", value: end, min: start, onChange: (e) => setEnd(e.target.value) }) })] }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: "Guardar" })] })] }) }));
}
