import { useAuth } from '../auth/AuthProvider'
import { Card, PageHeader } from '../components/ui'

export default function HomePage() {
  const { profile } = useAuth()
  const first = profile?.full_name.split(' ')[0] ?? ''
  return (
    <>
      <PageHeader title={`Hola, ${first}`} subtitle="Yettos Gym · Salud y Vida" />
      <Card>
        <p className="text-sm text-muted">
          El tablero con socios activos, vencimientos e ingresos aparecerá aquí cuando se habiliten los módulos de socios y cobros.
        </p>
      </Card>
    </>
  )
}
