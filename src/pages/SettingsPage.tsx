import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Textarea } from '../components/ui'
import { Icon } from '../components/Icon'
import { errorMessage, supabase } from '../lib/supabase'
import { formatDate, formatMoney, parseMoneyInput } from '../lib/format'
import { FIELD_TYPE_LABEL, type CustomField, type FieldType, type DayKind, type GymSettings, type PaymentMethod, type ScheduleEntry, type ShiftHours } from '../lib/types'

export default function SettingsPage() {
  const [settings, setSettings] = useState<GymSettings | null>(null)
  const [methods, setMethods] = useState<PaymentMethod[]>([])
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [s, m] = await Promise.all([
      supabase.from('gym_settings').select('*').eq('id', 1).single(),
      supabase.from('payment_methods').select('*').order('active', { ascending: false }).order('sort_order').order('name'),
    ])
    if (s.error) return setError(errorMessage(s.error))
    if (m.error) return setError(errorMessage(m.error))
    setSettings(s.data as GymSettings)
    setMethods(m.data as PaymentMethod[])
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (error) return <Alert>{error}</Alert>
  if (!settings) return <Spinner />

  return (
    <>
      <PageHeader title="Configuración" subtitle="Datos del gimnasio, horarios, métodos de pago, recordatorios y metas." />
      <div className="grid gap-5 xl:grid-cols-2">
        <GymDataCard settings={settings} onSaved={load} />
        <ScheduleCard settings={settings} onSaved={load} />
        <ShiftHoursCard settings={settings} onSaved={load} />
        <PaymentMethodsCard methods={methods} onSaved={load} />
        <RemindersGoalsCard settings={settings} onSaved={load} />
        <div className="xl:col-span-2">
          <TemplateCard settings={settings} methods={methods} onSaved={load} />
        </div>
        <CustomFieldsCard />
      </div>
    </>
  )
}

async function saveSettings(patch: Partial<GymSettings>) {
  const { error } = await supabase.from('gym_settings').update(patch).eq('id', 1)
  if (error) throw error
}

function useSave(onSaved: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState(false)
  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError('')
    setOk(false)
    try {
      await fn()
      setOk(true)
      onSaved()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, ok, setError, run }
}

function Feedback({ error, ok }: { error: string; ok: boolean }) {
  if (error) return <Alert>{error}</Alert>
  if (ok) return <Alert kind="success">Cambios guardados.</Alert>
  return null
}

function GymDataCard({ settings, onSaved }: { settings: GymSettings; onSaved: () => void }) {
  const [f, setF] = useState({
    name: settings.name,
    slogan: settings.slogan,
    address: settings.address,
    city: settings.city,
    phone: settings.phone,
    whatsapp: settings.whatsapp,
  })
  const s = useSave(onSaved)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!f.name.trim()) return s.setError('El nombre del gimnasio es obligatorio.')
    const wa = f.whatsapp.replace(/\D/g, '')
    if (wa && wa.length !== 10) return s.setError('El WhatsApp debe tener 10 dígitos (celular colombiano, sin +57).')
    s.run(() => saveSettings({ ...f, name: f.name.trim(), whatsapp: wa }))
  }

  return (
    <Card title="Datos del gimnasio">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre"><Input value={f.name} onChange={set('name')} /></Field>
          <Field label="Lema"><Input value={f.slogan} onChange={set('slogan')} /></Field>
        </div>
        <Field label="Dirección"><Textarea rows={3} value={f.address} onChange={set('address')} /></Field>
        <Field label="Ciudad"><Input value={f.city} onChange={set('city')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Teléfono"><Input inputMode="tel" value={f.phone} onChange={set('phone')} /></Field>
          <Field label="WhatsApp" hint="10 dígitos, sin +57."><Input inputMode="tel" value={f.whatsapp} onChange={set('whatsapp')} /></Field>
        </div>
        <Feedback error={s.error} ok={s.ok} />
        <Button type="submit" loading={s.busy}>Guardar datos</Button>
      </form>
    </Card>
  )
}

