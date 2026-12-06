import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { errorMessage, newIdempotencyKey, supabase } from '../lib/supabase';
import { formatDateTime, formatMoney, parseMoneyInput } from '../lib/format';
import { isManager } from '../nav';
const KIND_LABEL = {
    purchase: 'Entrada por compra',
    sale: 'Venta',
    waste: 'Merma',
    adjustment: 'Ajuste',
    sale_void: 'Venta anulada',
};
export default function ProductsPage() {
    const { profile } = useAuth();
    const manager = isManager(profile?.role);
    const navigate = useNavigate();
    const [products, setProducts] = useState(null);
    const [error, setError] = useState('');
    const [editing, setEditing] = useState(null);
    const [action, setAction] = useState(null);
    const [history, setHistory] = useState(null);
    const load = useCallback(async () => {
        const { data, error } = await supabase.from('products').select('*').order('is_service').order('sort_order').order('name');
        if (error)
            return setError(errorMessage(error));
        setProducts(data);
    }, []);
    useEffect(() => { load(); }, [load]);
    async function toggle(p) {
        const { error } = await supabase.from('products').update({ active: !p.active }).eq('id', p.id);
        if (error)
            setError(errorMessage(error));
        load();
    }
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Productos e inventario", actions: _jsxs(_Fragment, { children: [_jsx(Button, { variant: "secondary", onClick: () => navigate('/vender'), children: "Vender sin socio" }), manager && _jsxs(Button, { onClick: () => setEditing('new'), children: [_jsx(Icon, { name: "plus", className: "h-4 w-4" }), " Nuevo"] })] }) }), error && _jsx("div", { className: "mb-4", children: _jsx(Alert, { children: error }) }), _jsx(Card, { children: !products ? _jsx(Spinner, {}) : (_jsx("ul", { className: "-my-2 divide-y divide-line/60", children: products.map((p) => {
                        const low = !p.is_service && p.stock <= p.min_stock;
                        return (_jsxs("li", { className: `flex flex-wrap items-center justify-between gap-3 py-3 ${p.active ? '' : 'opacity-60'}`, children: [_jsxs("div", { className: "min-w-0", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2 font-medium text-silver", children: [p.name, p.is_service && _jsx(Badge, { children: "Servicio" }), !p.active && _jsx(Badge, { children: "Inactivo" }), Number(p.sale_price) === 0 && _jsx(Badge, { tone: "danger", children: "Sin precio" })] }), _jsxs("div", { className: "text-xs text-muted", children: ["Venta ", formatMoney(p.sale_price), !p.is_service && manager && _jsxs(_Fragment, { children: [" \u00B7 Compra ", formatMoney(p.cost_price)] })] })] }), _jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [!p.is_service && (_jsxs("span", { className: `mr-2 font-display text-2xl font-semibold ${p.stock < 0 || low ? 'text-danger' : 'text-silver'}`, title: "Stock", children: [p.stock, " ", _jsx("span", { className: "text-xs font-normal text-muted", children: "en stock" })] })), !p.is_service && p.active && (_jsxs(_Fragment, { children: [_jsx(Button, { variant: "secondary", onClick: () => setAction({ kind: 'purchase', product: p }), children: "Entrada" }), _jsx(Button, { variant: "ghost", onClick: () => setAction({ kind: 'waste', product: p }), children: "Merma" }), manager && _jsx(Button, { variant: "ghost", onClick: () => setAction({ kind: 'adjustment', product: p }), children: "Ajuste" }), _jsx(Button, { variant: "ghost", onClick: () => setHistory(p), children: "Historial" })] })), manager && (_jsxs(_Fragment, { children: [_jsx(Button, { variant: "ghost", onClick: () => setEditing(p), "aria-label": `Editar ${p.name}`, children: _jsx(Icon, { name: "edit", className: "h-4 w-4" }) }), _jsx(Button, { variant: "ghost", onClick: () => toggle(p), children: p.active ? 'Desactivar' : 'Activar' })] }))] })] }, p.id));
                    }) })) }), editing && _jsx(ProductForm, { product: editing === 'new' ? null : editing, onClose: () => setEditing(null), onDone: () => { setEditing(null); load(); } }), action && _jsx(MoveDialog, { action: action, onClose: () => setAction(null), onDone: () => { setAction(null); load(); } }), history && _jsx(HistoryDialog, { product: history, onClose: () => setHistory(null) })] }));
}
function ProductForm({ product, onClose, onDone }) {
    const [name, setName] = useState(product?.name ?? '');
    const [isService, setIsService] = useState(product?.is_service ?? false);
    const [cost, setCost] = useState(product ? String(Number(product.cost_price)) : '');
    const [price, setPrice] = useState(product ? String(Number(product.sale_price)) : '');
    const [minStock, setMinStock] = useState(String(product?.min_stock ?? 0));
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        if (name.trim().length < 2)
            return setError('Escribe el nombre.');
        setBusy(true);
        const row = { name: name.trim(), cost_price: Number(cost || 0), sale_price: Number(price || 0), min_stock: Number(minStock || 0) };
        const { error } = product
            ? await supabase.from('products').update(row).eq('id', product.id)
            : await supabase.from('products').insert({ ...row, is_service: isService });
        if (error) {
            setBusy(false);
            return setError(/duplicate|unique/i.test(error.message) ? 'Ya existe un producto con ese nombre.' : errorMessage(error));
        }
        onDone();
    }
    return (_jsx(Modal, { title: product ? 'Editar producto' : 'Nuevo producto o servicio', onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx(Field, { label: "Nombre", children: _jsx(Input, { value: name, onChange: (e) => setName(e.target.value), autoFocus: true }) }), !product && (_jsxs("label", { className: "flex items-center gap-2 text-sm text-silver", children: [_jsx("input", { type: "checkbox", checked: isService, onChange: (e) => setIsService(e.target.checked), className: "h-4 w-4 accent-[#E08A3C]" }), "Es un servicio (no lleva inventario), como el entrenamiento personalizado"] })), _jsxs("div", { className: "grid gap-3 sm:grid-cols-2", children: [!isService && (_jsx(Field, { label: "Precio de compra", children: _jsx(Input, { inputMode: "numeric", value: cost ? formatMoney(cost) : '', placeholder: "$0", onChange: (e) => setCost(parseMoneyInput(e.target.value) ?? '') }) })), _jsx(Field, { label: "Precio de venta", children: _jsx(Input, { inputMode: "numeric", value: price ? formatMoney(price) : '', placeholder: "$0", onChange: (e) => setPrice(parseMoneyInput(e.target.value) ?? '') }) })] }), !isService && (_jsx(Field, { label: "Avisar cuando el stock llegue a", hint: "Se marca en rojo al llegar a este n\u00FAmero.", children: _jsx(Input, { inputMode: "numeric", value: minStock, onChange: (e) => setMinStock(e.target.value.replace(/\D/g, '')) }) })), product && !product.is_service && _jsx("p", { className: "text-xs text-muted", children: "El stock no se edita aqu\u00ED: se mueve con Entrada, Merma o Ajuste." }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: "Guardar" })] })] }) }));
}
function MoveDialog({ action, onClose, onDone }) {
    const { kind, product } = action;
    const [qty, setQty] = useState('');
    const [sign, setSign] = useState(-1);
    const [cost, setCost] = useState(String(Number(product.cost_price) || ''));
    const [reason, setReason] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const key = useRef(newIdempotencyKey());
    const title = kind === 'purchase' ? 'Entrada por compra' : kind === 'waste' ? 'Merma' : 'Ajuste de inventario';
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        const n = Number(qty);
        if (!n)
            return setError('Escribe la cantidad.');
        if (kind !== 'purchase' && reason.trim().length < 3)
            return setError('Escribe el motivo.');
        setBusy(true);
        const { error } = await supabase.rpc('inventory_move', {
            p_product_id: product.id,
            p_kind: kind,
            p_qty: kind === 'adjustment' ? n * sign : n,
            p_reason: reason,
            p_unit_cost: kind === 'purchase' && cost ? Number(cost) : null,
            p_idempotency_key: key.current,
        });
        if (error) {
            setBusy(false);
            return setError(errorMessage(error));
        }
        onDone();
    }
    return (_jsx(Modal, { title: `${title}: ${product.name}`, onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsxs("p", { className: "text-sm text-muted", children: ["Stock actual: ", _jsx("span", { className: "text-silver", children: product.stock })] }), kind === 'adjustment' && (_jsx("div", { className: "grid grid-cols-2 gap-2", children: [[1, 'Sumar'], [-1, 'Restar']].map(([v, l]) => (_jsx("button", { type: "button", "aria-pressed": sign === v, onClick: () => setSign(v), className: `min-h-11 rounded-lg border text-sm ${sign === v ? 'border-accent bg-accent/10 font-semibold text-accent' : 'border-line text-muted'}`, children: l }, v))) })), _jsx(Field, { label: "Cantidad", children: _jsx(Input, { inputMode: "numeric", value: qty, onChange: (e) => setQty(e.target.value.replace(/\D/g, '').slice(0, 4)), autoFocus: true }) }), kind === 'purchase' && (_jsx(Field, { label: "Costo por unidad", hint: "Actualiza el precio de compra del producto.", children: _jsx(Input, { inputMode: "numeric", value: cost ? formatMoney(cost) : '', placeholder: "$0", onChange: (e) => setCost(parseMoneyInput(e.target.value) ?? '') }) })), _jsx(Field, { label: kind === 'purchase' ? 'Nota (opcional)' : 'Motivo', children: _jsx(Input, { value: reason, onChange: (e) => setReason(e.target.value), placeholder: kind === 'waste' ? 'Ej.: se venció, se rompió' : kind === 'adjustment' ? 'Ej.: conteo físico' : 'Ej.: proveedor' }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: "Registrar" })] })] }) }));
}
function HistoryDialog({ product, onClose }) {
    const [rows, setRows] = useState(null);
    const [names, setNames] = useState({});
    useEffect(() => {
        Promise.all([
            supabase.from('inventory_movements').select('*').eq('product_id', product.id).order('created_at', { ascending: false }).limit(100),
            supabase.from('profiles').select('id, full_name'),
        ]).then(([m, p]) => {
            setRows(m.data ?? []);
            setNames(Object.fromEntries((p.data ?? []).map((x) => [x.id, x.full_name])));
        });
    }, [product.id]);
    return (_jsx(Modal, { title: `Historial: ${product.name}`, onClose: onClose, children: !rows ? _jsx(Spinner, {}) : rows.length === 0 ? _jsx("p", { className: "text-sm text-muted", children: "Sin movimientos." }) : (_jsx("ul", { className: "divide-y divide-line/60 text-sm", children: rows.map((m) => (_jsxs("li", { className: "flex items-start justify-between gap-3 py-2", children: [_jsxs("div", { children: [_jsxs("div", { className: "text-silver", children: [KIND_LABEL[m.kind], m.reason && _jsxs("span", { className: "text-muted", children: [" \u00B7 ", m.reason] })] }), _jsxs("div", { className: "text-xs text-muted", children: [formatDateTime(m.created_at), " \u00B7 ", names[m.created_by] ?? '—'] })] }), _jsxs("div", { className: "text-right", children: [_jsxs("div", { className: m.quantity > 0 ? 'text-income' : 'text-danger', children: [m.quantity > 0 ? '+' : '', m.quantity] }), _jsxs("div", { className: "text-xs text-muted", children: ["queda ", m.stock_after] })] })] }, m.id))) })) }));
}
