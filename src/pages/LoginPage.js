import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { Alert, Button, Field, Input, PasswordInput } from '../components/ui';
import { FullLogo } from '../components/Logo';
import { errorMessage, loginEmail, supabase } from '../lib/supabase';
export default function LoginPage() {
    const [user, setUser] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [info, setInfo] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        setError('');
        setInfo('');
        if (!user.trim() || !password) {
            setError('Escribe tu usuario y tu contraseña.');
            return;
        }
        setBusy(true);
        const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(user), password });
        setBusy(false);
        if (error)
            setError(errorMessage(error));
    }
    async function forgot() {
        setError('');
        setInfo('');
        const v = user.trim();
        if (!v.includes('@')) {
            setError('Para recuperar la contraseña escribe tu correo en el campo de usuario. Si no tienes correo registrado, pídele al administrador que te asigne una nueva contraseña.');
            return;
        }
        setBusy(true);
        const redirectTo = window.location.origin + window.location.pathname;
        const { error } = await supabase.auth.resetPasswordForEmail(v.toLowerCase(), { redirectTo });
        setBusy(false);
        if (error)
            setError(errorMessage(error));
        else
            setInfo('Si el correo está registrado, te llegará un enlace para crear una nueva contraseña.');
    }
    return (_jsx("div", { className: "flex min-h-screen items-center justify-center p-4", children: _jsxs("div", { className: "w-full max-w-sm", children: [_jsxs("div", { className: "mb-6", children: [_jsx(FullLogo, { width: 200 }), _jsx("p", { className: "mt-2 text-center text-xs tracking-[0.3em] text-muted uppercase", children: "Salud y Vida" })] }), _jsxs("form", { onSubmit: submit, className: "space-y-4 rounded-2xl border border-line bg-card p-6", noValidate: true, children: [_jsx("h1", { className: "font-display text-2xl font-bold tracking-wide text-silver uppercase", children: "Iniciar sesi\u00F3n" }), _jsx(Field, { label: "Usuario", children: _jsx(Input, { value: user, onChange: (e) => setUser(e.target.value), autoComplete: "username", autoCapitalize: "none", autoCorrect: "off", spellCheck: false, placeholder: "tu usuario o correo", autoFocus: true }) }), _jsx(Field, { label: "Contrase\u00F1a", children: _jsx(PasswordInput, { value: password, onChange: (e) => setPassword(e.target.value), autoComplete: "current-password" }) }), error && _jsx(Alert, { children: error }), info && _jsx(Alert, { kind: "success", children: info }), _jsx(Button, { type: "submit", loading: busy, className: "w-full", children: "Entrar" }), _jsx("button", { type: "button", onClick: forgot, className: "w-full text-center text-xs text-muted hover:text-silver", children: "\u00BFOlvidaste tu contrase\u00F1a?" })] })] }) }));
}
