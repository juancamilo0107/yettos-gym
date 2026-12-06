import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, PasswordInput, Select, Spinner, Textarea } from '../components/ui'
import { Icon } from '../components/Icon'
import { errorMessage, newIdempotencyKey, supabase } from '../lib/supabase'
import { formatDate, formatDateTime, formatHours, formatMoney, formatTime, fromBogotaInput, parseMoneyInput, toBogotaInput } from '../lib/format'
import { useToday } from '../lib/today'
import type { ShiftOverview } from '../lib/types'

interface Trainer { id: string; full_name: string; active: boolean }
interface Rate { id: string; hourly_rate: string; valid_from: string }
interface Payroll { id: string; period_start: string; period_end: string; hours: string; amount: string; confirmed_at: string; shifts_count: number }
interface Preview {
  shifts: { id: string; shift_date: string; clock_in: string; clock_out: string | null; hours: number; rate: number | null; amount: number | null; needs_review: boolean; open: boolean; paid: boolean }[]
  hours: number
  amount: number
  missing_rate: boolean
  blocked: boolean
}

function lastDay(ym: string) {
  const [y, m] = ym.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

function periodOf(ym: string, kind: 'q1' | 'q2' | 'month'): [string, string] {
  const end = String(lastDay(ym)).padStart(2, '0')
  if (kind === 'q1') return [`${ym}-01`, `${ym}-15`]
  if (kind === 'q2') return [`${ym}-16`, `${ym}-${end}`]
  return [`${ym}-01`, `${ym}-${end}`]
}

/** El último periodo quincenal que ya terminó. */
function defaultPeriod(today: string): { ym: string; kind: 'q1' | 'q2' } {
  const day = Number(today.slice(8, 10))
  if (day > 15) return { ym: today.slice(0, 7), kind: 'q1' }
  const d = new Date(today + 'T00:00:00Z')
  d.setUTCDate(0)
  return { ym: d.toISOString().slice(0, 7), kind: 'q2' }
}

export default function TrainersPage() {
  const today = useToday()
  const [trainers, setTrainers] = useState<Trainer[] | null>(null)
  const [pins, setPins] = useState<Record<string, boolean>>({})
  const [sel, setSel] = useState('')

  const loadTrainers = useCallback(async () => {
    const [t, p] = await Promise.all([
      supabase.from('profiles').select('id, full_name, active').eq('role', 'trainer').order('active', { ascending: false }).order('full_name'),
      supabase.rpc('staff_pin_status'),
    ])
    const list = (t.data as Trainer[]) ?? []
    setTrainers(list)
    setPins(Object.fromEntries(((p.data as { profile_id: string; configured: boolean }[]) ?? []).map((x) => [x.profile_id, x.configured])))
    setSel((s) => s || list[0]?.id || '')
  }, [])

  useEffect(() => { loadTrainers() }, [loadTrainers])

  if (!trainers || !today) return <Spinner />
  const trainer = trainers.find((t) => t.id === sel)

  return (
    <>
      <PageHeader title="Entrenadores" subtitle="Tarifas por hora, turnos y liquidación." />
      {trainers.length === 0 ? (
        <Card><p className="text-sm text-muted">Todavía no hay personas con rol Entrenador. Créalos en Personal y vuelve aquí para asignarles PIN y tarifa.</p></Card>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap gap-2" role="tablist">
            {trainers.map((t) => (
              <button key={t.id} role="tab" aria-selected={t.id === sel} onClick={() => setSel(t.id)}
                className={`min-h-10 rounded-lg border px-3 text-sm ${t.id === sel ? 'border-accent bg-accent/10 font-semibold text-accent' : 'border-line text-muted hover:text-silver'} ${t.active ? '' : 'opacity-60'}`}>
                {t.full_name}
              </button>
            ))}
          </div>
          {trainer && <TrainerDetail key={trainer.id} trainer={trainer} hasPin={pins[trainer.id]} today={today} onPin={loadTrainers} />}
        </>
      )}
    </>
  )
}

function TrainerDetail({ trainer, hasPin, today, onPin }: { trainer: Trainer; hasPin: boolean; today: string; onPin: () => void }) {
  const [rates, setRates] = useState<Rate[]>([])
  const [payrolls, setPayrolls] = useState<Payroll[]>([])
  const [pinOpen, setPinOpen] = useState(false)
  const def = defaultPeriod(today)
  const [ym, setYm] = useState(def.ym)
  const [kind, setKind] = useState<'q1' | 'q2' | 'month'>(def.kind)
  const [start, end] = periodOf(ym, kind)
  const [shifts, setShifts] = useState<ShiftOverview[] | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [editing, setEditing] = useState<ShiftOverview | 'new' | null>(null)
  const [voiding, setVoiding] = useState<ShiftOverview | null>(null)

  const load = useCallback(async () => {
    const [r, p, s, pv] = await Promise.all([
      supabase.from('trainer_rates').select('*').eq('trainer_id', trainer.id).order('valid_from', { ascending: false }),
      supabase.from('trainer_payrolls').select('*').eq('trainer_id', trainer.id).order('period_start', { ascending: false }).limit(24),
      supabase.from('shift_overview').select('*').eq('trainer_id', trainer.id).gte('shift_date', start).lte('shift_date', end).order('clock_in'),
      supabase.rpc('preview_payroll', { p_trainer_id: trainer.id, p_start: start, p_end: end }),
    ])
    setRates((r.data as Rate[]) ?? [])
    setPayrolls((p.data as Payroll[]) ?? [])
    setShifts((s.data as ShiftOverview[]) ?? [])
    setPreview((pv.data as Preview) ?? null)
  }, [trainer.id, start, end])

  useEffect(() => { load() }, [load])

  const current = rates.find((r) => r.valid_from <= today)

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="PIN y tarifa" actions={<Button variant="secondary" onClick={() => setPinOpen(true)}>{hasPin ? 'Cambiar PIN' : 'Asignar PIN'}</Button>}>
          <p className="mb-3 text-sm text-muted">{hasPin ? 'Tiene PIN para marcar turno.' : 'Todavía no tiene PIN: no puede marcar turno.'}</p>
          <div className="text-xs tracking-wide text-muted uppercase">Tarifa por hora vigente</div>
          <div className="font-display text-3xl font-bold text-silver">{current ? formatMoney(current.hourly_rate) : '—'}</div>
          <RateForm trainerId={trainer.id} today={today} onDone={load} />
          {rates.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-muted">
              {rates.map((r) => <li key={r.id}>{formatMoney(r.hourly_rate)} desde el {formatDate(r.valid_from)}</li>)}
            </ul>
          )}
        </Card>

        <Card title="Liquidaciones">
          {payrolls.length === 0 ? <p className="text-sm text-muted">Sin liquidaciones.</p> : (
            <ul className="divide-y divide-line/60 text-sm">
              {payrolls.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                  <div>
                    <div className="text-silver">{formatDate(p.period_start)} al {formatDate(p.period_end)}</div>
                    <div className="text-xs text-muted">{formatHours(p.hours)} · {p.shifts_count} turnos · {formatDateTime(p.confirmed_at)}</div>
                  </div>
                  <span className="font-semibold text-silver">{formatMoney(p.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card
        title="Turnos y liquidación"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Input type="month" value={ym} max={today.slice(0, 7)} onChange={(e) => e.target.value && setYm(e.target.value)} className="w-40" aria-label="Mes" />
            <Select value={kind} onChange={(e) => setKind(e.target.value as 'q1' | 'q2' | 'month')} className="w-44" aria-label="Periodo">
              <option value="q1">1ª quincena (1-15)</option>
              <option value="q2">2ª quincena (16-fin)</option>
              <option value="month">Mes completo</option>
            </Select>
            <Button variant="secondary" onClick={() => setEditing('new')}><Icon name="plus" className="h-4 w-4" /> Agregar turno</Button>
          </div>
        }
      >
        <p className="mb-3 text-sm text-muted">Del {formatDate(start)} al {formatDate(end)}</p>
        {!shifts ? <Spinner /> : shifts.length === 0 ? <p className="text-sm text-muted">Sin turnos en este periodo.</p> : (
          <ul className="divide-y divide-line/60 text-sm">
            {shifts.map((s) => {
              const pv = preview?.shifts.find((x) => x.id === s.id)
              return (
                <li key={s.id} className={`flex flex-wrap items-center justify-between gap-2 py-2 ${s.status === 'voided' ? 'opacity-50' : ''}`}>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-silver">
                      {formatDate(s.shift_date)} · {formatTime(s.clock_in)} → {s.clock_out ? formatTime(s.clock_out) : 'en curso'}
                      {s.needs_review && <Badge tone="danger">Revisar: más de 12 h</Badge>}
                      {s.source === 'manual' && <Badge>Manual</Badge>}
                      {s.payroll_id && <Badge tone="income">Liquidado</Badge>}
                      {s.status === 'voided' && <Badge tone="danger">Anulado</Badge>}
                    </div>
                    {(s.correction_reason || s.void_reason) && <div className="text-xs text-muted">{s.void_reason ?? s.correction_reason}</div>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted">{formatHours(s.hours)}{pv?.amount != null && s.status === 'active' && ` · ${formatMoney(pv.amount)}`}</span>
                    {s.status === 'active' && !s.payroll_id && (
                      <>
                        <Button variant="ghost" onClick={() => setEditing(s)}>Corregir</Button>
                        <Button variant="ghost" onClick={() => setVoiding(s)}>Anular</Button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        {preview && <PayrollBox trainer={trainer} start={start} end={end} today={today} preview={preview} onDone={load} />}
      </Card>

      {pinOpen && <PinDialog trainer={trainer} onClose={() => setPinOpen(false)} onDone={() => { setPinOpen(false); onPin() }} />}
      {editing && <ShiftDialog trainer={trainer} shift={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); load() }} />}
      {voiding && <VoidShiftDialog shift={voiding} onClose={() => setVoiding(null)} onDone={() => { setVoiding(null); load() }} />}
    </div>
  )
}

function PayrollBox({ trainer, start, end, today, preview, onDone }: { trainer: Trainer; start: string; end: string; today: string; preview: Preview; onDone: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const key = useRef(newIdempotencyKey())
  const pending = preview.shifts.filter((s) => !s.paid)
  const notEnded = end >= today

  async function confirm() {
    if (busy) return
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('confirm_payroll', { p_trainer_id: trainer.id, p_start: start, p_end: end, p_idempotency_key: key.current })
    setBusy(false)
    setConfirming(false)
    if (error) return setError(errorMessage(error))
    key.current = newIdempotencyKey()
    onDone()
  }

  return (
    <div className="mt-4 rounded-lg border border-line bg-bg p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs tracking-wide text-muted uppercase">Por liquidar</div>
          <div className="font-display text-3xl font-bold text-silver">{formatMoney(preview.amount)}</div>
          <div className="text-sm text-muted">{formatHours(preview.hours)} · {pending.length} turnos</div>
        </div>
        <Button
          disabled={pending.length === 0 || preview.blocked || preview.missing_rate || notEnded}
          onClick={() => setConfirming(true)}
        >
          Confirmar liquidación
        </Button>
      </div>
      {notEnded && pending.length > 0 && <p className="mt-2 text-xs text-muted">Se puede liquidar cuando termine el periodo.</p>}
      {preview.blocked && <p className="mt-2 text-xs text-danger">Hay turnos abiertos o de más de 12 horas sin revisar. Corrígelos primero.</p>}
      {preview.missing_rate && <p className="mt-2 text-xs text-danger">Falta la tarifa por hora para alguna fecha del periodo.</p>}
      {error && <div className="mt-3"><Alert>{error}</Alert></div>}
      {confirming && (
        <Modal title="Confirmar liquidación" onClose={() => setConfirming(false)}>
          <div className="space-y-4">
            <p className="text-sm text-silver">
              {trainer.full_name}: {formatHours(preview.hours)} del {formatDate(start)} al {formatDate(end)} por <strong>{formatMoney(preview.amount)}</strong>.
            </p>
            <p className="text-xs text-muted">Se registra como gasto de entrenadores y los turnos quedan liquidados (ya no se pueden corregir).</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setConfirming(false)}>Cancelar</Button>
              <Button loading={busy} onClick={confirm}>Confirmar</Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

function RateForm({ trainerId, today, onDone }: { trainerId: string; today: string; onDone: () => void }) {
  const [rate, setRate] = useState('')
  const [from, setFrom] = useState(today)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (!Number(rate)) return setError('Escribe la tarifa.')
    setBusy(true)
    const { error } = await supabase.from('trainer_rates').insert({ trainer_id: trainerId, hourly_rate: Number(rate), valid_from: from })
    setBusy(false)
    if (error) return setError(/duplicate|unique/i.test(error.message) ? 'Ya hay una tarifa desde esa fecha.' : errorMessage(error))
    setRate('')
    onDone()
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-2" noValidate>
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-32"><Field label="Nueva tarifa"><Input inputMode="numeric" value={rate ? formatMoney(rate) : ''} placeholder="$0" onChange={(e) => setRate(parseMoneyInput(e.target.value) ?? '')} /></Field></div>
        <div className="w-40"><Field label="Desde"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field></div>
        <Button type="submit" variant="secondary" loading={busy}>Guardar</Button>
      </div>
      <p className="text-xs text-muted">Cambiar la tarifa no altera los turnos anteriores a esa fecha.</p>
      {error && <Alert>{error}</Alert>}
    </form>
  )
}

function PinDialog({ trainer, onClose, onDone }: { trainer: Trainer; onClose: () => void; onDone: () => void }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!/^\d{4,6}$/.test(pin)) return setError('El PIN debe tener de 4 a 6 números.')
    setBusy(true)
    const { error } = await supabase.rpc('set_staff_pin', { p_profile_id: trainer.id, p_pin: pin })
    if (error) {
      setBusy(false)
      return setError(errorMessage(error))
    }
    onDone()
  }

  return (
    <Modal title={`PIN de ${trainer.full_name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">Díselo en persona. El entrenador también puede cambiarlo en Mi cuenta.</p>
        <Field label="PIN (4 a 6 números)">
          <PasswordInput inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} autoFocus />
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Guardar PIN</Button>
        </div>
      </form>
    </Modal>
  )
}

function ShiftDialog({ trainer, shift, onClose, onDone }: { trainer: Trainer; shift: ShiftOverview | null; onClose: () => void; onDone: () => void }) {
  const [inAt, setInAt] = useState(toBogotaInput(shift?.clock_in))
  const [outAt, setOutAt] = useState(toBogotaInput(shift?.clock_out))
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (!inAt) return setError('Escribe la hora de entrada.')
    if (!shift && !outAt) return setError('Escribe la hora de salida.')
    if (outAt && outAt <= inAt) return setError('La salida debe ser después de la entrada.')
    if (reason.trim().length < 5) return setError('Escribe el motivo.')
    setBusy(true)
    const { error } = shift
      ? await supabase.rpc('correct_shift', { p_id: shift.id, p_clock_in: fromBogotaInput(inAt), p_clock_out: fromBogotaInput(outAt), p_reason: reason })
      : await supabase.rpc('add_shift', { p_trainer_id: trainer.id, p_clock_in: fromBogotaInput(inAt), p_clock_out: fromBogotaInput(outAt), p_reason: reason })
    if (error) {
      setBusy(false)
      return setError(errorMessage(error))
    }
    onDone()
  }

  return (
    <Modal title={shift ? 'Corregir turno' : `Agregar turno a ${trainer.full_name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Entrada"><Input type="datetime-local" value={inAt} onChange={(e) => setInAt(e.target.value)} /></Field>
          <Field label="Salida" hint={shift ? 'Vacía si sigue en turno.' : undefined}><Input type="datetime-local" value={outAt} onChange={(e) => setOutAt(e.target.value)} /></Field>
        </div>
        <Field label="Motivo"><Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: olvidó marcar la salida" /></Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Guardar</Button>
        </div>
      </form>
    </Modal>
  )
}

function VoidShiftDialog({ shift, onClose, onDone }: { shift: ShiftOverview; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (reason.trim().length < 5) return setError('Escribe el motivo.')
    setBusy(true)
    const { error } = await supabase.rpc('void_shift', { p_id: shift.id, p_reason: reason })
    if (error) {
      setBusy(false)
      return setError(errorMessage(error))
    }
    onDone()
  }

  return (
    <Modal title="Anular turno" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">{formatDate(shift.shift_date)} · {formatTime(shift.clock_in)} → {shift.clock_out ? formatTime(shift.clock_out) : 'en curso'}</p>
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
