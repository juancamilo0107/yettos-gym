import { useState, type FormEvent } from 'react'
import { Alert, Button, Field, Input } from './ui'
import { errorMessage, supabase } from '../lib/supabase'

export function PasswordForm({ onDone }: { onDone: () => void }) {
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (p1.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.')
    if (p1 !== p2) return setError('Las contraseñas no coinciden.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: p1 })
    if (error) {
      setBusy(false)
      return setError(errorMessage(error))
    }
    await supabase.rpc('mark_password_changed')
    setBusy(false)
    setP1('')
    setP2('')
    onDone()
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Nueva contraseña" hint="Mínimo 8 caracteres.">
        <Input type="password" value={p1} onChange={(e) => setP1(e.target.value)} autoComplete="new-password" />
      </Field>
      <Field label="Repite la contraseña">
        <Input type="password" value={p2} onChange={(e) => setP2(e.target.value)} autoComplete="new-password" />
      </Field>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" loading={busy}>Guardar contraseña</Button>
    </form>
  )
}
