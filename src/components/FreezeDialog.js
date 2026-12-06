import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Button, Field, Input, Modal, Select, Textarea } from './ui';
import { AuthorizeDialog } from './AuthorizeDialog';
import { errorMessage, supabase } from '../lib/supabase';
import { formatDate } from '../lib/format';
import { isManager } from '../nav';
/** Congelar la membresía por viaje o incapacidad. Recepción necesita autorización del Dueño. */
export function FreezeDialog({ memberId, memberName, today, onClose, onDone }) {
    const { profile } = useAuth();
    const direct = isManager(profile?.role);
    const [start, setStart] = useState(today);
    const [days, setDays] = useState('');
    const [type, setType] = useState('viaje');
    const [notes, setNotes] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [ask, setAsk] = useState(false);
    const n = Number(days);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        if (!start || start < today)
            return setError('La fecha de inicio no puede ser pasada.');
        if (!Number.isInteger(n) || n < 1)
            return setError('Escribe cuántos días se congela.');
        if (notes.trim().length < 5)
            return setError('Escribe el motivo (ej.: viaje a Bogotá, incapacidad médica).');
        if (!direct)
            return setAsk(true);
        setBusy(true);
        const { error } = await supabase.rpc('freeze_membership', { p_member_id: memberId, p_start: start, p_days: n, p_reason_type: type, p_notes: notes });
        if (error) {
            setBusy(false);
            return setError(errorMessage(error));
        }
        onDone();
    }
    if (ask) {
        return (_jsx(AuthorizeDialog, { kind: "freeze", payload: { member_id: memberId, start_date: start, days: n, reason_type: type }, title: "Autorizar congelamiento", description: `Congelar a ${memberName} ${n} días desde el ${formatDate(start)} (${type}).`, defaultReason: notes, onClose: () => setAsk(false), onDone: () => onDone() }));
    }
    return (_jsx(Modal, { title: "Congelar membres\u00EDa", onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsxs("p", { className: "text-sm text-muted", children: ["El vencimiento se corre los d\u00EDas congelados. ", !direct && 'Necesita autorización del Dueño.'] }), _jsxs("div", { className: "grid gap-3 sm:grid-cols-2", children: [_jsx(Field, { label: "Desde", children: _jsx(Input, { type: "date", value: start, min: today, onChange: (e) => setStart(e.target.value) }) }), _jsx(Field, { label: "D\u00EDas", children: _jsx(Input, { inputMode: "numeric", value: days, onChange: (e) => setDays(e.target.value.replace(/\D/g, '').slice(0, 3)) }) })] }), _jsx(Field, { label: "Tipo", children: _jsxs(Select, { value: type, onChange: (e) => setType(e.target.value), children: [_jsx("option", { value: "viaje", children: "Viaje" }), _jsx("option", { value: "incapacidad", children: "Incapacidad" })] }) }), _jsx(Field, { label: "Motivo", children: _jsx(Textarea, { rows: 2, value: notes, onChange: (e) => setNotes(e.target.value) }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: direct ? 'Congelar' : 'Pedir autorización' })] })] }) }));
}
