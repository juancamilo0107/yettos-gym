import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Badge, Button, Card, Field, PageHeader, PasswordInput, Select, Spinner } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';
import { formatDate, formatHours, formatTime } from '../lib/format';
import { useToday } from '../lib/today';
/** Marcar entrada y salida de los entrenadores en el dispositivo del gimnasio. */
export default function ShiftsPage() {
    const { profile } = useAuth();
    const today = useToday();
    const [trainers, setTrainers] = useState([]);
    const [trainerId, setTrainerId] = useState('');
    const [pin, setPin] = useState('');
    const [msg, setMsg] = useState(null);
    const [busy, setBusy] = useState(false);
    const [open, setOpen] = useState(null);
    const [mine, setMine] = useState([]);
    const load = useCallback(async () => {
        const { data } = await supabase.from('shift_overview').select('*').is('clock_out', null).eq('status', 'active').order('clock_in');
        setOpen(data ?? []);
        if (profile?.role === 'trainer' && today) {
            const { data: m } = await supabase.from('shift_overview').select('*').eq('trainer_id', profile.id).eq('status', 'active')
                .gte('shift_date', today.slice(0, 8) + '01').order('clock_in', { ascending: false });
            setMine(m ?? []);
        }
    }, [profile, today]);
    useEffect(() => {
        supabase.from('profiles').select('id, full_name').eq('role', 'trainer').eq('active', true).order('full_name')
            .then(({ data }) => setTrainers(data ?? []));
        load();
    }, [load]);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setMsg(null);
        if (!trainerId)
            return setMsg({ ok: false, text: 'Escoge tu nombre.' });
        if (!/^\d{4,6}$/.test(pin))
            return setMsg({ ok: false, text: 'Escribe tu PIN (4 a 6 números).' });
        setBusy(true);
        const { data, error } = await supabase.rpc('clock_shift', { p_profile_id: trainerId, p_pin: pin });
        setBusy(false);
        setPin('');
        if (error)
            return setMsg({ ok: false, text: errorMessage(error) });
        const r = data;
        if (!r.ok)
            return setMsg({ ok: false, text: r.error ?? 'No se pudo marcar.' });
        setTrainerId('');
        setMsg({
            ok: true,
            text: r.action === 'in'
                ? `${r.name}: entrada marcada. ¡Buen turno!`
                : `${r.name}: salida marcada. Turno de ${formatHours(r.hours)}.${r.needs_review ? ' Pasó de 12 horas: queda para revisión.' : ''}`,
        });
        load();
    }
    const nameOf = (id) => trainers.find((t) => t.id === id)?.full_name ?? (id === profile?.id ? profile.full_name : '—');
    const monthHours = mine.reduce((s, x) => s + (x.clock_out ? Number(x.hours) : 0), 0);
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Turnos", subtitle: "Cada entrenador marca al llegar y al salir con su PIN." }), _jsxs("div", { className: "grid gap-5 lg:grid-cols-2", children: [_jsx(Card, { title: "Marcar entrada o salida", children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx(Field, { label: "Entrenador", children: _jsxs(Select, { value: trainerId, onChange: (e) => { setTrainerId(e.target.value); setMsg(null); }, children: [_jsx("option", { value: "", children: "Escoge tu nombre" }), trainers.map((t) => _jsx("option", { value: t.id, children: t.full_name }, t.id))] }) }), _jsx(Field, { label: "PIN", children: _jsx(PasswordInput, { inputMode: "numeric", autoComplete: "off", maxLength: 6, value: pin, onChange: (e) => setPin(e.target.value.replace(/\D/g, '')) }) }), msg && _jsx(Alert, { kind: msg.ok ? 'success' : 'error', children: msg.text }), _jsx(Button, { type: "submit", loading: busy, className: "w-full min-h-12 text-base", children: "Marcar" }), trainers.length === 0 && _jsx("p", { className: "text-xs text-muted", children: "Todav\u00EDa no hay usuarios con rol Entrenador. Cr\u00E9alos en Usuarios." })] }) }), _jsx(Card, { title: "En turno ahora", children: !open ? _jsx(Spinner, {}) : open.length === 0 ? _jsx("p", { className: "text-sm text-muted", children: "Nadie en turno." }) : (_jsx("ul", { className: "divide-y divide-line/60 text-sm", children: open.map((s) => (_jsxs("li", { className: "flex items-center justify-between gap-3 py-2", children: [_jsx("span", { className: "text-silver", children: nameOf(s.trainer_id) }), _jsxs("span", { className: "flex items-center gap-2 text-muted", children: [s.needs_review && _jsx(Badge, { tone: "danger", children: "M\u00E1s de 12 h" }), "desde ", formatTime(s.clock_in), s.shift_date !== today && ` del ${formatDate(s.shift_date)}`] })] }, s.id))) })) })] }), profile?.role === 'trainer' && (_jsx(Card, { title: "Mis turnos de este mes", className: "mt-5", actions: _jsx("span", { className: "text-sm text-silver", children: formatHours(monthHours) }), children: mine.length === 0 ? _jsx("p", { className: "text-sm text-muted", children: "Sin turnos este mes." }) : (_jsx("ul", { className: "divide-y divide-line/60 text-sm", children: mine.map((s) => (_jsxs("li", { className: "flex items-center justify-between gap-3 py-2", children: [_jsx("span", { className: "text-silver", children: formatDate(s.shift_date) }), _jsxs("span", { className: "text-muted", children: [formatTime(s.clock_in), " \u2192 ", s.clock_out ? formatTime(s.clock_out) : 'en curso', " \u00B7 ", formatHours(s.hours)] })] }, s.id))) })) }))] }));
}
