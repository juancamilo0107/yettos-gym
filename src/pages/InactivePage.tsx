import { useAuth } from '../auth/AuthProvider'
import { Button } from '../components/ui'

export default function InactivePage() {
  const { signOut } = useAuth()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center">
      <p className="text-silver">Tu usuario está desactivado. Habla con el administrador del gimnasio.</p>
      <Button variant="secondary" onClick={signOut}>Cerrar sesión</Button>
    </div>
  )
}
