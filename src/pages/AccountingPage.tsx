import { useEffect, useState, type ReactNode } from 'react'
import { Alert, Card, Input, PageHeader, Spinner } from '../components/ui'
import { errorMessage, supabase } from '../lib/supabase'
import { formatMoney } from '../lib/format'
import { useToday } from '../lib/today'
import { EXPENSE_CATEGORIES, monthLabel, monthRange } from '../lib/months'

interface Summary {
  income: number
  cogs: number
  expenses: number
  net: number
  income_by_method: { name: string; total: number }[]
  income_by_type: { type: string; total: number }[]
  expenses_by_category: { category: string; total: number }[]
}

interface MonthRow {
  month: string
  income: number
  cogs: number
  expenses: number
  net: number
  active_members: number
  new_members: number
  attendance: number
  sales: number
}

interface History {
  months: MonthRow[]
  goals: { active_members: number | null; monthly_income: number | null }
}

const TYPE_LABEL: Record<string, string> = { plan: 'Membresías', product: 'Productos', service: 'Personalizados' }

export default function AccountingPage() {
  const today = useToday()
  const [ym, setYm] = useState('')
  const [sum, setSum] = useState<Summary | null>(null)
  const [hist, setHist] = useState<History | null>(null)
  const [error, setError] = useState('')

  useEffect(() => { if (today && !ym) setYm(today.slice(0, 7)) }, [today, ym])

  useEffect(() => {
    if (!ym) return
    const [s, e] = monthRange(ym)
    setSum(null)
    supabase.rpc('accounting_summary', { p_start: s, p_end: e }).then(({ data, error }) => {
      if (error) setError(errorMessage(error))
      else setSum(data as Summary)
    })
  }, [ym])

  useEffect(() => {
    supabase.rpc('monthly_history', { p_months: 12 }).then(({ data }) => setHist(data as History))
  }, [])

  if (!today || !ym) return <Spinner />
  if (error) return <Alert>{error}</Alert>

  const maxIncome = Math.max(1, ...(hist?.months.map((m) => Number(m.income)) ?? [1]), Number(hist?.goals.monthly_income ?? 0))

  return (
    <>
      <PageHeader title="Contabilidad" subtitle="Utilidad neta = ingresos − costo de los productos vendidos − gastos."
        actions={<Input type="month" value={ym} max={today.slice(0, 7)} onChange={(e) => e.target.value && setYm(e.target.value)} className="w-44" aria-label="Mes" />} />

      {!sum ? <Spinner /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={`Ingresos de ${monthLabel(ym)}`} value={formatMoney(sum.income)} tone="text-income" />
            <Stat label="Costo de productos vendidos" value={formatMoney(sum.cogs)} />
            <Stat label="Gastos" value={formatMoney(sum.expenses)} tone="text-danger" />
            <Stat label="Utilidad neta" value={formatMoney(sum.net)} tone={Number(sum.net) >= 0 ? 'text-income' : 'text-danger'} />
          </div>
          <div className="mt-5 grid gap-5 lg:grid-cols-3">
            <Breakdown title="Ingresos por método" rows={sum.income_by_method.map((r) => [r.name, Number(r.total)])} color="bg-income/70" />
            <Breakdown title="Ingresos por tipo" rows={sum.income_by_type.map((r) => [TYPE_LABEL[r.type] ?? r.type, Number(r.total)])} color="bg-accent/70" />
            <Breakdown title="Gastos por categoría" rows={sum.expenses_by_category.map((r) => [EXPENSE_CATEGORIES[r.category] ?? r.category, Number(r.total)])} color="bg-danger/70" />
          </div>
        </>
      )}

      <Card title="Histórico por mes" className="mt-5">
        {!hist ? <Spinner /> : (
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[46rem] text-sm">
              <thead>
                <tr className="text-left text-xs tracking-wide text-muted uppercase">
                  <th className="px-1 py-2 font-medium">Mes</th>
                  <th className="px-1 py-2 font-medium">Ingresos{hist.goals.monthly_income ? ` (meta ${formatMoney(hist.goals.monthly_income)})` : ''}</th>
                  <th className="px-1 py-2 text-right font-medium">Gastos + costo</th>
                  <th className="px-1 py-2 text-right font-medium">Utilidad</th>
                  <th className="px-1 py-2 text-right font-medium">Activos{hist.goals.active_members ? ` / ${hist.goals.active_members}` : ''}</th>
                  <th className="px-1 py-2 text-right font-medium">Nuevos</th>
                  <th className="px-1 py-2 text-right font-medium">Asistencias</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {[...hist.months].reverse().map((m) => {
                  const goal = Number(hist.goals.monthly_income ?? 0)
                  const reached = goal > 0 && Number(m.income) >= goal
                  return (
                    <tr key={m.month}>
                      <td className="px-1 py-2 text-silver capitalize">{monthLabel(m.month)}</td>
                      <td className="px-1 py-2">
                        <div className="flex items-center gap-2">
                          <div className="relative h-2 w-28 overflow-hidden rounded-full bg-line">
                            <div className={`h-full rounded-full ${reached ? 'bg-income' : 'bg-accent'}`} style={{ width: `${Math.round((Number(m.income) / maxIncome) * 100)}%` }} />
                            {goal > 0 && <div className="absolute top-0 h-full w-0.5 bg-silver" style={{ left: `${Math.min(100, (goal / maxIncome) * 100)}%` }} />}
                          </div>
                          <span className="text-silver">{formatMoney(m.income)}</span>
                        </div>
                      </td>
                      <td className="px-1 py-2 text-right text-muted">{formatMoney(Number(m.expenses) + Number(m.cogs))}</td>
                      <td className={`px-1 py-2 text-right font-semibold ${Number(m.net) >= 0 ? 'text-income' : 'text-danger'}`}>{formatMoney(m.net)}</td>
                      <td className="px-1 py-2 text-right text-silver">{m.active_members}</td>
                      <td className="px-1 py-2 text-right text-muted">{m.new_members}</td>
                      <td className="px-1 py-2 text-right text-muted">{m.attendance}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted">Activos: socios con membresía vigente al cierre del mes (o hoy, en el mes actual). La línea blanca marca la meta de ingresos.</p>
      </Card>
    </>
  )
}

function Stat({ label, value, tone = 'text-silver' }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="rounded-xl border border-line bg-card p-4">
      <div className="text-xs tracking-wide text-muted uppercase">{label}</div>
      <div className={`mt-1 font-display text-2xl font-bold sm:text-3xl ${tone}`}>{value}</div>
    </div>
  )
}

function Breakdown({ title, rows, color }: { title: string; rows: [string, number][]; color: string }) {
  const total = rows.reduce((s, [, v]) => s + v, 0)
  return (
    <Card title={title}>
      {rows.length === 0 ? <p className="text-sm text-muted">Sin movimientos.</p> : (
        <ul className="space-y-2 text-sm">
          {rows.map(([name, v]) => (
            <li key={name}>
              <div className="flex justify-between"><span className="text-muted">{name}</span><span className="text-silver">{formatMoney(v)}</span></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line"><div className={`h-full rounded-full ${color}`} style={{ width: `${Math.round((v / total) * 100)}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
