import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useAuth } from '../auth/AuthProvider';
import { Button } from '../components/ui';
export default function InactivePage() {
    const { signOut } = useAuth();
    return (_jsxs("div", { className: "flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center", children: [_jsx("p", { className: "text-silver", children: "Tu usuario est\u00E1 desactivado. Habla con el administrador del gimnasio." }), _jsx(Button, { variant: "secondary", onClick: signOut, children: "Cerrar sesi\u00F3n" })] }));
}
