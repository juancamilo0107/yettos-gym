import { formatDate, formatMoney } from './format'
import type { PaymentMethod } from './types'

export interface ReminderData {
  firstName: string
  plan: string
  dueDate: string
  price: string | null
}

/** Llena la plantilla de recordatorio con los datos del usuario. */
export function fillTemplate(template: string, d: ReminderData, methods: PaymentMethod[]): string {
  const medios = methods
    .filter((m) => m.active)
    .map((m) => `• ${m.name}${m.details ? `: ${m.details}` : ''}`)
    .join('\n')
  // Si no se conoce el valor (planes que ya no existen), se quita la línea del valor.
  const base = d.price ? template : template.split('\n').filter((l) => !l.includes('{valor}')).join('\n')
  return base
    .replaceAll('{nombre}', d.firstName)
    .replaceAll('{plan}', d.plan)
    .replaceAll('{fecha_vencimiento}', formatDate(d.dueDate))
    .replaceAll('{valor}', d.price ? formatMoney(d.price) : '')
    .replaceAll('{medios_pago}', medios)
}

/** Enlace de WhatsApp para un celular colombiano de 10 dígitos. No envía nada: solo abre el chat. */
export function waLink(phone: string, text: string): string {
  return `https://wa.me/57${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`
}
