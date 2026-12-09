import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner } from '../components/ui'
import { Icon } from '../components/Icon'
import { errorMessage, supabase } from '../lib/supabase'
import { formatDate, formatMoney, parseMoneyInput } from '../lib/format'
import { useToday } from '../lib/today'
import type { Plan, Promotion, PromotionKind, PromotionUsage } from '../lib/types'

const KIND_LABEL: Record<PromotionKind, string> = {
  percent: 'Porcentaje',
  fixed: 'Valor fijo',
  plan_price: 'Plan promocional (precio especial)',
}

function describe(p: Promotion, plans: Plan[]) {
  const plan = plans.filter((x) => x.id === p.plan_id || (p.extra_plan_ids ?? []).includes(x.id)).map((x) => x.name).join(' y ')
  const v = p.kind === 'percent' ? `${Number(p.value)}% de descuento` : p.kind === 'fixed' ? `${formatMoney(p.value)} de descuento` : `precio especial ${formatMoney(p.value)}`
  if (p.kind === 'plan_price' && (p.extra_plan_ids ?? []).length > 0) return `Plan promocional: ${plan}`
  return `${v}${plan ? ` en ${plan}` : ' en todos los planes'}`
}

export default function PromotionsPage() {
  const today = useToday()
  const [promos, setPromos] = useState<Promotion[] | null>(null)
  const [plans, setPlans] = useState<Plan[]>([])
  const [usage, setUsage] = useState<Map<string, number>>(new Map())
  const [editing, setEditing] = useState<Promotion | 'new' | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [p, pl, u] = await Promise.all([
      supabase.from('promotions').select('*').order('end_date', { ascending: false }),
      supabase.from('plans').select('*').order('sort_order').order('name'),
      supabase.from('promotion_usage').select('*'),
    ])
    if (p.error) return setError(errorMessage(p.error))
    setUsage(new Map(((u.data as PromotionUsage[]) ?? []).map((x) => [x.id, x.used])))
    setPromos(p.data as Promotion[])
    setPlans((pl.data as Plan[]) ?? [])
  }, [])

  useEffect(() => { load() }, [load])

  async function toggle(p: Promotion) {
    const { error } = await supabase.from('promotions').update({ active: !p.active }).eq('id', p.id)
    if (error) setError(errorMessage(error))
    load()
  }

  return (
    <>
      <PageHeader
        title="Promociones"
        subtitle="Se escogen al cobrar y quedan copiadas en la venta."
        actions={<Button onClick={() => setEditing('new')}><Icon name="plus" className="h-4 w-4" /> Nueva promoción</Button>}
      />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <Card>
        {!promos ? <Spinner /> : promos.length === 0 ? <p className="py-6 text-center text-sm text-muted">Todavía no hay promociones.</p> : (
          <ul className="-my-2 divide-y divide-line/60">
            {promos.map((p) => {
              const used = usage.get(p.id) ?? 0
              const full = p.max_uses !== null && used >= p.max_uses
              const live = p.active && !full && today && p.start_date <= today && today <= p.end_date
              return (
                <li key={p.id} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${p.active ? '' : 'opacity-60'}`}>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 font-medium text-silver">
                      {p.name}
                      {full ? <Badge>Sin cupos</Badge> : live ? <Badge tone="income">Vigente</Badge> : !p.active ? <Badge>Inactiva</Badge> : today && p.end_date < today ? <Badge>Terminó</Badge> : <Badge tone="accent">Programada</Badge>}
                    </div>
                    <div className="text-xs text-muted">{describe(p, plans)} · {formatDate(p.start_date)} al {formatDate(p.end_date)}</div>
                    <div className="text-xs text-muted">{p.max_uses !== null ? `Cupos: ${used} usados de ${p.max_uses} · quedan ${Math.max(p.max_uses - used, 0)}` : `Usada ${used} ${used === 1 ? 'vez' : 'veces'} · sin límite de cupos`}</div>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="ghost" onClick={() => setEditing(p)}><Icon name="edit" className="h-4 w-4" /> Editar</Button>
                    <Button variant="secondary" onClick={() => toggle(p)}>{p.active ? 'Desactivar' : 'Activar'}</Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
      {editing && today && (
        <PromoForm promo={editing === 'new' ? null : editing} plans={plans.filter((p) => p.active)} today={today}
          onClose={() => setEditing(null)} onDone={() => { setEditing(null); load() }} />
      )}
    </>
  )
}

function PromoForm({ promo, plans, today, onClose, onDone }: { promo: Promotion | null; plans: Plan[]; today: string; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(promo?.name ?? '')
  const [kind, setKind] = useState<PromotionKind>(promo?.kind ?? 'percent')
  const [value, setValue] = useState(promo ? String(Number(promo.value)) : '')
  const [planId, setPlanId] = useState(promo?.plan_id ?? '')
  const [start, setStart] = useState(promo?.start_date ?? today)
  const [end, setEnd] = useState(promo?.end_date ?? today)
  const [cupos, setCupos] = useState(promo?.max_uses ? String(promo.max_uses) : '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    const v = Number(value)
    if (name.trim().length < 3) return setError('Escribe el nombre de la promoción.')
    if (!v || v <= 0) return setError('Escribe el valor.')
    if (kind === 'percent' && v > 100) return setError('El porcentaje no puede ser mayor que 100.')
    if (kind === 'plan_price' && !planId) return setError('Escoge el plan que tiene el precio especial.')
    if (end < start) return setError('La fecha de fin debe ser igual o posterior a la de inicio.')
    const maxUses = cupos ? Number(cupos) : null
    if (maxUses !== null && maxUses < 1) return setError('Los cupos deben ser al menos 1, o déjalo vacío.')
    setBusy(true)
    const row = { name: name.trim(), kind, value: v, plan_id: planId || null, start_date: start, end_date: end, max_uses: maxUses }
    const { error } = promo
      ? await supabase.from('promotions').update(row).eq('id', promo.id)
      : await supabase.from('promotions').insert(row)
    if (error) {
      setBusy(false)
      return setError(errorMessage(error))
    }
    onDone()
  }

  return (
    <Modal title={promo ? 'Editar promoción' : 'Nueva promoción'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nombre"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej.: Diciembre 20%" autoFocus /></Field>
        <Field label="Tipo">
          <Select value={kind} onChange={(e) => { setKind(e.target.value as PromotionKind); setValue('') }}>
            {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        <Field label={kind === 'percent' ? 'Porcentaje' : kind === 'fixed' ? 'Valor del descuento' : 'Precio especial por periodo'}>
          {kind === 'percent' ? (
            <Input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="Ej.: 20" />
          ) : (
            <Input inputMode="numeric" value={value ? formatMoney(value) : ''} onChange={(e) => setValue(parseMoneyInput(e.target.value) ?? '')} placeholder="$0" />
          )}
        </Field>
        <Field label="Plan" hint={kind === 'plan_price' ? undefined : 'Déjalo en "Todos" para que aplique a cualquier plan.'}>
          <Select value={planId} onChange={(e) => setPlanId(e.target.value)}>
            {kind !== 'plan_price' && <option value="">Todos los planes</option>}
            {kind === 'plan_price' && <option value="">Escoge un plan</option>}
            {plans.map((p) => <option key={p.id} value={p.id}>{p.name} ({formatMoney(p.price)})</option>)}
          </Select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Desde"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Hasta"><Input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></Field>
        </div>
        <Field label="Cupos (opcional)" hint="Cuántas personas pueden tomarla. Vacío = sin límite.">
          <Input inputMode="numeric" value={cupos} onChange={(e) => setCupos(e.target.value.replace(/\D/g, '').slice(0, 5))} placeholder="Sin límite" />
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Guardar</Button>
        </div>
      </form>
    </Modal>
  )
}
