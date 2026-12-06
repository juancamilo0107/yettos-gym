import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { Alert, Button, Card, Field, Input, PageHeader, Spinner } from '../components/ui';
import { errorMessage, supabase } from '../lib/supabase';
import { formatDate, formatMoney } from '../lib/format';
import { useToday } from '../lib/today';
import { downloadWorkbook } from '../lib/excel';
import { EXPENSE_CATEGORIES } from '../lib/months';
export default function ReportsPage() {
    const today = useToday();
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [data, setData] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        if (today && !from) {
            setFrom(today.slice(0, 8) + '01');
            setTo(today);
        }
    }, [today, from]);
    async function load() {
        setError('');
        setBusy(true);
        const { data, error } = await supabase.rpc('report_data', { p_start: from, p_end: to });
        setBusy(false);
        if (error)
            return setError(errorMessage(error));
        setData(data);
    }
    async function exportExcel() {
        if (!data)
            return;
        setBusy(true);
        try {
            const a = data.accounting;
            await downloadWorkbook(`yettos-gym_${from}_a_${to}.xlsx`, [
                {
                    name: 'Contabilidad',
                    money: ['valor'],
                    rows: [
                        { concepto: 'Ingresos (cobros recibidos)', valor: a.income },
                        { concepto: 'Costo de los productos vendidos', valor: a.cogs },
                        { concepto: 'Gastos', valor: a.expenses },
                        { concepto: 'Utilidad neta', valor: a.net },
                        ...a.income_by_method.map((m) => ({ concepto: `Ingresos · ${m.name}`, valor: m.total })),
                        ...a.expenses_by_category.map((c) => ({ concepto: `Gastos · ${EXPENSE_CATEGORIES[c.category] ?? c.category}`, valor: c.total })),
                    ],
                },
                { name: 'Socios', rows: data.members },
                { name: 'Cobros', rows: data.sales, money: ['subtotal', 'descuento', 'total', 'pagado', 'saldo'] },
                { name: 'Pagos', rows: data.payments, money: ['valor'] },
                { name: 'Caja', rows: data.cash, money: ['base', 'efectivo', 'digital', 'entradas', 'salidas', 'esperado', 'contado', 'diferencia'], datetime: ['apertura', 'cierre'] },
                { name: 'Inventario', rows: data.inventory, money: ['costo_unitario'], datetime: ['fecha'] },
                { name: 'Stock actual', rows: data.stock, money: ['precio_compra', 'precio_venta', 'valor_inventario'] },
                { name: 'Horas entrenadores', rows: data.shifts, money: ['tarifa', 'valor'], datetime: ['entrada', 'salida'] },
                { name: 'Asistencia', rows: data.attendance, datetime: ['hora'] },
                { name: 'Gastos', rows: data.expenses.map((e) => ({ ...e, categoria: EXPENSE_CATEGORIES[String(e.categoria)] ?? e.categoria })), money: ['valor'] },
            ]);
        }
        catch (e) {
            setError(errorMessage(e));
        }
        setBusy(false);
    }
    if (!today || !from)
        return _jsx(Spinner, {});
    const counts = data ? [
        ['Socios (todos)', data.members.length],
        ['Cobros', data.sales.length],
        ['Pagos', data.payments.length],
        ['Turnos de caja', data.cash.length],
        ['Movimientos de inventario', data.inventory.length],
        ['Turnos de entrenadores', data.shifts.length],
        ['Asistencias', data.attendance.length],
        ['Gastos', data.expenses.length],
    ] : [];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Reportes", subtitle: "Socios, cobros, caja, inventario, horas de entrenadores, asistencia y contabilidad, en un solo Excel." }), _jsxs(Card, { children: [_jsxs("div", { className: "flex flex-wrap items-end gap-3", children: [_jsx("div", { className: "w-44", children: _jsx(Field, { label: "Desde", children: _jsx(Input, { type: "date", value: from, max: to, onChange: (e) => { setFrom(e.target.value); setData(null); } }) }) }), _jsx("div", { className: "w-44", children: _jsx(Field, { label: "Hasta", children: _jsx(Input, { type: "date", value: to, min: from, max: today, onChange: (e) => { setTo(e.target.value); setData(null); } }) }) }), _jsx(Button, { variant: "secondary", loading: busy && !data, onClick: load, children: "Ver resumen" }), _jsx(Button, { loading: busy && !!data, disabled: !data, onClick: exportExcel, children: "Descargar Excel" })] }), error && _jsx("div", { className: "mt-4", children: _jsx(Alert, { children: error }) }), data && (_jsxs("div", { className: "mt-5 grid gap-5 md:grid-cols-2", children: [_jsxs("dl", { className: "space-y-2 text-sm", children: [_jsxs("div", { className: "mb-2 text-xs tracking-wide text-muted uppercase", children: ["Del ", formatDate(from), " al ", formatDate(to)] }), _jsx(Row, { label: "Ingresos", value: formatMoney(data.accounting.income), tone: "text-income" }), _jsx(Row, { label: "Costo de productos vendidos", value: formatMoney(data.accounting.cogs) }), _jsx(Row, { label: "Gastos", value: formatMoney(data.accounting.expenses), tone: "text-danger" }), _jsx("div", { className: "border-t border-line pt-2", children: _jsx(Row, { label: "Utilidad neta", value: formatMoney(data.accounting.net), tone: Number(data.accounting.net) >= 0 ? 'text-income font-semibold' : 'text-danger font-semibold' }) })] }), _jsxs("dl", { className: "space-y-2 text-sm", children: [_jsx("div", { className: "mb-2 text-xs tracking-wide text-muted uppercase", children: "Hojas del Excel" }), counts.map(([l, n]) => _jsx(Row, { label: l, value: String(n) }, l))] })] }))] })] }));
}
function Row({ label, value, tone = 'text-silver' }) {
    return (_jsxs("div", { className: "flex items-center justify-between gap-3", children: [_jsx("dt", { className: "text-muted", children: label }), _jsx("dd", { className: tone, children: value })] }));
}
