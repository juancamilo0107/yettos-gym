import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Card, Spinner } from './ui'
import { Icon } from './Icon'
import { errorMessage, supabase } from '../lib/supabase'
import { formatDate, formatMoney, formatTime } from '../lib/format'
import { canCharge, isManager } from '../nav'

interface Person { name: string; at: string; sale_id: string; qty: number; by: string | null }
interface Item { kind: 'plan' | 'product'; label: string; qty: number; amount: number | null; people: Person[] }
interface Summary {
  date: string; items: Item[]; sales: number; people: number; voided: number; entries: number; guests: number
  total: number | null; cash: number | null; digital: number | null
}

function shift(date: string, days: number) {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Resumen de lo vendido en un día: cantidades por plan y producto; al tocar, quiénes pagaron. */
export function DaySummary({ today }: { today: string }) {
  const { profile } = useAuth()
  const manager = isManager(profile?.role)
  const navigate = useNavigate()
  const [date, setDate] = useState(today)
  const [data, setData] = useState<Summary | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    setData(null)
    setOpen(null)
    supabase.rpc('day_summary', { p_date: date }).then(({ data, error }) => {
      if (error) return setError(errorMessage(error))
      setError('')
      setData(data as Summary)
    })
  }, [date])

  const plans = data?.items.filter((i) => i.kind === 'plan') ?? []
  const products = data?.items.filter((i) => i.kind !== 'plan') ?? []
  const plansQty = plans.reduce((s, i) => s + i.qty, 0)
  const productsQty = products.reduce((s, i) => s + i.qty, 0)

  function Group({ title, list, total }: { title: string; list: Item[]; total: number }) {
    return (
      <div className="mb-4 last:mb-0">
        <div className="mb-1 flex items-center justify-between text-xs tracking-wider text-muted uppercase">
          <span>{title}</span><span>{total}</span>
        </div>
        {list.length === 0 ? <p className="py-2 text-sm text-muted">Nada este día.</p> : (
          <ul className="divide-y divide-line/60">
            {list.map((i) => {
              const key = i.kind + i.label
              const isOpen = open === key
              return (
                <li key={key}>
                  <button type="button" onClick={() => setOpen(isOpen ? null : key)} aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-3 py-2.5 text-left text-sm hover:text-accent">
                    <span className="flex items-center gap-2 text-silver">
                      <Icon name="back" className={`h-4 w-4 text-muted transition ${isOpen ? '-rotate-90' : 'rotate-180'}`} />
                      {i.label}
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="font-display text-xl font-semibold text-silver">{i.qty}</span>
                    </span>
                  </button>
                  {isOpen && (
                    <ul className="mb-2 ml-6 space-y-1 border-l border-line pl-3 text-sm">
                      {i.people.map((p, k) => (
                        <li key={k} className="flex items-center justify-between gap-2">
                          <span className="text-silver">
                            {p.name}{p.qty > 1 && ` × ${p.qty}`}
                            <span className="text-xs text-muted"> · {formatTime(p.at)}{p.by ? ` · ${p.by.split(' ')[0]}` : ''}</span>
                          </span>
                          {canCharge(profile?.role) && (
                            <button type="button" className="text-xs text-accent hover:underline" onClick={() => navigate(`/ventas/${p.sale_id}`)}>Comprobante</button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    )
  }

  return (
    <Card
      title={date === today ? 'Resumen de hoy' : `Resumen del ${formatDate(date)}`}
      className="mt-5"
      actions={
        <div className="flex items-center gap-1">
          <button type="button" className="rounded-lg p-2 text-muted hover:text-silver" onClick={() => setDate(shift(date, -1))} aria-label="Día anterior"><Icon name="back" className="h-5 w-5" /></button>
          <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className="rounded-lg border border-line bg-bg px-2 py-1 text-sm text-silver" aria-label="Fecha" />
          <button type="button" className="rounded-lg p-2 text-muted hover:text-silver disabled:opacity-30" disabled={date >= today} onClick={() => setDate(shift(date, 1))} aria-label="Día siguiente"><Icon name="back" className="h-5 w-5 rotate-180" /></button>
        </div>
      }
    >
      {error ? <Alert>{error}</Alert> : !data ? <Spinner /> : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            <Mini label="Cobros" value={data.sales} />
            <Mini label="Personas que pagaron" value={data.people} />
            <Mini label="Entradas registradas" value={data.entries} />
            <Mini label="Amigos gratis" value={data.guests} />
          </div>
          <Group title="Planes pagados" list={plans} total={plansQty} />
          <Group title="Productos y bebidas" list={products} total={productsQty} />
          {data.voided > 0 && <p className="mt-2 text-xs text-muted">{data.voided === 1 ? '1 venta anulada' : `${data.voided} ventas anuladas`} este día (no se cuentan).</p>}
          {manager && data.total !== null && (
            <div className="mt-4 border-t border-line pt-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-silver">Total vendido</span>
                <span className="font-display text-2xl font-bold text-income">{formatMoney(data.total)}</span>
              </div>
              <div className="mt-1 flex justify-between text-xs text-muted">
                <span>Recibido en efectivo {formatMoney(data.cash)}</span>
                <span>Digital {formatMoney(data.digital)}</span>
              </div>
            </div>
          )}
          <p className="mt-3 text-xs text-muted">Toca un plan o producto para ver quiénes pagaron.</p>
        </>
      )}
    </Card>
  )
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-line bg-bg/60 px-2 py-2">
      <div className="font-display text-2xl font-semibold text-silver">{value}</div>
      <div className="text-[11px] leading-tight text-muted">{label}</div>
    </div>
  )
}
