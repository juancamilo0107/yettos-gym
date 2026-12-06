import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Badge, Button, Card, PageHeader, Spinner } from '../components/ui';
import { MemberStatusBadge } from '../components/MemberStatus';
import { AddPaymentDialog, VoidSaleDialog } from '../components/SaleDialogs';
import { AuthorizeDialog } from '../components/AuthorizeDialog';
import { FreezeDialog } from '../components/FreezeDialog';
import { Icon } from '../components/Icon';
import { errorMessage, supabase } from '../lib/supabase';
import { docText, formatDate, formatDateTime, formatMoney } from '../lib/format';
import { ageOn, useToday } from '../lib/today';
import { canEditMembers, isManager } from '../nav';
import { DOC_TYPES } from '../lib/types';
export default function MemberPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { profile } = useAuth();
    const today = useToday();
    const [member, setMember] = useState(null);
    const [fields, setFields] = useState([]);
    const [summary, setSummary] = useState(null);
    const [memberships, setMemberships] = useState([]);
    const [sales, setSales] = useState([]);
    const [items, setItems] = useState([]);
    const [payments, setPayments] = useState([]);
    const [names, setNames] = useState({});
    const [error, setError] = useState('');
    const [freezes, setFreezes] = useState([]);
    const [dialog, setDialog] = useState(null);
    const frontDesk = canEditMembers(profile?.role);
    const loadMoney = useCallback(async () => {
        const [ms, sm, fz] = await Promise.all([
            supabase.from('memberships').select('*').eq('member_id', id).order('start_date', { ascending: false }),
            supabase.from('member_summary').select('*').eq('id', id).maybeSingle(),
            supabase.from('membership_freezes').select('*').eq('member_id', id).order('start_date', { ascending: false }),
        ]);
        setMemberships(ms.data ?? []);
        setFreezes(fz.data ?? []);
        setSummary(sm.data ?? null);
        if (!frontDesk)
            return;
        const { data: ss } = await supabase.from('sale_overview').select('*').eq('member_id', id).order('created_at', { ascending: false });
        const list = ss ?? [];
        setSales(list);
        const ids = list.map((s) => s.id);
        if (ids.length) {
            const [it, pay] = await Promise.all([
                supabase.from('sale_items').select('*').in('sale_id', ids),
                supabase.from('payments').select('*').in('sale_id', ids).order('paid_at'),
            ]);
            setItems(it.data ?? []);
            setPayments(pay.data ?? []);
        }
        const { data: ps } = await supabase.from('profiles').select('id, full_name');
        setNames(Object.fromEntries((ps ?? []).map((p) => [p.id, p.full_name])));
    }, [id, frontDesk]);
    useEffect(() => {
        supabase.from('members').select('*').eq('id', id).maybeSingle().then(({ data, error }) => {
            if (error)
                setError(errorMessage(error));
            else if (!data)
                setError('No se encontró el socio.');
            else
                setMember(data);
        });
        supabase.from('member_custom_fields').select('*').order('sort_order').order('label')
            .then(({ data }) => setFields(data ?? []));
        loadMoney();
    }, [id, loadMoney]);
    if (error)
        return _jsx(Alert, { children: error });
    if (!member)
        return _jsx(Spinner, {});
    const age = today ? ageOn(member.birth_date, today) : null;
    const isMinor = age !== null && age < 18;
    const docLabel = DOC_TYPES.find((d) => d.value === member.doc_type)?.label ?? member.doc_type;
    const balance = sales.reduce((sum, s) => sum + (s.status === 'active' ? Number(s.balance) : 0), 0);
    const extras = fields.filter((f) => member.extra?.[f.id] !== undefined && member.extra?.[f.id] !== null && member.extra?.[f.id] !== '');
    return (_jsxs(_Fragment, { children: [_jsxs(Link, { to: "/socios", className: "mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-silver", children: [_jsx(Icon, { name: "back", className: "h-4 w-4" }), " Socios"] }), _jsx(PageHeader, { title: `${member.first_names} ${member.last_names}`, subtitle: docText(member) || 'Sin documento registrado', actions: canEditMembers(profile?.role) && (_jsxs(Button, { variant: "secondary", onClick: () => navigate(`/socios/${member.id}/editar`), children: [_jsx(Icon, { name: "edit", className: "h-4 w-4" }), " Editar"] })) }), isMinor && !member.guardian_name && (_jsx("div", { className: "mb-4", children: _jsx(Alert, { children: "Es menor de edad y no tiene acudiente registrado." }) })), _jsxs("div", { className: "grid gap-5 lg:grid-cols-3", children: [_jsx(Card, { title: "Membres\u00EDa", className: "lg:col-span-1", children: _jsxs("div", { className: "space-y-3", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [summary ? _jsx(MemberStatusBadge, { status: summary.status }) : _jsx(Badge, { children: "\u2026" }), summary?.frozen_until && _jsxs(Badge, { tone: "accent", children: ["Congelado hasta el ", formatDate(summary.frozen_until)] })] }), summary?.current_plan && _jsx("div", { className: "text-sm text-silver", children: summary.current_plan }), summary?.due_date && (_jsxs("div", { children: [_jsx("div", { className: "text-xs tracking-wide text-muted uppercase", children: summary.status === 'expired' ? 'Venció el' : 'Vuelve a pagar el' }), _jsx("div", { className: `font-display text-2xl font-semibold ${summary.status === 'expired' ? 'text-danger' : 'text-silver'}`, children: formatDate(summary.due_date) })] })), frontDesk && balance > 0 && (_jsxs("div", { children: [_jsx("div", { className: "text-xs tracking-wide text-muted uppercase", children: "Saldo pendiente" }), _jsx("div", { className: "font-display text-2xl font-bold text-danger", children: formatMoney(balance) })] })), frontDesk && (_jsx(Button, { className: "w-full min-h-12", onClick: () => navigate(`/socios/${member.id}/cobrar`), children: summary?.status === 'none' ? 'Cobrar' : 'Renovar / cobrar' })), frontDesk && summary?.status === 'active' && today && (_jsx(Button, { variant: "secondary", className: "w-full", onClick: () => setDialog({ kind: 'freeze' }), children: "Congelar" }))] }) }), _jsx(Card, { title: "Datos", className: "lg:col-span-2", children: _jsxs("dl", { className: "grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2", children: [_jsx(Item, { label: "Documento", children: member.doc_number ? `${docLabel} ${member.doc_number}` : _jsx("span", { className: "text-muted", children: "Falta registrar" }) }), _jsx(Item, { label: "Tel\u00E9fono", children: member.phone ? _jsx("a", { href: `tel:${member.phone}`, className: "text-silver hover:text-accent", children: member.phone }) : _jsx("span", { className: "text-muted", children: "Falta registrar" }) }), _jsxs(Item, { label: "Fecha de nacimiento", children: [member.birth_date ? formatDate(member.birth_date) : _jsx("span", { className: "text-muted", children: "Falta registrar" }), age !== null && _jsxs("span", { className: "text-muted", children: [" \u00B7 ", age, " a\u00F1os"] })] }), _jsx(Item, { label: "Registrado", children: formatDateTime(member.created_at) }), member.notes && _jsx("div", { className: "sm:col-span-2", children: _jsx(Item, { label: "Observaciones", children: _jsx("span", { className: "whitespace-pre-wrap", children: member.notes }) }) })] }) }), (member.guardian_name || member.guardian_doc || member.guardian_phone) && (_jsx(Card, { title: "Acudiente", className: "lg:col-span-1", children: _jsxs("dl", { className: "space-y-3 text-sm", children: [member.guardian_name && _jsx(Item, { label: "Nombre", children: member.guardian_name }), member.guardian_doc && _jsx(Item, { label: "Documento", children: member.guardian_doc }), member.guardian_phone && _jsx(Item, { label: "Tel\u00E9fono", children: _jsx("a", { href: `tel:${member.guardian_phone}`, className: "hover:text-accent", children: member.guardian_phone }) })] }) })), extras.length > 0 && (_jsx(Card, { title: "Otros datos", className: "lg:col-span-2", children: _jsx("dl", { className: "grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2", children: extras.map((f) => {
                                const v = member.extra[f.id];
                                const shown = f.field_type === 'boolean' ? (v ? 'Sí' : 'No') : f.field_type === 'date' ? formatDate(String(v)) : String(v);
                                return _jsx(Item, { label: f.label, children: shown }, f.id);
                            }) }) }))] }), frontDesk && (_jsx(Card, { title: "Cobros", className: "mt-5", children: sales.length === 0 ? (_jsx("p", { className: "text-sm text-muted", children: "Todav\u00EDa no tiene cobros." })) : (_jsx("ul", { className: "divide-y divide-line/60", children: sales.map((s) => {
                        const its = items.filter((i) => i.sale_id === s.id);
                        const pays = payments.filter((p) => p.sale_id === s.id);
                        const voided = s.status === 'voided';
                        return (_jsx("li", { className: "py-4 first:pt-0 last:pb-0", children: _jsxs("div", { className: "flex flex-wrap items-start justify-between gap-3", children: [_jsxs("div", { className: voided ? 'opacity-60' : '', children: [_jsxs("div", { className: "text-sm font-medium text-silver", children: [its.map((i) => (i.quantity > 1 ? `${i.description} × ${i.quantity}` : i.description)).join(', '), voided && _jsx("span", { className: "ml-2", children: _jsx(Badge, { tone: "danger", children: "Anulada" }) })] }), _jsxs("div", { className: "text-xs text-muted", children: ["#", s.receipt_no, " \u00B7 ", formatDateTime(s.created_at), " \u00B7 cobr\u00F3 ", names[s.sold_by] ?? '—'] }), _jsxs("div", { className: "mt-1 text-sm", children: ["Total ", _jsx("span", { className: "text-silver", children: formatMoney(s.total) }), Number(s.discount) > 0 && _jsxs("span", { className: "text-muted", children: [" (descuento ", formatMoney(s.discount), ")"] }), ' · ', "Pagado ", _jsx("span", { className: "text-income", children: formatMoney(s.paid) }), !voided && Number(s.balance) > 0 && _jsxs(_Fragment, { children: [" \u00B7 Saldo ", _jsx("span", { className: "font-semibold text-danger", children: formatMoney(s.balance) })] })] }), pays.length > 0 && (_jsx("ul", { className: "mt-1 space-y-0.5 text-xs text-muted", children: pays.map((p) => (_jsxs("li", { className: p.status === 'voided' ? 'line-through' : '', children: [formatDate(p.paid_date), " \u00B7 ", p.method_name, " \u00B7 ", formatMoney(p.amount), " \u00B7 recibi\u00F3 ", names[p.received_by] ?? '—'] }, p.id))) })), voided && _jsxs("div", { className: "mt-1 text-xs text-danger", children: ["Anulada por ", names[s.voided_by ?? ''] ?? '—', ": ", s.void_reason] })] }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [!voided && Number(s.balance) > 0 && _jsx(Button, { variant: "secondary", onClick: () => setDialog({ kind: 'pay', sale: s }), children: "Abonar" }), _jsx(Button, { variant: "ghost", onClick: () => navigate(`/ventas/${s.id}`), children: "Comprobante" }), !voided && _jsx(Button, { variant: "danger", onClick: () => setDialog({ kind: isManager(profile?.role) ? 'void' : 'void-auth', sale: s }), children: "Anular" })] })] }) }, s.id));
                    }) })) })), _jsxs(Card, { title: "Historial de membres\u00EDas", className: "mt-5", children: [memberships.length === 0 ? (_jsx("p", { className: "text-sm text-muted", children: "Sin membres\u00EDas." })) : (_jsx("ul", { className: "divide-y divide-line/60 text-sm", children: memberships.map((m) => (_jsxs("li", { className: `flex flex-wrap items-center justify-between gap-2 py-2 ${m.status === 'voided' ? 'opacity-50' : ''}`, children: [_jsx("span", { className: "text-silver", children: m.plan_name }), _jsxs("span", { className: "text-muted", children: [m.is_day_pass ? formatDate(m.start_date) : `${formatDate(m.start_date)} → ${formatDate(m.due_date)}`, m.status === 'voided' && _jsx("span", { className: "ml-2 text-danger", children: "Anulada" })] })] }, m.id))) })), freezes.length > 0 && (_jsxs(_Fragment, { children: [_jsx("h3", { className: "mt-5 mb-2 text-xs tracking-wide text-muted uppercase", children: "Congelamientos" }), _jsx("ul", { className: "divide-y divide-line/60 text-sm", children: freezes.map((f) => (_jsxs("li", { className: "flex flex-wrap items-center justify-between gap-2 py-2", children: [_jsxs("span", { className: "text-silver", children: [f.days, " d\u00EDas \u00B7 ", f.reason_type === 'viaje' ? 'Viaje' : 'Incapacidad'] }), _jsxs("span", { className: "text-muted", children: [formatDate(f.start_date), " \u2192 ", formatDate(f.end_date), f.notes && ` · ${f.notes}`] })] }, f.id))) })] }))] }), dialog?.kind === 'freeze' && today && (_jsx(FreezeDialog, { memberId: member.id, memberName: `${member.first_names} ${member.last_names}`, today: today, onClose: () => setDialog(null), onDone: () => { setDialog(null); loadMoney(); } })), dialog?.kind === 'void-auth' && (_jsx(AuthorizeDialog, { kind: "void_sale", payload: { sale_id: dialog.sale.id }, title: `Anular comprobante #${dialog.sale.receipt_no}`, description: `Se anula la venta de ${formatMoney(dialog.sale.total)}: sus membresías y pagos quedan sin efecto. Necesita autorización del Dueño.`, onClose: () => setDialog(null), onDone: () => { setDialog(null); loadMoney(); } })), dialog?.kind === 'pay' && _jsx(AddPaymentDialog, { sale: dialog.sale, onClose: () => setDialog(null), onDone: () => { setDialog(null); loadMoney(); } }), dialog?.kind === 'void' && _jsx(VoidSaleDialog, { sale: dialog.sale, onClose: () => setDialog(null), onDone: () => { setDialog(null); loadMoney(); } })] }));
}
function Item({ label, children }) {
    return (_jsxs("div", { children: [_jsx("dt", { className: "text-xs tracking-wide text-muted uppercase", children: label }), _jsx("dd", { className: "mt-0.5 text-silver", children: children })] }));
}
