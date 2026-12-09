import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Button, Card, Field, Input, PageHeader, Select, Spinner } from '../components/ui'
import { errorMessage, supabase } from '../lib/supabase'
import { formatDate, formatMoney, formatTime } from '../lib/format'
import { useToday } from '../lib/today'
import { downloadWorkbook } from '../lib/excel'
import { canCharge, isManager } from '../nav'

interface Ev { at: string; kind: string; title: string; detail: string; member: string | null; amount: number | null; actor: string | null; ref_id: string | null }

const KINDS: Record<string, string> = {
  cobro: 'Cobros de planes', producto: 'Productos y bebidas', abono: 'Abonos', anulacion: 'Anulaciones',
  gasto: 'Gastos', caja: 'Caja', amigo: 'Amigos gratis', turno: 'Turnos de entrenadores',
}
const TONE: Record<string, string> = { anulacion: 'text-danger', gasto: 'text-danger', cobro: 'text-income', producto: 'text-income', abono: 'text-income' }

function shift(date: string, days: number) {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
const dayOf = (ts: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(ts))

export default function HistoryPage() {
  const today = useToday()
  const { profile } = useAuth()
  const manager = isManager(profile?.role)
  const navigate = useNavigate()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [kind, setKind] = useState('')
  const [actor, setActor] = useState('')
  const [rows, setRows] = useState<Ev[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (today && !from) { setFrom(shift(today, -6)); setTo(today) }
  }, [today, from])

  useEffect(() => {
    if (!from || !to) return
    setRows(null)
    supabase.rpc('activity_history', { p_from: from, p_to: to }).then(({ data, error }) => {
      if (error) { setError(errorMessage(error)); setRows([]); return }
      setError('')
      setRows((data as Ev[]) ?? [])
    })
  }, [from, to])

  const actors = useMemo(() => [...new Set((rows ?? []).map((r) => r.actor).filter(Boolean) as string[])].sort(), [rows])
  const shown = useMemo(() => (rows ?? []).filter((r) => (!kind || r.kind === kind) && (!actor || r.actor === actor)), [rows, kind, actor])
  const days = useMemo(() => {
    const map = new Map<string, Ev[]>()
    for (const r of shown) { const d = dayOf(r.at); if (!map.has(d)) map.set(d, []); map.get(d)!.push(r) }
    return [...map.entries()]
  }, [shown])

  function exportExcel() {
    downloadWorkbook(`historial_${from}_${to}.xlsx`, [{
      name: 'Historial',
      rows: shown.map((r) => ({
        fecha: formatDate(dayOf(r.at)), hora: formatTime(r.at), tipo: KINDS[r.kind] ?? r.kind, que: r.title, detalle: r.detail,
        usuario: r.member ?? '', ...(manager ? { valor: r.amount } : {}), hizo: r.actor ?? '',
      })),
      money: ['valor'],
    }])
  }

  const income = (list: Ev[]) => list.filter((r) => ['cobro', 'producto', 'abono'].includes(r.kind) && !/ANULADA/.test(r.detail)).reduce((s, r) => s + Number(r.amount ?? 0), 0)

  return (
    <>
      <PageHeader
        title="Historial"
        subtitle={manager ? 'Todo lo que pasa en el gimnasio, en orden de fecha.' : 'Lo que has hecho tú, en orden de fecha.'}
        actions={shown.length > 0 && <Button variant="secondary" onClick={exportExcel}>Descargar Excel</Button>}
      />
      <Card className="mb-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Desde"><Input type="date" value={from} max={to || undefined} onChange={(e) => e.target.value && setFrom(e.target.value)} /></Field>
          <Field label="Hasta"><Input type="date" value={to} min={from || undefined} max={today ?? undefined} onChange={(e) => e.target.value && setTo(e.target.value)} /></Field>
          <Field label="Tipo">
            <Select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">Todo</option>
              {Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </Field>
          {manager && (
            <Field label="Quién lo hizo">
              <Select value={actor} onChange={(e) => setActor(e.target.value)}>
                <option value="">Todos</option>
                {actors.map((a) => <option key={a} value={a}>{a}</option>)}
              </Select>
            </Field>
          )}
        </div>
      </Card>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {!rows ? <Spinner /> : days.length === 0 ? <Card><p className="text-sm text-muted">No hay movimientos en estas fechas.</p></Card> : (
        <div className="space-y-4">
          {days.map(([d, list]) => (
            <Card key={d} title={`${formatDate(d)} · ${list.length} ${list.length === 1 ? 'movimiento' : 'movimientos'}`}
              actions={manager && income(list) > 0 && <span className="text-sm font-semibold text-income">Ingresos {formatMoney(income(list))}</span>}>
              <ul className="divide-y divide-line/60">
                {list.map((r, i) => {
                  const clickable = r.ref_id && canCharge(profile?.role)
                  return (
                    <li key={i} className={`flex items-start justify-between gap-3 py-2 text-sm ${clickable ? 'cursor-pointer hover:bg-white/5' : ''}`}
                      onClick={() => clickable && navigate(`/ventas/${r.ref_id}`)}>
                      <div className="min-w-0">
                        <div className="text-silver">
                          <span className="mr-2 text-xs text-muted">{formatTime(r.at)}</span>
                          <span>{r.title}</span>
                          {r.member && <span className="text-muted"> · {r.member}</span>}
                        </div>
                        <div className="text-xs text-muted">
                          {[KINDS[r.kind] ?? r.kind, r.detail, r.actor && `hizo ${r.actor}`].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                      {manager && r.amount !== null && (
                        <span className={`shrink-0 font-semibold ${/ANULAD/.test(r.detail) ? 'text-muted line-through' : TONE[r.kind] ?? 'text-silver'}`}>{formatMoney(r.amount)}</span>
                      )}
                    </li>
                  )
                })}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  )
}
