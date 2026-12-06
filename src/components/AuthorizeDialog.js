import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Field, Modal, PasswordInput, Spinner, Textarea } from './ui';
import { errorMessage, supabase } from '../lib/supabase';
/**
 * Pide la autorización del Dueño para Recepción: PIN en el mostrador o solicitud remota.
 * Las anulaciones y congelamientos se ejecutan en el servidor al aprobarse; el descuento
 * devuelve el id de la autorización para usarlo al cobrar.
 */
export function AuthorizeDialog({ kind, payload, title, description, defaultReason = '', onClose, onDone, }) {
    const [mode, setMode] = useState('pin');
    const [reason, setReason] = useState(defaultReason);
    const [pin, setPin] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [pending, setPending] = useState(null);
    const [ownerWa, setOwnerWa] = useState('');
    const doneRef = useRef(onDone);
    doneRef.current = onDone;
    useEffect(() => {
        supabase.from('gym_settings').select('owner_whatsapp').eq('id', 1).single()
            .then(({ data }) => setOwnerWa(data?.owner_whatsapp ?? ''));
    }, []);
    // Escucha la respuesta del Dueño al instante (Realtime) y, por si acaso, revisa cada 10 segundos.
    useEffect(() => {
        if (!pending || pending.status !== 'pending')
            return;
        const id = pending.id;
        const handle = (row) => {
            if (row.status === 'pending')
                return;
            setPending(row);
            if (row.status === 'approved' || row.status === 'used')
                doneRef.current(row.id, row.status);
        };
        const channel = supabase
            .channel(`auth-${id}`)
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'authorization_requests', filter: `id=eq.${id}` }, (p) => handle(p.new))
            .subscribe();
        const timer = setInterval(async () => {
            const { data } = await supabase.from('authorization_requests').select('*').eq('id', id).single();
            if (data)
                handle(data);
        }, 10_000);
        return () => {
            clearInterval(timer);
            supabase.removeChannel(channel);
        };
    }, [pending?.id, pending?.status]); // eslint-disable-line react-hooks/exhaustive-deps
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        if (reason.trim().length < 5)
            return setError('Escribe el motivo.');
        setBusy(true);
        if (mode === 'pin') {
            if (!/^\d{4,6}$/.test(pin)) {
                setBusy(false);
                return setError('El PIN tiene de 4 a 6 números.');
            }
            const { data, error } = await supabase.rpc('authorize_with_pin', { p_kind: kind, p_payload: payload, p_reason: reason, p_pin: pin });
            setBusy(false);
            if (error)
                return setError(errorMessage(error));
            const r = data;
            if (!r.ok) {
                setPin('');
                return setError(r.error ?? 'No se pudo autorizar.');
            }
            onDone(r.request_id, r.status);
        }
        else {
            const { data, error } = await supabase.rpc('request_authorization', { p_kind: kind, p_payload: payload, p_reason: reason });
            if (error) {
                setBusy(false);
                return setError(errorMessage(error));
            }
            const { data: row } = await supabase.from('authorization_requests').select('*').eq('id', data).single();
            setBusy(false);
            setPending(row);
        }
    }
    async function cancel() {
        if (pending?.status === 'pending')
            await supabase.rpc('cancel_authorization', { p_id: pending.id });
        onClose();
    }
    if (pending) {
        const base = `${location.origin}${location.pathname}#/autorizaciones`;
        const msg = `Hola, en Yettos Gym hay una solicitud de autorización pendiente:\n${pending.summary}\nMotivo: ${pending.reason}\n\nÁbrela aquí: ${base}`;
        return (_jsx(Modal, { title: title, onClose: cancel, children: _jsxs("div", { className: "space-y-4", children: [_jsx("p", { className: "text-sm text-silver", children: pending.summary }), pending.status === 'pending' && (_jsxs(_Fragment, { children: [_jsx("div", { className: "rounded-lg border border-line bg-bg p-3", children: _jsx(Spinner, { label: "Esperando la respuesta del Due\u00F1o\u2026" }) }), _jsx("p", { className: "text-xs text-muted", children: "Puedes dejar esta ventana abierta. Cuando la apruebe, se completa sola." }), ownerWa ? (_jsx("a", { href: `https://wa.me/57${ownerWa}?text=${encodeURIComponent(msg)}`, target: "_blank", rel: "noreferrer", className: "block", children: _jsx(Button, { type: "button", variant: "whatsapp", className: "w-full", children: "Avisarle al Due\u00F1o por WhatsApp" }) })) : (_jsx("p", { className: "text-xs text-muted", children: "Configura el WhatsApp del Due\u00F1o en Configuraci\u00F3n para avisarle desde aqu\u00ED." }))] })), pending.status === 'rejected' && _jsxs(Alert, { children: ["El Due\u00F1o rechaz\u00F3 la solicitud.", pending.decision_note && ` ${pending.decision_note}`] }), pending.status === 'cancelled' && _jsx(Alert, { children: "La solicitud se cancel\u00F3." }), _jsx("div", { className: "flex justify-end", children: _jsx(Button, { type: "button", variant: "secondary", onClick: cancel, children: pending.status === 'pending' ? 'Cancelar solicitud' : 'Cerrar' }) })] }) }));
    }
    return (_jsx(Modal, { title: title, onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx("p", { className: "text-sm text-muted", children: description }), _jsx("div", { className: "grid grid-cols-2 gap-2", role: "tablist", children: [['pin', 'PIN en el mostrador'], ['remote', 'Pedir al Dueño']].map(([m, label]) => (_jsx("button", { type: "button", role: "tab", "aria-selected": mode === m, onClick: () => { setMode(m); setError(''); }, className: `min-h-11 rounded-lg border px-3 text-sm ${mode === m ? 'border-accent bg-accent/10 font-semibold text-accent' : 'border-line text-muted hover:text-silver'}`, children: label }, m))) }), _jsx(Field, { label: "Motivo", children: _jsx(Textarea, { rows: 2, value: reason, onChange: (e) => setReason(e.target.value) }) }), mode === 'pin' ? (_jsx(Field, { label: "PIN del Due\u00F1o", hint: "Lo escribe el Due\u00F1o. Despu\u00E9s de 5 intentos fallidos se bloquea 15 minutos.", children: _jsx(PasswordInput, { inputMode: "numeric", autoComplete: "off", maxLength: 6, value: pin, onChange: (e) => setPin(e.target.value.replace(/\D/g, '')) }) })) : (_jsx("p", { className: "text-xs text-muted", children: "El Due\u00F1o la ver\u00E1 en su celular, en Autorizaciones, y la aprueba o la rechaza. No se hace nada hasta que la apruebe." })), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: mode === 'pin' ? 'Autorizar' : 'Enviar solicitud' })] })] }) }));
}
