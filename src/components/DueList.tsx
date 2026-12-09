import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Button } from './ui'
import { MemberStatusBadge } from './MemberStatus'
import { errorMessage, supabase } from '../lib/supabase'
import { formatDate, formatDateTime, formatMoney } from '../lib/format'
import { fillTemplate, waLink } from '../lib/whatsapp'
import { canCharge, canEditMembers } from '../nav'
import type { GymSettings, MemberSummary, PaymentMethod, Plan } from '../lib/types'

interface Reminder {
  member_id: string
  due_date: string
  prepared_by: string
  prepared_at: string
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000)
}

export function dueLabel(due: string, today: string) {
  const d = daysBetween(today, due)
  if (d === 0) return 'Vence hoy'
  if (d === 1) return 'Vence mañana'
  if (d > 1) return `Vence en ${d} días`
  if (d === -1) return 'Venció ayer'
  return `Venció hace ${-d} días`
}

/** Tabla de usuarios por vencimiento con botones de Renovar y WhatsApp. */
export function DueList({ members, today, emptyText }: { members: MemberSummary[]; today: string; emptyText: string }) {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const frontDesk = canEditMembers(profile?.role)
  const [ctx, setCtx] = useState<{ settings: GymSettings; methods: PaymentMethod[]; plans: Plan[] } | null>(null)
  const [balances, setBalances] = useState<Record<string, number>>({})
  const [reminders, setReminders] = useState<Reminder[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  const ids = members.map((m) => m.id).join(',')

  useEffect(() => {
    if (!frontDesk) return
    Promise.all([
      supabase.from('gym_settings').select('*').eq('id', 1).single(),
      supabase.from('payment_methods').select('*').eq('active', true).order('sort_order'),
      supabase.from('plans').select('*'),
      supabase.from('profiles').select('id, full_name'),
    ]).then(([s, m, p, pr]) => {
      if (s.data) setCtx({ settings: s.data as GymSettings, methods: (m.data as PaymentMethod[]) ?? [], plans: (p.data as Plan[]) ?? [] })
      setNames(Object.fromEntries(((pr.data as { id: string; full_name: string }[]) ?? []).map((x) => [x.id, x.full_name])))
    })
  }, [frontDesk])

  useEffect(() => {
    if (!frontDesk || !ids) return
    const list = ids.split(',')
    supabase.from('member_balances').select('member_id, balance').in('member_id', list).then(({ data }) => {
      setBalances(Object.fromEntries(((data as { member_id: string; balance: string }[]) ?? []).map((x) => [x.member_id, Number(x.balance)])))
    })
    supabase.from('reminders').select('member_id, due_date, prepared_by, prepared_at').in('member_id', list).order('prepared_at', { ascending: false })
      .then(({ data }) => setReminders((data as Reminder[]) ?? []))
  }, [ids, frontDesk])

  function lastReminder(m: MemberSummary) {
    return reminders.find((r) => r.member_id === m.id && r.due_date === m.due_date)
  }

  async function sendWhatsApp(m: MemberSummary) {
    if (!ctx || !m.due_date) return
    setError('')
    const plan = ctx.plans.find((p) => p.name === m.last_plan && p.active)
    const text = fillTemplate(ctx.settings.whatsapp_template, {
      firstName: m.first_names.split(' ')[0],
      plan: m.last_plan ?? '',
      dueDate: m.due_date,
      price: plan?.price ?? null,
    }, ctx.methods)
    // Se abre primero (los navegadores bloquean ventanas abiertas después de esperar).
    if (!m.phone) return
    window.open(waLink(m.phone, text), '_blank', 'noopener')
    const { data, error } = await supabase
      .from('reminders')
      .insert({ member_id: m.id, due_date: m.due_date, days_before: daysBetween(today, m.due_date), message: text })
      .select('member_id, due_date, prepared_by, prepared_at')
      .single()
    if (error) setError(`Se abrió WhatsApp, pero no se pudo registrar el recordatorio: ${errorMessage(error)}`)
    else setReminders([data as Reminder, ...reminders])
  }

  if (members.length === 0) return <p className="py-6 text-center text-sm text-muted">{emptyText}</p>

  return (
    <>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <ul className="divide-y divide-line/60">
        {members.map((m) => {
          const rem = lastReminder(m)
          const overdue = m.due_date !== null && m.due_date <= today
          return (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <button type="button" onClick={() => navigate(`/socios/${m.id}`)} className="min-w-0 text-left">
                <div className="truncate font-medium text-silver hover:text-accent">{m.first_names} {m.last_names}</div>
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                  <span>{m.last_plan}</span>
                  {m.due_date && <span className={overdue ? 'text-danger' : ''}>· {dueLabel(m.due_date, today)} ({formatDate(m.due_date)})</span>}
                  {frontDesk && balances[m.id] > 0 && <span className="font-semibold text-danger">· Saldo {formatMoney(balances[m.id])}</span>}
                </div>
                {rem && <div className="text-xs text-income">Recordatorio preparado por {names[rem.prepared_by] ?? '—'} · {formatDateTime(rem.prepared_at)}</div>}
              </button>
              <div className="flex items-center gap-2">
                <MemberStatusBadge status={m.status} />
                {canCharge(profile?.role) && <Button variant="secondary" onClick={() => navigate(`/socios/${m.id}/cobrar`)}>Renovar</Button>}
                {frontDesk && (
                  <>
                    <Button variant="whatsapp" onClick={() => sendWhatsApp(m)} disabled={!ctx || !m.phone} title={m.phone ? undefined : 'Sin teléfono registrado'}>WhatsApp</Button>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </>
  )
}
