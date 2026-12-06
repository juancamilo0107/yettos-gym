import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Button, Card, Field, PageHeader, PasswordInput } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';
import { PasswordForm } from '../components/PasswordForm';
import { ROLE_LABEL } from '../lib/types';
export default function AccountPage() {
    const { profile, session } = useAuth();
    const [done, setDone] = useState(false);
    if (!profile)
        return null;
    const email = session?.user.email ?? '';
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Mi cuenta" }), _jsxs("div", { className: "grid gap-5 md:grid-cols-2", children: [_jsx(Card, { title: "Mis datos", children: _jsxs("dl", { className: "space-y-3 text-sm", children: [_jsxs("div", { children: [_jsx("dt", { className: "text-muted", children: "Nombre" }), _jsx("dd", { className: "text-silver", children: profile.full_name })] }), _jsxs("div", { children: [_jsx("dt", { className: "text-muted", children: "Usuario" }), _jsx("dd", { className: "text-silver", children: profile.username })] }), _jsxs("div", { children: [_jsx("dt", { className: "text-muted", children: "Rol" }), _jsx("dd", { className: "text-silver", children: ROLE_LABEL[profile.role] })] }), !email.endsWith('.invalid') && _jsxs("div", { children: [_jsx("dt", { className: "text-muted", children: "Correo" }), _jsx("dd", { className: "text-silver", children: email })] })] }) }), _jsx(Card, { title: "Cambiar contrase\u00F1a", children: _jsxs("div", { className: "space-y-4", children: [done && _jsx(Alert, { kind: "success", children: "Contrase\u00F1a actualizada." }), _jsx(PasswordForm, { onDone: () => setDone(true) })] }) }), profile.role === 'owner' && _jsx(OwnerPinCard, {}), profile.role === 'trainer' && _jsx(OwnerPinCard, { staffId: profile.id })] })] }));
}
function OwnerPinCard({ staffId } = {}) {
    const [configured, setConfigured] = useState(null);
    const [pin, setPin] = useState('');
    const [pin2, setPin2] = useState('');
    const [error, setError] = useState('');
    const [ok, setOk] = useState(false);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (staffId) {
            supabase.rpc('staff_pin_status').then(({ data }) => setConfigured(Boolean((data ?? []).find((x) => x.profile_id === staffId)?.configured)));
        }
        else {
            supabase.rpc('owner_pin_status').then(({ data }) => setConfigured(Boolean(data?.configured)));
        }
    }, [staffId]);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        setError('');
        setOk(false);
        if (!/^\d{4,6}$/.test(pin))
            return setError('El PIN debe tener de 4 a 6 números.');
        if (pin !== pin2)
            return setError('Los dos PIN no coinciden.');
        setBusy(true);
        const { error } = staffId
            ? await supabase.rpc('set_staff_pin', { p_profile_id: staffId, p_pin: pin })
            : await supabase.rpc('set_owner_pin', { p_pin: pin });
        setBusy(false);
        if (error)
            return setError(errorMessage(error));
        setPin('');
        setPin2('');
        setConfigured(true);
        setOk(true);
    }
    return (_jsx(Card, { title: staffId ? 'PIN para marcar turno' : 'PIN de autorización', children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsxs("p", { className: "text-sm text-muted", children: [staffId ? 'Con este PIN marcas tu entrada y salida en el dispositivo del gimnasio.' : 'Con este PIN autorizas en el mostrador descuentos, anulaciones y congelamientos de Recepción.', configured === false && ' Todavía no lo has configurado.'] }), _jsx(Field, { label: configured ? 'PIN nuevo' : 'PIN', hint: "De 4 a 6 n\u00FAmeros.", children: _jsx(PasswordInput, { inputMode: "numeric", autoComplete: "off", maxLength: 6, value: pin, onChange: (e) => setPin(e.target.value.replace(/\D/g, '')) }) }), _jsx(Field, { label: "Repite el PIN", children: _jsx(PasswordInput, { inputMode: "numeric", autoComplete: "off", maxLength: 6, value: pin2, onChange: (e) => setPin2(e.target.value.replace(/\D/g, '')) }) }), error && _jsx(Alert, { children: error }), ok && _jsx(Alert, { kind: "success", children: "PIN guardado." }), _jsx(Button, { type: "submit", loading: busy, children: configured ? 'Cambiar PIN' : 'Guardar PIN' })] }) }));
}
