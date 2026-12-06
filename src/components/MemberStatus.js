import { jsx as _jsx } from "react/jsx-runtime";
import { Badge } from './ui';
const LABEL = {
    active: 'Activo',
    expired: 'Vencido',
    day_pass: 'Rutina del día',
    none: 'Sin membresía',
};
const TONE = {
    active: 'income',
    expired: 'danger',
    day_pass: 'accent',
    none: 'neutral',
};
export function MemberStatusBadge({ status }) {
    return _jsx(Badge, { tone: TONE[status], children: LABEL[status] });
}
