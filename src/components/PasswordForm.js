import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { Alert, Button, Field, PasswordInput } from './ui';
import { errorMessage, supabase } from '../lib/supabase';
export function PasswordForm({ onDone }) {
    const [p1, setP1] = useState('');
    const [p2, setP2] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        setError('');
        if (p1.length < 8)
            return setError('La contraseña debe tener al menos 8 caracteres.');
        if (p1 !== p2)
            return setError('Las contraseñas no coinciden.');
        setBusy(true);
        const { error } = await supabase.auth.updateUser({ password: p1 });
        if (error) {
            setBusy(false);
            return setError(errorMessage(error));
        }
        await supabase.rpc('mark_password_changed');
        setBusy(false);
        setP1('');
        setP2('');
        onDone();
    }
    return (_jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx(Field, { label: "Nueva contrase\u00F1a", hint: "M\u00EDnimo 8 caracteres.", children: _jsx(PasswordInput, { value: p1, onChange: (e) => setP1(e.target.value), autoComplete: "new-password" }) }), _jsx(Field, { label: "Repite la contrase\u00F1a", children: _jsx(PasswordInput, { value: p2, onChange: (e) => setP2(e.target.value), autoComplete: "new-password" }) }), error && _jsx(Alert, { children: error }), _jsx(Button, { type: "submit", loading: busy, children: "Guardar contrase\u00F1a" })] }));
}