function ScheduleCard({ settings, onSaved }: { settings: GymSettings; onSaved: () => void }) {
  const [rows, setRows] = useState<ScheduleEntry[]>(settings.schedule)
  const s = useSave(onSaved)

  function update(i: number, k: keyof ScheduleEntry, v: string) {
    setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const clean = rows.map((r) => ({ days: r.days.trim(), hours: r.hours.trim() })).filter((r) => r.days || r.hours)
    if (clean.some((r) => !r.days || !r.hours)) return s.setError('Cada horario necesita los días y las horas.')
    s.run(() => saveSettings({ schedule: clean }))
  }

  return (
    <Card title="Horarios">
      <form onSubmit={submit} className="space-y-3" noValidate>
        {rows.map((r, i) => (
          <div key={i} className="flex items-start gap-2">
            <div className="grid flex-1 gap-2 sm:grid-cols-[10rem_1fr]">
              <Input aria-label="Días" placeholder="Días" value={r.days} onChange={(e) => update(i, 'days', e.target.value)} />
              <Input aria-label="Horas" placeholder="Horas" value={r.hours} onChange={(e) => update(i, 'hours', e.target.value)} />
            </div>
            <Button type="button" variant="ghost" className="px-2" aria-label="Quitar horario" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
              <Icon name="trash" className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <Button type="button" variant="secondary" onClick={() => setRows([...rows, { days: '', hours: '' }])}>
          <Icon name="plus" className="h-4 w-4" /> Agregar horario
        </Button>
        <Feedback error={s.error} ok={s.ok} />
        <div><Button type="submit" loading={s.busy}>Guardar horarios</Button></div>
      </form>
    </Card>
  )
}

const DAY_KINDS: [DayKind, string][] = [
  ['weekday', 'Lunes a viernes'],
  ['saturday', 'Sábados'],
  ['sunday', 'Domingos'],
  ['holiday', 'Festivos'],
]

function blocksText(b: [string, string][]): string {
  return b.map(([a, c]) => `${a}-${c}`).join(', ')
}

function parseBlocks(t: string): [string, string][] | null {
  const parts = t.split(/[,;]+/).map((x) => x.trim()).filter(Boolean)
  const out: [string, string][] = []
  for (const p of parts) {
    const m = p.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/)
    if (!m) return null
    const a = `${m[1].padStart(2, '0')}:${m[2]}`
    const c = `${m[3].padStart(2, '0')}:${m[4]}`
    if (Number(m[1]) > 23 || Number(m[3]) > 23 || Number(m[2]) > 59 || Number(m[4]) > 59 || c <= a) return null
    out.push([a, c])
  }
  return out.sort((x, y) => x[0].localeCompare(y[0]))
}

function ShiftHoursCard({ settings, onSaved }: { settings: GymSettings; onSaved: () => void }) {
  const [texts, setTexts] = useState<Record<DayKind, string>>(() =>
    Object.fromEntries(DAY_KINDS.map(([k]) => [k, blocksText(settings.shift_hours?.[k] ?? [])])) as Record<DayKind, string>)
  const [holidays, setHolidays] = useState<string[]>([...(settings.holidays ?? [])].sort())
  const [newDay, setNewDay] = useState('')
  const s = useSave(onSaved)
  const upcoming = holidays.filter((d) => d >= new Date().toISOString().slice(0, 10))

  function submit(e: FormEvent) {
    e.preventDefault()
    const hours = {} as ShiftHours
    for (const [k, label] of DAY_KINDS) {
      const b = parseBlocks(texts[k])
      if (!b) return s.setError(`Revisa ${label}. Usa formato 24 horas, ej.: 04:30-12:00, 15:00-22:00`)
      hours[k] = b
    }
    s.run(() => saveSettings({ shift_hours: hours, holidays }))
  }

  return (
    <Card title="Cierre automático de turnos">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">
          Si un entrenador no marca salida, su turno se cierra solo al terminar la franja en que lo abrió. Si abre fuera de horario, se cierra al final de la siguiente franja del día o a medianoche. Horas en formato 24 h; vacío = cerrado.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {DAY_KINDS.map(([k, label]) => (
            <Field key={k} label={label}>
              <Input value={texts[k]} placeholder="Cerrado" onChange={(e) => setTexts({ ...texts, [k]: e.target.value })} />
            </Field>
          ))}
        </div>
        <div>
          <div className="mb-2 text-sm text-silver">Próximos festivos</div>
          <div className="flex flex-wrap gap-2">
            {upcoming.map((d) => (
              <span key={d} className="inline-flex items-center gap-1 rounded-full bg-card-2 px-3 py-1 text-xs text-silver">
                {formatDate(d)}
                <button type="button" aria-label={`Quitar ${d}`} className="text-muted hover:text-danger" onClick={() => setHolidays(holidays.filter((x) => x !== d))}>×</button>
              </span>
            ))}
            {upcoming.length === 0 && <span className="text-xs text-muted">No hay festivos cargados.</span>}
          </div>
          <div className="mt-2 flex gap-2">
            <Input type="date" value={newDay} onChange={(e) => setNewDay(e.target.value)} aria-label="Agregar festivo" className="max-w-48" />
            <Button type="button" variant="secondary" disabled={!newDay} onClick={() => { if (!holidays.includes(newDay)) setHolidays([...holidays, newDay].sort()); setNewDay('') }}>
              <Icon name="plus" className="h-4 w-4" /> Agregar festivo
            </Button>
          </div>
        </div>
        <Feedback error={s.error} ok={s.ok} />
        <div><Button type="submit" loading={s.busy}>Guardar cierre automático</Button></div>
      </form>
    </Card>
  )
}

function RemindersGoalsCard({ settings, onSaved }: { settings: GymSettings; onSaved: () => void }) {
  const [days, setDays] = useState(settings.reminder_days.join(', '))
  const [members, setMembers] = useState(settings.active_members_goal?.toString() ?? '')
  const [income, setIncome] = useState(settings.monthly_income_goal ? formatMoney(settings.monthly_income_goal) : '')
  const [ownerWa, setOwnerWa] = useState(settings.owner_whatsapp ?? '')
  const [freezeMax, setFreezeMax] = useState(String(settings.freeze_max_days_year ?? 30))
  const s = useSave(onSaved)

  function submit(e: FormEvent) {
    e.preventDefault()
    const parts = days.split(/[,\s]+/).filter(Boolean)
    const nums = parts.map(Number)
    if (!parts.length || nums.some((n) => !Number.isInteger(n) || n < 0 || n > 60)) {
      return s.setError('Escribe los días separados por coma, entre 0 y 60. Ej.: 3, 2, 0')
    }
    const uniq = [...new Set(nums)].sort((a, b) => b - a)
    const m = members.trim() === '' ? null : Number(members)
    if (m !== null && (!Number.isInteger(m) || m < 0)) return s.setError('La meta de usuarios debe ser un número entero.')
    const inc = income.trim() === '' ? null : parseMoneyInput(income)
    const wa = ownerWa.replace(/\D/g, '')
    if (wa && wa.length !== 10) return s.setError('El WhatsApp del Dueño debe tener 10 dígitos.')
    const fm = Number(freezeMax)
    if (!Number.isInteger(fm) || fm < 0 || fm > 365) return s.setError('El máximo de días congelados debe estar entre 0 y 365.')
    s.run(async () => {
      await saveSettings({ reminder_days: uniq, active_members_goal: m, monthly_income_goal: inc, owner_whatsapp: wa, freeze_max_days_year: fm })
      setDays(uniq.join(', '))
      setIncome(inc ? formatMoney(inc) : '')
    })
  }

  return (
    <Card title="Recordatorios, metas y autorizaciones">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Días de recordatorio antes del vencimiento" hint="0 = el mismo día que vence. Ej.: 3, 2, 0">
          <Input value={days} onChange={(e) => setDays(e.target.value)} inputMode="numeric" />
        </Field>
        <Field label="Meta de usuarios activos">
          <Input value={members} onChange={(e) => setMembers(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="Sin meta" />
        </Field>
        <Field label="Meta de ingresos del mes" hint="Déjala vacía si aún no hay meta.">
          <Input
            value={income}
            onChange={(e) => {
              const v = parseMoneyInput(e.target.value)
              setIncome(v ? formatMoney(v) : '')
            }}
            inputMode="numeric"
            placeholder="Sin meta"
          />
        </Field>
        <Field label="WhatsApp del Dueño" hint="Para avisarle cuando Recepción pide una autorización. 10 dígitos.">
          <Input value={ownerWa} onChange={(e) => setOwnerWa(e.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="tel" />
        </Field>
        <Field label="Máximo de días congelados por usuario al año">
          <Input value={freezeMax} onChange={(e) => setFreezeMax(e.target.value.replace(/\D/g, ''))} inputMode="numeric" />
        </Field>
        <Feedback error={s.error} ok={s.ok} />
        <Button type="submit" loading={s.busy}>Guardar</Button>
      </form>
    </Card>
  )
}

const VARIABLES = ['{nombre}', '{plan}', '{fecha_vencimiento}', '{valor}', '{medios_pago}']

export function paymentMethodsText(methods: PaymentMethod[]) {
  return methods
    .filter((m) => m.active)
    .map((m) => `• ${m.name}${m.details ? `: ${m.details}` : ''}`)
    .join('\n')
}

function TemplateCard({ settings, methods, onSaved }: { settings: GymSettings; methods: PaymentMethod[]; onSaved: () => void }) {
  const [text, setText] = useState(settings.whatsapp_template)
  const ref = useRef<HTMLTextAreaElement>(null)
  const s = useSave(onSaved)

  function insert(v: string) {
    const el = ref.current
    if (!el) return setText(text + v)
    const start = el.selectionStart
    const end = el.selectionEnd
    const next = text.slice(0, start) + v + text.slice(end)
    setText(next)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + v.length, start + v.length)
    })
  }

  // Vista previa con valores de muestra (no son datos de usuarios).
  const preview = text
    .replaceAll('{nombre}', 'Nombre del usuario')
    .replaceAll('{plan}', 'Mensualidad sin asesoría')
    .replaceAll('{fecha_vencimiento}', formatDate('2026-01-10'))
    .replaceAll('{valor}', formatMoney(60000))
    .replaceAll('{medios_pago}', paymentMethodsText(methods))

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!text.trim()) return s.setError('La plantilla no puede quedar vacía.')
    s.run(() => saveSettings({ whatsapp_template: text }))
  }

  return (
    <Card title="Plantilla del mensaje de WhatsApp">
      <form onSubmit={submit} className="grid gap-5 lg:grid-cols-2" noValidate>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {VARIABLES.map((v) => (
              <button key={v} type="button" onClick={() => insert(v)} className="rounded-md border border-line bg-card-2 px-2 py-1 font-mono text-xs text-accent hover:border-accent">
                {v}
              </button>
            ))}
          </div>
          <Textarea ref={ref} rows={11} value={text} onChange={(e) => setText(e.target.value)} aria-label="Plantilla" />
          <p className="text-xs text-muted">Toca una variable para insertarla. {'{medios_pago}'} usa los métodos de pago activos.</p>
          <Feedback error={s.error} ok={s.ok} />
          <Button type="submit" loading={s.busy}>Guardar plantilla</Button>
        </div>
        <div>
          <div className="mb-1.5 text-sm font-medium text-silver">Vista previa</div>
          <div className="rounded-xl border border-line bg-[#0b141a] p-4">
            <div className="ml-auto max-w-[95%] rounded-lg rounded-tr-none bg-[#005c4b] px-3 py-2 text-sm whitespace-pre-wrap text-[#e9edef]">{preview}</div>
          </div>
        </div>
      </form>
    </Card>
  )
}

function PaymentMethodsCard({ methods, onSaved }: { methods: PaymentMethod[]; onSaved: () => void }) {
  const [editing, setEditing] = useState<PaymentMethod | 'new' | null>(null)
  const [error, setError] = useState('')

  async function toggle(m: PaymentMethod) {
    setError('')
    const { error } = await supabase.from('payment_methods').update({ active: !m.active }).eq('id', m.id)
    if (error) setError(errorMessage(error))
    else onSaved()
  }

  return (
    <Card
      title="Métodos de pago"
      actions={<Button variant="secondary" onClick={() => setEditing('new')}><Icon name="plus" className="h-4 w-4" /> Agregar</Button>}
    >
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <ul className="divide-y divide-line/60">
        {methods.map((m) => (
          <li key={m.id} className={`flex items-center justify-between gap-3 py-3 ${m.active ? '' : 'opacity-50'}`}>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm text-silver">
                {m.name}
                {m.is_cash && <Badge tone="accent">Efectivo</Badge>}
                {!m.active && <Badge tone="danger">Inactivo</Badge>}
              </div>
              {m.details && <div className="truncate text-xs text-muted">{m.details}</div>}
            </div>
            <div className="flex shrink-0 gap-1">
              <Button variant="ghost" className="px-2" aria-label={`Editar ${m.name}`} onClick={() => setEditing(m)}>
                <Icon name="edit" className="h-4 w-4" />
              </Button>
              <Button variant="ghost" className="px-2 text-xs" onClick={() => toggle(m)}>
                {m.active ? 'Desactivar' : 'Activar'}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">Los métodos de pago no se borran: se desactivan para conservar el historial.</p>
      {editing && <MethodDialog method={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onSaved() }} />}
    </Card>
  )
}

function MethodDialog({ method, onClose, onSaved }: { method: PaymentMethod | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(method?.name ?? '')
  const [details, setDetails] = useState(method?.details ?? '')
  const [isCash, setIsCash] = useState(method?.is_cash ?? false)
  const [order, setOrder] = useState(String(method?.sort_order ?? 10))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (name.trim().length < 2) return setError('Escribe el nombre del método de pago.')
    setBusy(true)
    const row = { name: name.trim(), details: details.trim(), is_cash: isCash, sort_order: Number(order) || 0 }
    const { error } = method
      ? await supabase.from('payment_methods').update(row).eq('id', method.id)
      : await supabase.from('payment_methods').insert(row)
    setBusy(false)
    if (error) {
      setError(/duplicate key/i.test(error.message) ? 'Ya existe un método de pago con ese nombre.' : errorMessage(error))
      return
    }
    onSaved()
  }

  return (
    <Modal title={method ? 'Editar método de pago' : 'Nuevo método de pago'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nombre"><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label="Detalle" hint="Número de cuenta o de celular. Aparece en el mensaje de WhatsApp.">
          <Input value={details} onChange={(e) => setDetails(e.target.value)} />
        </Field>
        <Field label="Orden" hint="Los números más bajos aparecen primero.">
          <Input value={order} onChange={(e) => setOrder(e.target.value.replace(/\D/g, ''))} inputMode="numeric" />
        </Field>
        <label className="flex items-center gap-2 text-sm text-silver">
          <input type="checkbox" checked={isCash} onChange={(e) => setIsCash(e.target.checked)} className="h-4 w-4 accent-[#E08A3C]" />
          Es efectivo (entra en el conteo de la caja)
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

function CustomFieldsCard() {
  const [fields, setFields] = useState<CustomField[]>([])
  const [editing, setEditing] = useState<CustomField | 'new' | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('member_custom_fields').select('*').order('active', { ascending: false }).order('sort_order').order('label')
    if (error) setError(errorMessage(error))
    else setFields(data as CustomField[])
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function toggle(f: CustomField) {
    setError('')
    const { error } = await supabase.from('member_custom_fields').update({ active: !f.active }).eq('id', f.id)
    if (error) setError(errorMessage(error))
    else load()
  }

  return (
    <Card title="Campos extra de los usuarios" actions={<Button variant="secondary" onClick={() => setEditing('new')}><Icon name="plus" className="h-4 w-4" /> Agregar</Button>}>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      {fields.length === 0 ? (
        <p className="text-sm text-muted">No hay campos extra. Agrega los datos adicionales que quieras pedir a los usuarios (por ejemplo, EPS u objetivo).</p>
      ) : (
        <ul className="divide-y divide-line/60">
          {fields.map((f) => (
            <li key={f.id} className={`flex items-center justify-between gap-3 py-3 ${f.active ? '' : 'opacity-50'}`}>
              <div className="flex items-center gap-2 text-sm text-silver">
                {f.label} <Badge>{FIELD_TYPE_LABEL[f.field_type]}</Badge>
                {!f.active && <Badge tone="danger">Inactivo</Badge>}
              </div>
              <div className="flex shrink-0 gap-1">
                <Button variant="ghost" className="px-2" aria-label={`Editar ${f.label}`} onClick={() => setEditing(f)}><Icon name="edit" className="h-4 w-4" /></Button>
                <Button variant="ghost" className="px-2 text-xs" onClick={() => toggle(f)}>{f.active ? 'Desactivar' : 'Activar'}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && <FieldDialog field={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </Card>
  )
}

function FieldDialog({ field, onClose, onSaved }: { field: CustomField | null; onClose: () => void; onSaved: () => void }) {
  const [label, setLabel] = useState(field?.label ?? '')
  const [type, setType] = useState<FieldType>(field?.field_type ?? 'text')
  const [order, setOrder] = useState(String(field?.sort_order ?? 10))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (label.trim().length < 2) return setError('Escribe el nombre del campo.')
    setBusy(true)
    const row = { label: label.trim(), field_type: type, sort_order: Number(order) || 0 }
    const { error } = field
      ? await supabase.from('member_custom_fields').update(row).eq('id', field.id)
      : await supabase.from('member_custom_fields').insert(row)
    setBusy(false)
    if (error) return setError(/duplicate key/i.test(error.message) ? 'Ya existe un campo con ese nombre.' : errorMessage(error))
    onSaved()
  }

  return (
    <Modal title={field ? 'Editar campo' : 'Nuevo campo'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nombre del campo"><Input value={label} onChange={(e) => setLabel(e.target.value)} autoFocus /></Field>
        <Field label="Tipo" hint={field ? 'Cambiar el tipo no convierte los datos ya guardados.' : undefined}>
          <Select value={type} onChange={(e) => setType(e.target.value as FieldType)}>
            {(Object.keys(FIELD_TYPE_LABEL) as FieldType[]).map((t) => <option key={t} value={t}>{FIELD_TYPE_LABEL[t]}</option>)}
          </Select>
        </Field>
        <Field label="Orden"><Input value={order} onChange={(e) => setOrder(e.target.value.replace(/\D/g, ''))} inputMode="numeric" /></Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Guardar</Button>
        </div>
      </form>
    </Modal>
  )
}
