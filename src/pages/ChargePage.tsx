import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Button, Card, Field, Input, PageHeader, Select, Spinner } from '../components/ui'
import { Icon } from '../components/Icon'
import { MemberStatusBadge } from '../components/MemberStatus'
import { errorMessage, newIdempotencyKey, supabase } from '../lib/supabase'
import { docText, formatDate, formatMoney, joinParts, parseMoneyInput, planText } from '../lib/format'
import { isManager } from '../nav'
import { useToday } from '../lib/today'
import { AuthorizeDialog } from '../components/AuthorizeDialog'
import { promoCovers, promoDiscount, type MemberSummary, type PaymentMethod, type Plan, type Product, type Promotion, type PromotionUsage, type SaleOverview } from '../lib/types'

interface PayRow {
  methodId: string
  amount: string // texto numérico sin formato, ej. "60000"
}

export default function ChargePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const manager = isManager(profile?.role)
  const today = useToday()

  const [member, setMember] = useState<MemberSummary | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [products, setProducts] = useState<Product[]>([])
  const [cart, setCart] = useState<Record<string, number>>({})
  const [askStock, setAskStock] = useState<{ productId: string; qty: number } | null>(null)
  const [plans, setPlans] = useState<Plan[]>([])
  const [methods, setMethods] = useState<PaymentMethod[]>([])
  const [loadError, setLoadError] = useState('')
  const [cashOpen, setCashOpen] = useState<boolean | null>(null)
  const [promos, setPromos] = useState<Promotion[]>([])
  const [promoId, setPromoId] = useState('')
  const [promoLeft, setPromoLeft] = useState<Record<string, number | null>>({})
  const [askAuth, setAskAuth] = useState(false)
  const [authId, setAuthId] = useState<{ id: string; amount: number } | null>(null)

  const [planId, setPlanId] = useState('')
  const [qty, setQty] = useState(1)
  const [discount, setDiscount] = useState('')
  const [rows, setRows] = useState<PayRow[]>([])
  const [amountTouched, setAmountTouched] = useState(false)
  const [preview, setPreview] = useState<{ start_date: string; due_date: string } | null>(null)
  // Fecha de inicio escogida a mano ('' = la automática) y la automática que propone el sistema.
  const [startDate, setStartDate] = useState('')
  const [autoStart, setAutoStart] = useState<string | null>(null)
  const [startError, setStartError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // Una clave por formulario: si se envía dos veces (doble clic, internet lento), no se cobra doble.
  const key = useRef(newIdempotencyKey())

  useEffect(() => {
    Promise.all([
      id ? supabase.from('member_summary').select('*').eq('id', id).single() : Promise.resolve({ data: null, error: null }),
      supabase.from('plans').select('*').eq('active', true).order('sort_order').order('name'),
      supabase.from('payment_methods').select('*').eq('active', true).order('sort_order').order('name'),
      supabase.from('cash_sessions').select('id').eq('status', 'open').maybeSingle(),
      supabase.from('promotions').select('*').eq('active', true).order('name'),
      supabase.from('products').select('*').eq('active', true).gt('sale_price', 0).order('sort_order').order('name'),
      supabase.from('promotion_usage').select('*'),
    ]).then(([m, p, pm, cs, pr, pd, pu]) => {
      setProducts((pd.data as Product[]) ?? [])
      const err = m.error || p.error || pm.error
      setCashOpen(Boolean(cs.data))
      const usage = new Map(((pu.data as PromotionUsage[]) ?? []).map((u) => [u.id, u]))
      // Las promociones sin cupos no se ofrecen.
      setPromos(((pr.data as Promotion[]) ?? []).filter((x) => { const u = usage.get(x.id); return !u || u.max_uses === null || u.used < u.max_uses }))
      setPromoLeft(Object.fromEntries(((pr.data as Promotion[]) ?? []).map((x) => { const u = usage.get(x.id); return [x.id, u && u.max_uses !== null ? u.max_uses - u.used : null] })))
      if (err) return setLoadError(errorMessage(err))
      setMember((m.data as MemberSummary) ?? null)
      setLoaded(true)
      setPlans(p.data as Plan[])
      const ms = pm.data as PaymentMethod[]
      setMethods(ms)
      const cash = ms.find((x) => x.is_cash) ?? ms[0]
      if (cash) setRows([{ methodId: cash.id, amount: '' }])
    })
  }, [id])

  const plan = plans.find((p) => p.id === planId) ?? null
  const quantity = plan?.is_day_pass ? 1 : qty
  const cartItems = products.filter((p) => cart[p.id] > 0).map((p) => ({ product: p, qty: cart[p.id] }))
  const productsTotal = cartItems.reduce((s, c) => s + Number(c.product.sale_price) * c.qty, 0)
  const subtotal = (plan ? Number(plan.price) * quantity : 0) + productsTotal
  const validPromos = today ? promos.filter((p) => p.start_date <= today && today <= p.end_date && promoCovers(p, planId)) : []
  const promo = validPromos.find((p) => p.id === promoId) ?? null
  const planPromo = (pid: string) => (today ? promos.find((p) => p.plan_id && p.start_date <= today && today <= p.end_date && promoCovers(p, pid)) : undefined)
  const promoValue = plan ? promoDiscount(promo, plan.id, Number(plan.price), quantity) : 0
  const discountValue = Number(parseMoneyInput(discount) ?? 0)
  const total = Math.max(subtotal - promoValue - discountValue, 0)
  const paid = rows.reduce((s, r) => s + Number(r.amount || 0), 0)
  const balance = total - paid

  // Mientras no se toque el valor, el pago por defecto es el total (pago completo).
  useEffect(() => {
    if (!amountTouched && rows.length === 1) {
      setRows((rs) => [{ ...rs[0], amount: total > 0 ? String(total) : '' }])
    }
  }, [total, amountTouched, rows.length])

  useEffect(() => {
    setStartError('')
    if (!planId || !id) return setPreview(null)
    let cancelled = false
    supabase.rpc('preview_membership', { p_member_id: id, p_plan_id: planId, p_quantity: quantity, p_start_date: startDate || null }).then(({ data, error }) => {
      if (cancelled) return
      if (error) return setStartError(errorMessage(error))
      if (Array.isArray(data) && data[0]) {
        setPreview(data[0])
        if (!startDate) setAutoStart(data[0].start_date)
      }
    })
    return () => {
      cancelled = true
    }
  }, [planId, quantity, id, startDate])

  const groups = useMemo(() => {
    return {
      memberships: plans.filter((p) => !p.is_day_pass && !p.entries),
      tickets: plans.filter((p) => !p.is_day_pass && p.entries),
      dayPasses: plans.filter((p) => p.is_day_pass),
    }
  }, [plans])

  if (loadError) return <Alert>{loadError}</Alert>
  if (!loaded) return <Spinner />

  function setRow(i: number, patch: Partial<PayRow>) {
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  }

  function setCartQty(pid: string, q: number) {
    setCart((c) => ({ ...c, [pid]: Math.max(0, Math.min(999, q)) }))
  }

  // Ya pagó un periodo que todavía no ha empezado a correr o que no ha vencido.
  const alreadyPaid = Boolean(plan && !plan.is_day_pass && member?.due_date && today && member.due_date > today)

  async function submit(e: FormEvent, approvedId?: string, stockAuthId?: string) {
    e?.preventDefault()
    if (busy) return
    setError('')
    if (startError) return setError(startError)
    if (!plan && cartItems.length === 0) return setError(id ? 'Escoge un plan o agrega productos.' : 'Agrega al menos un producto.')
    if (!cashOpen) return setError('No hay caja abierta. Abre la caja antes de cobrar.')
    if (promoValue + discountValue > subtotal) return setError('El descuento no puede ser mayor que el valor.')
    let auth = approvedId ?? (authId && discountValue <= authId.amount ? authId.id : undefined)
    if (discountValue > 0 && !manager && !auth) return setAskAuth(true)
    if (discountValue === 0) auth = undefined
    const payments = rows
      .filter((r) => Number(r.amount) > 0)
      .map((r) => ({ payment_method_id: r.methodId, amount: Number(r.amount) }))
    if (paid > total) return setError('Lo pagado no puede ser mayor que el total.')
    if (!id && paid < total) return setError('Una venta sin usuario se paga completa.')
    const items: Record<string, unknown>[] = []
    if (plan) items.push({ plan_id: plan.id, quantity })
    for (const c of cartItems) items.push({ product_id: c.product.id, quantity: c.qty })
    setBusy(true)
    const { data, error } = await supabase.rpc('create_sale', {
      p_member_id: id ?? null,
      p_items: items,
      p_discount: discountValue,
      p_payments: payments,
      p_idempotency_key: key.current,
      p_notes: '',
      p_promotion_id: promo?.id ?? null,
      p_auth_request_id: auth ?? null,
      p_stock_auth_id: stockAuthId ?? null,
      p_start_date: plan && !plan.is_day_pass && startDate ? startDate : null,
    })
    if (error) {
      setBusy(false)
      const m = /^stock:([0-9a-f-]+):(\d+)$/.exec(error.hint ?? '')
      if (m && !manager) {
        setAskStock({ productId: m[1], qty: Number(m[2]) })
        return setError(errorMessage(error))
      }
      return setError(errorMessage(error))
    }
    navigate(`/ventas/${data}`, { replace: true })
  }

  const renewalNote =
    !member ? null
      : member.status === 'active' ? 'Renovación anticipada: arranca cuando vence la membresía actual.'
      : member.status === 'expired' ? 'Renovación: arranca desde que se venció. Si quieres otra fecha, cámbiala abajo.'
        : null

  return (
    <>
      {member ? (
        <>
          <Link to={`/socios/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-silver">
            <Icon name="back" className="h-4 w-4" /> Volver a la ficha
          </Link>
          <PageHeader title="Cobrar" subtitle={joinParts([`${member.first_names} ${member.last_names}`.trim(), docText(member)])} />
        </>
      ) : (
        <PageHeader title="Vender" subtitle="Venta de productos o servicios sin usuario. Para cobrar un plan, entra por la ficha del usuario." />
      )}

      <form onSubmit={submit} className="grid gap-5 lg:grid-cols-[1fr_22rem]" noValidate>
        <div className="space-y-5">
          {member && <Card title="Plan" actions={plan && <Button type="button" variant="ghost" onClick={() => setPlanId('')}>Quitar plan</Button>}>
            <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted">
              Estado actual: <MemberStatusBadge status={member.status} />
              {member.due_date && <span>· vence {formatDate(member.due_date)}</span>}
            </div>
            {[['Membresías', groups.memberships], ['Tiquetera', groups.tickets], ['Rutina del día', groups.dayPasses]].map(([label, list]) => (
              (list as Plan[]).length > 0 && (
                <div key={label as string} className="mb-4 last:mb-0">
                  <div className="mb-2 text-xs tracking-wider text-muted uppercase">{label as string}</div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {(list as Plan[]).map((p) => (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => { setPlanId(p.id); setPromoId(planPromo(p.id)?.id ?? '') }}
                        className={`flex min-h-16 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition ${
                          planId === p.id ? 'border-accent bg-accent/10' : 'border-line bg-bg hover:border-muted'
                        }`}
                        aria-pressed={planId === p.id}
                      >
                        <span>
                          <span className="block text-sm font-medium text-silver">{p.name}</span>
                          <span className="text-xs text-muted">{planText(p)}</span>
                          {(() => {
                            const pp = planPromo(p.id)
                            if (!pp) return null
                            const left = promoLeft[pp.id]
                            return <span className="mt-1 block text-xs font-semibold text-accent">Promoción {pp.name}{left != null && ` · quedan ${left} cupos`}</span>
                          })()}
                        </span>
                        <span className="font-display text-xl font-semibold text-silver">{formatMoney(p.price)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )
            ))}
            {plan && !plan.is_day_pass && (
              <div className="mt-4 max-w-xs">
                <Field label="Periodos por adelantado" hint="Se crean membresías seguidas.">
                  <Select value={qty} onChange={(e) => setQty(Number(e.target.value))}>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                  </Select>
                </Field>
              </div>
            )}
            {preview && (
              <div className="mt-4 rounded-lg border border-line bg-bg p-3 text-sm">
                <div className="text-silver">
                  Desde <strong>{formatDate(preview.start_date)}</strong> · Vuelve a pagar el <strong>{formatDate(preview.due_date)}</strong>
                </div>
                {alreadyPaid && member?.due_date && (
                  <div className="mt-2 rounded-md border border-accent/40 bg-accent/10 px-2 py-1.5 text-xs text-orange-100">
                    Ya tiene pago hasta el <strong>{formatDate(member.due_date)}</strong>. Este cobro suma un periodo más desde esa fecha.
                  </div>
                )}
                {plan?.is_day_pass ? <div className="mt-1 text-xs text-muted">Vale solo por hoy.</div> : renewalNote && <div className="mt-1 text-xs text-muted">{renewalNote}</div>}
              </div>
            )}
            {plan && !plan.is_day_pass && id && (preview || startError) && today && (
              <div className="mt-3 space-y-2">
                <Field label="Fecha de inicio" hint="Escoge desde qué día cuenta el plan.">
                  <Input
                    type="date"
                    value={startDate || preview?.start_date || ''}
                    onChange={(e) => setStartDate(e.target.value === autoStart ? '' : e.target.value)}
                  />
                </Field>
                <div className="flex flex-wrap gap-2">
                  {startDate && <Button type="button" variant="ghost" onClick={() => setStartDate('')}>Usar fecha automática</Button>}
                </div>
                {startError && <Alert>{startError}</Alert>}
              </div>
            )}
          </Card>}

          <Card title="Productos y servicios">
            {products.length === 0 ? (
              <p className="text-sm text-muted">No hay productos con precio de venta. Configúralos en Productos.</p>
            ) : (
              <ul className="divide-y divide-line/60">
                {products.map((p) => {
                  const q = cart[p.id] ?? 0
                  const short = !p.is_service && q > p.stock
                  return (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-silver">{p.name}</div>
                        <div className={`text-xs ${short ? 'text-danger' : 'text-muted'}`}>
                          {formatMoney(p.sale_price)}{!p.is_service && ` · quedan ${p.stock}`}{short && !manager && ' · necesita autorización'}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button type="button" variant="secondary" className="h-10 w-10 px-0" aria-label={`Quitar ${p.name}`} disabled={q === 0} onClick={() => setCartQty(p.id, q - 1)}>−</Button>
                        <span className="w-8 text-center font-display text-lg text-silver" aria-live="polite">{q}</span>
                        <Button type="button" variant="secondary" className="h-10 w-10 px-0" aria-label={`Agregar ${p.name}`} onClick={() => setCartQty(p.id, q + 1)}>+</Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          <Card title="Pago" actions={rows.length < methods.length && (
            <Button type="button" variant="secondary" onClick={() => { setAmountTouched(true); setRows([...rows, { methodId: methods.find((m) => !rows.some((r) => r.methodId === m.id))?.id ?? methods[0].id, amount: '' }]) }}>
              <Icon name="plus" className="h-4 w-4" /> Otro método
            </Button>
          )}>
            <div className="space-y-3">
              {rows.map((r, i) => (
                <div key={i} className="flex items-end gap-2">
                  <div className="grid flex-1 gap-2 sm:grid-cols-2">
                    <Field label={i === 0 ? 'Método' : ''}>
                      <Select value={r.methodId} onChange={(e) => setRow(i, { methodId: e.target.value })} aria-label="Método de pago">
                        {methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </Select>
                    </Field>
                    <Field label={i === 0 ? 'Valor recibido' : ''}>
                      <Input
                        inputMode="numeric"
                        aria-label="Valor"
                        value={r.amount ? formatMoney(r.amount) : ''}
                        placeholder="$0"
                        onChange={(e) => { setAmountTouched(true); setRow(i, { amount: parseMoneyInput(e.target.value) ?? '' }) }}
                      />
                    </Field>
                  </div>
                  {rows.length > 1 && (
                    <Button type="button" variant="ghost" className="px-2" aria-label="Quitar pago" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                      <Icon name="trash" className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
              <p className="text-xs text-muted">{member ? 'Si paga solo una parte, el resto queda como saldo pendiente. Puede entrenar con saldo.' : 'Una venta sin usuario se paga completa.'}</p>
            </div>
          </Card>
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <Card title="Resumen">
            <dl className="space-y-2 text-sm">
              <Row label="Valor">{formatMoney(subtotal)}</Row>
              {validPromos.length > 0 && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Promoción</dt>
                  <dd className="w-40">
                    <Select value={promoId} onChange={(e) => setPromoId(e.target.value)} aria-label="Promoción">
                      <option value="">Ninguna</option>
                      {validPromos.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </Select>
                  </dd>
                </div>
              )}
              {promoValue > 0 && <Row label="Descuento promoción"><span className="text-accent">-{formatMoney(promoValue)}</span></Row>}
              {(
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Descuento</dt>
                  <dd className="w-32">
                    <Input inputMode="numeric" value={discount} placeholder="$0" className="text-right" onChange={(e) => { const v = parseMoneyInput(e.target.value); setDiscount(v ? formatMoney(v) : '') }} aria-label="Descuento" />
                  </dd>
                </div>
              )}
              {!manager && discountValue > 0 && (
                <p className="text-xs text-muted">
                  {authId && discountValue <= authId.amount ? 'Descuento autorizado por el Dueño.' : 'Este descuento necesita autorización del Dueño. Se pide al cobrar.'}
                </p>
              )}
              <div className="border-t border-line pt-2">
                <Row label="Total"><span className="font-display text-2xl font-bold text-silver">{formatMoney(total)}</span></Row>
              </div>
              <Row label="Pagado"><span className="text-income">{formatMoney(paid)}</span></Row>
              <Row label="Saldo"><span className={balance > 0 ? 'font-semibold text-danger' : balance < 0 ? 'text-danger' : 'text-silver'}>{formatMoney(balance)}</span></Row>
            </dl>
            {balance < 0 && <div className="mt-3"><Alert>Lo pagado supera el total.</Alert></div>}
            {cashOpen === false && (
              <div className="mt-3"><Alert>No hay caja abierta. <Link to="/caja" className="underline">Abre la caja</Link> antes de cobrar.</Alert></div>
            )}
            {error && <div className="mt-3"><Alert>{error}</Alert></div>}
            <Button type="submit" loading={busy} disabled={(!plan && cartItems.length === 0) || balance < 0 || !cashOpen} className="mt-4 w-full min-h-12 text-base">
              {busy ? 'Cobrando…' : `Cobrar ${formatMoney(total)}`}
            </Button>
          </Card>
        </div>
      </form>

      {askStock && (
        <AuthorizeDialog
          kind="negative_stock"
          payload={{ product_id: askStock.productId, quantity: askStock.qty }}
          title="Vender sin stock"
          description={`No hay suficiente ${products.find((p) => p.id === askStock.productId)?.name ?? 'producto'} en inventario. Para vender ${askStock.qty} se necesita autorización del Dueño.`}
          onClose={() => setAskStock(null)}
          onDone={(reqId) => {
            setAskStock(null)
            setError('')
            submit(undefined as unknown as FormEvent, undefined, reqId)
          }}
        />
      )}
      {askAuth && (
        <AuthorizeDialog
          kind="discount"
          payload={{ member_id: id ?? null, amount: discountValue, detail: plan?.name ?? 'productos' }}
          title="Autorizar descuento"
          description={`Descuento de ${formatMoney(discountValue)}${member ? ` para ${member.first_names} ${member.last_names}` : ''}.`}
          onClose={() => setAskAuth(false)}
          onDone={(reqId) => {
            setAskAuth(false)
            setAuthId({ id: reqId, amount: discountValue })
            submit(undefined as unknown as FormEvent, reqId)
          }}
        />
      )}
      {!id && <TodaySales />}
    </>
  )
}

/** Ventas de productos de hoy (sin usuario), para ver su comprobante o anularlas. */
function TodaySales() {
  const navigate = useNavigate()
  const today = useToday()
  const [rows, setRows] = useState<(SaleOverview & { items: string })[] | null>(null)
  useEffect(() => {
    if (!today) return
    ;(async () => {
      const { data } = await supabase.from('sale_overview').select('*').is('member_id', null).eq('sale_date', today).order('created_at', { ascending: false })
      const list = (data as SaleOverview[]) ?? []
      const { data: it } = list.length ? await supabase.from('sale_items').select('sale_id, description, quantity').in('sale_id', list.map((x) => x.id)) : { data: [] }
      const byId: Record<string, string[]> = {}
      for (const i of (it as { sale_id: string; description: string; quantity: number }[]) ?? []) (byId[i.sale_id] ??= []).push(`${i.description}${i.quantity > 1 ? ` × ${i.quantity}` : ''}`)
      setRows(list.map((x) => ({ ...x, items: (byId[x.id] ?? []).join(', ') })))
    })()
  }, [today])
  if (!rows || rows.length === 0) return null
  return (
    <Card title="Ventas de hoy" className="mt-5">
      <ul className="divide-y divide-line">
        {rows.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className={s.status === 'voided' ? 'text-muted line-through' : 'text-silver'}>
              #{s.receipt_no} · {s.items || 'Venta'} · {formatMoney(s.total)}
              {s.status === 'voided' && <span className="ml-2 no-underline">(anulada)</span>}
            </span>
            <Button variant="ghost" onClick={() => navigate(`/ventas/${s.id}`)}>Ver / anular</Button>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}
