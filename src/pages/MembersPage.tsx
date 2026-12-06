import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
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

  useEffect(() => {
    let cancelled = false
    const t = setTimeout(async () => {
      let q = supabase
        .from('member_summary')
        .select('*')
        .order('first_names')
        .order('last_names')
        .limit(LIMIT)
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
  }, [query, frontDesk])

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
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <Card>
        {!members ? (
          <Spinner />
        ) : members.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">
            {query ? 'No hay usuarios que coincidan con la búsqueda.' : 'Todavía no hay usuarios registrados.'}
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
        {members && members.length === LIMIT && (
          <p className="mt-3 text-center text-xs text-muted">Se muestran los primeros {LIMIT}. Escribe en el buscador para encontrar a alguien.</p>
        )}
      </Card>
    </>
  )
}
