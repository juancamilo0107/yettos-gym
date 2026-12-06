import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useAuth } from '../auth/AuthProvider';
import { FullLogo } from '../components/Logo';
import { PasswordForm } from '../components/PasswordForm';
export default function ChangePasswordPage({ forced = false }) {
    const { refreshProfile, clearRecovery, signOut, recovering } = useAuth();
    return (_jsx("div", { className: "flex min-h-screen items-center justify-center p-4", children: _jsxs("div", { className: "w-full max-w-sm", children: [_jsx("div", { className: "mb-6", children: _jsx(FullLogo, { width: 160 }) }), _jsxs("div", { className: "space-y-4 rounded-2xl border border-line bg-card p-6", children: [_jsx("h1", { className: "font-display text-2xl font-bold tracking-wide text-silver uppercase", children: "Crea tu contrase\u00F1a" }), _jsx("p", { className: "text-sm text-muted", children: recovering
                                ? 'Escribe tu nueva contraseña.'
                                : forced
                                    ? 'Por seguridad, cambia la contraseña temporal antes de continuar.'
                                    : 'Escribe tu nueva contraseña.' }), _jsx(PasswordForm, { onDone: async () => {
                                clearRecovery();
                                await refreshProfile();
                            } }), _jsx("button", { onClick: signOut, className: "w-full text-center text-xs text-muted hover:text-silver", children: "Cerrar sesi\u00F3n" })] })] }) }));
}
