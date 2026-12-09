import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner } from '../components/ui'
import { Icon } from '../components/Icon'
import { errorMessage, supabase } from '../lib/supabase'
import { formatMoney, parseMoneyInput, planText } from '../lib/format'
import { isManager } from '../nav'
import type { Plan } from '../lib/types'

export default function PlansPage() {
  const { profile } = useAuth()
  const canEdit = isManager(profile?.role)
  const [plans, setPlans] = useState<Plan[] | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Plan | 'new' | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('plans').select('*').order('active', { ascending: false }).order('sort_order').order('name')
    if (error) setError(errorMessage(error))
    else setPlans(data as Plan[])
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function toggle(p: Plan) {
    setError('')
    const { error } = await supabase.from('plans').update({ active: !p.active }).eq('id', p.id)
    if (error) setError(errorMessage(error))
    else load()
  }

  return (
    <>
      <PageHeader
        title="Planes"
        subtitle={canEdit ? 'Cambiar un precio no altera las ventas ya hechas.' : 'Solo el Dueño y los Administradores cambian los planes.'}
        actions={canEdit && <Button onClick={() => setEditing('new')}><Icon name="plus" className="h-4 w-4" /> Nuevo plan</Button>}
      />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <Card>
        {!plans ? (
          <Spinner />
        ) : (
          <div className="-mx-4 overflow-x-auto sm:-mx-5">
            <table className="w-full min-w-[620px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs tracking-wider text-muted uppercase">
                  <th className="px-4 py-2 font-medium sm:px-5">Plan</th>
                  <th className="px-2 py-2 font-medium">Duración</th>
                  <th className="px-2 py-2 text-right font-medium">Precio</th>
                  <th className="px-2 py-2 font-medium">Detalles</th>
                  {canEdit && <th className="px-4 py-2 sm:px-5" />}
                </tr>
              </thead>
              <tbody>
                {plans.map((p) => (
                  <tr key={p.id} className={`border-b border-line/60 last:border-0 ${p.active ? '' : 'opacity-50'}`}>
                    <td className="px-4 py-3 text-silver sm:px-5">{p.name}</td>
                    <td className="px-2 py-3 text-muted">{planText(p)}</td>
                    <td className="px-2 py-3 text-right font-display text-lg font-semibold text-silver">{formatMoney(p.price)}</td>
                    <td className="px-2 py-3">
                      <div className="flex flex-wrap gap-1">
                        {p.includes_coaching && <Badge tone="accent">Con asesoría</Badge>}
                        {p.is_day_pass && <Badge>Pase del día</Badge>}
                        {!p.active && <Badge tone="danger">Inactivo</Badge>}
                      </div>
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3 sm:px-5">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" className="px-2" aria-label={`Editar ${p.name}`} onClick={() => setEditing(p)}>
                            <Icon name="edit" className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" className="px-2 text-xs" onClick={() => toggle(p)}>{p.active ? 'Desactivar' : 'Activar'}</Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="mt-3 text-xs text-muted">Los planes no se borran: se desactivan para conservar el historial.</p>
      {editing && <PlanDialog plan={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </>
  )
}

function PlanDialog({ plan, onClose, onSaved }: { plan: Plan | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(plan?.name ?? '')
  const [unit, setUnit] = useState<'months' | 'days'>(plan?.duration_unit ?? 'months')
  const [qty, setQty] = useState(String(plan?.duration_qty ?? 1))
  const [price, setPrice] = useState(plan ? formatMoney(plan.price) : '')
  const [coaching, setCoaching] = useState(plan?.includes_coaching ?? false)
  const [dayPass, setDayPass] = useState(plan?.is_day_pass ?? false)
  const [entries, setEntries] = useState(plan?.entries ? String(plan.entries) : '')
  const [order, setOrder] = useState(String(plan?.sort_order ?? 10))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const q = Number(qty)
    const p = parseMoneyInput(price)
    if (name.trim().length < 2) return setError('Escribe el nombre del plan.')
    if (!Number.isInteger(q) || q < 1 || q > 366) return setError('La cantidad de la duración debe ser un número entre 1 y 366.')
    if (p === null) return setError('Escribe el precio.')
    if (dayPass && !(unit === 'days' && q === 1)) return setError('Un pase del día debe durar 1 día.')
    const ent = entries ? Number(entries) : null
    if (ent !== null && (ent < 1 || ent > 100)) return setError('Las entradas deben ser entre 1 y 100.')
    if (ent !== null && dayPass) return setError('Un pase del día no puede ser tiquetera.')
    setBusy(true)
    const row = {
      name: name.trim(), duration_unit: unit, duration_qty: q, price: p,
      includes_coaching: coaching, is_day_pass: dayPass, sort_order: Number(order) || 0, entries: ent,
    }
    const { error } = plan
      ? await supabase.from('plans').update(row).eq('id', plan.id)
      : await supabase.from('plans').insert(row)
    setBusy(false)
    if (error) return setError(/duplicate key/i.test(error.message) ? 'Ya existe un plan con ese nombre.' : errorMessage(error))
    onSaved()
  }

  return (
    <Modal title={plan ? 'Editar plan' : 'Nuevo plan'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nombre"><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Duración"><Input value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} inputMode="numeric" /></Field>
          <Field label="Unidad">
            <Select value={unit} onChange={(e) => setUnit(e.target.value as 'months' | 'days')}>
              <option value="months">Meses</option>
              <option value="days">Días</option>
            </Select>
          </Field>
        </div>
        <Field label="Entradas (solo tiquetera)" hint="Déjalo vacío para un plan normal. Con un número, el plan es una tiquetera: esas entradas se usan dentro de la duración.">
          <Input value={entries} onChange={(e) => setEntries(e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" placeholder="Ej.: 15" />
        </Field>
        <Field label="Precio" hint="Cambiar el precio solo afecta los cobros nuevos.">
          <Input value={price} onChange={(e) => { const v = parseMoneyInput(e.target.value); setPrice(v ? formatMoney(v) : '') }} inputMode="numeric" placeholder="$0" />
        </Field>
        <Field label="Orden" hint="Los números más bajos aparecen primero.">
          <Input value={order} onChange={(e) => setOrder(e.target.value.replace(/\D/g, ''))} inputMode="numeric" />
        </Field>
        <label className="flex items-center gap-2 text-sm text-silver">
          <input type="checkbox" checked={coaching} onChange={(e) => setCoaching(e.target.checked)} className="h-4 w-4 accent-[#E08A3C]" />
          Incluye asesoría
        </label>
        <label className="flex items-start gap-2 text-sm text-silver">
          <input type="checkbox" checked={dayPass} onChange={(e) => setDayPass(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#E08A3C]" />
          <span>Pase del día <span className="block text-xs text-muted">No genera recordatorios ni cuenta como usuario activo.</span></span>
        </label>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Guardar</Button>
        </div>
      </form>
    </Modal>
  )
}
