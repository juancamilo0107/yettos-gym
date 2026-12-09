import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Badge, Button, Card, PageHeader, Spinner } from '../components/ui'
import { MemberStatusBadge } from '../components/MemberStatus'
import { AddPaymentDialog, VoidSaleDialog } from '../components/SaleDialogs'
import { AuthorizeDialog } from '../components/AuthorizeDialog'
import { FreezeDialog } from '../components/FreezeDialog'
import { GuestPassCard } from '../components/GuestPass'
import { Icon } from '../components/Icon'
import { errorMessage, supabase } from '../lib/supabase'
import { docText, formatDate, formatDateTime, formatMoney } from '../lib/format'
import { ageOn, useToday } from '../lib/today'
import { canCharge, canEditMembers, isManager } from '../nav'
import { DOC_TYPES, type CustomField, type Freeze, type Member, type MemberSummary, type Membership, type Payment, type SaleItem, type SaleOverview } from '../lib/types'

export default function MemberPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const today = useToday()
  const [member, setMember] = useState<Member | null>(null)
  const [fields, setFields] = useState<CustomField[]>([])
  const [summary, setSummary] = useState<MemberSummary | null>(null)
  const [memberships, setMemberships] = useState<Membership[]>([])
  const [sales, setSales] = useState<SaleOverview[]>([])
  const [items, setItems] = useState<SaleItem[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [freezes, setFreezes] = useState<Freeze[]>([])
  const [dialog, setDialog] = useState<{ kind: 'pay' | 'void' | 'void-auth'; sale: SaleOverview } | { kind: 'freeze' } | null>(null)
  const frontDesk = canEditMembers(profile?.role)
  const charger = canCharge(profile?.role)

  const loadMoney = useCallback(async () => {
    const [ms, sm, fz] = await Promise.all([
      supabase.from('memberships').select('*').eq('member_id', id!).order('start_date', { ascending: false }),
      supabase.from('member_summary').select('*').eq('id', id!).maybeSingle(),
      supabase.from('membership_freezes').select('*').eq('member_id', id!).order('start_date', { ascending: false }),
    ])
    setMemberships((ms.data as Membership[]) ?? [])
    setFreezes((fz.data as Freeze[]) ?? [])
    setSummary((sm.data as MemberSummary) ?? null)
    if (!charger) return
    const { data: ss } = await supabase.from('sale_overview').select('*').eq('member_id', id!).order('created_at', { ascending: false })
    const list = (ss as SaleOverview[]) ?? []
    setSales(list)
    const ids = list.map((s) => s.id)
    if (ids.length) {
      const [it, pay] = await Promise.all([
        supabase.from('sale_items').select('*').in('sale_id', ids),
        supabase.from('payments').select('*').in('sale_id', ids).order('paid_at'),
      ])
      setItems((it.data as SaleItem[]) ?? [])
      setPayments((pay.data as Payment[]) ?? [])
    }
    const { data: ps } = await supabase.from('profiles').select('id, full_name')
    setNames(Object.fromEntries(((ps as { id: string; full_name: string }[]) ?? []).map((p) => [p.id, p.full_name])))
  }, [id, charger])

  useEffect(() => {
    supabase.from('members').select('*').eq('id', id!).maybeSingle().then(({ data, error }) => {
      if (error) setError(errorMessage(error))
      else if (!data) setError('No se encontró el usuario.')
      else setMember(data as Member)
    })
    supabase.from('member_custom_fields').select('*').order('sort_order').order('label')
      .then(({ data }) => setFields((data as CustomField[]) ?? []))
    loadMoney()
  }, [id, loadMoney])

  if (error) return <Alert>{error}</Alert>
  if (!member) return <Spinner />

  const age = today ? ageOn(member.birth_date, today) : null
  const isMinor = age !== null && age < 18
  const docLabel = DOC_TYPES.find((d) => d.value === member.doc_type)?.label ?? member.doc_type
  const balance = sales.reduce((sum, s) => sum + (s.status === 'active' ? Number(s.balance) : 0), 0)
  const extras = fields.filter((f) => member.extra?.[f.id] !== undefined && member.extra?.[f.id] !== null && member.extra?.[f.id] !== '')

  return (
    <>
      <Link to="/socios" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-silver">
        <Icon name="back" className="h-4 w-4" /> Usuarios
      </Link>
      <PageHeader
        title={`${member.first_names} ${member.last_names}`}
        subtitle={docText(member) || 'Sin documento registrado'}
        actions={canEditMembers(profile?.role) && (
          <Button variant="secondary" onClick={() => navigate(`/socios/${member.id}/editar`)}>
            <Icon name="edit" className="h-4 w-4" /> Editar
          </Button>
        )}
      />

      {isMinor && !member.guardian_name && (
        <div className="mb-4"><Alert>Es menor de edad y no tiene acudiente registrado.</Alert></div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Membresía" className="lg:col-span-1">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {summary ? <MemberStatusBadge status={summary.status} /> : <Badge>…</Badge>}
              {summary?.frozen_until && <Badge tone="accent">Congelado hasta el {formatDate(summary.frozen_until)}</Badge>}
            </div>
            {summary?.current_plan && <div className="text-sm text-silver">{summary.current_plan}</div>}
            {summary?.entries_total != null && (
              <div>
                <div className="text-xs tracking-wide text-muted uppercase">Tiquetera</div>
                <div className={`font-display text-2xl font-semibold ${(summary.entries_used ?? 0) >= summary.entries_total ? 'text-danger' : 'text-silver'}`}>
                  {(summary.entries_used ?? 0) >= summary.entries_total ? 'Sin entradas' : `Quedan ${summary.entries_total - (summary.entries_used ?? 0)} de ${summary.entries_total}`}
                </div>
                <div className="text-xs text-muted">Cada asistencia registrada gasta una entrada.</div>
              </div>
            )}
            {summary?.due_date && (
              <div>
                <div className="text-xs tracking-wide text-muted uppercase">{summary.status === 'expired' ? 'Venció el' : summary.entries_total != null ? 'Las entradas vencen el' : 'Vuelve a pagar el'}</div>
                <div className={`font-display text-2xl font-semibold ${summary.status === 'expired' ? 'text-danger' : 'text-silver'}`}>{formatDate(summary.due_date)}</div>
              </div>
            )}
            {charger && balance > 0 && (
              <div>
                <div className="text-xs tracking-wide text-muted uppercase">Saldo pendiente</div>
                <div className="font-display text-2xl font-bold text-danger">{formatMoney(balance)}</div>
              </div>
            )}
            {charger && (
              <Button className="w-full min-h-12" onClick={() => navigate(`/socios/${member.id}/cobrar`)}>
                {summary?.status === 'none' ? 'Cobrar' : 'Renovar / cobrar'}
              </Button>
            )}
            {frontDesk && summary?.status === 'active' && today && (
              <Button variant="secondary" className="w-full" onClick={() => setDialog({ kind: 'freeze' })}>Congelar</Button>
            )}
          </div>
        </Card>

        <Card title="Datos" className="lg:col-span-2">
          <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
            <Item label="Documento">{member.doc_number ? `${docLabel} ${member.doc_number}` : <span className="text-muted">Falta registrar</span>}</Item>
            <Item label="Teléfono">
              {member.phone ? <a href={`tel:${member.phone}`} className="text-silver hover:text-accent">{member.phone}</a> : <span className="text-muted">Falta registrar</span>}
            </Item>
            <Item label="Fecha de nacimiento">
              {member.birth_date ? formatDate(member.birth_date) : <span className="text-muted">Falta registrar</span>}{age !== null && <span className="text-muted"> · {age} años</span>}
            </Item>
            <Item label="Registrado">{formatDateTime(member.created_at)}</Item>
            {member.notes && <div className="sm:col-span-2"><Item label="Observaciones"><span className="whitespace-pre-wrap">{member.notes}</span></Item></div>}
          </dl>
        </Card>

        {today && <GuestPassCard memberId={member.id} active={summary?.status === 'active' && memberships.some((m) => m.status === 'active' && !m.is_day_pass && !m.entries && m.start_date <= today && today < m.due_date && (Date.parse(m.due_date) - Date.parse(m.start_date)) / 86400000 >= 28)} today={today} canVoid={frontDesk} />}

        {(member.guardian_name || member.guardian_doc || member.guardian_phone) && (
          <Card title="Acudiente" className="lg:col-span-1">
            <dl className="space-y-3 text-sm">
              {member.guardian_name && <Item label="Nombre">{member.guardian_name}</Item>}
              {member.guardian_doc && <Item label="Documento">{member.guardian_doc}</Item>}
              {member.guardian_phone && <Item label="Teléfono"><a href={`tel:${member.guardian_phone}`} className="hover:text-accent">{member.guardian_phone}</a></Item>}
            </dl>
          </Card>
        )}

        {extras.length > 0 && (
          <Card title="Otros datos" className="lg:col-span-2">
            <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
              {extras.map((f) => {
                const v = member.extra[f.id]
                const shown = f.field_type === 'boolean' ? (v ? 'Sí' : 'No') : f.field_type === 'date' ? formatDate(String(v)) : String(v)
                return <Item key={f.id} label={f.label}>{shown}</Item>
              })}
            </dl>
          </Card>
        )}
      </div>

      {charger && (
        <Card title="Cobros" className="mt-5">
          {sales.length === 0 ? (
            <p className="text-sm text-muted">Todavía no tiene cobros.</p>
          ) : (
            <ul className="divide-y divide-line/60">
              {sales.map((s) => {
                const its = items.filter((i) => i.sale_id === s.id)
                const pays = payments.filter((p) => p.sale_id === s.id)
                const voided = s.status === 'voided'
                return (
                  <li key={s.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className={voided ? 'opacity-60' : ''}>
                        <div className="text-sm font-medium text-silver">
                          {its.map((i) => (i.quantity > 1 ? `${i.description} × ${i.quantity}` : i.description)).join(', ')}
                          {voided && <span className="ml-2"><Badge tone="danger">Anulada</Badge></span>}
                        </div>
                        <div className="text-xs text-muted">
                          #{s.receipt_no} · {formatDateTime(s.created_at)} · cobró {names[s.sold_by] ?? '—'}
                        </div>
                        <div className="mt-1 text-sm">
                          Total <span className="text-silver">{formatMoney(s.total)}</span>
                          {Number(s.discount) > 0 && <span className="text-muted"> (descuento {formatMoney(s.discount)})</span>}
                          {' · '}Pagado <span className="text-income">{formatMoney(s.paid)}</span>
                          {!voided && Number(s.balance) > 0 && <> · Saldo <span className="font-semibold text-danger">{formatMoney(s.balance)}</span></>}
                        </div>
                        {pays.length > 0 && (
                          <ul className="mt-1 space-y-0.5 text-xs text-muted">
                            {pays.map((p) => (
                              <li key={p.id} className={p.status === 'voided' ? 'line-through' : ''}>
                                {formatDate(p.paid_date)} · {p.method_name} · {formatMoney(p.amount)} · recibió {names[p.received_by] ?? '—'}
                              </li>
                            ))}
                          </ul>
                        )}
                        {voided && <div className="mt-1 text-xs text-danger">Anulada por {names[s.voided_by ?? ''] ?? '—'}: {s.void_reason}</div>}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {!voided && Number(s.balance) > 0 && <Button variant="secondary" onClick={() => setDialog({ kind: 'pay', sale: s })}>Abonar</Button>}
                        <Button variant="ghost" onClick={() => navigate(`/ventas/${s.id}`)}>Comprobante</Button>
                        {!voided && frontDesk && <Button variant="danger" onClick={() => setDialog({ kind: isManager(profile?.role) ? 'void' : 'void-auth', sale: s })}>Anular</Button>}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      )}

      <Card title="Historial de membresías" className="mt-5">
        {memberships.length === 0 ? (
          <p className="text-sm text-muted">Sin membresías.</p>
        ) : (
          <ul className="divide-y divide-line/60 text-sm">
            {memberships.map((m) => (
              <li key={m.id} className={`flex flex-wrap items-center justify-between gap-2 py-2 ${m.status === 'voided' ? 'opacity-50' : ''}`}>
                <span className="text-silver">{m.plan_name}</span>
                <span className="text-muted">
                  {m.is_day_pass ? formatDate(m.start_date) : `${formatDate(m.start_date)} → ${formatDate(m.due_date)}`}
                  {m.status === 'voided' && <span className="ml-2 text-danger">Anulada</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {freezes.length > 0 && (
          <>
            <h3 className="mt-5 mb-2 text-xs tracking-wide text-muted uppercase">Congelamientos</h3>
            <ul className="divide-y divide-line/60 text-sm">
              {freezes.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="text-silver">{f.days} días · {f.reason_type === 'viaje' ? 'Viaje' : 'Incapacidad'}</span>
                  <span className="text-muted">{formatDate(f.start_date)} → {formatDate(f.end_date)}{f.notes && ` · ${f.notes}`}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {dialog?.kind === 'freeze' && today && (
        <FreezeDialog memberId={member.id} memberName={`${member.first_names} ${member.last_names}`} today={today}
          onClose={() => setDialog(null)} onDone={() => { setDialog(null); loadMoney() }} />
      )}
      {dialog?.kind === 'void-auth' && (
        <AuthorizeDialog
          kind="void_sale"
          payload={{ sale_id: dialog.sale.id }}
          title={`Anular comprobante #${dialog.sale.receipt_no}`}
          description={`Se anula la venta de ${formatMoney(dialog.sale.total)}: sus membresías y pagos quedan sin efecto. Necesita autorización del Dueño.`}
          onClose={() => setDialog(null)}
          onDone={() => { setDialog(null); loadMoney() }}
        />
      )}
      {dialog?.kind === 'pay' && <AddPaymentDialog sale={dialog.sale} onClose={() => setDialog(null)} onDone={() => { setDialog(null); loadMoney() }} />}
      {dialog?.kind === 'void' && <VoidSaleDialog sale={dialog.sale} onClose={() => setDialog(null)} onDone={() => { setDialog(null); loadMoney() }} />}
    </>
  )
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs tracking-wide text-muted uppercase">{label}</dt>
      <dd className="mt-0.5 text-silver">{children}</dd>
    </div>
  )
}
