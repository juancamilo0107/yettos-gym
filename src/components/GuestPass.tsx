import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Alert, Button, Card, Field, Input, Modal } from './ui'
import { errorMessage, supabase } from '../lib/supabase'
import { formatDate } from '../lib/format'

interface Pass { id: string; guest_name: string; guest_phone: string | null; pass_date: string; month: string; status: 'active' | 'voided'; void_reason: string | null }

/** Amigo gratis: un usuario con plan mensual al día puede traer un amigo gratis una vez por mes. */
export function GuestPassCard({ memberId, active, today, canVoid }: { memberId: string; active: boolean; today: string; canVoid: boolean }) {
  const [passes, setPasses] = useState<Pass[] | null>(null)
  const [open, setOpen] = useState(false)
  const [voiding, setVoiding] = useState<Pass | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.from('guest_passes').select('*').eq('member_id', memberId).order('pass_date', { ascending: false }).limit(12)
    setPasses((data as Pass[]) ?? [])
  }, [memberId])
  useEffect(() => { load() }, [load])

  const month = today.slice(0, 7) + '-01'
  const thisMonth = passes?.find((p) => p.month === month && p.status === 'active')

  return (
    <Card title="Amigo gratis" className="lg:col-span-1">
      <div className="space-y-3 text-sm">
        {thisMonth ? (
          <p className="text-silver">Este mes ya trajo a <strong>{thisMonth.guest_name}</strong> el {formatDate(thisMonth.pass_date)}.</p>
        ) : active ? (
          <>
            <p className="text-muted">Puede traer un amigo gratis este mes.</p>
            <Button className="w-full" onClick={() => setOpen(true)}>Registrar amigo gratis</Button>
          </>
        ) : (
          <p className="text-muted">El amigo gratis es solo para usuarios con plan mensual al día (no aplica a quincena ni tiquetera).</p>
        )}
        {passes && passes.length > 0 && (
          <ul className="divide-y divide-line/60 border-t border-line/60 pt-1">
            {passes.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                <span className={p.status === 'voided' ? 'text-muted line-through' : 'text-silver'}>
                  {formatDate(p.pass_date)} · {p.guest_name}{p.guest_phone ? ` · ${p.guest_phone}` : ''}
                </span>
                {canVoid && p.status === 'active' && <Button variant="ghost" onClick={() => setVoiding(p)}>Anular</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {open && <GiveDialog memberId={memberId} onClose={() => setOpen(false)} onDone={() => { setOpen(false); load() }} />}
      {voiding && <VoidDialog pass={voiding} onClose={() => setVoiding(null)} onDone={() => { setVoiding(null); load() }} />}
    </Card>
  )
}

export function GiveDialog({ memberId, onClose, onDone }: { memberId: string; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (name.trim().length < 2) return setError('Escribe el nombre del amigo.')
    setBusy(true)
    const { error } = await supabase.rpc('give_guest_pass', { p_member_id: memberId, p_guest_name: name.trim(), p_guest_phone: phone || null })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    onDone()
  }
  return (
    <Modal title="Amigo gratis" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nombre del amigo"><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label="Celular del amigo" hint="Sirve para invitarlo después a inscribirse."><Input value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric" /></Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Registrar</Button>
        </div>
      </form>
    </Modal>
  )
}

function VoidDialog({ pass, onClose, onDone }: { pass: Pass; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.rpc('void_guest_pass', { p_id: pass.id, p_reason: reason })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    onDone()
  }
  return (
    <Modal title="Anular amigo gratis" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">{pass.guest_name}, {formatDate(pass.pass_date)}. Al anularlo, el usuario puede volver a usar el amigo gratis este mes.</p>
        <Field label="Motivo"><Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="danger" loading={busy}>Anular</Button>
        </div>
      </form>
    </Modal>
  )
}
