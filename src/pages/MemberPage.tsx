import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Badge, Button, Card, PageHeader, Spinner } from '../components/ui'
import { Icon } from '../components/Icon'
import { errorMessage, supabase } from '../lib/supabase'
import { formatDate, formatDateTime } from '../lib/format'
import { ageOn, useToday } from '../lib/today'
import { canEditMembers } from '../nav'
import { DOC_TYPES, type CustomField, type Member } from '../lib/types'

export default function MemberPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const today = useToday()
  const [member, setMember] = useState<Member | null>(null)
  const [fields, setFields] = useState<CustomField[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    supabase.from('members').select('*').eq('id', id!).maybeSingle().then(({ data, error }) => {
      if (error) setError(errorMessage(error))
      else if (!data) setError('No se encontró el socio.')
      else setMember(data as Member)
    })
    supabase.from('member_custom_fields').select('*').order('sort_order').order('label')
      .then(({ data }) => setFields((data as CustomField[]) ?? []))
  }, [id])

  if (error) return <Alert>{error}</Alert>
  if (!member) return <Spinner />

  const age = today ? ageOn(member.birth_date, today) : null
  const isMinor = age !== null && age < 18
  const docLabel = DOC_TYPES.find((d) => d.value === member.doc_type)?.label ?? member.doc_type
  const extras = fields.filter((f) => member.extra?.[f.id] !== undefined && member.extra?.[f.id] !== null && member.extra?.[f.id] !== '')

  return (
    <>
      <Link to="/socios" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-silver">
        <Icon name="back" className="h-4 w-4" /> Socios
      </Link>
      <PageHeader
        title={`${member.first_names} ${member.last_names}`}
        subtitle={`${member.doc_type} ${member.doc_number}`}
        actions={canEditMembers(profile?.role) && (
          <Button variant="secondary" onClick={() => navigate(`/socios/${member.id}/editar`)}>
            <Icon name="edit" className="h-4 w-4" /> Editar
          </Button>
        )}
      />

      {isMinor && !member.guardian_name && (
        <div className="mb-4"><Alert>Es menor de edad y no tiene acudiente registrado.</Alert></div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Membresía" className="lg:col-span-1">
          <div className="space-y-3">
            <Badge>Sin membresía</Badge>
            <p className="text-sm text-muted">El estado, la fecha de vencimiento y el historial de cobros aparecerán aquí cuando se habilite el módulo de cobros.</p>
          </div>
        </Card>

        <Card title="Datos" className="lg:col-span-2">
          <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
            <Item label="Documento">{docLabel} {member.doc_number}</Item>
            <Item label="Teléfono">
              <a href={`tel:${member.phone}`} className="text-silver hover:text-accent">{member.phone}</a>
            </Item>
            <Item label="Fecha de nacimiento">
              {formatDate(member.birth_date)}{age !== null && <span className="text-muted"> · {age} años</span>}
            </Item>
            <Item label="Registrado">{formatDateTime(member.created_at)}</Item>
            {member.notes && <div className="sm:col-span-2"><Item label="Observaciones"><span className="whitespace-pre-wrap">{member.notes}</span></Item></div>}
          </dl>
        </Card>

        {(member.guardian_name || member.guardian_doc || member.guardian_phone) && (
          <Card title="Acudiente" className="lg:col-span-1">
            <dl className="space-y-3 text-sm">
              {member.guardian_name && <Item label="Nombre">{member.guardian_name}</Item>}
              {member.guardian_doc && <Item label="Documento">{member.guardian_doc}</Item>}
              {member.guardian_phone && <Item label="Teléfono"><a href={`tel:${member.guardian_phone}`} className="hover:text-accent">{member.guardian_phone}</a></Item>}
            </dl>
          </Card>
        )}

        {extras.length > 0 && (
          <Card title="Otros datos" className="lg:col-span-2">
            <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
              {extras.map((f) => {
                const v = member.extra[f.id]
                const shown = f.field_type === 'boolean' ? (v ? 'Sí' : 'No') : f.field_type === 'date' ? formatDate(String(v)) : String(v)
                return <Item key={f.id} label={f.label}>{shown}</Item>
              })}
            </dl>
          </Card>
        )}
      </div>
    </>
  )
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs tracking-wide text-muted uppercase">{label}</dt>
      <dd className="mt-0.5 text-silver">{children}</dd>
    </div>
  )
}
