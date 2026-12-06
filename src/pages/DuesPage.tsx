import { useEffect, useMemo, useState } from 'react'
import { Alert, Card, Input, PageHeader, Select, Spinner } from '../components/ui'
import { DueList } from '../components/DueList'
import { errorMessage, supabase } from '../lib/supabase'
import { normalizeSearch } from '../lib/format'
import { fetchToday } from '../lib/today'
import type { MemberSummary } from '../lib/types'

function addDays(iso: string, n: number) {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

type Tab = { key: string; label: string; test: (due: string) => boolean; empty: string }

export default function DuesPage() {
  const [today, setToday] = useState<string | null>(null)
  const [days, setDays] = useState<number[]>([3, 2, 0])
  const [members, setMembers] = useState<MemberSummary[] | null>(null)
  const [tab, setTab] = useState('0')
  const [expiredRange, setExpiredRange] = useState('30')
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    ;(async () => {
      try {
        const t = await fetchToday()
        setToday(t)
        const [s, m] = await Promise.all([
          supabase.from('gym_settings').select('reminder_days').eq('id', 1).single(),
          supabase.from('member_summary').select('*').not('due_date', 'is', null).lte('due_date', addDays(t, 31)).order('due_date'),
        ])
        if (s.data) setDays((s.data as { reminder_days: number[] }).reminder_days)
        if (m.error) throw m.error
        setMembers(m.data as MemberSummary[])
      } catch (e) {
        setError(errorMessage(e))
      }
    })()
  }, [])

  const tabs: Tab[] = useMemo(() => {
    if (!today) return []
    const list: Tab[] = [...days].sort((a, b) => a - b).map((d) => ({
      key: String(d),
      label: d === 0 ? 'Vencen hoy' : d === 1 ? 'Vencen mañana' : `Vencen en ${d} días`,
      test: (due: string) => due === addDays(today, d),
      empty: d === 0 ? 'Nadie vence hoy.' : `Nadie vence en ${d} días.`,
    }))
    list.push({ key: 'next7', label: 'Próximos 7 días', test: (due) => due > today && due <= addDays(today, 7), empty: 'Nadie vence en los próximos 7 días.' })
    list.push({
      key: 'expired',
      label: 'Vencidos',
      test: (due) => due < today && (expiredRange === 'all' || due >= addDays(today, -Number(expiredRange))),
      empty: 'No hay usuarios vencidos en ese rango.',
    })
    return list
  }, [today, days, expiredRange])

  if (error) return <Alert>{error}</Alert>
  if (!members || !today) return <Spinner />

  const q = normalizeSearch(query)
  const filtered = (t: Tab) =>
    members.filter((m) => m.due_date && t.test(m.due_date) && (!q || normalizeSearch(`${m.first_names} ${m.last_names} ${m.doc_number ?? ''}`).includes(q)))
  const current = tabs.find((t) => t.key === tab) ?? tabs[0]
  const rows = filtered(current)
  if (current.key === 'expired') rows.sort((a, b) => (b.due_date ?? '').localeCompare(a.due_date ?? ''))

  return (
    <>
      <PageHeader title="Vencimientos" subtitle="El botón de WhatsApp abre el chat con el mensaje listo; no envía nada solo." />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist">
        {tabs.map((t) => {
          const n = filtered(t).length
          return (
            <button
              key={t.key}
              role="tab"
              aria-selected={t.key === current.key}
              onClick={() => setTab(t.key)}
              className={`min-h-10 rounded-lg border px-3 text-sm transition ${t.key === current.key ? 'border-accent bg-accent/10 font-semibold text-accent' : 'border-line text-muted hover:text-silver'}`}
            >
              {t.label} <span className={t.key === 'expired' && n > 0 ? 'text-danger' : ''}>({n})</span>
            </button>
          )
        })}
      </div>
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="min-w-56 flex-1"><Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filtrar por nombre o documento" aria-label="Filtrar" /></div>
        {current.key === 'expired' && (
          <div className="w-48">
            <Select value={expiredRange} onChange={(e) => setExpiredRange(e.target.value)} aria-label="Rango de vencidos">
              <option value="7">Últimos 7 días</option>
              <option value="30">Últimos 30 días</option>
              <option value="90">Últimos 90 días</option>
              <option value="all">Todos</option>
            </Select>
          </div>
        )}
      </div>
      <Card>
        <DueList members={rows} today={today} emptyText={current.empty} />
      </Card>
    </>
  )
}
