import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Button, Card, Input, PageHeader, Spinner } from '../components/ui'
import { Icon } from '../components/Icon'
import { errorMessage, supabase } from '../lib/supabase'
import { docText, formatDate, formatMoney, joinParts, normalizeSearch } from '../lib/format'
import { ageOn, useToday } from '../lib/today'
import { canEditMembers } from '../nav'
import type { MemberSummary } from '../lib/types'
import { MemberStatusBadge } from '../components/MemberStatus'

const LIMIT = 50

export default function MembersPage() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const today = useToday()
  const [query, setQuery] = useState('')
  const [members, setMembers] = useState<MemberSummary[] | null>(null)
  const [balances, setBalances] = useState<Record<string, number>>({})
  const frontDesk = canEditMembers(profile?.role)
  const [error, setError] = useState('')
  const [params, setParams] = useSearchParams()
  const onlyDebt = frontDesk && params.get('saldo') === '1'
  const debtTotal = onlyDebt ? Object.values(balances).reduce((a, b) => a + b, 0) : 0

  useEffect(() => {
    let cancelled = false
    const t = setTimeout(async () => {
      let debts: Record<string, number> | null = null
      if (onlyDebt) {
        const { data: b, error: be } = await supabase.from('member_balances').select('member_id, balance')
        if (cancelled) return
        if (be) return setError(errorMessage(be))
        debts = Object.fromEntries(((b as { member_id: string; balance: string }[]) ?? []).map((x) => [x.member_id, Number(x.balance)]))
      }
      let q = supabase
        .from('member_summary')
        .select('*')
        .order('first_names')
        .order('last_names')
      q = debts ? q.in('id', Object.keys(debts).length ? Object.keys(debts) : ['00000000-0000-0000-0000-000000000000']) : q.limit(LIMIT)
      // Cada palabra debe aparecer en el nombre, apellido o documento (sin importar tildes).
      for (const word of normalizeSearch(query).split(/\s+/).filter(Boolean)) {
        q = q.ilike('search_text', `%${word.replace(/[%_\\]/g, '')}%`)
      }
      const { data, error } = await q
      if (cancelled) return
      if (error) return setError(errorMessage(error))
      setError('')
      const list = data as MemberSummary[]
      setMembers(list)
      if (debts) {
        setBalances(debts)
        return
      }
      // El saldo solo lo ve quien maneja dinero (no el Entrenador).
      if (frontDesk && list.length) {
        const { data: b } = await supabase.from('member_balances').select('member_id, balance').in('member_id', list.map((m) => m.id))
        if (!cancelled) setBalances(Object.fromEntries(((b as { member_id: string; balance: string }[]) ?? []).map((x) => [x.member_id, Number(x.balance)])))
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [query, frontDesk, onlyDebt])

  return (
    <>
      <PageHeader
        title="Usuarios"
        actions={frontDesk && (
          <Button onClick={() => navigate('/socios/nuevo')}><Icon name="plus" className="h-4 w-4" /> Nuevo usuario</Button>
        )}
      />
      <div className="relative mb-4">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-muted" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre o documento"
          className="min-h-12 pl-10 text-base"
          autoFocus
          aria-label="Buscar usuario"
        />
      </div>
      {frontDesk && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Button variant={onlyDebt ? 'primary' : 'secondary'} onClick={() => setParams(onlyDebt ? {} : { saldo: '1' })}>
            {onlyDebt ? 'Ver todos' : 'Solo los que deben'}
          </Button>
          {onlyDebt && members && (
            <span className="text-sm text-muted">{members.length} {members.length === 1 ? 'usuario debe' : 'usuarios deben'} · Total <span className="font-semibold text-danger">{formatMoney(debtTotal)}</span></span>
          )}
        </div>
      )}
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <Card>
        {!members ? (
          <Spinner />
        ) : members.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">
            {onlyDebt ? 'Nadie tiene saldo pendiente.' : query ? 'No hay usuarios que coincidan con la búsqueda.' : 'Todavía no hay usuarios registrados.'}
          </p>
        ) : (
          <ul className="-my-2 divide-y divide-line/60">
            {members.map((m) => {
              const age = today ? ageOn(m.birth_date, today) : null
              const minorNoGuardian = age !== null && age < 18 && !m.guardian_name
              return (
                <li key={m.id}>
                  <Link to={`/socios/${m.id}`} className="-mx-2 flex min-h-14 items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-card-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-silver">{m.first_names} {m.last_names}</div>
                      <div className="text-xs text-muted">
                        {joinParts([docText(m), m.phone]) || 'Faltan datos'}
                        {age !== null && <> · {age} años</>}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                      <div className="flex items-center gap-2">
                        {minorNoGuardian && <span className="text-xs text-danger">Menor sin acudiente</span>}
                        <MemberStatusBadge status={m.status} />
                      </div>
                      {m.due_date && <span className={`text-xs ${m.status === 'expired' ? 'text-danger' : 'text-muted'}`}>{m.status === 'expired' ? 'Venció' : 'Vence'} {formatDate(m.due_date)}</span>}
                      {balances[m.id] > 0 && <span className="text-xs font-semibold text-danger">Saldo {formatMoney(balances[m.id])}</span>}
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
        {!onlyDebt && members && members.length === LIMIT && (
          <p className="mt-3 text-center text-xs text-muted">Se muestran los primeros {LIMIT}. Escribe en el buscador para encontrar a alguien.</p>
        )}
      </Card>
    </>
  )
}
