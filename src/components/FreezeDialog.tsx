import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Button, Field, Input, Modal, Select, Textarea } from './ui'
import { AuthorizeDialog } from './AuthorizeDialog'
import { errorMessage, supabase } from '../lib/supabase'
import { formatDate } from '../lib/format'
import { isManager } from '../nav'

/** Congelar la membresía por viaje o incapacidad. Recepción necesita autorización del Dueño. */
export function FreezeDialog({ memberId, memberName, today, onClose, onDone }: {
  memberId: string
  memberName: string
  today: string
  onClose: () => void
  onDone: () => void
}) {
  const { profile } = useAuth()
  const direct = isManager(profile?.role)
  const [start, setStart] = useState(today)
  const [days, setDays] = useState('')
  const [type, setType] = useState<'viaje' | 'incapacidad'>('viaje')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState(false)

  const n = Number(days)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (!start || start < today) return setError('La fecha de inicio no puede ser pasada.')
    if (!Number.isInteger(n) || n < 1) return setError('Escribe cuántos días se congela.')
    if (notes.trim().length < 5) return setError('Escribe el motivo (ej.: viaje a Bogotá, incapacidad médica).')
    if (!direct) return setAsk(true)
    setBusy(true)
    const { error } = await supabase.rpc('freeze_membership', { p_member_id: memberId, p_start: start, p_days: n, p_reason_type: type, p_notes: notes })
    if (error) {
      setBusy(false)
      return setError(errorMessage(error))
    }
    onDone()
  }

  if (ask) {
    return (
      <AuthorizeDialog
        kind="freeze"
        payload={{ member_id: memberId, start_date: start, days: n, reason_type: type }}
        title="Autorizar congelamiento"
        description={`Congelar a ${memberName} ${n} días desde el ${formatDate(start)} (${type}).`}
        defaultReason={notes}
        onClose={() => setAsk(false)}
        onDone={() => onDone()}
      />
    )
  }

  return (
    <Modal title="Congelar membresía" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">El vencimiento se corre los días congelados. {!direct && 'Necesita autorización del Dueño.'}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Desde"><Input type="date" value={start} min={today} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Días"><Input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, '').slice(0, 3))} /></Field>
        </div>
        <Field label="Tipo">
          <Select value={type} onChange={(e) => setType(e.target.value as 'viaje' | 'incapacidad')}>
            <option value="viaje">Viaje</option>
            <option value="incapacidad">Incapacidad</option>
          </Select>
        </Field>
        <Field label="Motivo"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>{direct ? 'Congelar' : 'Pedir autorización'}</Button>
        </div>
      </form>
    </Modal>
  )
}
