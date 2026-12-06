import { useEffect, useState } from 'react'
import { Alert, Button, Card, Field, Input, PageHeader, Spinner } from '../components/ui'
import { errorMessage, supabase } from '../lib/supabase'
import { formatDate, formatMoney } from '../lib/format'
import { useToday } from '../lib/today'
import { downloadWorkbook } from '../lib/excel'
import { EXPENSE_CATEGORIES } from '../lib/months'

interface ReportData {
  accounting: { income: number; cogs: number; expenses: number; net: number; income_by_method: { name: string; total: number }[]; expenses_by_category: { category: string; total: number }[] }
  members: Record<string, unknown>[]
  sales: Record<string, unknown>[]
  payments: Record<string, unknown>[]
  cash: Record<string, unknown>[]
  inventory: Record<string, unknown>[]
  stock: Record<string, unknown>[]
  shifts: Record<string, unknown>[]
  attendance: Record<string, unknown>[]
  expenses: Record<string, unknown>[]
}

export default function ReportsPage() {
  const today = useToday()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [data, setData] = useState<ReportData | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (today && !from) {
      setFrom(today.slice(0, 8) + '01')
      setTo(today)
    }
  }, [today, from])

  async function load() {
    setError('')
    setBusy(true)
    const { data, error } = await supabase.rpc('report_data', { p_start: from, p_end: to })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    setData(data as ReportData)
  }

  async function exportExcel() {
    if (!data) return
    setBusy(true)
    try {
      const a = data.accounting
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
        { name: 'Usuarios', rows: data.members },
        { name: 'Cobros', rows: data.sales, money: ['subtotal', 'descuento', 'total', 'pagado', 'saldo'] },
        { name: 'Pagos', rows: data.payments, money: ['valor'] },
        { name: 'Caja', rows: data.cash, money: ['base', 'efectivo', 'digital', 'entradas', 'salidas', 'esperado', 'contado', 'diferencia'], datetime: ['apertura', 'cierre'] },
        { name: 'Inventario', rows: data.inventory, money: ['costo_unitario'], datetime: ['fecha'] },
        { name: 'Stock actual', rows: data.stock, money: ['precio_compra', 'precio_venta', 'valor_inventario'] },
        { name: 'Horas entrenadores', rows: data.shifts, money: ['tarifa', 'valor'], datetime: ['entrada', 'salida'] },
        { name: 'Asistencia', rows: data.attendance, datetime: ['hora'] },
        { name: 'Gastos', rows: data.expenses.map((e) => ({ ...e, categoria: EXPENSE_CATEGORIES[String(e.categoria)] ?? e.categoria })), money: ['valor'] },
      ])
    } catch (e) {
      setError(errorMessage(e))
    }
    setBusy(false)
  }

  if (!today || !from) return <Spinner />

  const counts: [string, number][] = data ? [
    ['Usuarios (todos)', data.members.length],
    ['Cobros', data.sales.length],
    ['Pagos', data.payments.length],
    ['Turnos de caja', data.cash.length],
    ['Movimientos de inventario', data.inventory.length],
    ['Turnos de entrenadores', data.shifts.length],
    ['Asistencias', data.attendance.length],
    ['Gastos', data.expenses.length],
  ] : []

  return (
    <>
      <PageHeader title="Reportes" subtitle="Usuarios, cobros, caja, inventario, horas de entrenadores, asistencia y contabilidad, en un solo Excel." />
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44"><Field label="Desde"><Input type="date" value={from} max={to} onChange={(e) => { setFrom(e.target.value); setData(null) }} /></Field></div>
          <div className="w-44"><Field label="Hasta"><Input type="date" value={to} min={from} max={today} onChange={(e) => { setTo(e.target.value); setData(null) }} /></Field></div>
          <Button variant="secondary" loading={busy && !data} onClick={load}>Ver resumen</Button>
          <Button loading={busy && !!data} disabled={!data} onClick={exportExcel}>Descargar Excel</Button>
        </div>
        {error && <div className="mt-4"><Alert>{error}</Alert></div>}
        {data && (
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <dl className="space-y-2 text-sm">
              <div className="mb-2 text-xs tracking-wide text-muted uppercase">Del {formatDate(from)} al {formatDate(to)}</div>
              <Row label="Ingresos" value={formatMoney(data.accounting.income)} tone="text-income" />
              <Row label="Costo de productos vendidos" value={formatMoney(data.accounting.cogs)} />
              <Row label="Gastos" value={formatMoney(data.accounting.expenses)} tone="text-danger" />
              <div className="border-t border-line pt-2"><Row label="Utilidad neta" value={formatMoney(data.accounting.net)} tone={Number(data.accounting.net) >= 0 ? 'text-income font-semibold' : 'text-danger font-semibold'} /></div>
            </dl>
            <dl className="space-y-2 text-sm">
              <div className="mb-2 text-xs tracking-wide text-muted uppercase">Hojas del Excel</div>
              {counts.map(([l, n]) => <Row key={l} label={l} value={String(n)} />)}
            </dl>
          </div>
        )}
      </Card>
    </>
  )
}

function Row({ label, value, tone = 'text-silver' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className={tone}>{value}</dd>
    </div>
  )
}
