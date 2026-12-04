import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Button, Card, Field, PageHeader, PasswordInput } from '../components/ui'
import { errorMessage, supabase } from '../lib/supabase'
import { PasswordForm } from '../components/PasswordForm'
import { ROLE_LABEL } from '../lib/types'

export default function AccountPage() {
  const { profile, session } = useAuth()
  const [done, setDone] = useState(false)
  if (!profile) return null
  const email = session?.user.email ?? ''
  return (
    <>
      <PageHeader title="Mi cuenta" />
      <div className="grid gap-5 md:grid-cols-2">
        <Card title="Mis datos">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-muted">Nombre</dt><dd className="text-silver">{profile.full_name}</dd></div>
            <div><dt className="text-muted">Usuario</dt><dd className="text-silver">{profile.username}</dd></div>
            <div><dt className="text-muted">Rol</dt><dd className="text-silver">{ROLE_LABEL[profile.role]}</dd></div>
            {!email.endsWith('.invalid') && <div><dt className="text-muted">Correo</dt><dd className="text-silver">{email}</dd></div>}
          </dl>
        </Card>
        <Card title="Cambiar contraseña">
          <div className="space-y-4">
            {done && <Alert kind="success">Contraseña actualizada.</Alert>}
            <PasswordForm onDone={() => setDone(true)} />
          </div>
        </Card>
        {profile.role === 'owner' && <OwnerPinCard />}
        {profile.role === 'trainer' && <OwnerPinCard staffId={profile.id} />}
      </div>
    </>
  )
}

function OwnerPinCard({ staffId }: { staffId?: string } = {}) {
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [error, setError] = useState('')
  const [ok, setOk] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (staffId) {
      supabase.rpc('staff_pin_status').then(({ data }) =>
        setConfigured(Boolean(((data as { profile_id: string; configured: boolean }[]) ?? []).find((x) => x.profile_id === staffId)?.configured)))
    } else {
      supabase.rpc('owner_pin_status').then(({ data }) => setConfigured(Boolean((data as { configured: boolean } | null)?.configured)))
    }
  }, [staffId])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    setOk(false)
    if (!/^\d{4,6}$/.test(pin)) return setError('El PIN debe tener de 4 a 6 números.')
    if (pin !== pin2) return setError('Los dos PIN no coinciden.')
    setBusy(true)
    const { error } = staffId
      ? await supabase.rpc('set_staff_pin', { p_profile_id: staffId, p_pin: pin })
      : await supabase.rpc('set_owner_pin', { p_pin: pin })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    setPin('')
    setPin2('')
    setConfigured(true)
    setOk(true)
  }

  return (
    <Card title={staffId ? 'PIN para marcar turno' : 'PIN de autorización'}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">
          {staffId ? 'Con este PIN marcas tu entrada y salida en el dispositivo del gimnasio.' : 'Con este PIN autorizas en el mostrador descuentos, anulaciones y congelamientos de Recepción.'}
          {configured === false && ' Todavía no lo has configurado.'}
        </p>
        <Field label={configured ? 'PIN nuevo' : 'PIN'} hint="De 4 a 6 números.">
          <PasswordInput inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label="Repite el PIN">
          <PasswordInput inputMode="numeric" autoComplete="off" maxLength={6} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} />
        </Field>
        {error && <Alert>{error}</Alert>}
        {ok && <Alert kind="success">PIN guardado.</Alert>}
        <Button type="submit" loading={busy}>{configured ? 'Cambiar PIN' : 'Guardar PIN'}</Button>
      </form>
    </Card>
  )
}
