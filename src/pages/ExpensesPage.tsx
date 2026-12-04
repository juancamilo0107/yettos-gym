import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../components/ui'
import { errorMessage, newIdempotencyKey, supabase } from '../lib/supabase'
import { formatDate, formatMoney, parseMoneyInput } from '../lib/format'
import { useToday } from '../lib/today'
import { EXPENSE_CATEGORIES, monthLabel, monthRange } from '../lib/months'

interface Expense {
  id: string
  expense_date: string
  category: string
  description: string
  amount: string
  status: 'active' | 'voided'
  void_reason: string | null
  created_by: string
}

export default function ExpensesPage() {
  const today = useToday()
  const [ym, setYm] = useState('')
  const [rows, setRows] = useState<Expense[] | null>(null)
  const [names, setNames] = useState<Record<string, string>>({})
  const [voiding, setVoiding] = useState<Expense | null>(null)
  const [error, setError] = useState('')

  useEffect(() => { if (today && !ym) setYm(today.slice(0, 7)) }, [today, ym])

  const load = useCallback(async () => {
    if (!ym) return
    const [start, end] = monthRange(ym)
    const [e, p] = await Promise.all([
      supabase.from('expenses').select('*').gte('expense_date', start).lte('expense_date', end).order('expense_date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('profiles').select('id, full_name'),
    ])
    if (e.error) return setError(errorMessage(e.error))
    setRows(e.data as Expense[])
    setNames(Object.fromEntries(((p.data as { id: string; full_name: string }[]) ?? []).map((x) => [x.id, x.full_name])))
  }, [ym])

  useEffect(() => { load() }, [load])

  if (!today || !ym) return <Spinner />
  const active = rows?.filter((r) => r.status === 'active') ?? []
  const total = active.reduce((s, r) => s + Number(r.amount), 0)
  const byCat = Object.keys(EXPENSE_CATEGORIES).map((c) => ({ c, t: active.filter((r) => r.category === c).reduce((s, r) => s + Number(r.amount), 0) })).filter((x) => x.t > 0)

  return (
    <>
      <PageHeader title="Gastos" actions={<Input type="month" value={ym} max={today.slice(0, 7)} onChange={(e) => e.target.value && setYm(e.target.value)} className="w-44" aria-label="Mes" />} />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <Card title={`Total de ${monthLabel(ym)}`} actions={<span className="font-display text-2xl font-bold text-danger">{formatMoney(total)}</span>}>
            {byCat.length === 0 ? <p className="text-sm text-muted">Sin gastos este mes.</p> : (
              <ul className="space-y-2 text-sm">
                {byCat.map(({ c, t }) => (
                  <li key={c}>
                    <div className="flex justify-between"><span className="text-muted">{EXPENSE_CATEGORIES[c]}</span><span className="text-silver">{formatMoney(t)}</span></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-danger/70" style={{ width: `${Math.round((t / total) * 100)}%` }} /></div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Detalle">
            {!rows ? <Spinner /> : rows.length === 0 ? <p className="text-sm text-muted">Sin gastos este mes.</p> : (
              <ul className="divide-y divide-line/60 text-sm">
                {rows.map((r) => (
                  <li key={r.id} className={`flex flex-wrap items-center justify-between gap-2 py-2 ${r.status === 'voided' ? 'opacity-50' : ''}`}>
                    <div className="min-w-0">
                      <div className="text-silver">{r.description}</div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                        {formatDate(r.expense_date)} · <Badge>{EXPENSE_CATEGORIES[r.category]}</Badge> · {names[r.created_by] ?? '—'}
                        {r.status === 'voided' && <span className="text-danger">Anulado: {r.void_reason}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-silver">{formatMoney(r.amount)}</span>
                      {r.status === 'active' && r.category !== 'entrenadores' && <Button variant="ghost" onClick={() => setVoiding(r)}>Anular</Button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="lg:sticky lg:top-6 lg:self-start"><ExpenseForm today={today} onDone={load} /></div>
      </div>
      {voiding && <VoidDialog expense={voiding} onClose={() => setVoiding(null)} onDone={() => { setVoiding(null); load() }} />}
    </>
  )
}

function ExpenseForm({ today, onDone }: { today: string; onDone: () => void }) {
  const [date, setDate] = useState(today)
  const [category, setCategory] = useState('servicios')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState('')
  const [ok, setOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const key = useRef(newIdempotencyKey())

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    setOk(false)
    if (!Number(amount)) return setError('Escribe el valor.')
    if (description.trim().length < 3) return setError('Escribe la descripción.')
    setBusy(true)
    const { error } = await supabase.rpc('add_expense', { p_date: date, p_category: category, p_description: description, p_amount: Number(amount), p_idempotency_key: key.current })
    setBusy(false)
    if (error) return setError(errorMessage(error))
    key.current = newIdempotencyKey()
    setDescription('')
    setAmount('')
    setOk(true)
    onDone()
  }

  return (
    <Card title="Registrar gasto">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Fecha"><Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Categoría">
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            {Object.entries(EXPENSE_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        {category === 'entrenadores' && <p className="text-xs text-muted">Los pagos por horas se registran solos al confirmar la liquidación en Entrenadores.</p>}
        <Field label="Descripción"><Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ej.: recibo de luz" /></Field>
        <Field label="Valor"><Input inputMode="numeric" value={amount ? formatMoney(amount) : ''} placeholder="$0" onChange={(e) => setAmount(parseMoneyInput(e.target.value) ?? '')} /></Field>
        {error && <Alert>{error}</Alert>}
        {ok && <Alert kind="success">Gasto registrado.</Alert>}
        <Button type="submit" loading={busy} className="w-full">Registrar gasto</Button>
      </form>
    </Card>
  )
}

function VoidDialog({ expense, onClose, onDone }: { expense: Expense; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    if (reason.trim().length < 5) return setError('Escribe el motivo.')
    setBusy(true)
    const { error } = await supabase.rpc('void_expense', { p_id: expense.id, p_reason: reason })
    if (error) {
      setBusy(false)
      return setError(errorMessage(error))
    }
    onDone()
  }

  return (
    <Modal title="Anular gasto" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">{expense.description} · {formatMoney(expense.amount)}</p>
        <Field label="Motivo"><Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="danger" loading={busy}>Anular</Button>
        </div>
      </form>
    </Modal>
  )
}
