import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Alert, Button, Spinner } from '../components/ui';
import { Icon } from '../components/Icon';
import { FullLogo } from '../components/Logo';
import { errorMessage, supabase } from '../lib/supabase';
import { docText, formatDate, formatDateTime, formatMoney, joinParts } from '../lib/format';
export default function ReceiptPage() {
    const { id } = useParams();
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => {
        ;
        (async () => {
            const { data: sale, error } = await supabase.from('sale_overview').select('*').eq('id', id).maybeSingle();
            if (error)
                return setError(errorMessage(error));
            if (!sale)
                return setError('No se encontró el comprobante.');
            const s = sale;
            const [it, pay, ms, mem, gym, seller] = await Promise.all([
                supabase.from('sale_items').select('*').eq('sale_id', s.id),
                supabase.from('payments').select('*').eq('sale_id', s.id).eq('status', 'active').order('paid_at'),
                supabase.from('memberships').select('*').eq('sale_id', s.id).order('start_date'),
                s.member_id ? supabase.from('members').select('*').eq('id', s.member_id).single() : Promise.resolve({ data: null }),
                supabase.from('gym_settings').select('*').eq('id', 1).single(),
                supabase.from('profiles').select('full_name').eq('id', s.sold_by).single(),
            ]);
            setData({
                sale: s,
                items: it.data ?? [],
                payments: pay.data ?? [],
                memberships: ms.data ?? [],
                member: mem.data ?? null,
                gym: gym.data,
                seller: seller.data?.full_name ?? '—',
            });
        })();
    }, [id]);
    if (error)
        return _jsx(Alert, { children: error });
    if (!data)
        return _jsx(Spinner, {});
    const { sale, items, payments, memberships, member, gym, seller } = data;
    const voided = sale.status === 'voided';
    const active = memberships.filter((m) => m.status === 'active' && !m.is_day_pass);
    const period = active.length ? `${formatDate(active[0].start_date)} al ${formatDate(active[active.length - 1].due_date)}` : null;
    const nextPay = active.length ? active[active.length - 1].due_date : null;
    const manualDiscount = Number(sale.discount) - Number(sale.promotion_discount ?? 0);
    const text = [
        `*${gym.name}* · ${gym.slogan}`,
        `Comprobante interno #${sale.receipt_no} (no es factura)`,
        `Fecha: ${formatDateTime(sale.created_at)}`,
        member ? `Socio: ${joinParts([`${member.first_names} ${member.last_names}`.trim(), docText(member)])}` : '',
        '',
        ...items.map((i) => `${i.description}${i.quantity > 1 ? ` × ${i.quantity}` : ''}: ${formatMoney(i.line_total)}`),
        Number(sale.promotion_discount) > 0 ? `Promoción ${sale.promotion_name}: -${formatMoney(sale.promotion_discount)}` : '',
        manualDiscount > 0 ? `Descuento: -${formatMoney(manualDiscount)}` : '',
        `Total: ${formatMoney(sale.total)}`,
        ...payments.map((p) => `Pago ${formatDate(p.paid_date)} (${p.method_name}): ${formatMoney(p.amount)}`),
        `Saldo pendiente: ${formatMoney(sale.balance)}`,
        period ? `Periodo: ${period}` : '',
        nextPay ? `Próximo pago: ${formatDate(nextPay)}` : '',
        `Atendió: ${seller}`,
        voided ? `ANULADO: ${sale.void_reason}` : '',
    ].filter((l, i, arr) => l !== '' || (i > 0 && arr[i - 1] !== '')).join('\n');
    const waLink = member?.phone ? `https://wa.me/57${member.phone}?text=${encodeURIComponent(text)}` : null;
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "no-print mb-4 flex flex-wrap items-center justify-between gap-3", children: [member ? (_jsxs(Link, { to: `/socios/${member.id}`, className: "inline-flex items-center gap-1 text-sm text-muted hover:text-silver", children: [_jsx(Icon, { name: "back", className: "h-4 w-4" }), " Volver a la ficha"] })) : (_jsxs(Link, { to: "/vender", className: "inline-flex items-center gap-1 text-sm text-muted hover:text-silver", children: [_jsx(Icon, { name: "back", className: "h-4 w-4" }), " Nueva venta"] })), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { variant: "secondary", onClick: () => window.print(), children: "Imprimir" }), waLink && _jsx("a", { href: waLink, target: "_blank", rel: "noreferrer", children: _jsx(Button, { variant: "whatsapp", children: "Enviar por WhatsApp" }) })] })] }), _jsxs("article", { className: "mx-auto max-w-md rounded-xl border border-line bg-card p-6 text-sm print:max-w-none print:border-0 print:bg-white print:p-0 print:text-black", children: [_jsxs("header", { className: "text-center", children: [_jsx("div", { className: "print:hidden", children: _jsx(FullLogo, { width: 120 }) }), _jsx("div", { className: "mt-2 font-display text-2xl font-bold tracking-wide uppercase", children: gym.name }), _jsx("div", { className: "text-xs tracking-widest text-muted uppercase print:text-black", children: gym.slogan }), _jsxs("div", { className: "mt-2 text-xs text-muted print:text-black", children: [gym.address, gym.city ? `, ${gym.city}` : ''] }), _jsxs("div", { className: "text-xs text-muted print:text-black", children: ["Tel. y WhatsApp ", gym.phone] })] }), _jsx("div", { className: "my-4 border-t border-dashed border-line print:border-black" }), _jsxs("div", { className: "flex justify-between", children: [_jsxs("span", { className: "font-semibold", children: ["Comprobante interno #", sale.receipt_no] }), _jsx("span", { className: "text-muted print:text-black", children: formatDateTime(sale.created_at) })] }), _jsx("p", { className: "text-xs text-muted print:text-black", children: "No es factura electr\u00F3nica." }), voided && _jsxs("p", { className: "mt-2 font-semibold text-danger", children: ["ANULADO: ", sale.void_reason] }), member && (_jsxs("div", { className: "mt-3", children: [_jsxs("div", { className: "text-silver print:text-black", children: [member.first_names, " ", member.last_names] }), _jsx("div", { className: "text-xs text-muted print:text-black", children: joinParts([docText(member), member.phone]) })] })), _jsx("div", { className: "my-4 border-t border-dashed border-line print:border-black" }), _jsx("table", { className: "w-full", children: _jsxs("tbody", { children: [items.map((i) => (_jsxs("tr", { children: [_jsxs("td", { className: "py-1 pr-2", children: [i.description, i.quantity > 1 && ` × ${i.quantity}`] }), _jsx("td", { className: "py-1 text-right whitespace-nowrap", children: formatMoney(i.line_total) })] }, i.id))), Number(sale.promotion_discount) > 0 && (_jsxs("tr", { children: [_jsxs("td", { className: "py-1 text-muted print:text-black", children: ["Promoci\u00F3n ", sale.promotion_name] }), _jsxs("td", { className: "py-1 text-right", children: ["-", formatMoney(sale.promotion_discount)] })] })), manualDiscount > 0 && (_jsxs("tr", { children: [_jsx("td", { className: "py-1 text-muted print:text-black", children: "Descuento" }), _jsxs("td", { className: "py-1 text-right", children: ["-", formatMoney(manualDiscount)] })] })), _jsxs("tr", { className: "border-t border-line print:border-black", children: [_jsx("td", { className: "pt-2 font-semibold", children: "Total" }), _jsx("td", { className: "pt-2 text-right font-display text-xl font-bold", children: formatMoney(sale.total) })] }), payments.map((p) => (_jsxs("tr", { children: [_jsxs("td", { className: "py-1 text-muted print:text-black", children: ["Pago ", formatDate(p.paid_date), " \u00B7 ", p.method_name] }), _jsx("td", { className: "py-1 text-right text-income print:text-black", children: formatMoney(p.amount) })] }, p.id))), _jsxs("tr", { children: [_jsx("td", { className: "pt-1 font-semibold", children: "Saldo pendiente" }), _jsx("td", { className: `pt-1 text-right font-semibold ${Number(sale.balance) > 0 ? 'text-danger' : ''} print:text-black`, children: formatMoney(sale.balance) })] })] }) }), (period || memberships.some((m) => m.is_day_pass)) && (_jsxs(_Fragment, { children: [_jsx("div", { className: "my-4 border-t border-dashed border-line print:border-black" }), period && _jsxs("p", { children: ["Periodo: ", period] }), nextPay && _jsxs("p", { className: "font-semibold", children: ["Pr\u00F3ximo pago: ", formatDate(nextPay)] }), memberships.some((m) => m.is_day_pass) && _jsxs("p", { children: ["Rutina del d\u00EDa: ", formatDate(memberships.find((m) => m.is_day_pass).start_date)] })] })), _jsx("div", { className: "my-4 border-t border-dashed border-line print:border-black" }), _jsxs("p", { className: "text-xs text-muted print:text-black", children: ["Atendi\u00F3: ", seller] })] })] }));
}
