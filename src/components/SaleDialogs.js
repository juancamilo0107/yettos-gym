import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Field, Input, Modal, Select, Textarea } from './ui';
import { errorMessage, newIdempotencyKey, supabase } from '../lib/supabase';
import { formatMoney, parseMoneyInput } from '../lib/format';
/** Abono a una venta con saldo pendiente. */
export function AddPaymentDialog({ sale, onClose, onDone }) {
    const [methods, setMethods] = useState([]);
    const [methodId, setMethodId] = useState('');
    const [amount, setAmount] = useState(String(Number(sale.balance)));
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const key = useRef(newIdempotencyKey());
    useEffect(() => {
        supabase.from('payment_methods').select('*').eq('active', true).order('sort_order').then(({ data }) => {
            const ms = data ?? [];
            setMethods(ms);
            setMethodId((ms.find((m) => m.is_cash) ?? ms[0])?.id ?? '');
        });
    }, []);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        const v = Number(amount || 0);
        if (v <= 0)
            return setError('Escribe el valor del abono.');
        if (v > Number(sale.balance))
            return setError(`El abono no puede superar el saldo (${formatMoney(sale.balance)}).`);
        setBusy(true);
        const { error } = await supabase.rpc('add_payment', {
            p_sale_id: sale.id, p_payment_method_id: methodId, p_amount: v, p_idempotency_key: key.current,
        });
        if (error) {
            setBusy(false);
            return setError(errorMessage(error));
        }
        onDone();
    }
    return (_jsx(Modal, { title: "Registrar abono", onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsxs("p", { className: "text-sm text-muted", children: ["Comprobante #", sale.receipt_no, " \u00B7 Saldo pendiente ", _jsx("span", { className: "font-semibold text-danger", children: formatMoney(sale.balance) })] }), _jsx(Field, { label: "M\u00E9todo de pago", children: _jsx(Select, { value: methodId, onChange: (e) => setMethodId(e.target.value), children: methods.map((m) => _jsx("option", { value: m.id, children: m.name }, m.id)) }) }), _jsx(Field, { label: "Valor", children: _jsx(Input, { inputMode: "numeric", value: amount ? formatMoney(amount) : '', placeholder: "$0", onChange: (e) => setAmount(parseMoneyInput(e.target.value) ?? ''), autoFocus: true }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: "Registrar abono" })] })] }) }));
}
/** Anulación de una venta completa (membresías y pagos quedan sin efecto). */
export function VoidSaleDialog({ sale, onClose, onDone }) {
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
        const { error } = await supabase.rpc('void_sale', { p_sale_id: sale.id, p_reason: reason });
        if (error) {
            setBusy(false);
            return setError(errorMessage(error));
        }
        onDone();
    }
    return (_jsx(Modal, { title: `Anular comprobante #${sale.receipt_no}`, onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsxs(Alert, { children: ["Se anula la venta de ", formatMoney(sale.total), ": sus membres\u00EDas y sus pagos (", formatMoney(sale.paid), ") quedan sin efecto. No se puede deshacer. Queda registrado qui\u00E9n la anul\u00F3 y por qu\u00E9."] }), _jsx(Field, { label: "Motivo", children: _jsx(Textarea, { rows: 3, value: reason, onChange: (e) => setReason(e.target.value), autoFocus: true }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", variant: "danger", loading: busy, children: "Anular venta" })] })] }) }));
}
