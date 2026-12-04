import { Badge } from './ui'
import type { MemberStatus } from '../lib/types'

const LABEL: Record<MemberStatus, string> = {
  active: 'Activo',
  expired: 'Vencido',
  day_pass: 'Rutina del día',
  none: 'Sin membresía',
}

const TONE: Record<MemberStatus, 'income' | 'danger' | 'accent' | 'neutral'> = {
  active: 'income',
  expired: 'danger',
  day_pass: 'accent',
  none: 'neutral',
}

export function MemberStatusBadge({ status }: { status: MemberStatus }) {
  return <Badge tone={TONE[status]}>{LABEL[status]}</Badge>
}
