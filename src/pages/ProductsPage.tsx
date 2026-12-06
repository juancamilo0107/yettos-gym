import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Spinner } from '../components/ui'
import { Icon } from '../components/Icon'
import { errorMessage, newIdempotencyKey, supabase } from '../lib/supabase'
import { formatDateTime, formatMoney, parseMoneyInput } from '../lib/format'
import { isManager } from '../nav'
import type { InventoryKind, InventoryMovement, Product } from '../lib/types'

const KIND_LABEL: Record<InventoryKind, string> = {
  purchase: 'Entrada por compra',
  sale: 'Venta',
  waste: 'Merma',
  adjustment: 'Ajuste',
  sale_void: 'Venta anulada',
}

type Action = { kind: 'purchase' | 'waste' | 'adjustment'; product: Product }

export default function ProductsPage() {
  const { profile } = useAuth()
  const manager = isManager(profile?.role)
  const navigate = useNavigate()
  const [products, setProducts] = useState<Product[] | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Product | 'new' | null>(null)
  const [action, setAction] = useState<Action | null>(null)
  const [history, setHistory] = useState<Product | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('products').select('*').order('is_service').order('sort_order').order('name')
    if (error) return setError(errorMessage(error))
    setProducts(data as Product[])
  }, [])

  useEffect(() => { load() }, [load])

  async function toggle(p: Product) {
    const { error } = await supabase.from('products').update({ active: !p.active }).eq('id', p.id)
    if (error) setError(errorMessage(error))
    load()
  }

  return (
    <>
      <PageHeader
        title="Productos e inventario"
        actions={
          <>
            <Button variant="secondary" onClick={() => navigate('/vender')}>Vender sin usuario</Button>
            {manager && <Button onClick={() => setEditing('new')}><Icon name="plus" className="h-4 w-4" /> Nuevo</Button>}
          </>
        }
      />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <Card>
        {!products ? <Spinner /> : (
          <ul className="-my-2 divide-y divide-line/60">
            {products.map((p) => {
              const low = !p.is_service && p.stock <= p.min_stock
              return (
                <li key={p.id} className={`flex flex-wrap items-center justify-between gap-3 py-3 ${p.active ? '' : 'opacity-60'}`}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 font-medium text-silver">
                      {p.name}
                      {p.is_service && <Badge>Servicio</Badge>}
                      {!p.active && <Badge>Inactivo</Badge>}
                      {Number(p.sale_price) === 0 && <Badge tone="danger">Sin precio</Badge>}
                      {!p.is_service && p.active && (p.stock <= 0 ? <Badge tone="danger">Agotado</Badge> : low && <Badge tone="danger">Por acabarse</Badge>)}
                    </div>
                    <div className="text-xs text-muted">
                      Venta {formatMoney(p.sale_price)}
                      {!p.is_service && manager && <> · Compra {formatMoney(p.cost_price)}</>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!p.is_service && (
                      <span className={`mr-2 font-display text-2xl font-semibold ${p.stock < 0 || low ? 'text-danger' : 'text-silver'}`} title="Stock">
                        {p.stock} <span className="text-xs font-normal text-muted">en stock</span>
                      </span>
                    )}
                    {!p.is_service && p.active && (
                      <>
                        <Button variant="secondary" onClick={() => setAction({ kind: 'purchase', product: p })}>Entrada</Button>
                        <Button variant="ghost" onClick={() => setAction({ kind: 'waste', product: p })}>Merma</Button>
                        {manager && <Button variant="ghost" onClick={() => setAction({ kind: 'adjustment', product: p })}>Ajuste</Button>}
                        <Button variant="ghost" onClick={() => setHistory(p)}>Historial</Button>
                      </>
                    )}
                    {manager && (
                      <>
                        <Button variant="ghost" onClick={() => setEditing(p)} aria-label={`Editar ${p.name}`}><Icon name="edit" className="h-4 w-4" /></Button>
                        <Button variant="ghost" onClick={() => toggle(p)}>{p.active ? 'Desactivar' : 'Activar'}</Button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
      {editing && <ProductForm product={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); load() }} />}
      {action && <MoveDialog action={action} onClose={() => setAction(null)} onDone={() => { setAction(null); load() }} />}
      {history && <HistoryDialog product={history} onClose={() => setHistory(null)} />}
    </>
  )
}

function ProductForm({ product, onClose, onDone }: { product: Product | null; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(product?.name ?? '')
  const [isService, setIsService] = useState(product?.is_service ?? false)
  const [cost, setCost] = useState(product ? String(Number(product.cost_price)) : '')
  const [price, setPrice] = useState(product ? String(Number(product.sale_price)) : '')
  const [minStock, setMinStock] = useState(String(product?.min_stock ?? 0))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (name.trim().length < 2) return setError('Escribe el nombre.')
    setBusy(true)
    const row = { name: name.trim(), cost_price: Number(cost || 0), sale_price: Number(price || 0), min_stock: Number(minStock || 0) }
    const { error } = product
      ? await supabase.from('products').update(row).eq('id', product.id)
      : await supabase.from('products').insert({ ...row, is_service: isService })
    if (error) {
      setBusy(false)
      return setError(/duplicate|unique/i.test(error.message) ? 'Ya existe un producto con ese nombre.' : errorMessage(error))
    }
    onDone()
  }

  return (
    <Modal title={product ? 'Editar producto' : 'Nuevo producto o servicio'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nombre"><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        {!product && (
          <label className="flex items-center gap-2 text-sm text-silver">
            <input type="checkbox" checked={isService} onChange={(e) => setIsService(e.target.checked)} className="h-4 w-4 accent-[#E08A3C]" />
            Es un servicio (no lleva inventario), como el entrenamiento personalizado
          </label>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {!isService && (
            <Field label="Precio de compra">
              <Input inputMode="numeric" value={cost ? formatMoney(cost) : ''} placeholder="$0" onChange={(e) => setCost(parseMoneyInput(e.target.value) ?? '')} />
            </Field>
          )}
          <Field label="Precio de venta">
            <Input inputMode="numeric" value={price ? formatMoney(price) : ''} placeholder="$0" onChange={(e) => setPrice(parseMoneyInput(e.target.value) ?? '')} />
          </Field>
        </div>
        {!isService && (
          <Field label="Avisar cuando el stock llegue a" hint="Se marca en rojo al llegar a este número.">
            <Input inputMode="numeric" value={minStock} onChange={(e) => setMinStock(e.target.value.replace(/\D/g, ''))} />
          </Field>
        )}
        {product && !product.is_service && <p className="text-xs text-muted">El stock no se edita aquí: se mueve con Entrada, Merma o Ajuste.</p>}
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Guardar</Button>
        </div>
      </form>
    </Modal>
  )
}

function MoveDialog({ action, onClose, onDone }: { action: Action; onClose: () => void; onDone: () => void }) {
  const { kind, product } = action
  const [qty, setQty] = useState('')
  const [sign, setSign] = useState<1 | -1>(-1)
  const [cost, setCost] = useState(String(Number(product.cost_price) || ''))
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const key = useRef(newIdempotencyKey())

  const title = kind === 'purchase' ? 'Entrada por compra' : kind === 'waste' ? 'Merma' : 'Ajuste de inventario'

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    const n = Number(qty)
    if (!n) return setError('Escribe la cantidad.')
    if (kind !== 'purchase' && reason.trim().length < 3) return setError('Escribe el motivo.')
    setBusy(true)
    const { error } = await supabase.rpc('inventory_move', {
      p_product_id: product.id,
      p_kind: kind,
      p_qty: kind === 'adjustment' ? n * sign : n,
      p_reason: reason,
      p_unit_cost: kind === 'purchase' && cost ? Number(cost) : null,
      p_idempotency_key: key.current,
    })
    if (error) {
      setBusy(false)
      return setError(errorMessage(error))
    }
    onDone()
  }

  return (
    <Modal title={`${title}: ${product.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">Stock actual: <span className="text-silver">{product.stock}</span></p>
        {kind === 'adjustment' && (
          <div className="grid grid-cols-2 gap-2">
            {([[1, 'Sumar'], [-1, 'Restar']] as const).map(([v, l]) => (
              <button key={v} type="button" aria-pressed={sign === v} onClick={() => setSign(v)}
                className={`min-h-11 rounded-lg border text-sm ${sign === v ? 'border-accent bg-accent/10 font-semibold text-accent' : 'border-line text-muted'}`}>{l}</button>
            ))}
          </div>
        )}
        <Field label="Cantidad"><Input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, '').slice(0, 4))} autoFocus /></Field>
        {kind === 'purchase' && (
          <Field label="Costo por unidad" hint="Actualiza el precio de compra del producto.">
            <Input inputMode="numeric" value={cost ? formatMoney(cost) : ''} placeholder="$0" onChange={(e) => setCost(parseMoneyInput(e.target.value) ?? '')} />
          </Field>
        )}
        <Field label={kind === 'purchase' ? 'Nota (opcional)' : 'Motivo'}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={kind === 'waste' ? 'Ej.: se venció, se rompió' : kind === 'adjustment' ? 'Ej.: conteo físico' : 'Ej.: proveedor'} />
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Registrar</Button>
        </div>
      </form>
    </Modal>
  )
}

function HistoryDialog({ product, onClose }: { product: Product; onClose: () => void }) {
  const [rows, setRows] = useState<InventoryMovement[] | null>(null)
  const [names, setNames] = useState<Record<string, string>>({})

  useEffect(() => {
    Promise.all([
      supabase.from('inventory_movements').select('*').eq('product_id', product.id).order('created_at', { ascending: false }).limit(100),
      supabase.from('profiles').select('id, full_name'),
    ]).then(([m, p]) => {
      setRows((m.data as InventoryMovement[]) ?? [])
      setNames(Object.fromEntries(((p.data as { id: string; full_name: string }[]) ?? []).map((x) => [x.id, x.full_name])))
    })
  }, [product.id])

  return (
    <Modal title={`Historial: ${product.name}`} onClose={onClose}>
      {!rows ? <Spinner /> : rows.length === 0 ? <p className="text-sm text-muted">Sin movimientos.</p> : (
        <ul className="divide-y divide-line/60 text-sm">
          {rows.map((m) => (
            <li key={m.id} className="flex items-start justify-between gap-3 py-2">
              <div>
                <div className="text-silver">{KIND_LABEL[m.kind]}{m.reason && <span className="text-muted"> · {m.reason}</span>}</div>
                <div className="text-xs text-muted">{formatDateTime(m.created_at)} · {names[m.created_by] ?? '—'}</div>
              </div>
              <div className="text-right">
                <div className={m.quantity > 0 ? 'text-income' : 'text-danger'}>{m.quantity > 0 ? '+' : ''}{m.quantity}</div>
                <div className="text-xs text-muted">queda {m.stock_after}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
