import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Button, Card, Input, PageHeader, Spinner } from '../components/ui'
import { Icon } from '../components/Icon'
import { MemberStatusBadge } from '../components/MemberStatus'
import { GiveDialog } from '../components/GuestPass'
import { errorMessage, supabase } from '../lib/supabase'
import { formatDate, formatMoney, formatTime, normalizeSearch } from '../lib/format'
import { useToday } from '../lib/today'
import { canEditMembers } from '../nav'
import type { MemberStatus, MemberSummary } from '../lib/types'

interface CheckResult {
  already: boolean
  name: string
  status: MemberStatus
  due_date: string | null
  frozen_until: string | null
  balance: number | null
  checked_in_at: string
  memberId: string
  entries_total?: number | null
  entries_left?: number | null
}

interface Row {
  id: string
  member_id: string
  checked_in_at: string
  member_status: MemberStatus
  members: { first_names: string; last_names: string; doc_number: string } | null
}

export default function AttendancePage() {
  const { profile } = useAuth()
  const frontDesk = canEditMembers(profile?.role)
  const today = useToday()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<MemberSummary[]>([])
  const [result, setResult] = useState<CheckResult | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  const [guestFor, setGuestFor] = useState<MemberSummary | null>(null)
  const [guestOk, setGuestOk] = useState('')
  const [busy, setBusy] = useState('')

  const loadToday = useCallback(async () => {
    if (!today) return
    const { data } = await supabase.from('attendance')
      .select('id, member_id, checked_in_at, member_status, members(first_names, last_names, doc_number)')
      .eq('check_date', today).eq('status', 'active').order('checked_in_at', { ascending: false })
    setRows((data as unknown as Row[]) ?? [])
  }, [today])

  useEffect(() => { loadToday() }, [loadToday])

  useEffect(() => {
    const words = normalizeSearch(query).split(/\s+/).filter(Boolean)
    if (!words.length) return setResults([])
    let cancelled = false
    const t = setTimeout(async () => {
      let q = supabase.from('member_summary').select('*').order('first_names').limit(8)
      for (const w of words) q = q.ilike('search_text', `%${w.replace(/[%_\\]/g, '')}%`)
      const { data } = await q
      if (!cancelled) setResults((data as MemberSummary[]) ?? [])
    }, 200)
    return () => { cancelled = true; clearTimeout(t) }
  }, [query])

  async function checkIn(m: MemberSummary) {
    if (busy) return
    setBusy(m.id)
    setError('')
    const { data, error } = await supabase.rpc('check_in', { p_member_id: m.id })
    setBusy('')
    if (error) return setError(errorMessage(error))
    setResult({ ...(data as Omit<CheckResult, 'memberId'>), memberId: m.id })
    setQuery('')
    setResults([])
    loadToday()
  }

  const bad = result && (result.status === 'expired' || result.status === 'none')
  const owes = result && result.balance !== null && Number(result.balance) > 0

  return (
    <>
      <PageHeader title="Asistencia" subtitle="Busca al usuario por nombre o documento y registra su entrada." actions={<ExportButton today={today} />} />
      <div className="relative mb-4">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-muted" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nombre o documento" className="min-h-12 pl-10 text-base" autoFocus aria-label="Buscar usuario" />
      </div>
      {results.length > 0 && (
        <Card className="mb-4">
          <ul className="-my-2 divide-y divide-line/60">
            {results.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <div className="truncate font-medium text-silver">{m.first_names} {m.last_names}</div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">{m.doc_number ?? ''} <MemberStatusBadge status={m.status} /></div>
                </div>
                <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                  <Button className="min-h-11" loading={busy === m.id} onClick={() => checkIn(m)}>Registrar entrada</Button>
                  {m.status === 'active' && <Button variant="secondary" className="min-h-9" onClick={() => { setGuestOk(''); setGuestFor(m) }}>Amigo gratis</Button>}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {guestOk && <div className="mb-4"><Alert kind="success">{guestOk}</Alert></div>}
      {guestFor && (
        <GiveDialog memberId={guestFor.id} onClose={() => setGuestFor(null)}
          onDone={() => { setGuestOk(`Amigo gratis registrado para ${guestFor.first_names} ${guestFor.last_names}.`); setGuestFor(null) }} />
      )}

      {result && (
        <div className={`mb-5 rounded-xl border p-5 ${bad ? 'border-danger/60 bg-danger/10' : owes ? 'border-accent/60 bg-accent/10' : 'border-income/50 bg-income/10'}`} role="status">
          <div className="font-display text-2xl font-bold text-silver uppercase">{result.name}</div>
          <div className={`mt-1 text-lg font-semibold ${bad ? 'text-danger' : 'text-income'}`}>
            {result.status === 'expired' && result.entries_total && result.entries_left === 0 ? 'Se le acabaron las entradas de la tiquetera'
              : result.status === 'expired' ? `Membresía vencida${result.due_date ? ` desde el ${formatDate(result.due_date)}` : ''}`
              : result.status === 'none' ? 'No tiene membresía'
                : result.status === 'day_pass' ? 'Rutina del día pagada'
                  : `Al día · vence el ${formatDate(result.due_date)}`}
          </div>
          {result.entries_total != null && result.status === 'active' && <div className="mt-1 text-lg font-semibold text-silver">Tiquetera: le quedan {result.entries_left} de {result.entries_total} entradas</div>}
          {result.frozen_until && <div className="mt-1 text-sm text-accent">Tiene la membresía congelada hasta el {formatDate(result.frozen_until)}.</div>}
          {owes && <div className="mt-1 text-lg font-semibold text-accent">Saldo pendiente {formatMoney(result.balance)}</div>}
          <div className="mt-2 text-sm text-muted">{result.already ? `Ya había entrado hoy a las ${formatTime(result.checked_in_at)}.` : `Entrada registrada a las ${formatTime(result.checked_in_at)}.`}</div>
          {frontDesk && (bad || owes) && (
            <Link to={`/socios/${result.memberId}/cobrar`} className="mt-3 inline-block"><Button>{bad ? 'Renovar' : 'Cobrar saldo'}</Button></Link>
          )}
        </div>
      )}

      <Card title={`Entradas de hoy${rows ? ` (${rows.length})` : ''}`}>
        {!rows ? <Spinner /> : rows.length === 0 ? <p className="text-sm text-muted">Nadie ha entrado hoy.</p> : (
          <ul className="divide-y divide-line/60 text-sm">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                <Link to={`/socios/${r.member_id}`} className="min-w-0 truncate text-silver hover:text-accent">{r.members?.first_names} {r.members?.last_names}</Link>
                <span className="flex shrink-0 items-center gap-2 text-muted">
                  {(r.member_status === 'expired' || r.member_status === 'none') && <MemberStatusBadge status={r.member_status} />}
                  {formatTime(r.checked_in_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}

const STATUS_TEXT: Record<string, string> = { active: 'Al día', expired: 'Vencida', day_pass: 'Rutina del día', none: 'Sin membresía' }

function ExportButton({ today }: { today: string | null }) {
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)

  async function download() {
    if (!from || !to) return
    setBusy(true)
    const { data } = await supabase.from('attendance')
      .select('check_date, checked_in_at, member_status, members(first_names, last_names, doc_type, doc_number)')
      .gte('check_date', from).lte('check_date', to).eq('status', 'active').order('checked_in_at').limit(20000)
    setBusy(false)
    type R = { check_date: string; checked_in_at: string; member_status: string; members: { first_names: string; last_names: string; doc_type: string; doc_number: string } | null }
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const lines = [['Fecha', 'Hora', 'Nombres', 'Apellidos', 'Documento', 'Estado'].join(';')]
    for (const r of (data as unknown as R[]) ?? []) {
      lines.push([r.check_date, formatTime(r.checked_in_at), r.members?.first_names ?? '', r.members?.last_names ?? '',
        `${r.members?.doc_type ?? ''} ${r.members?.doc_number ?? ''}`, STATUS_TEXT[r.member_status] ?? r.member_status].map(esc).join(';'))
    }
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `asistencia_${from}_a_${to}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  if (!open) return <Button variant="secondary" onClick={() => { setOpen(true); setFrom(today ?? ''); setTo(today ?? '') }}>Exportar</Button>
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="Desde" className="w-40" />
      <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="Hasta" className="w-40" />
      <Button loading={busy} onClick={download}>Descargar</Button>
    </div>
  )
}
