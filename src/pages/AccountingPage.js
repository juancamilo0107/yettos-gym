import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { Alert, Card, Input, PageHeader, Spinner } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';
import { formatMoney } from '../lib/format';
import { useToday } from '../lib/today';
import { EXPENSE_CATEGORIES, monthLabel, monthRange } from '../lib/months';
const TYPE_LABEL = { plan: 'Membresías', product: 'Productos', service: 'Personalizados' };
export default function AccountingPage() {
    const today = useToday();
    const [ym, setYm] = useState('');
    const [sum, setSum] = useState(null);
    const [hist, setHist] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => { if (today && !ym)
        setYm(today.slice(0, 7)); }, [today, ym]);
    useEffect(() => {
        if (!ym)
            return;
        const [s, e] = monthRange(ym);
        setSum(null);
        supabase.rpc('accounting_summary', { p_start: s, p_end: e }).then(({ data, error }) => {
            if (error)
                setError(errorMessage(error));
            else
                setSum(data);
        });
    }, [ym]);
    useEffect(() => {
        supabase.rpc('monthly_history', { p_months: 12 }).then(({ data }) => setHist(data));
    }, []);
    if (!today || !ym)
        return _jsx(Spinner, {});
    if (error)
        return _jsx(Alert, { children: error });
    const maxIncome = Math.max(1, ...(hist?.months.map((m) => Number(m.income)) ?? [1]), Number(hist?.goals.monthly_income ?? 0));
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Contabilidad", subtitle: "Utilidad neta = ingresos \u2212 costo de los productos vendidos \u2212 gastos.", actions: _jsx(Input, { type: "month", value: ym, max: today.slice(0, 7), onChange: (e) => e.target.value && setYm(e.target.value), className: "w-44", "aria-label": "Mes" }) }), !sum ? _jsx(Spinner, {}) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-2 gap-3 lg:grid-cols-4", children: [_jsx(Stat, { label: `Ingresos de ${monthLabel(ym)}`, value: formatMoney(sum.income), tone: "text-income" }), _jsx(Stat, { label: "Costo de productos vendidos", value: formatMoney(sum.cogs) }), _jsx(Stat, { label: "Gastos", value: formatMoney(sum.expenses), tone: "text-danger" }), _jsx(Stat, { label: "Utilidad neta", value: formatMoney(sum.net), tone: Number(sum.net) >= 0 ? 'text-income' : 'text-danger' })] }), _jsxs("div", { className: "mt-5 grid gap-5 lg:grid-cols-3", children: [_jsx(Breakdown, { title: "Ingresos por m\u00E9todo", rows: sum.income_by_method.map((r) => [r.name, Number(r.total)]), color: "bg-income/70" }), _jsx(Breakdown, { title: "Ingresos por tipo", rows: sum.income_by_type.map((r) => [TYPE_LABEL[r.type] ?? r.type, Number(r.total)]), color: "bg-accent/70" }), _jsx(Breakdown, { title: "Gastos por categor\u00EDa", rows: sum.expenses_by_category.map((r) => [EXPENSE_CATEGORIES[r.category] ?? r.category, Number(r.total)]), color: "bg-danger/70" })] })] })), _jsxs(Card, { title: "Hist\u00F3rico por mes", className: "mt-5", children: [!hist ? _jsx(Spinner, {}) : (_jsx("div", { className: "-mx-1 overflow-x-auto", children: _jsxs("table", { className: "w-full min-w-[46rem] text-sm", children: [_jsx("thead", { children: _jsxs("tr", { className: "text-left text-xs tracking-wide text-muted uppercase", children: [_jsx("th", { className: "px-1 py-2 font-medium", children: "Mes" }), _jsxs("th", { className: "px-1 py-2 font-medium", children: ["Ingresos", hist.goals.monthly_income ? ` (meta ${formatMoney(hist.goals.monthly_income)})` : ''] }), _jsx("th", { className: "px-1 py-2 text-right font-medium", children: "Gastos + costo" }), _jsx("th", { className: "px-1 py-2 text-right font-medium", children: "Utilidad" }), _jsxs("th", { className: "px-1 py-2 text-right font-medium", children: ["Activos", hist.goals.active_members ? ` / ${hist.goals.active_members}` : ''] }), _jsx("th", { className: "px-1 py-2 text-right font-medium", children: "Nuevos" }), _jsx("th", { className: "px-1 py-2 text-right font-medium", children: "Asistencias" })] }) }), _jsx("tbody", { className: "divide-y divide-line/60", children: [...hist.months].reverse().map((m) => {
                                        const goal = Number(hist.goals.monthly_income ?? 0);
                                        const reached = goal > 0 && Number(m.income) >= goal;
                                        return (_jsxs("tr", { children: [_jsx("td", { className: "px-1 py-2 text-silver capitalize", children: monthLabel(m.month) }), _jsx("td", { className: "px-1 py-2", children: _jsxs("div", { className: "flex items-center gap-2", children: [_jsxs("div", { className: "relative h-2 w-28 overflow-hidden rounded-full bg-line", children: [_jsx("div", { className: `h-full rounded-full ${reached ? 'bg-income' : 'bg-accent'}`, style: { width: `${Math.round((Number(m.income) / maxIncome) * 100)}%` } }), goal > 0 && _jsx("div", { className: "absolute top-0 h-full w-0.5 bg-silver", style: { left: `${Math.min(100, (goal / maxIncome) * 100)}%` } })] }), _jsx("span", { className: "text-silver", children: formatMoney(m.income) })] }) }), _jsx("td", { className: "px-1 py-2 text-right text-muted", children: formatMoney(Number(m.expenses) + Number(m.cogs)) }), _jsx("td", { className: `px-1 py-2 text-right font-semibold ${Number(m.net) >= 0 ? 'text-income' : 'text-danger'}`, children: formatMoney(m.net) }), _jsx("td", { className: "px-1 py-2 text-right text-silver", children: m.active_members }), _jsx("td", { className: "px-1 py-2 text-right text-muted", children: m.new_members }), _jsx("td", { className: "px-1 py-2 text-right text-muted", children: m.attendance })] }, m.month));
                                    }) })] }) })), _jsx("p", { className: "mt-3 text-xs text-muted", children: "Activos: socios con membres\u00EDa vigente al cierre del mes (o hoy, en el mes actual). La l\u00EDnea blanca marca la meta de ingresos." })] })] }));
}
function Stat({ label, value, tone = 'text-silver' }) {
    return (_jsxs("div", { className: "rounded-xl border border-line bg-card p-4", children: [_jsx("div", { className: "text-xs tracking-wide text-muted uppercase", children: label }), _jsx("div", { className: `mt-1 font-display text-2xl font-bold sm:text-3xl ${tone}`, children: value })] }));
}
function Breakdown({ title, rows, color }) {
    const total = rows.reduce((s, [, v]) => s + v, 0);
    return (_jsx(Card, { title: title, children: rows.length === 0 ? _jsx("p", { className: "text-sm text-muted", children: "Sin movimientos." }) : (_jsx("ul", { className: "space-y-2 text-sm", children: rows.map(([name, v]) => (_jsxs("li", { children: [_jsxs("div", { className: "flex justify-between", children: [_jsx("span", { className: "text-muted", children: name }), _jsx("span", { className: "text-silver", children: formatMoney(v) })] }), _jsx("div", { className: "mt-1 h-1.5 overflow-hidden rounded-full bg-line", children: _jsx("div", { className: `h-full rounded-full ${color}`, style: { width: `${Math.round((v / total) * 100)}%` } }) })] }, name))) })) }));
}
