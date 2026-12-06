export const ROLE_LABEL = {
    owner: 'Dueño',
    admin: 'Administrador',
    reception: 'Recepción',
    trainer: 'Entrenador',
};
export const DOC_TYPES = [
    { value: 'CC', label: 'Cédula de ciudadanía' },
    { value: 'TI', label: 'Tarjeta de identidad' },
    { value: 'RC', label: 'Registro civil' },
    { value: 'CE', label: 'Cédula de extranjería' },
    { value: 'PA', label: 'Pasaporte' },
    { value: 'PPT', label: 'Permiso por protección temporal' },
];
export const FIELD_TYPE_LABEL = {
    text: 'Texto',
    number: 'Número',
    date: 'Fecha',
    boolean: 'Sí / No',
};
/** Descuento de una promoción sobre un plan (igual que lo calcula el servidor). */
export function promoDiscount(p, planId, price, qty) {
    if (!p || (p.plan_id && p.plan_id !== planId))
        return 0;
    const line = price * qty;
    const v = Number(p.value);
    const d = p.kind === 'percent' ? Math.round((line * v) / 100) : p.kind === 'plan_price' ? Math.max(line - v * qty, 0) : v;
    return Math.min(d, line);
}
