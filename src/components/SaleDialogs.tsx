import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Alert, Button, Field, Input, Modal, Select, Textarea } from './ui'
import { errorMessage, newIdempotencyKey, supabase } from '../lib/supabase'
import { formatMoney, parseMoneyInput } from '../lib/format'
import type { PaymentMethod, SaleOverview } from '../lib/types'

/** Abono a una venta con saldo pendiente. */
export function AddPaymentDialog({ sale, onClose, onDone }: { sale: SaleOverview; onClose: () => void; onDone: () => void }) {
  const [methods, setMethods] = useState<PaymentMethod[]>([])
  const [methodId, setMethodId] = useState('')
  const [amount, setAmount] = useState(String(Number(sale.balance)))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const key = useRef(newIdempotencyKey())

  useEffect(() => {
    supabase.from('payment_methods').select('*').eq('active', true).order('sort_order').then(({ data }) => {
      const ms = (data as PaymentMethod[]) ?? []
      setMethods(ms)
      setMethodId((ms.find((m) => m.is_cash) ?? ms[0])?.id ?? '')
    })
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    const v = Number(amount || 0)
    if (v <= 0) return setError('Escribe el valor del abono.')
    if (v > Number(sale.balance)) return setError(`El abono no puede superar el saldo (${formatMoney(sale.balance)}).`)
    setBusy(true)
    const { error } = await supabase.rpc('add_payment', {
      p_sale_id: sale.id, p_payment_method_id: methodId, p_amount: v, p_idempotency_key: key.current,
    })
    if (error) {
      setBusy(false)
      return setError(errorMessage(error))
    }
    onDone()
  }

  return (
    <Modal title="Registrar abono" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">Comprobante #{sale.receipt_no} · Saldo pendiente <span className="font-semibold text-danger">{formatMoney(sale.balance)}</span></p>
        <Field label="Método de pago">
          <Select value={methodId} onChange={(e) => setMethodId(e.target.value)}>
            {methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </Field>
        <Field label="Valor">
          <Input inputMode="numeric" value={amount ? formatMoney(amount) : ''} placeholder="$0" onChange={(e) => setAmount(parseMoneyInput(e.target.value) ?? '')} autoFocus />
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Registrar abono</Button>
        </div>
      </form>
    </Modal>
  )
}

/** Anulación de una venta completa (membresías y pagos quedan sin efecto). */
export function VoidSaleDialog({ sale, onClose, onDone }: { sale: SaleOverview; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (reason.trim().length < 5) return setError('Escribe el motivo de la anulación.')
    setBusy(true)
    const { error } = await supabase.rpc('void_sale', { p_sale_id: sale.id, p_reason: reason })
    if (error) {
      setBusy(false)
      return setError(errorMessage(error))
    }
    onDone()
  }

  return (
    <Modal title={`Anular comprobante #${sale.receipt_no}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Alert>
          Se anula la venta de {formatMoney(sale.total)}: sus membresías y sus pagos ({formatMoney(sale.paid)}) quedan sin efecto. No se puede deshacer. Queda registrado quién la anuló y por qué.
        </Alert>
        <Field label="Motivo"><Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="danger" loading={busy}>Anular venta</Button>
        </div>
      </form>
    </Modal>
  )
}
