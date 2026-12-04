const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

export function monthLabel(ym: string, short = false) {
  const [y, m] = ym.split('-').map(Number)
  const name = MONTHS[m - 1]
  return short ? `${name.slice(0, 3)} ${String(y).slice(2)}` : `${name} de ${y}`
}

export function monthRange(ym: string): [string, string] {
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return [`${ym}-01`, `${ym}-${String(last).padStart(2, '0')}`]
}

export const EXPENSE_CATEGORIES: Record<string, string> = {
  arriendo: 'Arriendo',
  servicios: 'Servicios',
  entrenadores: 'Entrenadores',
  inventario: 'Compras de inventario',
  otros: 'Otros',
}
