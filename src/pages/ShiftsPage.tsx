import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Badge, Button, Card, Field, PageHeader, PasswordInput, Select, Spinner } from '../components/ui'
import { errorMessage, supabase } from '../lib/supabase'
import { formatDate, formatHours, formatTime } from '../lib/format'
import { useToday } from '../lib/today'
import type { ShiftOverview } from '../lib/types'

/** Marcar entrada y salida de los entrenadores en el dispositivo del gimnasio. */
export default function ShiftsPage() {
  const { profile } = useAuth()
  const today = useToday()
  const [trainers, setTrainers] = useState<{ id: string; full_name: string }[]>([])
  const [trainerId, setTrainerId] = useState('')
  const [pin, setPin] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<ShiftOverview[] | null>(null)
  const [mine, setMine] = useState<ShiftOverview[]>([])

  const load = useCallback(async () => {
    const { data } = await supabase.from('shift_overview').select('*').is('clock_out', null).eq('status', 'active').order('clock_in')
    setOpen((data as ShiftOverview[]) ?? [])
    if (profile?.role === 'trainer' && today) {
      const { data: m } = await supabase.from('shift_overview').select('*').eq('trainer_id', profile.id).eq('status', 'active')
        .gte('shift_date', today.slice(0, 8) + '01').order('clock_in', { ascending: false })
      setMine((m as ShiftOverview[]) ?? [])
    }
  }, [profile, today])

  useEffect(() => {
    supabase.from('profiles').select('id, full_name').eq('role', 'trainer').eq('active', true).order('full_name')
      .then(({ data }) => setTrainers((data as { id: string; full_name: string }[]) ?? []))
    load()
  }, [load])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setMsg(null)
    if (!trainerId) return setMsg({ ok: false, text: 'Escoge tu nombre.' })
    if (!/^\d{4,6}$/.test(pin)) return setMsg({ ok: false, text: 'Escribe tu PIN (4 a 6 números).' })
    setBusy(true)
    const { data, error } = await supabase.rpc('clock_shift', { p_profile_id: trainerId, p_pin: pin })
    setBusy(false)
    setPin('')
    if (error) return setMsg({ ok: false, text: errorMessage(error) })
    const r = data as { ok: boolean; error?: string; action?: 'in' | 'out'; name?: string; hours?: number; needs_review?: boolean; auto_closed_at?: string | null; closes_at?: string }
    if (!r.ok) return setMsg({ ok: false, text: r.error ?? 'No se pudo marcar.' })
    setTrainerId('')
    setMsg({
      ok: true,
      text: r.action === 'in'
        ? `${r.name}: entrada marcada.${r.auto_closed_at ? ` Tu turno anterior se cerró solo a las ${formatTime(r.auto_closed_at)}.` : ''} Si no marcas salida, se cierra solo a las ${formatTime(r.closes_at)}.`
        : `${r.name}: salida marcada. Turno de ${formatHours(r.hours)}.${r.needs_review ? ' Pasó de 12 horas: queda para revisión.' : ''}`,
    })
    load()
  }

  const nameOf = (id: string) => trainers.find((t) => t.id === id)?.full_name ?? (id === profile?.id ? profile.full_name : '—')
  const monthHours = mine.reduce((s, x) => s + (x.clock_out ? Number(x.hours) : 0), 0)

  return (
    <>
      <PageHeader title="Turnos" subtitle="Cada entrenador marca al llegar y al salir con su PIN." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Marcar entrada o salida">
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field label="Entrenador">
              <Select value={trainerId} onChange={(e) => { setTrainerId(e.target.value); setMsg(null) }}>
                <option value="">Escoge tu nombre</option>
                {trainers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
              </Select>
            </Field>
            <Field label="PIN">
              <PasswordInput inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
            </Field>
            {msg && <Alert kind={msg.ok ? 'success' : 'error'}>{msg.text}</Alert>}
            <Button type="submit" loading={busy} className="w-full min-h-12 text-base">Marcar</Button>
            {trainers.length === 0 && <p className="text-xs text-muted">Todavía no hay personas con rol Entrenador. Créalos en Personal.</p>}
          </form>
        </Card>

        <Card title="En turno ahora">
          {!open ? <Spinner /> : open.length === 0 ? <p className="text-sm text-muted">Nadie en turno.</p> : (
            <ul className="divide-y divide-line/60 text-sm">
              {open.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="text-silver">{nameOf(s.trainer_id)}</span>
                  <span className="flex items-center gap-2 text-muted">
                    {s.needs_review && <Badge tone="danger">Más de 12 h</Badge>}
                    desde {formatTime(s.clock_in)}{s.shift_date !== today && ` del ${formatDate(s.shift_date)}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {profile?.role === 'trainer' && (
        <Card title="Mis turnos de este mes" className="mt-5" actions={<span className="text-sm text-silver">{formatHours(monthHours)}</span>}>
          {mine.length === 0 ? <p className="text-sm text-muted">Sin turnos este mes.</p> : (
            <ul className="divide-y divide-line/60 text-sm">
              {mine.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="text-silver">{formatDate(s.shift_date)}</span>
                  <span className="text-muted">{formatTime(s.clock_in)} → {s.clock_out ? formatTime(s.clock_out) : 'en curso'} · {formatHours(s.hours)}{s.auto_closed && !s.reviewed && ' · cierre automático'}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </>
  )
}
