// Formatos colombianos. El dinero llega de la base como texto (numeric) para no perder exactitud.

const money = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

/** $60.000 */
export function formatMoney(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return '—'
  return money.format(n).replace(/\s/g, '')
}

/** Convierte lo que escribe el usuario ("60.000", "$ 60000") a texto numérico "60000". */
export function parseMoneyInput(input: string): string | null {
  const digits = input.replace(/[^\d]/g, '')
  if (!digits) return null
  return String(Number(digits))
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** "2026-12-03" → "3 de diciembre de 2026". Trabaja con la fecha tal cual, sin zona horaria del navegador. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return '—'
  return `${d} de ${MONTHS[m - 1]} de ${y}`
}

/** Fecha y hora de un timestamp, mostrada en hora de Colombia. */
export function formatDateTime(ts: string | null | undefined): string {
  if (!ts) return '—'
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(ts))
}

/** Quita tildes y pasa a minúsculas, igual que la búsqueda de la base de datos. */
export function normalizeSearch(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

export function planDuration(unit: 'months' | 'days', qty: number): string {
  if (unit === 'months') return qty === 1 ? '1 mes' : `${qty} meses`
  return qty === 1 ? '1 día' : `${qty} días`
}

/** Texto de la duración de un plan; para tiquetera, entradas y plazo. */
export function planText(p: { duration_unit: 'months' | 'days'; duration_qty: number; entries?: number | null }): string {
  if (p.entries) return `${p.entries} entradas · para usar en ${planDuration(p.duration_unit, p.duration_qty)}`
  return planDuration(p.duration_unit, p.duration_qty)
}

export function formatTime(ts: string | null | undefined): string {
  if (!ts) return '—'
  return new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', timeStyle: 'short' }).format(new Date(ts))
}

/** Fecha y hora de Bogotá para un <input type="datetime-local"> (Colombia no cambia de horario). */
export function toBogotaInput(ts: string | null | undefined): string {
  if (!ts) return ''
  const d = new Date(new Date(ts).getTime() - 5 * 3600_000)
  return d.toISOString().slice(0, 16)
}

export function fromBogotaInput(v: string): string | null {
  return v ? `${v}:00-05:00` : null
}

export function formatHours(h: number | string | null | undefined): string {
  const n = Number(h ?? 0)
  const hh = Math.floor(n)
  const mm = Math.round((n - hh) * 60)
  return `${hh} h${mm ? ` ${mm} min` : ''}`
}

/** Documento del usuario como texto, o vacío si aún no lo tiene. */
export function docText(m: { doc_type: string | null; doc_number: string | null }): string {
  return m.doc_type && m.doc_number ? `${m.doc_type} ${m.doc_number}` : ''
}

/** Une partes no vacías con un separador. */
export function joinParts(parts: (string | null | undefined)[], sep = ' · '): string {
  return parts.filter(Boolean).join(sep)
}
