import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { Icon } from './Icon';
const VARIANTS = {
    primary: 'bg-accent text-[#1a1006] hover:bg-accent-hover font-semibold',
    secondary: 'border border-line bg-card-2 text-silver hover:border-muted',
    ghost: 'text-muted hover:text-silver hover:bg-card-2',
    danger: 'border border-danger/40 text-danger hover:bg-danger/10',
    whatsapp: 'bg-whatsapp text-[#04210f] hover:brightness-110 font-semibold',
};
export function Button({ variant = 'primary', loading = false, className = '', children, disabled, ...rest }) {
    return (_jsxs("button", { ...rest, disabled: disabled || loading, className: `inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`, children: [loading && _jsx("span", { className: "h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" }), children] }));
}
export function Card({ title, actions, children, className = '' }) {
    return (_jsxs("section", { className: `rounded-xl border border-line bg-card p-4 sm:p-5 ${className}`, children: [(title || actions) && (_jsxs("div", { className: "mb-4 flex flex-wrap items-center justify-between gap-3", children: [title && _jsx("h2", { className: "font-display text-lg font-semibold tracking-wide text-silver uppercase", children: title }), actions && _jsx("div", { className: "flex flex-wrap gap-2", children: actions })] })), children] }));
}
export function PageHeader({ title, subtitle, actions }) {
    return (_jsxs("div", { className: "mb-5 flex flex-wrap items-end justify-between gap-3", children: [_jsxs("div", { children: [_jsx("h1", { className: "font-display text-3xl font-bold tracking-wide text-silver uppercase", children: title }), subtitle && _jsx("p", { className: "mt-1 text-sm text-muted", children: subtitle })] }), actions && _jsx("div", { className: "flex flex-wrap gap-2", children: actions })] }));
}
export function Field({ label, hint, error, children }) {
    return (_jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1.5 block text-sm font-medium text-silver", children: label }), children, hint && !error && _jsx("span", { className: "mt-1 block text-xs text-muted", children: hint }), error && _jsx("span", { className: "mt-1 block text-xs text-danger", children: error })] }));
}
const inputCls = 'w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-[#e6e8ec] placeholder:text-muted/60 focus:border-accent focus:outline-none disabled:opacity-60';
export function Input(props) {
    return _jsx("input", { ...props, className: `${inputCls} min-h-10 ${props.className ?? ''}` });
}
/** Campo de contraseña con botón de ojo para mostrar u ocultar lo escrito. */
export function PasswordInput(props) {
    const [visible, setVisible] = useState(false);
    return (_jsxs("div", { className: "relative", children: [_jsx("input", { ...props, type: visible ? 'text' : 'password', className: `${inputCls} min-h-10 pr-11 ${props.className ?? ''}` }), _jsx("button", { type: "button", onClick: () => setVisible(!visible), className: "absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted hover:text-silver", "aria-label": visible ? 'Ocultar contraseña' : 'Mostrar contraseña', title: visible ? 'Ocultar contraseña' : 'Mostrar contraseña', children: _jsx(Icon, { name: visible ? 'eye-off' : 'eye', className: "h-5 w-5" }) })] }));
}
export function Select(props) {
    return _jsx("select", { ...props, className: `${inputCls} min-h-10 ${props.className ?? ''}` });
}
export function Textarea(props) {
    return _jsx("textarea", { ...props, className: `${inputCls} ${props.className ?? ''}` });
}
export function Alert({ kind = 'error', children }) {
    const cls = {
        error: 'border-danger/40 bg-danger/10 text-red-200',
        success: 'border-income/40 bg-income/10 text-emerald-200',
        info: 'border-accent/40 bg-accent/10 text-orange-100',
    }[kind];
    return (_jsxs("div", { role: kind === 'error' ? 'alert' : 'status', className: `flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${cls}`, children: [_jsx(Icon, { name: kind === 'success' ? 'check' : 'alert', className: "mt-0.5 h-4 w-4 shrink-0" }), _jsx("div", { children: children })] }));
}
export function Badge({ tone = 'neutral', children }) {
    const cls = {
        neutral: 'border-line text-muted',
        accent: 'border-accent/40 text-accent',
        danger: 'border-danger/40 text-danger',
        income: 'border-income/40 text-income',
    }[tone];
    return _jsx("span", { className: `inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${cls}`, children: children });
}
export function Modal({ title, onClose, children }) {
    return (_jsx("div", { className: "fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4", onMouseDown: (e) => e.target === e.currentTarget && onClose(), children: _jsxs("div", { role: "dialog", "aria-modal": "true", "aria-label": title, className: "max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-line bg-card p-5 sm:rounded-2xl", children: [_jsxs("div", { className: "mb-4 flex items-center justify-between", children: [_jsx("h2", { className: "font-display text-xl font-semibold tracking-wide text-silver uppercase", children: title }), _jsx("button", { onClick: onClose, className: "rounded-lg p-1.5 text-muted hover:bg-card-2 hover:text-silver", "aria-label": "Cerrar", children: _jsx(Icon, { name: "close" }) })] }), children] }) }));
}
export function Spinner({ label = 'Cargando…' }) {
    return (_jsxs("div", { className: "flex items-center justify-center gap-3 py-10 text-sm text-muted", children: [_jsx("span", { className: "h-5 w-5 animate-spin rounded-full border-2 border-accent border-t-transparent" }), label] }));
}
