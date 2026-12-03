import { useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Card, PageHeader } from '../components/ui'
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
      </div>
    </>
  )
}
