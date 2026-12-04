import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Badge, Button, Card, Field, Modal, PageHeader, Spinner, Textarea } from '../components/ui'
import { errorMessage, supabase } from '../lib/supabase'
import { formatDateTime } from '../lib/format'
import { isManager } from '../nav'
import type { AuthorizationRequest } from '../lib/types'

const STATUS: Record<AuthorizationRequest['status'], { label: string; tone: 'neutral' | 'accent' | 'danger' | 'income' }> = {
  pending: { label: 'Pendiente', tone: 'accent' },
  approved: { label: 'Aprobada', tone: 'income' },
  used: { label: 'Aprobada y aplicada', tone: 'income' },
  rejected: { label: 'Rechazada', tone: 'danger' },
  cancelled: { label: 'Cancelada', tone: 'neutral' },
}

export default function AuthorizationsPage() {
  const { profile } = useAuth()
  const manager = isManager(profile?.role)
  const [rows, setRows] = useState<AuthorizationRequest[] | null>(null)
  const [names, setNames] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [rejecting, setRejecting] = useState<AuthorizationRequest | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('authorization_requests').select('*').order('requested_at', { ascending: false }).limit(80)
    if (error) return setError(errorMessage(error))
    setRows(data as AuthorizationRequest[])
  }, [])

  useEffect(() => {
    load()
    supabase.from('profiles').select('id, full_name').then(({ data }) =>
      setNames(Object.fromEntries(((data as { id: string; full_name: string }[]) ?? []).map((p) => [p.id, p.full_name]))))
    // Las solicitudes nuevas aparecen solas (Realtime).
    const channel = supabase
      .channel('authorizations')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'authorization_requests' }, () => load())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [load])

  async function approve(r: AuthorizationRequest) {
    setBusyId(r.id)
    setError('')
    const { error } = await supabase.rpc('decide_authorization', { p_id: r.id, p_approve: true, p_note: '' })
    setBusyId('')
    if (error) setError(errorMessage(error))
    load()
  }

  async function cancel(r: AuthorizationRequest) {
    setBusyId(r.id)
    const { error } = await supabase.rpc('cancel_authorization', { p_id: r.id })
    setBusyId('')
    if (error) setError(errorMessage(error))
    load()
  }

  if (!rows) return error ? <Alert>{error}</Alert> : <Spinner />
  const pending = rows.filter((r) => r.status === 'pending')
  const done = rows.filter((r) => r.status !== 'pending')

  return (
    <>
      <PageHeader
        title="Autorizaciones"
        subtitle={manager ? 'Descuentos, anulaciones y congelamientos que pide Recepción.' : 'Tus solicitudes al Dueño.'}
      />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}

      <Card title={`Pendientes (${pending.length})`}>
        {pending.length === 0 ? <p className="text-sm text-muted">No hay solicitudes pendientes.</p> : (
          <ul className="divide-y divide-line/60">
            {pending.map((r) => (
              <li key={r.id} className="py-4 first:pt-0 last:pb-0">
                <div className="font-medium text-silver">{r.summary}</div>
                <div className="mt-1 text-sm text-muted">Motivo: {r.reason}</div>
                <div className="text-xs text-muted">Pidió {names[r.requested_by] ?? '—'} · {formatDateTime(r.requested_at)}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {manager ? (
                    <>
                      <Button className="min-h-11" loading={busyId === r.id} onClick={() => approve(r)}>Aprobar</Button>
                      <Button className="min-h-11" variant="danger" onClick={() => setRejecting(r)}>Rechazar</Button>
                    </>
                  ) : (
                    <Button variant="secondary" loading={busyId === r.id} onClick={() => cancel(r)}>Cancelar solicitud</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Historial" className="mt-5">
        {done.length === 0 ? <p className="text-sm text-muted">Sin solicitudes atendidas.</p> : (
          <ul className="divide-y divide-line/60 text-sm">
            {done.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="text-silver">{r.summary}</div>
                  <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                </div>
                <div className="mt-1 text-xs text-muted">
                  Motivo: {r.reason} · Pidió {names[r.requested_by] ?? '—'} · {formatDateTime(r.requested_at)}
                </div>
                {r.decided_by && (
                  <div className="text-xs text-muted">
                    {r.status === 'rejected' ? 'Rechazó' : 'Autorizó'} {names[r.decided_by] ?? '—'} · {r.method === 'pin' ? 'con PIN en el mostrador' : 'a distancia'} · {formatDateTime(r.decided_at)}
                    {r.decision_note && ` · ${r.decision_note}`}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {rejecting && <RejectDialog request={rejecting} onClose={() => setRejecting(null)} onDone={() => { setRejecting(null); load() }} />}
    </>
  )
}

function RejectDialog({ request, onClose, onDone }: { request: AuthorizationRequest; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (busy) return
    setBusy(true)
    const { error } = await supabase.rpc('decide_authorization', { p_id: request.id, p_approve: false, p_note: note })
    if (error) {
      setBusy(false)
      return setError(errorMessage(error))
    }
    onDone()
  }

  return (
    <Modal title="Rechazar solicitud" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-silver">{request.summary}</p>
        <Field label="Nota para Recepción (opcional)"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} autoFocus /></Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button variant="danger" loading={busy} onClick={submit}>Rechazar</Button>
        </div>
      </div>
    </Modal>
  )
}
