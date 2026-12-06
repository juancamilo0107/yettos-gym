import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { navFor } from '../nav';
import { ROLE_LABEL } from '../lib/types';
import { Brand } from './Logo';
import { Icon } from './Icon';
export function Layout() {
    const { profile, signOut } = useAuth();
    const [open, setOpen] = useState(false);
    const items = navFor(profile?.role);
    const nav = (_jsx("nav", { className: "flex flex-col gap-1", children: items.map((item) => (_jsxs(NavLink, { to: item.to, end: item.to === '/', onClick: () => setOpen(false), className: ({ isActive }) => `flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition ${isActive ? 'bg-accent/10 font-semibold text-accent' : 'text-muted hover:bg-card-2 hover:text-silver'}`, children: [_jsx(Icon, { name: item.icon }), item.label] }, item.to))) }));
    const userBox = profile && (_jsxs("div", { className: "border-t border-line pt-4", children: [_jsx("div", { className: "truncate text-sm font-medium text-silver", children: profile.full_name }), _jsx("div", { className: "text-xs text-muted", children: ROLE_LABEL[profile.role] }), _jsxs("button", { onClick: signOut, className: "mt-3 flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-sm text-muted hover:bg-card-2 hover:text-silver", children: [_jsx(Icon, { name: "logout", className: "h-4 w-4" }), " Cerrar sesi\u00F3n"] })] }));
    return (_jsxs("div", { className: "min-h-screen lg:flex", children: [_jsxs("aside", { className: "no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col justify-between border-r border-line bg-card p-4 lg:flex", children: [_jsxs("div", { children: [_jsx("div", { className: "mb-6 px-1", children: _jsx(Brand, {}) }), nav] }), userBox] }), _jsxs("header", { className: "no-print sticky top-0 z-40 flex items-center justify-between border-b border-line bg-card/95 px-4 py-3 backdrop-blur lg:hidden", children: [_jsx(Brand, { compact: true }), _jsx("button", { onClick: () => setOpen(true), className: "rounded-lg p-2 text-silver hover:bg-card-2", "aria-label": "Abrir men\u00FA", children: _jsx(Icon, { name: "menu", className: "h-6 w-6" }) })] }), open && (_jsx("div", { className: "no-print fixed inset-0 z-50 bg-black/60 lg:hidden", onClick: () => setOpen(false), children: _jsxs("div", { className: "flex h-full w-72 max-w-[85vw] flex-col justify-between border-r border-line bg-card p-4", onClick: (e) => e.stopPropagation(), children: [_jsxs("div", { children: [_jsxs("div", { className: "mb-6 flex items-center justify-between", children: [_jsx(Brand, { compact: true }), _jsx("button", { onClick: () => setOpen(false), className: "rounded-lg p-2 text-muted hover:bg-card-2", "aria-label": "Cerrar men\u00FA", children: _jsx(Icon, { name: "close" }) })] }), nav] }), userBox] }) })), _jsx("main", { className: "mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8", children: _jsx(Outlet, {}) })] }));
}
