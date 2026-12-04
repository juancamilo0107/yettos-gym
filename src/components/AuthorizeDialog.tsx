import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Alert, Button, Field, Modal, PasswordInput, Spinner, Textarea } from './ui'
import { errorMessage, supabase } from '../lib/supabase'
import type { AuthKind, AuthorizationRequest } from '../lib/types'

type Mode = 'pin' | 'remote'

/**
 * Pide la autorización del Dueño para Recepción: PIN en el mostrador o solicitud remota.
 * Las anulaciones y congelamientos se ejecutan en el servidor al aprobarse; el descuento
 * devuelve el id de la autorización para usarlo al cobrar.
 */
export function AuthorizeDialog({
  kind, payload, title, description, defaultReason = '', onClose, onDone,
}: {
  kind: AuthKind
  payload: Record<string, unknown>
  title: string
  description: string
  defaultReason?: string
  onClose: () => void
  onDone: (requestId: string, status: AuthorizationRequest['status']) => void
}) {
  const [mode, setMode] = useState<Mode>('pin')
  const [reason, setReason] = useState(defaultReason)
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<AuthorizationRequest | null>(null)
  const [ownerWa, setOwnerWa] = useState('')
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  useEffect(() => {
    supabase.from('gym_settings').select('owner_whatsapp').eq('id', 1).single()
      .then(({ data }) => setOwnerWa((data as { owner_whatsapp: string } | null)?.owner_whatsapp ?? ''))
  }, [])

  // Escucha la respuesta del Dueño al instante (Realtime) y, por si acaso, revisa cada 10 segundos.
  useEffect(() => {
    if (!pending || pending.status !== 'pending') return
    const id = pending.id
    const handle = (row: AuthorizationRequest) => {
      if (row.status === 'pending') return
      setPending(row)
      if (row.status === 'approved' || row.status === 'used') doneRef.current(row.id, row.status)
    }
    const channel = supabase
      .channel(`auth-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'authorization_requests', filter: `id=eq.${id}` },
        (p) => handle(p.new as AuthorizationRequest))
      .subscribe()
    const timer = setInterval(async () => {
      const { data } = await supabase.from('authorization_requests').select('*').eq('id', id).single()
      if (data) handle(data as AuthorizationRequest)
    }, 10_000)
    return () => {
      clearInterval(timer)
      supabase.removeChannel(channel)
    }
  }, [pending?.id, pending?.status]) // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (reason.trim().length < 5) return setError('Escribe el motivo.')
    setBusy(true)
    if (mode === 'pin') {
      if (!/^\d{4,6}$/.test(pin)) {
        setBusy(false)
        return setError('El PIN tiene de 4 a 6 números.')
      }
      const { data, error } = await supabase.rpc('authorize_with_pin', { p_kind: kind, p_payload: payload, p_reason: reason, p_pin: pin })
      setBusy(false)
      if (error) return setError(errorMessage(error))
      const r = data as { ok: boolean; error?: string; request_id?: string; status?: AuthorizationRequest['status'] }
      if (!r.ok) {
        setPin('')
        return setError(r.error ?? 'No se pudo autorizar.')
      }
      onDone(r.request_id!, r.status!)
    } else {
      const { data, error } = await supabase.rpc('request_authorization', { p_kind: kind, p_payload: payload, p_reason: reason })
      if (error) {
        setBusy(false)
        return setError(errorMessage(error))
      }
      const { data: row } = await supabase.from('authorization_requests').select('*').eq('id', data as string).single()
      setBusy(false)
      setPending(row as AuthorizationRequest)
    }
  }

  async function cancel() {
    if (pending?.status === 'pending') await supabase.rpc('cancel_authorization', { p_id: pending.id })
    onClose()
  }

  if (pending) {
    const base = `${location.origin}${location.pathname}#/autorizaciones`
    const msg = `Hola, en Yettos Gym hay una solicitud de autorización pendiente:\n${pending.summary}\nMotivo: ${pending.reason}\n\nÁbrela aquí: ${base}`
    return (
      <Modal title={title} onClose={cancel}>
        <div className="space-y-4">
          <p className="text-sm text-silver">{pending.summary}</p>
          {pending.status === 'pending' && (
            <>
              <div className="rounded-lg border border-line bg-bg p-3"><Spinner label="Esperando la respuesta del Dueño…" /></div>
              <p className="text-xs text-muted">Puedes dejar esta ventana abierta. Cuando la apruebe, se completa sola.</p>
              {ownerWa ? (
                <a href={`https://wa.me/57${ownerWa}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" className="block">
                  <Button type="button" variant="whatsapp" className="w-full">Avisarle al Dueño por WhatsApp</Button>
                </a>
              ) : (
                <p className="text-xs text-muted">Configura el WhatsApp del Dueño en Configuración para avisarle desde aquí.</p>
              )}
            </>
          )}
          {pending.status === 'rejected' && <Alert>El Dueño rechazó la solicitud.{pending.decision_note && ` ${pending.decision_note}`}</Alert>}
          {pending.status === 'cancelled' && <Alert>La solicitud se canceló.</Alert>}
          <div className="flex justify-end">
            <Button type="button" variant="secondary" onClick={cancel}>{pending.status === 'pending' ? 'Cancelar solicitud' : 'Cerrar'}</Button>
          </div>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">{description}</p>
        <div className="grid grid-cols-2 gap-2" role="tablist">
          {([['pin', 'PIN en el mostrador'], ['remote', 'Pedir al Dueño']] as const).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => { setMode(m); setError('') }}
              className={`min-h-11 rounded-lg border px-3 text-sm ${mode === m ? 'border-accent bg-accent/10 font-semibold text-accent' : 'border-line text-muted hover:text-silver'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <Field label="Motivo"><Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        {mode === 'pin' ? (
          <Field label="PIN del Dueño" hint="Lo escribe el Dueño. Después de 5 intentos fallidos se bloquea 15 minutos.">
            <PasswordInput inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
          </Field>
        ) : (
          <p className="text-xs text-muted">El Dueño la verá en su celular, en Autorizaciones, y la aprueba o la rechaza. No se hace nada hasta que la apruebe.</p>
        )}
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>{mode === 'pin' ? 'Autorizar' : 'Enviar solicitud'}</Button>
        </div>
      </form>
    </Modal>
  )
}

