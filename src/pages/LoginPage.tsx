import { useState, type FormEvent } from 'react'
import { Alert, Button, Field, Input, PasswordInput } from '../components/ui'
import { FullLogo } from '../components/Logo'
import { errorMessage, loginEmail, supabase } from '../lib/supabase'

export default function LoginPage() {
  const [user, setUser] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setInfo('')
    if (!user.trim() || !password) {
      setError('Escribe tu usuario y tu contraseña.')
      return
    }
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(user), password })
    setBusy(false)
    if (error) setError(errorMessage(error))
  }

  async function forgot() {
    setError('')
    setInfo('')
    const v = user.trim()
    if (!v.includes('@')) {
      setError('Para recuperar la contraseña escribe tu correo en el campo de usuario. Si no tienes correo registrado, pídele al administrador que te asigne una nueva contraseña.')
      return
    }
    setBusy(true)
    const redirectTo = window.location.origin + window.location.pathname
    const { error } = await supabase.auth.resetPasswordForEmail(v.toLowerCase(), { redirectTo })
    setBusy(false)
    if (error) setError(errorMessage(error))
    else setInfo('Si el correo está registrado, te llegará un enlace para crear una nueva contraseña.')
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6">
          <FullLogo width={200} />
          <p className="mt-2 text-center text-xs tracking-[0.3em] text-muted uppercase">Salud y Vida</p>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-line bg-card p-6" noValidate>
          <h1 className="font-display text-2xl font-bold tracking-wide text-silver uppercase">Iniciar sesión</h1>
          <Field label="Usuario">
            <Input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="tu usuario o correo" autoFocus />
          </Field>
          <Field label="Contraseña">
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </Field>
          {error && <Alert>{error}</Alert>}
          {info && <Alert kind="success">{info}</Alert>}
          <Button type="submit" loading={busy} className="w-full">Entrar</Button>
          <button type="button" onClick={forgot} className="w-full text-center text-xs text-muted hover:text-silver">
            ¿Olvidaste tu contraseña?
          </button>
        </form>
      </div>
    </div>
  )
}
