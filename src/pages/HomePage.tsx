import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Badge, Card, PageHeader, Spinner } from '../components/ui'
import { DueList } from '../components/DueList'
import { errorMessage, supabase } from '../lib/supabase'
import { formatMoney } from '../lib/format'
import { canEditMembers, isManager } from '../nav'
import { DaySummary } from '../components/DaySummary'
import type { MemberSummary, Product } from '../lib/types'

interface Stats {
  today: string
  active_members: number
  due_today: number
  due_soon: number
  due_soon_days: number
  expired: number
  active_goal: number | null
  income_month?: number
  sales_month?: number
  pending_balance?: number
  members_with_balance?: number
  income_goal?: number | null
}

function addDays(iso: string, n: number) {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

export default function HomePage() {
  const { profile } = useAuth()
  const frontDesk = canEditMembers(profile?.role)
  const [stats, setStats] = useState<Stats | null>(null)
  const [upcoming, setUpcoming] = useState<MemberSummary[] | null>(null)
  const [error, setError] = useState('')
  const [pendingAuth, setPendingAuth] = useState(0)
  const [cashOpen, setCashOpen] = useState<boolean | null>(null)
  const [lowStock, setLowStock] = useState<Product[] | null>(null)

  useEffect(() => {
    if (isManager(profile?.role)) {
      supabase.from('authorization_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending')
        .then(({ count }) => setPendingAuth(count ?? 0))
    }
    // Todo el equipo (también los entrenadores) puede abrir la caja.
    supabase.from('cash_sessions').select('id').eq('status', 'open').maybeSingle().then(({ data }) => setCashOpen(Boolean(data)))
    if (canEditMembers(profile?.role)) {
      supabase.from('products').select('*').eq('active', true).eq('is_service', false).order('stock').order('name')
        .then(({ data }) => setLowStock(((data as Product[]) ?? []).filter((p) => p.stock <= p.min_stock)))
    }
    ;(async () => {
      const { data, error } = await supabase.rpc('dashboard_stats')
      if (error) return setError(errorMessage(error))
      const s = data as Stats
      setStats(s)
      const { data: m, error: e2 } = await supabase
        .from('member_summary')
        .select('*')
        .gte('due_date', s.today)
        .lte('due_date', addDays(s.today, Math.max(s.due_soon_days, 7)))
        .order('due_date')
        .limit(30)
      if (e2) return setError(errorMessage(e2))
      setUpcoming(m as MemberSummary[])
    })()
  }, [profile?.role])

  const first = profile?.full_name.split(' ')[0] ?? ''
  if (error) return <Alert>{error}</Alert>
  if (!stats) return <Spinner />
  const month = MONTHS[Number(stats.today.slice(5, 7)) - 1]

  return (
    <>
      <PageHeader title={`Hola, ${first}`} subtitle="Yettos Gym · Salud y Vida" />
      {pendingAuth > 0 && (
        <Link to="/autorizaciones" className="mb-4 block rounded-xl border border-accent/50 bg-accent/10 p-4 text-sm font-semibold text-accent">
          Tienes {pendingAuth === 1 ? '1 solicitud' : `${pendingAuth} solicitudes`} de autorización pendiente{pendingAuth === 1 ? '' : 's'}. Toca para revisar.
        </Link>
      )}
      {cashOpen === false && (
        <Link to="/caja" className="fx glass mb-4 block rounded-2xl p-4 text-sm text-muted hover:text-silver">
          La caja está cerrada. <span className="text-accent">Ábrela</span> para poder cobrar.
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Usuarios activos" value={stats.active_members} to="/socios" goal={stats.active_goal} />
        <Stat label="Vencen hoy" value={stats.due_today} to="/vencimientos" tone={stats.due_today > 0 ? 'accent' : undefined} />
        <Stat label={`Próximos ${stats.due_soon_days} días`} value={stats.due_soon} to="/vencimientos" />
        <Stat label="Vencidos" value={stats.expired} to="/vencimientos" tone={stats.expired > 0 ? 'danger' : undefined} />
      </div>

      {frontDesk && stats.income_month !== undefined && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Stat
            label={`Ingresos de ${month}`}
            value={formatMoney(stats.income_month)}
            tone="income"
            goal={stats.income_goal ? Number(stats.income_goal) : null}
            current={Number(stats.income_month)}
            goalText={stats.income_goal ? `Meta ${formatMoney(stats.income_goal)}` : undefined}
            note={`Vendido en el mes: ${formatMoney(stats.sales_month ?? 0)}`}
          />
          <Stat
            label="Saldos pendientes"
            to="/socios?saldo=1"
            value={formatMoney(stats.pending_balance ?? 0)}
            tone={Number(stats.pending_balance) > 0 ? 'danger' : undefined}
            note={`${stats.members_with_balance ?? 0} usuarios deben`}
          />
        </div>
      )}

      <DaySummary today={stats.today} />

      {frontDesk && lowStock && (
        <Card
          title="Inventario"
          className="mt-5"
          actions={<Link to="/productos" className="text-sm text-accent hover:underline">Ver productos</Link>}
        >
          {lowStock.length === 0 ? (
            <p className="text-sm text-muted">Todo el inventario está bien. Ningún producto está por acabarse.</p>
          ) : (
            <>
              <p className="mb-3 text-sm text-danger">
                {lowStock.length === 1 ? '1 producto se está acabando' : `${lowStock.length} productos se están acabando`}. Toca para revisar y hacer pedido.
              </p>
              <ul className="-my-1 divide-y divide-white/[0.06]">
                {lowStock.map((p) => (
                  <li key={p.id}>
                    <Link to="/productos" className="flex items-center justify-between gap-3 py-2 text-sm hover:text-white">
                      <span className="min-w-0 truncate text-silver">{p.name}</span>
                      <span className="flex shrink-0 items-center gap-2">
                        <Badge tone="danger">{p.stock <= 0 ? 'Agotado' : 'Por acabarse'}</Badge>
                        <span className="text-right font-display text-lg font-semibold text-danger">{p.stock} <span className="text-xs font-normal text-muted">/ mín. {p.min_stock}</span></span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}

      <Card title="Próximos vencimientos" className="mt-5" actions={<Link to="/vencimientos" className="text-sm text-accent hover:underline">Ver todos</Link>}>
        {upcoming ? <DueList members={upcoming} today={stats.today} emptyText="Nadie vence en los próximos días." /> : <Spinner />}
      </Card>
    </>
  )
}

function Stat({ label, value, to, tone, goal, current, goalText, note }: {
  label: string
  value: ReactNode
  to?: string
  tone?: 'accent' | 'danger' | 'income'
  goal?: number | null
  current?: number
  goalText?: string
  note?: string
}) {
  const color = tone === 'accent' ? 'text-accent' : tone === 'danger' ? 'text-danger' : tone === 'income' ? 'text-income' : 'text-silver'
  const cur = current ?? (typeof value === 'number' ? value : 0)
  const pct = goal ? Math.min(100, Math.round((cur / goal) * 100)) : null
  const body = (
    <div className="fx glass h-full rounded-2xl p-4">
      <div className="text-xs tracking-wide text-muted uppercase">{label}</div>
      <div className={`mt-1 font-display text-3xl font-bold sm:text-4xl ${color}`} style={{ textShadow: '0 0 18px color-mix(in srgb, currentColor 35%, transparent)' }}>{value}</div>
      {pct !== null && (
        <div className="mt-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-gradient-to-r from-accent to-cyan shadow-[0_0_12px_rgb(255_138_43/0.7)]" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1 text-xs text-muted">{goalText ?? `Meta ${goal}`} · {pct}%</div>
        </div>
      )}
      {note && <div className="mt-1 text-xs text-muted">{note}</div>}
    </div>
  )
  return to ? <Link to={to} className="block">{body}</Link> : body
}
