import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { callAdminUsers, errorMessage, supabase } from '../lib/supabase';
import { ROLE_LABEL } from '../lib/types';
function canManage(caller, target) {
    if (target === 'owner')
        return false;
    if (target === 'admin')
        return caller === 'owner';
    return caller === 'owner' || caller === 'admin';
}
function assignableRoles(caller) {
    return caller === 'owner' ? ['admin', 'reception', 'trainer'] : ['reception', 'trainer'];
}
export default function UsersPage() {
    const { profile } = useAuth();
    const [users, setUsers] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [dialog, setDialog] = useState(null);
    const load = useCallback(async () => {
        const { data, error } = await supabase.from('profiles').select('*').order('active', { ascending: false }).order('full_name');
        if (error)
            setError(errorMessage(error));
        else
            setUsers(data);
    }, []);
    useEffect(() => {
        load();
    }, [load]);
    if (!profile)
        return null;
    const me = profile.role;
    function done(msg) {
        setDialog(null);
        setNotice(msg);
        load();
    }
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Usuarios", subtitle: "Cada persona entra con su propio usuario. Los usuarios no se borran: se desactivan.", actions: _jsxs(Button, { onClick: () => { setNotice(''); setDialog({ kind: 'create' }); }, children: [_jsx(Icon, { name: "plus", className: "h-4 w-4" }), " Nuevo usuario"] }) }), _jsxs("div", { className: "space-y-4", children: [error && _jsx(Alert, { children: error }), notice && _jsx(Alert, { kind: "success", children: notice }), _jsx(Card, { children: !users ? (_jsx(Spinner, {})) : (_jsx("div", { className: "-mx-4 overflow-x-auto sm:-mx-5", children: _jsxs("table", { className: "w-full min-w-[640px] text-sm", children: [_jsx("thead", { children: _jsxs("tr", { className: "border-b border-line text-left text-xs tracking-wider text-muted uppercase", children: [_jsx("th", { className: "px-4 py-2 font-medium sm:px-5", children: "Nombre" }), _jsx("th", { className: "px-2 py-2 font-medium", children: "Usuario" }), _jsx("th", { className: "px-2 py-2 font-medium", children: "Rol" }), _jsx("th", { className: "px-2 py-2 font-medium", children: "Estado" }), _jsx("th", { className: "px-4 py-2 sm:px-5" })] }) }), _jsx("tbody", { children: users.map((u) => {
                                            const manageable = canManage(me, u.role);
                                            return (_jsxs("tr", { className: `border-b border-line/60 last:border-0 ${u.active ? '' : 'opacity-50'}`, children: [_jsxs("td", { className: "px-4 py-3 text-silver sm:px-5", children: [u.full_name, u.id === profile.id && _jsx("span", { className: "text-muted", children: " (t\u00FA)" })] }), _jsx("td", { className: "px-2 py-3 text-muted", children: u.username }), _jsx("td", { className: "px-2 py-3", children: _jsx(Badge, { tone: u.role === 'owner' ? 'accent' : 'neutral', children: ROLE_LABEL[u.role] }) }), _jsxs("td", { className: "px-2 py-3", children: [u.active ? _jsx(Badge, { tone: "income", children: "Activo" }) : _jsx(Badge, { tone: "danger", children: "Inactivo" }), u.active && u.must_change_password && _jsx("span", { className: "ml-2 text-xs text-muted", children: "Debe cambiar contrase\u00F1a" })] }), _jsx("td", { className: "px-4 py-3 sm:px-5", children: manageable && (_jsxs("div", { className: "flex justify-end gap-1", children: [_jsx(Button, { variant: "ghost", className: "px-2", title: "Editar", "aria-label": "Editar", onClick: () => setDialog({ kind: 'edit', user: u }), children: _jsx(Icon, { name: "edit", className: "h-4 w-4" }) }), _jsx(Button, { variant: "ghost", className: "px-2", title: "Cambiar contrase\u00F1a", "aria-label": "Cambiar contrase\u00F1a", onClick: () => setDialog({ kind: 'password', user: u }), children: _jsx(Icon, { name: "key", className: "h-4 w-4" }) }), _jsx(Button, { variant: "ghost", className: "px-2", title: u.active ? 'Desactivar' : 'Activar', "aria-label": u.active ? 'Desactivar' : 'Activar', onClick: () => setDialog({ kind: 'toggle', user: u }), children: _jsx(Icon, { name: "power", className: "h-4 w-4" }) })] })) })] }, u.id));
                                        }) })] }) })) })] }), dialog?.kind === 'create' && _jsx(CreateDialog, { roles: assignableRoles(me), onClose: () => setDialog(null), onDone: done }), dialog?.kind === 'edit' && _jsx(EditDialog, { user: dialog.user, roles: assignableRoles(me), onClose: () => setDialog(null), onDone: done }), dialog?.kind === 'password' && _jsx(PasswordDialog, { user: dialog.user, onClose: () => setDialog(null), onDone: done }), dialog?.kind === 'toggle' && _jsx(ToggleDialog, { user: dialog.user, onClose: () => setDialog(null), onDone: done })] }));
}
function CreateDialog({ roles, onClose, onDone }) {
    const [fullName, setFullName] = useState('');
    const [username, setUsername] = useState('');
    const [role, setRole] = useState(roles.includes('reception') ? 'reception' : roles[0]);
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        setError('');
        const u = username.trim().toLowerCase();
        if (fullName.trim().length < 2)
            return setError('Escribe el nombre completo.');
        if (!/^[a-z0-9._-]{3,30}$/.test(u))
            return setError('El usuario debe tener de 3 a 30 caracteres: letras minúsculas, números, punto o guion, sin espacios ni tildes.');
        if (password.length < 8)
            return setError('La contraseña temporal debe tener al menos 8 caracteres.');
        setBusy(true);
        try {
            await callAdminUsers({ action: 'create', full_name: fullName, username: u, role, password });
            onDone(`Usuario "${u}" creado. Entrega la contraseña temporal; se le pedirá cambiarla al entrar.`);
        }
        catch (err) {
            setError(errorMessage(err));
            setBusy(false);
        }
    }
    return (_jsx(Modal, { title: "Nuevo usuario", onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx(Field, { label: "Nombre completo", children: _jsx(Input, { value: fullName, onChange: (e) => setFullName(e.target.value), autoFocus: true }) }), _jsx(Field, { label: "Usuario", hint: "Con este nombre inicia sesi\u00F3n. Ej.: maria.r", children: _jsx(Input, { value: username, onChange: (e) => setUsername(e.target.value.toLowerCase()), autoCapitalize: "none", autoCorrect: "off", spellCheck: false }) }), _jsx(Field, { label: "Rol", children: _jsx(Select, { value: role, onChange: (e) => setRole(e.target.value), children: roles.map((r) => _jsx("option", { value: r, children: ROLE_LABEL[r] }, r)) }) }), _jsx(Field, { label: "Contrase\u00F1a temporal", hint: "M\u00EDnimo 8 caracteres. Se pedir\u00E1 cambiarla en el primer ingreso.", children: _jsx(Input, { type: "text", value: password, onChange: (e) => setPassword(e.target.value), autoComplete: "off" }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: "Crear usuario" })] })] }) }));
}
function EditDialog({ user, roles, onClose, onDone }) {
    const [fullName, setFullName] = useState(user.full_name);
    const [role, setRole] = useState(user.role);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        setError('');
        if (fullName.trim().length < 2)
            return setError('Escribe el nombre completo.');
        setBusy(true);
        try {
            const body = { action: 'update', user_id: user.id, full_name: fullName };
            if (role !== user.role)
                body.role = role;
            await callAdminUsers(body);
            onDone('Cambios guardados.');
        }
        catch (err) {
            setError(errorMessage(err));
            setBusy(false);
        }
    }
    return (_jsx(Modal, { title: "Editar usuario", onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsx(Field, { label: "Nombre completo", children: _jsx(Input, { value: fullName, onChange: (e) => setFullName(e.target.value) }) }), _jsx(Field, { label: "Usuario", hint: "El nombre de usuario no se puede cambiar.", children: _jsx(Input, { value: user.username, disabled: true }) }), _jsx(Field, { label: "Rol", children: _jsx(Select, { value: role, onChange: (e) => setRole(e.target.value), children: roles.map((r) => _jsx("option", { value: r, children: ROLE_LABEL[r] }, r)) }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: "Guardar" })] })] }) }));
}
function PasswordDialog({ user, onClose, onDone }) {
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit(e) {
        e.preventDefault();
        setError('');
        if (password.length < 8)
            return setError('La contraseña debe tener al menos 8 caracteres.');
        setBusy(true);
        try {
            await callAdminUsers({ action: 'set_password', user_id: user.id, password });
            onDone(`Contraseña de "${user.username}" cambiada. Se le pedirá cambiarla al entrar.`);
        }
        catch (err) {
            setError(errorMessage(err));
            setBusy(false);
        }
    }
    return (_jsx(Modal, { title: "Cambiar contrase\u00F1a", onClose: onClose, children: _jsxs("form", { onSubmit: submit, className: "space-y-4", noValidate: true, children: [_jsxs("p", { className: "text-sm text-muted", children: ["Nueva contrase\u00F1a temporal para ", _jsx("span", { className: "text-silver", children: user.full_name }), "."] }), _jsx(Field, { label: "Contrase\u00F1a temporal", hint: "M\u00EDnimo 8 caracteres.", children: _jsx(Input, { type: "text", value: password, onChange: (e) => setPassword(e.target.value), autoComplete: "off", autoFocus: true }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { type: "submit", loading: busy, children: "Cambiar" })] })] }) }));
}
function ToggleDialog({ user, onClose, onDone }) {
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const activate = !user.active;
    async function confirm() {
        setError('');
        setBusy(true);
        try {
            await callAdminUsers({ action: 'update', user_id: user.id, active: activate });
            onDone(activate ? `"${user.username}" está activo de nuevo.` : `"${user.username}" fue desactivado y ya no puede entrar.`);
        }
        catch (err) {
            setError(errorMessage(err));
            setBusy(false);
        }
    }
    return (_jsx(Modal, { title: activate ? 'Activar usuario' : 'Desactivar usuario', onClose: onClose, children: _jsxs("div", { className: "space-y-4", children: [_jsx("p", { className: "text-sm text-muted", children: activate
                        ? _jsxs(_Fragment, { children: ["\u00BFActivar a ", _jsx("span", { className: "text-silver", children: user.full_name }), "? Podr\u00E1 volver a entrar con su contrase\u00F1a."] })
                        : _jsxs(_Fragment, { children: ["\u00BFDesactivar a ", _jsx("span", { className: "text-silver", children: user.full_name }), "? No podr\u00E1 entrar al sistema. Su historial se conserva."] }) }), error && _jsx(Alert, { children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { variant: "secondary", onClick: onClose, children: "Cancelar" }), _jsx(Button, { variant: activate ? 'primary' : 'danger', loading: busy, onClick: confirm, children: activate ? 'Activar' : 'Desactivar' })] })] }) }));
}
