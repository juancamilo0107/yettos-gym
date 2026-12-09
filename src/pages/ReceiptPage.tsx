import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { VoidSaleDialog } from '../components/SaleDialogs'
import { AuthorizeDialog } from '../components/AuthorizeDialog'
import { canEditMembers, isManager } from '../nav'
import { Alert, Button, Spinner } from '../components/ui'
import { Icon } from '../components/Icon'
import { FullLogo } from '../components/Logo'
import { errorMessage, supabase } from '../lib/supabase'
import { docText, formatDate, formatDateTime, formatMoney, joinParts } from '../lib/format'
import type { GymSettings, Member, Membership, Payment, SaleItem, SaleOverview } from '../lib/types'

interface Data {
  sale: SaleOverview
  items: SaleItem[]
  payments: Payment[]
  memberships: Membership[]
  member: Member | null
  gym: GymSettings
  seller: string
}

export default function ReceiptPage() {
  const { id } = useParams()
  const { profile } = useAuth()
  const [data, setData] = useState<Data | null>(null)
  const [voiding, setVoiding] = useState(false)
  const [reload, setReload] = useState(0)
  const [error, setError] = useState('')
  const receiptRef = useRef<HTMLElement>(null)
  const [image, setImage] = useState<File | null>(null)
  const [imageFailed, setImageFailed] = useState(false)
  const [shareMsg, setShareMsg] = useState('')

  // La imagen se prepara apenas carga el comprobante: el celular solo deja compartir
  // si se hace justo al tocar el botón, sin esperas.
  useEffect(() => {
    if (!data || !receiptRef.current) return
    let cancel = false
    const node = receiptRef.current
    ;(async () => {
      try {
        await document.fonts.ready
        const { toBlob } = await import('html-to-image')
        // Copia fuera de pantalla y más ancha: así la imagen no sale tan alta (WhatsApp
        // recorta las imágenes muy alargadas) y no se corta si el logo carga tarde.
        const holder = document.createElement('div')
        holder.style.cssText = 'position:fixed;left:-10000px;top:0;width:620px;pointer-events:none'
        const copy = node.cloneNode(true) as HTMLElement
        copy.style.maxWidth = 'none'
        copy.style.width = '620px'
        copy.style.margin = '0'
        holder.appendChild(copy)
        document.body.appendChild(holder)
        try {
          await Promise.all(Array.from(copy.querySelectorAll('img')).map((img) => img.decode().catch(() => undefined)))
          await new Promise((r) => requestAnimationFrame(() => r(null)))
          const blob = await toBlob(copy, { pixelRatio: 2, backgroundColor: '#10141c', cacheBust: true, width: copy.offsetWidth, height: copy.offsetHeight })
          if (blob && !cancel) setImage(new File([blob], `comprobante-${data.sale.receipt_no}.png`, { type: 'image/png' }))
        } finally {
          holder.remove()
        }
      } catch {
        // Si falla, queda el envío como texto.
        if (!cancel) setImageFailed(true)
      }
    })()
    return () => { cancel = true }
  }, [data])

  useEffect(() => {
    ;(async () => {
      const { data: sale, error } = await supabase.from('sale_overview').select('*').eq('id', id!).maybeSingle()
      if (error) return setError(errorMessage(error))
      if (!sale) return setError('No se encontró el comprobante.')
      const s = sale as SaleOverview
      const [it, pay, ms, mem, gym, seller] = await Promise.all([
        supabase.from('sale_items').select('*').eq('sale_id', s.id),
        supabase.from('payments').select('*').eq('sale_id', s.id).eq('status', 'active').order('paid_at'),
        supabase.from('memberships').select('*').eq('sale_id', s.id).order('start_date'),
        s.member_id ? supabase.from('members').select('*').eq('id', s.member_id).single() : Promise.resolve({ data: null }),
        supabase.from('gym_settings').select('*').eq('id', 1).single(),
        supabase.from('profiles').select('full_name').eq('id', s.sold_by).single(),
      ])
      setData({
        sale: s,
        items: (it.data as SaleItem[]) ?? [],
        payments: (pay.data as Payment[]) ?? [],
        memberships: (ms.data as Membership[]) ?? [],
        member: (mem.data as Member) ?? null,
        gym: gym.data as GymSettings,
        seller: (seller.data as { full_name: string } | null)?.full_name ?? '—',
      })
    })()
  }, [id, reload])

  if (error) return <Alert>{error}</Alert>
  if (!data) return <Spinner />

  const { sale, items, payments, memberships, member, gym, seller } = data
  const voided = sale.status === 'voided'
  const active = memberships.filter((m) => m.status === 'active' && !m.is_day_pass)
  const period = active.length ? `${formatDate(active[0].start_date)} al ${formatDate(active[active.length - 1].due_date)}` : null
  const nextPay = active.length ? active[active.length - 1].due_date : null
  const manualDiscount = Number(sale.discount) - Number(sale.promotion_discount ?? 0)

  const text = [
    `*${gym.name}* · ${gym.slogan}`,
    `Comprobante interno #${sale.receipt_no} (no es factura)`,
    `Fecha: ${formatDateTime(sale.created_at)}`,
    member ? `Usuario: ${joinParts([`${member.first_names} ${member.last_names}`.trim(), docText(member)])}` : '',
    '',
    ...items.map((i) => `${i.description}${i.quantity > 1 ? ` × ${i.quantity}` : ''}: ${formatMoney(i.line_total)}`),
    Number(sale.promotion_discount) > 0 ? `Promoción ${sale.promotion_name}: -${formatMoney(sale.promotion_discount)}` : '',
    manualDiscount > 0 ? `Descuento: -${formatMoney(manualDiscount)}` : '',
    `Total: ${formatMoney(sale.total)}`,
    ...payments.map((p) => `Pago ${formatDate(p.paid_date)} (${p.method_name}): ${formatMoney(p.amount)}`),
    `Saldo pendiente: ${formatMoney(sale.balance)}`,
    period ? `Periodo: ${period}` : '',
    nextPay ? `Próximo pago: ${formatDate(nextPay)}` : '',
    `Atendió: ${seller}`,
    voided ? `ANULADO: ${sale.void_reason}` : '',
  ].filter((l, i, arr) => l !== '' || (i > 0 && arr[i - 1] !== '')).join('\n')

  const waLink = member?.phone ? `https://wa.me/57${member.phone}?text=${encodeURIComponent(text)}` : null
  const chatUrl = member?.phone ? `https://wa.me/57${member.phone}` : null

  async function shareImage() {
    if (!image) return
    if (navigator.canShare?.({ files: [image] })) {
      try {
        await navigator.share({ files: [image] })
      } catch {
        // El usuario cerró el menú de compartir.
      }
      return
    }
    const url = URL.createObjectURL(image)
    const link = document.createElement('a')
    link.href = url
    link.download = image.name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    setShareMsg('La imagen se descargó. Adjúntala en el chat de WhatsApp con el clip 📎.')
  }

  // Todo pasa en el mismo toque (sin esperas), para que el teléfono deje copiar y abrir el chat.
  function sendImage() {
    if (!image) return
    if (!chatUrl) return void shareImage()
    setShareMsg('')
    let copying: Promise<void> | null = null
    try {
      if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        copying = navigator.clipboard.write([new ClipboardItem({ 'image/png': Promise.resolve(image) })])
      }
    } catch {
      copying = null
    }
    const win = window.open(chatUrl, '_blank')
    if (!win) window.location.href = chatUrl
    const fail = () => setShareMsg('No se pudo copiar la imagen en este teléfono. Toca "Compartir imagen" y escoge el chat de la persona.')
    if (!copying) return fail()
    copying
      .then(() => setShareMsg('La imagen quedó copiada. En el chat mantén presionado el campo de mensaje, toca "Pegar" y envía.'))
      .catch(fail)
  }

  return (
    <>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        {member ? (
          <Link to={`/socios/${member.id}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-silver">
            <Icon name="back" className="h-4 w-4" /> Volver a la ficha
          </Link>
        ) : (
          <Link to="/vender" className="inline-flex items-center gap-1 text-sm text-muted hover:text-silver">
            <Icon name="back" className="h-4 w-4" /> Nueva venta
          </Link>
        )}
        <div className="flex flex-wrap gap-2">
          {!voided && canEditMembers(profile?.role) && <Button variant="danger" onClick={() => setVoiding(true)}>Anular venta</Button>}
          <Button variant="secondary" onClick={() => window.print()}>Imprimir</Button>
          {waLink && <a href={waLink} target="_blank" rel="noreferrer"><Button variant="secondary">Enviar como texto</Button></a>}
          {!imageFailed && <Button variant="whatsapp" onClick={sendImage} loading={!image}>{member?.phone ? `Enviar imagen a ${member.first_names.split(' ')[0]}` : 'Compartir imagen'}</Button>}
        </div>
      </div>
      {shareMsg && (
        <div className="no-print mx-auto mb-4 max-w-md space-y-2">
          <Alert kind="info">{shareMsg}</Alert>
          {chatUrl && <Button variant="secondary" className="w-full" onClick={shareImage}>Compartir imagen</Button>}
        </div>
      )}

      <article ref={receiptRef} className="mx-auto max-w-md rounded-xl border border-line bg-card p-6 text-sm print:max-w-none print:border-0 print:bg-white print:p-0 print:text-black">
        <header className="text-center">
          <div className="print:hidden"><FullLogo width={120} /></div>
          <div className="mt-2 font-display text-2xl font-bold tracking-wide uppercase">{gym.name}</div>
          <div className="text-xs tracking-widest text-muted uppercase print:text-black">{gym.slogan}</div>
          <div className="mt-2 text-xs text-muted print:text-black">{gym.address}{gym.city ? `, ${gym.city}` : ''}</div>
          <div className="text-xs text-muted print:text-black">Tel. y WhatsApp {gym.phone}</div>
        </header>

        <div className="my-4 border-t border-dashed border-line print:border-black" />

        <div className="flex justify-between">
          <span className="font-semibold">Comprobante interno #{sale.receipt_no}</span>
          <span className="text-muted print:text-black">{formatDateTime(sale.created_at)}</span>
        </div>
        <p className="text-xs text-muted print:text-black">No es factura electrónica.</p>
        {voided && <p className="mt-2 font-semibold text-danger">ANULADO: {sale.void_reason}</p>}

        {member && (
          <div className="mt-3">
            <div className="text-silver print:text-black">{member.first_names} {member.last_names}</div>
            <div className="text-xs text-muted print:text-black">{joinParts([docText(member), member.phone])}</div>
          </div>
        )}

        <div className="my-4 border-t border-dashed border-line print:border-black" />

        <table className="w-full">
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td className="py-1 pr-2">{i.description}{i.quantity > 1 && ` × ${i.quantity}`}</td>
                <td className="py-1 text-right whitespace-nowrap">{formatMoney(i.line_total)}</td>
              </tr>
            ))}
            {Number(sale.promotion_discount) > 0 && (
              <tr><td className="py-1 text-muted print:text-black">Promoción {sale.promotion_name}</td><td className="py-1 text-right">-{formatMoney(sale.promotion_discount)}</td></tr>
            )}
            {manualDiscount > 0 && (
              <tr><td className="py-1 text-muted print:text-black">Descuento</td><td className="py-1 text-right">-{formatMoney(manualDiscount)}</td></tr>
            )}
            <tr className="border-t border-line print:border-black">
              <td className="pt-2 font-semibold">Total</td>
              <td className="pt-2 text-right font-display text-xl font-bold">{formatMoney(sale.total)}</td>
            </tr>
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="py-1 text-muted print:text-black">Pago {formatDate(p.paid_date)} · {p.method_name}</td>
                <td className="py-1 text-right text-income print:text-black">{formatMoney(p.amount)}</td>
              </tr>
            ))}
            <tr>
              <td className="pt-1 font-semibold">Saldo pendiente</td>
              <td className={`pt-1 text-right font-semibold ${Number(sale.balance) > 0 ? 'text-danger' : ''} print:text-black`}>{formatMoney(sale.balance)}</td>
            </tr>
          </tbody>
        </table>

        {(period || memberships.some((m) => m.is_day_pass)) && (
          <>
            <div className="my-4 border-t border-dashed border-line print:border-black" />
            {period && <p>Periodo: {period}</p>}
            {nextPay && <p className="font-semibold">Próximo pago: {formatDate(nextPay)}</p>}
            {memberships.some((m) => m.is_day_pass) && <p>Rutina del día: {formatDate(memberships.find((m) => m.is_day_pass)!.start_date)}</p>}
          </>
        )}

        <div className="my-4 border-t border-dashed border-line print:border-black" />
        <p className="text-xs text-muted print:text-black">Atendió: {seller}</p>
      </article>
      {voiding && isManager(profile?.role) && <VoidSaleDialog sale={sale} onClose={() => setVoiding(false)} onDone={() => { setVoiding(false); setReload((r) => r + 1) }} />}
      {voiding && !isManager(profile?.role) && (
        <AuthorizeDialog
          kind="void_sale"
          payload={{ sale_id: sale.id }}
          title={`Anular comprobante #${sale.receipt_no}`}
          description={`Se anula la venta de ${formatMoney(sale.total)}: sus pagos quedan sin efecto${memberships.length ? ' y también las membresías' : ' y los productos vuelven al inventario'}. Necesita autorización del Dueño.`}
          onClose={() => setVoiding(false)}
          onDone={() => { setVoiding(false); setReload((r) => r + 1) }}
        />
      )}
    </>
  )
}
