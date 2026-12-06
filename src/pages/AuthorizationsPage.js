import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Badge, Button, Card, Field, Modal, PageHeader, Spinner, Textarea } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';
import { formatDateTime } from '../lib/format';
import { isManager } from '../nav';
const STATUS = {
    pending: { label: 'Pendiente', tone: 'accent' },
    approved: { label: 'Aprobada', tone: 'income' },
    used: { label: 'Aprobada y aplicada', tone: 'income' },
    rejected: { label: 'Rechazada', tone: 'danger' },
    cancelled: { label: 'Cancelada', tone: 'neutral' },
};
export default function AuthorizationsPage() {
    const { profile } = useAuth();
    const manager = isManager(profile?.role);
    const [rows, setRows] = useState(null);
    const [names, setNames] = useState({});
    const [error, setError] = useState('');
    const [busyId, setBusyId] = useState('');
    const [rejecting, setRejecting] = useState(null);
    const load = useCallback(async () => {
        const { data, error } = await supabase.from('authorization_requests').select('*').order('requested_at', { ascending: false }).limit(80);
        if (error)
            return setError(errorMessage(error));
        setRows(data);
    }, []);
    useEffect(() => {
        load();
        supabase.from('profiles').select('id, full_name').then(({ data }) => setNames(Object.fromEntries((data ?? []).map((p) => [p.id, p.full_name]))));
        // Las solicitudes nuevas aparecen solas (Realtime).
        const channel = supabase
            .channel('authorizations')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'authorization_requests' }, () => load())
            .subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [load]);
    async function approve(r) {
        setBusyId(r.id);
        setError('');
        const { error } = await supabase.rpc('decide_authorization', { p_id: r.id, p_approve: true, p_note: '' });
        setBusyId('');
        if (error)
            setError(errorMessage(error));
        load();
    }
    async function cancel(r) {
        setBusyId(r.id);
        const { error } = await supabase.rpc('cancel_authorization', { p_id: r.id });
        setBusyId('');
        if (error)
            setError(errorMessage(error));
        load();
    }
    if (!rows)
        return error ? _jsx(Alert, { children: error }) : _jsx(Spinner, {});
    const pending = rows.filter((r) => r.status === 'pending');
    const done = rows.filter((r) => r.status !== 'pending');
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Autorizaciones", subtitle: manager ? 'Descuentos, anulaciones y congelamientos que pide Recepción.' : 'Tus solicitudes al Dueño.' }), error && _jsx("div", { className: "mb-4", children: _jsx(Alert, { children: error }) }), _jsx(Card, { title: `Pendientes (${pending.length})`, children: pending.length === 0 ? _jsx("p", { className: "text-sm text-muted", children: "No hay solicitudes pendientes." }) : (_jsx("ul", { className: "divide-y divide-line/60", children: pending.map((r) => (_jsxs("li", { className: "py-4 first:pt-0 last:pb-0", children: [_jsx("div", { className: "font-medium text-silver", children: r.summary }), _jsxs("div", { className: "mt-1 text-sm text-muted", children: ["Motivo: ", r.reason] }), _jsxs("div", { className: "text-xs text-muted", children: ["Pidi\u00F3 ", names[r.requested_by] ?? '—', " \u00B7 ", formatDateTime(r.requested_at)] }), _jsx("div", { className: "mt-3 flex flex-wrap gap-2", children: manager ? (_jsxs(_Fragment, { children: [_jsx(Button, { className: "min-h-11", loading: busyId === r.id, onClick: () => approve(r), children: "Aprobar" }), _jsx(Button, { className: "min-h-11", variant: "danger", onClick: () => setRejecting(r), children: "Rechazar" })] })) : (_jsx(Button, { variant: "secondary", loading: busyId === r.id, onClick: () => cancel(r), children: "Cancelar solicitud" })) })] }, r.id))) })) }), _jsx(Card, { title: "Historial", className: "mt-5", children: done.length === 0 ? _jsx("p", { className: "text-sm text-muted", children: "Sin solicitudes atendidas." }) : (_jsx("ul", { className: "divide-y divide-line/60 text-sm", children: done.map((r) => (_jsxs("li", { className: "py-3", children: [_jsxs("div", { className: "flex flex-wrap items-start justify-between gap-2", children: [_jsx("div", { className: "text-silver", children: r.summary }), _jsx(Badge, { tone: STATUS[r.status].tone, children: STATUS[r.status].label })] }), _jsxs("div", { className: "mt-1 text-xs text-muted", children: ["Motivo: ", r.reason, " \u00B7 Pidi\u00F3 ", names[r.requested_by] ?? '—', " \u00B7 ", formatDateTime(r.requested_at)] }), r.decided_by && (_jsxs("div", { className: "text-xs text-muted", children: [r.status === 'rejected' ? 'Rechazó' : 'Autorizó', " ", names[r.decided_by] ?? '—', " \u00B7 ", r.method === 'pin' ? 'con PIN en el mostrador' : 'a distancia', " \u00B7 ", formatDateTime(r.decided_at), r.decision_note && ` · ${r.decision_note}`] }))] }, r.id))) })) }), rejecting && _jsx(RejectDialog, { request: rejecting, onClose: () => setRejecting(null), onDone: () => { setRejecting(null); load(); } })] }));
}
function RejectDialog({ request, onClose, onDone }) {
    const [note, setNote] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit() {
        if (busy)
            return;
        setBusy(true);
        const { error } = await supabase.rpc('decide_authorization', { p_id: request.id, p_approve: false, p_note: note });
        if (error) {
            setBusy(false);
            return setError(errorMessage(error));
        }
        onDone();
    }
    return (_jsx(Modal, { title: "Rechazar solicitud", onClose: onClose, children: _jsxs("div", { className: "space-y-4", children: [_jsx("p", { className: "text-sm text-silver", children: request.summary }), _jsx(Field, { label: "Nota para Recepci\u00F3n (opcional)", children: _jsx(Textarea, { rows: 2, value: note, onChange: (e) => setNote(e.target.value), autoFocus: true }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { variant: "danger", loading: busy, onClick: submit, children: "Rechazar" })] })] }) }));
}
