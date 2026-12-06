import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Button, Card, Field, Input, PageHeader, Select, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { MemberStatusBadge } from '../components/MemberStatus';
import { errorMessage, newIdempotencyKey, supabase } from '../lib/supabase';
import { docText, formatDate, formatMoney, joinParts, parseMoneyInput, planDuration } from '../lib/format';
import { isManager } from '../nav';
import { useToday } from '../lib/today';
import { AuthorizeDialog } from '../components/AuthorizeDialog';
import { promoDiscount } from '../lib/types';
export default function ChargePage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { profile } = useAuth();
    const manager = isManager(profile?.role);
    const today = useToday();
    const [member, setMember] = useState(null);
    const [loaded, setLoaded] = useState(false);
    const [products, setProducts] = useState([]);
    const [cart, setCart] = useState({});
    const [askStock, setAskStock] = useState(null);
    const [plans, setPlans] = useState([]);
    const [methods, setMethods] = useState([]);
    const [loadError, setLoadError] = useState('');
    const [cashOpen, setCashOpen] = useState(null);
    const [promos, setPromos] = useState([]);
    const [promoId, setPromoId] = useState('');
    const [askAuth, setAskAuth] = useState(false);
    const [authId, setAuthId] = useState(null);
    const [planId, setPlanId] = useState('');
    const [qty, setQty] = useState(1);
    const [discount, setDiscount] = useState('');
    const [rows, setRows] = useState([]);
    const [amountTouched, setAmountTouched] = useState(false);
    const [preview, setPreview] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    // Una clave por formulario: si se envía dos veces (doble clic, internet lento), no se cobra doble.
    const key = useRef(newIdempotencyKey());
    useEffect(() => {
        Promise.all([
            id ? supabase.from('member_summary').select('*').eq('id', id).single() : Promise.resolve({ data: null, error: null }),
            supabase.from('plans').select('*').eq('active', true).order('sort_order').order('name'),
            supabase.from('payment_methods').select('*').eq('active', true).order('sort_order').order('name'),
            supabase.from('cash_sessions').select('id').eq('status', 'open').maybeSingle(),
            supabase.from('promotions').select('*').eq('active', true).order('name'),
            supabase.from('products').select('*').eq('active', true).gt('sale_price', 0).order('sort_order').order('name'),
        ]).then(([m, p, pm, cs, pr, pd]) => {
            setProducts(pd.data ?? []);
            const err = m.error || p.error || pm.error;
            setCashOpen(Boolean(cs.data));
            setPromos(pr.data ?? []);
            if (err)
                return setLoadError(errorMessage(err));
            setMember(m.data ?? null);
            setLoaded(true);
            setPlans(p.data);
            const ms = pm.data;
            setMethods(ms);
            const cash = ms.find((x) => x.is_cash) ?? ms[0];
            if (cash)
                setRows([{ methodId: cash.id, amount: '' }]);
        });
    }, [id]);
    const plan = plans.find((p) => p.id === planId) ?? null;
    const quantity = plan?.is_day_pass ? 1 : qty;
    const cartItems = products.filter((p) => cart[p.id] > 0).map((p) => ({ product: p, qty: cart[p.id] }));
    const productsTotal = cartItems.reduce((s, c) => s + Number(c.product.sale_price) * c.qty, 0);
    const subtotal = (plan ? Number(plan.price) * quantity : 0) + productsTotal;
    const validPromos = today ? promos.filter((p) => p.start_date <= today && today <= p.end_date && (!p.plan_id || p.plan_id === planId)) : [];
    const promo = validPromos.find((p) => p.id === promoId) ?? null;
    const promoValue = plan ? promoDiscount(promo, plan.id, Number(plan.price), quantity) : 0;
    const discountValue = Number(parseMoneyInput(discount) ?? 0);
    const total = Math.max(subtotal - promoValue - discountValue, 0);
    const paid = rows.reduce((s, r) => s + Number(r.amount || 0), 0);
    const balance = total - paid;
    // Mientras no se toque el valor, el pago por defecto es el total (pago completo).
    useEffect(() => {
        if (!amountTouched && rows.length === 1) {
            setRows((rs) => [{ ...rs[0], amount: total > 0 ? String(total) : '' }]);
        }
    }, [total, amountTouched, rows.length]);
    useEffect(() => {
        setPreview(null);
        if (!planId || !id)
            return;
        let cancelled = false;
        supabase.rpc('preview_membership', { p_member_id: id, p_plan_id: planId, p_quantity: quantity }).then(({ data }) => {
            if (!cancelled && Array.isArray(data) && data[0])
                setPreview(data[0]);
        });
        return () => {
            cancelled = true;
        };
    }, [planId, quantity, id]);
    const groups = useMemo(() => {
        return {
            memberships: plans.filter((p) => !p.is_day_pass),
            dayPasses: plans.filter((p) => p.is_day_pass),
        };
    }, [plans]);
    if (loadError)
        return _jsx(Alert, { children: loadError });
    if (!loaded)
        return _jsx(Spinner, {});
    function setRow(i, patch) {
        setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    }
    function setCartQty(pid, q) {
        setCart((c) => ({ ...c, [pid]: Math.max(0, Math.min(999, q)) }));
    }
    async function submit(e, approvedId, stockAuthId) {
        e?.preventDefault();
        if (busy)
            return;
        setError('');
        if (!plan && cartItems.length === 0)
            return setError(id ? 'Escoge un plan o agrega productos.' : 'Agrega al menos un producto.');
        if (!cashOpen)
            return setError('No hay caja abierta. Abre la caja antes de cobrar.');
        if (promoValue + discountValue > subtotal)
            return setError('El descuento no puede ser mayor que el valor.');
        let auth = approvedId ?? (authId && discountValue <= authId.amount ? authId.id : undefined);
        if (discountValue > 0 && !manager && !auth)
            return setAskAuth(true);
        if (discountValue === 0)
            auth = undefined;
        const payments = rows
            .filter((r) => Number(r.amount) > 0)
            .map((r) => ({ payment_method_id: r.methodId, amount: Number(r.amount) }));
        if (paid > total)
            return setError('Lo pagado no puede ser mayor que el total.');
        if (!id && paid < total)
            return setError('Una venta sin socio se paga completa.');
        const items = [];
        if (plan)
            items.push({ plan_id: plan.id, quantity });
        for (const c of cartItems)
            items.push({ product_id: c.product.id, quantity: c.qty });
        setBusy(true);
        const { data, error } = await supabase.rpc('create_sale', {
            p_member_id: id ?? null,
            p_items: items,
            p_discount: discountValue,
            p_payments: payments,
            p_idempotency_key: key.current,
            p_notes: '',
            p_promotion_id: promo?.id ?? null,
            p_auth_request_id: auth ?? null,
            p_stock_auth_id: stockAuthId ?? null,
        });
        if (error) {
            setBusy(false);
            const m = /^stock:([0-9a-f-]+):(\d+)$/.exec(error.hint ?? '');
            if (m && !manager) {
                setAskStock({ productId: m[1], qty: Number(m[2]) });
                return setError(errorMessage(error));
            }
            return setError(errorMessage(error));
        }
        navigate(`/ventas/${data}`, { replace: true });
    }
    const renewalNote = !member ? null
        : member.status === 'active' ? 'Renovación anticipada: arranca cuando vence la membresía actual.'
            : member.status === 'expired' ? 'Renovación: arranca hoy (no se cobran los días sin venir).'
                : null;
    return (_jsxs(_Fragment, { children: [member ? (_jsxs(_Fragment, { children: [_jsxs(Link, { to: `/socios/${id}`, className: "mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-silver", children: [_jsx(Icon, { name: "back", className: "h-4 w-4" }), " Volver a la ficha"] }), _jsx(PageHeader, { title: "Cobrar", subtitle: joinParts([`${member.first_names} ${member.last_names}`.trim(), docText(member)]) })] })) : (_jsx(PageHeader, { title: "Vender", subtitle: "Venta de productos o servicios sin socio. Para cobrar un plan, entra por la ficha del socio." })), _jsxs("form", { onSubmit: submit, className: "grid gap-5 lg:grid-cols-[1fr_22rem]", noValidate: true, children: [_jsxs("div", { className: "space-y-5", children: [member && _jsxs(Card, { title: "Plan", actions: plan && _jsx(Button, { type: "button", variant: "ghost", onClick: () => setPlanId(''), children: "Quitar plan" }), children: [_jsxs("div", { className: "mb-3 flex flex-wrap items-center gap-2 text-sm text-muted", children: ["Estado actual: ", _jsx(MemberStatusBadge, { status: member.status }), member.due_date && _jsxs("span", { children: ["\u00B7 vence ", formatDate(member.due_date)] })] }), [['Membresías', groups.memberships], ['Rutina del día', groups.dayPasses]].map(([label, list]) => (list.length > 0 && (_jsxs("div", { className: "mb-4 last:mb-0", children: [_jsx("div", { className: "mb-2 text-xs tracking-wider text-muted uppercase", children: label }), _jsx("div", { className: "grid gap-2 sm:grid-cols-2", children: list.map((p) => (_jsxs("button", { type: "button", onClick: () => setPlanId(p.id), className: `flex min-h-16 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition ${planId === p.id ? 'border-accent bg-accent/10' : 'border-line bg-bg hover:border-muted'}`, "aria-pressed": planId === p.id, children: [_jsxs("span", { children: [_jsx("span", { className: "block text-sm font-medium text-silver", children: p.name }), _jsx("span", { className: "text-xs text-muted", children: planDuration(p.duration_unit, p.duration_qty) })] }), _jsx("span", { className: "font-display text-xl font-semibold text-silver", children: formatMoney(p.price) })] }, p.id))) })] }, label)))), plan && !plan.is_day_pass && (_jsx("div", { className: "mt-4 max-w-xs", children: _jsx(Field, { label: "Periodos por adelantado", hint: "Se crean membres\u00EDas seguidas.", children: _jsx(Select, { value: qty, onChange: (e) => setQty(Number(e.target.value)), children: Array.from({ length: 12 }, (_, i) => i + 1).map((n) => _jsx("option", { value: n, children: n }, n)) }) }) })), preview && (_jsxs("div", { className: "mt-4 rounded-lg border border-line bg-bg p-3 text-sm", children: [_jsxs("div", { className: "text-silver", children: ["Desde ", _jsx("strong", { children: formatDate(preview.start_date) }), " \u00B7 Vuelve a pagar el ", _jsx("strong", { children: formatDate(preview.due_date) })] }), plan?.is_day_pass ? _jsx("div", { className: "mt-1 text-xs text-muted", children: "Vale solo por hoy." }) : renewalNote && _jsx("div", { className: "mt-1 text-xs text-muted", children: renewalNote })] }))] }), _jsx(Card, { title: "Productos y servicios", children: products.length === 0 ? (_jsx("p", { className: "text-sm text-muted", children: "No hay productos con precio de venta. Config\u00FAralos en Productos." })) : (_jsx("ul", { className: "divide-y divide-line/60", children: products.map((p) => {
                                        const q = cart[p.id] ?? 0;
                                        const short = !p.is_service && q > p.stock;
                                        return (_jsxs("li", { className: "flex items-center justify-between gap-3 py-2", children: [_jsxs("div", { className: "min-w-0", children: [_jsx("div", { className: "truncate text-sm font-medium text-silver", children: p.name }), _jsxs("div", { className: `text-xs ${short ? 'text-danger' : 'text-muted'}`, children: [formatMoney(p.sale_price), !p.is_service && ` · quedan ${p.stock}`, short && !manager && ' · necesita autorización'] })] }), _jsxs("div", { className: "flex shrink-0 items-center gap-1", children: [_jsx(Button, { type: "button", variant: "secondary", className: "h-10 w-10 px-0", "aria-label": `Quitar ${p.name}`, disabled: q === 0, onClick: () => setCartQty(p.id, q - 1), children: "\u2212" }), _jsx("span", { className: "w-8 text-center font-display text-lg text-silver", "aria-live": "polite", children: q }), _jsx(Button, { type: "button", variant: "secondary", className: "h-10 w-10 px-0", "aria-label": `Agregar ${p.name}`, onClick: () => setCartQty(p.id, q + 1), children: "+" })] })] }, p.id));
                                    }) })) }), _jsx(Card, { title: "Pago", actions: rows.length < methods.length && (_jsxs(Button, { type: "button", variant: "secondary", onClick: () => { setAmountTouched(true); setRows([...rows, { methodId: methods.find((m) => !rows.some((r) => r.methodId === m.id))?.id ?? methods[0].id, amount: '' }]); }, children: [_jsx(Icon, { name: "plus", className: "h-4 w-4" }), " Otro m\u00E9todo"] })), children: _jsxs("div", { className: "space-y-3", children: [rows.map((r, i) => (_jsxs("div", { className: "flex items-end gap-2", children: [_jsxs("div", { className: "grid flex-1 gap-2 sm:grid-cols-2", children: [_jsx(Field, { label: i === 0 ? 'Método' : '', children: _jsx(Select, { value: r.methodId, onChange: (e) => setRow(i, { methodId: e.target.value }), "aria-label": "M\u00E9todo de pago", children: methods.map((m) => _jsx("option", { value: m.id, children: m.name }, m.id)) }) }), _jsx(Field, { label: i === 0 ? 'Valor recibido' : '', children: _jsx(Input, { inputMode: "numeric", "aria-label": "Valor", value: r.amount ? formatMoney(r.amount) : '', placeholder: "$0", onChange: (e) => { setAmountTouched(true); setRow(i, { amount: parseMoneyInput(e.target.value) ?? '' }); } }) })] }), rows.length > 1 && (_jsx(Button, { type: "button", variant: "ghost", className: "px-2", "aria-label": "Quitar pago", onClick: () => setRows(rows.filter((_, j) => j !== i)), children: _jsx(Icon, { name: "trash", className: "h-4 w-4" }) }))] }, i))), _jsx("p", { className: "text-xs text-muted", children: member ? 'Si paga solo una parte, el resto queda como saldo pendiente. Puede entrenar con saldo.' : 'Una venta sin socio se paga completa.' })] }) })] }), _jsx("div", { className: "lg:sticky lg:top-6 lg:self-start", children: _jsxs(Card, { title: "Resumen", children: [_jsxs("dl", { className: "space-y-2 text-sm", children: [_jsx(Row, { label: "Valor", children: formatMoney(subtotal) }), validPromos.length > 0 && (_jsxs("div", { className: "flex items-center justify-between gap-3", children: [_jsx("dt", { className: "text-muted", children: "Promoci\u00F3n" }), _jsx("dd", { className: "w-40", children: _jsxs(Select, { value: promoId, onChange: (e) => setPromoId(e.target.value), "aria-label": "Promoci\u00F3n", children: [_jsx("option", { value: "", children: "Ninguna" }), validPromos.map((p) => _jsx("option", { value: p.id, children: p.name }, p.id))] }) })] })), promoValue > 0 && _jsx(Row, { label: "Descuento promoci\u00F3n", children: _jsxs("span", { className: "text-accent", children: ["-", formatMoney(promoValue)] }) }), (_jsxs("div", { className: "flex items-center justify-between gap-3", children: [_jsx("dt", { className: "text-muted", children: "Descuento" }), _jsx("dd", { className: "w-32", children: _jsx(Input, { inputMode: "numeric", value: discount, placeholder: "$0", className: "text-right", onChange: (e) => { const v = parseMoneyInput(e.target.value); setDiscount(v ? formatMoney(v) : ''); }, "aria-label": "Descuento" }) })] })), !manager && discountValue > 0 && (_jsx("p", { className: "text-xs text-muted", children: authId && discountValue <= authId.amount ? 'Descuento autorizado por el Dueño.' : 'Este descuento necesita autorización del Dueño. Se pide al cobrar.' })), _jsx("div", { className: "border-t border-line pt-2", children: _jsx(Row, { label: "Total", children: _jsx("span", { className: "font-display text-2xl font-bold text-silver", children: formatMoney(total) }) }) }), _jsx(Row, { label: "Pagado", children: _jsx("span", { className: "text-income", children: formatMoney(paid) }) }), _jsx(Row, { label: "Saldo", children: _jsx("span", { className: balance > 0 ? 'font-semibold text-danger' : balance < 0 ? 'text-danger' : 'text-silver', children: formatMoney(balance) }) })] }), balance < 0 && _jsx("div", { className: "mt-3", children: _jsx(Alert, { children: "Lo pagado supera el total." }) }), cashOpen === false && (_jsx("div", { className: "mt-3", children: _jsxs(Alert, { children: ["No hay caja abierta. ", _jsx(Link, { to: "/caja", className: "underline", children: "Abre la caja" }), " antes de cobrar."] }) })), error && _jsx("div", { className: "mt-3", children: _jsx(Alert, { children: error }) }), _jsx(Button, { type: "submit", loading: busy, disabled: (!plan && cartItems.length === 0) || balance < 0 || !cashOpen, className: "mt-4 w-full min-h-12 text-base", children: busy ? 'Cobrando…' : `Cobrar ${formatMoney(total)}` })] }) })] }), askStock && (_jsx(AuthorizeDialog, { kind: "negative_stock", payload: { product_id: askStock.productId, quantity: askStock.qty }, title: "Vender sin stock", description: `No hay suficiente ${products.find((p) => p.id === askStock.productId)?.name ?? 'producto'} en inventario. Para vender ${askStock.qty} se necesita autorización del Dueño.`, onClose: () => setAskStock(null), onDone: (reqId) => {
                    setAskStock(null);
                    setError('');
                    submit(undefined, undefined, reqId);
                } })), askAuth && (_jsx(AuthorizeDialog, { kind: "discount", payload: { member_id: id ?? null, amount: discountValue, detail: plan?.name ?? 'productos' }, title: "Autorizar descuento", description: `Descuento de ${formatMoney(discountValue)}${member ? ` para ${member.first_names} ${member.last_names}` : ''}.`, onClose: () => setAskAuth(false), onDone: (reqId) => {
                    setAskAuth(false);
                    setAuthId({ id: reqId, amount: discountValue });
                    submit(undefined, reqId);
                } }))] }));
}
function Row({ label, children }) {
    return (_jsxs("div", { className: "flex items-center justify-between gap-3", children: [_jsx("dt", { className: "text-muted", children: label }), _jsx("dd", { children: children })] }));
}
