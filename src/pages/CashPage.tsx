import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Spinner, Textarea } from '../components/ui'
import { errorMessage, newIdempotencyKey, supabase } from '../lib/supabase'
import { formatDate, formatDateTime, formatMoney, formatTime, parseMoneyInput } from '../lib/format'
import { useToday } from '../lib/today'
import { isManager } from '../nav'

interface SessionReport {
  id: string
  business_date: string
  status: 'open' | 'closed'
  opened_by: string
  opened_at: string
  opening_amount: number
  notes: string
  closed_by: string | null
  closed_at: string | null
  cash_sales: number
  digital_sales: number
  cash_in: number
  cash_out: number
  expected_cash: number
  counted_cash: number | null
  difference: number | null
  close_notes: string
}

interface Report {
  sessions: SessionReport[]
  by_method: { method: string; is_cash: boolean; total: number; count: number }[]
}

interface Movement {
  id: string
  kind: 'in' | 'out'
  amount: string
  reason: string
  created_at: string
  created_by: string
  status: 'active' | 'voided'
  void_reason: string | null
}

export default function CashPage() {
  const { profile } = useAuth()
  const manager = isManager(profile?.role)
  const today = useToday()
  const [report, setReport] = useState<Report | null>(null)
  const [openId, setOpenId] = useState<string | null | undefined>(undefined)
  const [movements, setMovements] = useState<Movement[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [closing, setClosing] = useState(false)
  const [voiding, setVoiding] = useState<Movement | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('cash_sessions').select('id').eq('status', 'open').maybeSingle()
    if (error) return setError(errorMessage(error))
    const id = (data as { id: string } | null)?.id ?? null
    setOpenId(id)
    if (!id) return setReport(null)
    const [r, mv, ps] = await Promise.all([
      supabase.rpc('cash_report', { p_session_id: id }),
      supabase.from('cash_movements').select('*').eq('session_id', id).order('created_at', { ascending: false }),
      supabase.from('profiles').select('id, full_name'),
    ])
    if (r.error) return setError(errorMessage(r.error))
    setReport(r.data as Report)
    setMovements((mv.data as Movement[]) ?? [])
    setNames(Object.fromEntries(((ps.data as { id: string; full_name: string }[]) ?? []).map((p) => [p.id, p.full_name])))
  }, [])

  useEffect(() => { load() }, [load])

  if (error) return <Alert>{error}</Alert>
  if (openId === undefined) return <Spinner />

  const s = report?.sessions[0]
  const digital = report?.by_method.filter((m) => !m.is_cash) ?? []

  return (
    <>
      <PageHeader title="Caja" subtitle={s ? `Turno abierto por ${s.opened_by} · ${formatDateTime(s.opened_at)}` : 'No hay caja abierta.'} />

      {!openId ? (
        <OpenForm onDone={load} />
      ) : s && (
        <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
          <div className="space-y-5">
            <Card title="Efectivo del turno">
              <dl className="space-y-2 text-sm">
                <Row label="Base">{formatMoney(s.opening_amount)}</Row>
                <Row label="Cobros en efectivo"><span className="text-income">+{formatMoney(s.cash_sales)}</span></Row>
                <Row label="Entradas de caja"><span className="text-income">+{formatMoney(s.cash_in)}</span></Row>
                <Row label="Salidas de caja"><span className="text-danger">-{formatMoney(s.cash_out)}</span></Row>
                <div className="border-t border-line pt-2">
                  <Row label="Debe haber en caja"><span className="font-display text-2xl font-bold text-silver">{formatMoney(s.expected_cash)}</span></Row>
                </div>
              </dl>
              <Button className="mt-4 w-full min-h-12" onClick={() => setClosing(true)}>Cerrar caja</Button>
            </Card>

            <Card title="Pagos digitales" actions={<span className="text-xs text-muted">No entran en el conteo</span>}>
              {digital.length === 0 ? <p className="text-sm text-muted">Sin pagos digitales en este turno.</p> : (
                <dl className="space-y-2 text-sm">
                  {digital.map((m) => <Row key={m.method} label={`${m.method} (${m.count})`}>{formatMoney(m.total)}</Row>)}
                  <div className="border-t border-line pt-2"><Row label="Total digital"><span className="font-semibold text-silver">{formatMoney(s.digital_sales)}</span></Row></div>
                </dl>
              )}
            </Card>

            <Card title="Movimientos de caja">
              {movements.length === 0 ? <p className="text-sm text-muted">Sin entradas ni salidas.</p> : (
                <ul className="divide-y divide-line/60 text-sm">
                  {movements.map((m) => (
                    <li key={m.id} className={`flex flex-wrap items-center justify-between gap-2 py-2 ${m.status === 'voided' ? 'opacity-50' : ''}`}>
                      <div>
                        <div className="text-silver">{m.reason}</div>
                        <div className="text-xs text-muted">
                          {formatDateTime(m.created_at)} · {names[m.created_by] ?? '—'}
                          {m.status === 'voided' && <span className="text-danger"> · Anulado: {m.void_reason}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={m.kind === 'in' ? 'text-income' : 'text-danger'}>{m.kind === 'in' ? '+' : '-'}{formatMoney(m.amount)}</span>
                        {manager && m.status === 'active' && <Button variant="ghost" onClick={() => setVoiding(m)}>Anular</Button>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          <div className="lg:sticky lg:top-6 lg:self-start">
            <MovementForm onDone={load} />
          </div>
        </div>
      )}

      {today && <DayClose today={today} refreshKey={report} />}

      {closing && s && <CloseDialog session={s} onClose={() => setClosing(false)} onDone={() => { setClosing(false); load() }} />}
      {voiding && <VoidMovementDialog movement={voiding} onClose={() => setVoiding(null)} onDone={() => { setVoiding(null); load() }} />}
    </>
  )
}

function OpenForm({ onDone }: { onDone: () => void }) {
  const [base, setBase] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    const { error } = await supabase.rpc('open_cash_session', { p_opening: Number(base || 0), p_notes: notes })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    onDone()
  }

  return (
    <Card title="Abrir caja" className="max-w-md">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Base (efectivo con el que arranca el turno)">
          <Input inputMode="numeric" value={base ? formatMoney(base) : ''} placeholder="$0" onChange={(e) => setBase(parseMoneyInput(e.target.value) ?? '')} autoFocus />
        </Field>
        <Field label="Notas (opcional)"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" loading={busy} className="w-full min-h-12">Abrir caja</Button>
      </form>
    </Card>
  )
}

function MovementForm({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState<'in' | 'out'>('out')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const key = useRef(newIdempotencyKey())

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (!Number(amount)) return setError('Escribe el valor.')
    if (reason.trim().length < 3) return setError('Escribe el motivo.')
    setBusy(true)
    const { error } = await supabase.rpc('add_cash_movement', { p_kind: kind, p_amount: Number(amount), p_reason: reason, p_idempotency_key: key.current })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    key.current = newIdempotencyKey()
    setAmount('')
    setReason('')
    onDone()
  }

  return (
    <Card title="Entrada o salida">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid grid-cols-2 gap-2">
          {([['out', 'Salida'], ['in', 'Entrada']] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
              className={`min-h-11 rounded-lg border text-sm ${kind === k ? 'border-accent bg-accent/10 font-semibold text-accent' : 'border-line text-muted hover:text-silver'}`}>
              {label}
            </button>
          ))}
        </div>
        <Field label="Valor"><Input inputMode="numeric" value={amount ? formatMoney(amount) : ''} placeholder="$0" onChange={(e) => setAmount(parseMoneyInput(e.target.value) ?? '')} /></Field>
        <Field label="Motivo"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={kind === 'out' ? 'Ej.: compra de agua' : 'Ej.: sencillo'} /></Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" variant="secondary" loading={busy} className="w-full">Registrar {kind === 'out' ? 'salida' : 'entrada'}</Button>
      </form>
    </Card>
  )
}

function CloseDialog({ session, onClose, onDone }: { session: SessionReport; onClose: () => void; onDone: () => void }) {
  const [counted, setCounted] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const diff = counted === '' ? null : Number(counted) - Number(session.expected_cash)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (counted === '') return setError('Escribe el efectivo que contaste.')
    if (diff !== 0 && notes.trim().length < 3) return setError('Hay diferencia: escribe una nota explicándola.')
    setBusy(true)
    const { error } = await supabase.rpc('close_cash_session', { p_session_id: session.id, p_counted: Number(counted), p_notes: notes })
    if (error) {
      setBusy(false)
      return setError(errorMessage(error))
    }
    onDone()
  }

  return (
    <Modal title="Cerrar caja" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">Cuenta solo el efectivo. Debe haber <span className="font-semibold text-silver">{formatMoney(session.expected_cash)}</span>.</p>
        <Field label="Efectivo contado">
          <Input inputMode="numeric" value={counted !== '' ? formatMoney(counted) : ''} placeholder="$0" onChange={(e) => setCounted(parseMoneyInput(e.target.value) ?? '')} autoFocus />
        </Field>
        {diff !== null && (
          <p className={`text-sm font-semibold ${diff === 0 ? 'text-income' : 'text-danger'}`}>
            {diff === 0 ? 'Cuadra exacto.' : diff > 0 ? `Sobran ${formatMoney(diff)}` : `Faltan ${formatMoney(-diff)}`}
          </p>
        )}
        <Field label="Notas"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Cerrar caja</Button>
        </div>
      </form>
    </Modal>
  )
}

function VoidMovementDialog({ movement, onClose, onDone }: { movement: Movement; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (reason.trim().length < 5) return setError('Escribe el motivo de la anulación.')
    setBusy(true)
    const { error } = await supabase.rpc('void_cash_movement', { p_id: movement.id, p_reason: reason })
    if (error) {
      setBusy(false)
      return setError(errorMessage(error))
    }
    onDone()
  }

  return (
    <Modal title="Anular movimiento" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">{movement.kind === 'in' ? 'Entrada' : 'Salida'} de {formatMoney(movement.amount)}: {movement.reason}</p>
        <Field label="Motivo"><Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="danger" loading={busy}>Anular</Button>
        </div>
      </form>
    </Modal>
  )
}

function DayClose({ today, refreshKey }: { today: string; refreshKey: unknown }) {
  const [date, setDate] = useState(today)
  const [report, setReport] = useState<Report | null>(null)

  useEffect(() => {
    supabase.rpc('cash_report', { p_date: date }).then(({ data }) => setReport(data as Report))
  }, [date, refreshKey])

  const sum = (k: keyof SessionReport) => report?.sessions.reduce((a, s) => a + Number(s[k] ?? 0), 0) ?? 0
  const closed = report?.sessions.filter((s) => s.status === 'closed') ?? []

  return (
    <Card title="Cierre del día" className="mt-5" actions={<Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} aria-label="Fecha" className="w-44" />}>
      {!report ? <Spinner /> : report.sessions.length === 0 ? (
        <p className="text-sm text-muted">No hubo turnos el {formatDate(date)}.</p>
      ) : (
        <>
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="text-left text-xs tracking-wide text-muted uppercase">
                  <th className="px-1 py-2 font-medium">Turno</th>
                  <th className="px-1 py-2 text-right font-medium">Base</th>
                  <th className="px-1 py-2 text-right font-medium">Efectivo</th>
                  <th className="px-1 py-2 text-right font-medium">Digital</th>
                  <th className="px-1 py-2 text-right font-medium">Esperado</th>
                  <th className="px-1 py-2 text-right font-medium">Contado</th>
                  <th className="px-1 py-2 text-right font-medium">Diferencia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {report.sessions.map((s) => (
                  <tr key={s.id}>
                    <td className="px-1 py-2">
                      <div className="text-silver">{s.opened_by}</div>
                      <div className="text-xs text-muted">{formatTime(s.opened_at)}{s.status === 'closed' && ` → ${formatTime(s.closed_at)}`}</div>
                      {s.status === 'open' && <Badge tone="accent">Abierta</Badge>}
                      {s.close_notes && <div className="text-xs text-muted">{s.close_notes}</div>}
                    </td>
                    <td className="px-1 py-2 text-right">{formatMoney(s.opening_amount)}</td>
                    <td className="px-1 py-2 text-right">{formatMoney(Number(s.cash_sales) + Number(s.cash_in) - Number(s.cash_out))}</td>
                    <td className="px-1 py-2 text-right">{formatMoney(s.digital_sales)}</td>
                    <td className="px-1 py-2 text-right">{formatMoney(s.expected_cash)}</td>
                    <td className="px-1 py-2 text-right">{s.counted_cash === null ? '—' : formatMoney(s.counted_cash)}</td>
                    <td className={`px-1 py-2 text-right font-semibold ${Number(s.difference) === 0 ? 'text-income' : s.difference === null ? '' : 'text-danger'}`}>
                      {s.difference === null ? '—' : formatMoney(s.difference)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="mt-4 grid gap-2 border-t border-line pt-4 text-sm sm:grid-cols-2">
            <Row label="Cobros en efectivo">{formatMoney(sum('cash_sales'))}</Row>
            <Row label="Cobros digitales">{formatMoney(sum('digital_sales'))}</Row>
            <Row label="Entradas / salidas">{formatMoney(sum('cash_in'))} / -{formatMoney(sum('cash_out'))}</Row>
            <Row label="Total cobrado del día"><span className="font-semibold text-income">{formatMoney(sum('cash_sales') + sum('digital_sales'))}</span></Row>
            {closed.length > 0 && <Row label="Diferencia de los cierres"><span className={closed.reduce((a, s) => a + Number(s.difference), 0) === 0 ? 'text-income' : 'text-danger'}>{formatMoney(closed.reduce((a, s) => a + Number(s.difference), 0))}</span></Row>}
          </dl>
          {report.by_method.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {report.by_method.map((m) => <Badge key={m.method}>{m.method}: {formatMoney(m.total)}</Badge>)}
            </div>
          )}
        </>
      )}
    </Card>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}
