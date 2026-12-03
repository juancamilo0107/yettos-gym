import { useAuth } from '../auth/AuthProvider'
import { Brand } from '../components/Logo'
import { PasswordForm } from '../components/PasswordForm'

export default function ChangePasswordPage({ forced = false }: { forced?: boolean }) {
  const { refreshProfile, clearRecovery, signOut, recovering } = useAuth()
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Brand />
        </div>
        <div className="space-y-4 rounded-2xl border border-line bg-card p-6">
          <h1 className="font-display text-2xl font-bold tracking-wide text-silver uppercase">Crea tu contraseña</h1>
          <p className="text-sm text-muted">
            {recovering
              ? 'Escribe tu nueva contraseña.'
              : forced
                ? 'Por seguridad, cambia la contraseña temporal antes de continuar.'
                : 'Escribe tu nueva contraseña.'}
          </p>
          <PasswordForm
            onDone={async () => {
              clearRecovery()
              await refreshProfile()
            }}
          />
          <button onClick={signOut} className="w-full text-center text-xs text-muted hover:text-silver">Cerrar sesión</button>
        </div>
      </div>
    </div>
  )
}
