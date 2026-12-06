import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
const base = import.meta.env.BASE_URL;
// Emblema (sin texto) para el menú. El fondo negro de la imagen se funde con el tema oscuro.
export function Logo({ size = 40 }) {
    return (_jsx("img", { src: `${base}logo.png`, alt: "Yettos Gym", width: size, height: size, className: "shrink-0 object-contain mix-blend-lighten", style: { width: size, height: size } }));
}
// Logo completo (emblema y nombre) para la pantalla de inicio de sesión.
export function FullLogo({ width = 220 }) {
    return _jsx("img", { src: `${base}logo-completo.png`, alt: "Yettos Gym", width: width, className: "mx-auto h-auto mix-blend-lighten", style: { width } });
}
export function Brand({ compact = false }) {
    return (_jsxs("div", { className: "flex items-center gap-3", children: [_jsx(Logo, { size: compact ? 36 : 44 }), _jsxs("div", { className: "leading-none", children: [_jsx("div", { className: "font-display text-xl font-bold tracking-wide text-silver uppercase", children: "Yettos Gym" }), !compact && _jsx("div", { className: "mt-1 text-xs tracking-wider text-muted uppercase", children: "Salud y Vida" })] })] }));
}
