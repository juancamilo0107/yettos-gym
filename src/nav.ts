import type { Role } from './lib/types'

export interface NavItem {
  to: string
  label: string
  icon: string
  roles: Role[]
}

const ALL: Role[] = ['owner', 'admin', 'reception', 'trainer']
const MANAGERS: Role[] = ['owner', 'admin']
const FRONT_DESK: Role[] = ['owner', 'admin', 'reception']

// Menú según el rol. Las secciones de las siguientes fases se agregan aquí a medida que se construyen.
export const NAV: NavItem[] = [
  { to: '/', label: 'Inicio', icon: 'home', roles: ALL },
  { to: '/socios', label: 'Usuarios', icon: 'members', roles: ALL },
  { to: '/asistencia', label: 'Asistencia', icon: 'checkin', roles: ALL },
  { to: '/turnos', label: 'Turnos', icon: 'clock', roles: ALL },
  { to: '/vencimientos', label: 'Vencimientos', icon: 'calendar', roles: ALL },
  { to: '/historial', label: 'Historial', icon: 'file', roles: ALL },
  { to: '/vender', label: 'Vender', icon: 'cart', roles: FRONT_DESK },
  { to: '/productos', label: 'Productos', icon: 'box', roles: FRONT_DESK },
  { to: '/caja', label: 'Caja', icon: 'cash', roles: ALL },
  { to: '/autorizaciones', label: 'Autorizaciones', icon: 'shield', roles: FRONT_DESK },
  { to: '/planes', label: 'Planes', icon: 'plans', roles: FRONT_DESK },
  { to: '/gastos', label: 'Gastos', icon: 'receipt', roles: MANAGERS },
  { to: '/contabilidad', label: 'Contabilidad', icon: 'chart', roles: MANAGERS },
  { to: '/reportes', label: 'Reportes', icon: 'file', roles: MANAGERS },
  { to: '/entrenadores', label: 'Entrenadores', icon: 'dumbbell', roles: MANAGERS },
  { to: '/promociones', label: 'Promociones', icon: 'tag', roles: MANAGERS },
  { to: '/usuarios', label: 'Personal', icon: 'users', roles: MANAGERS },
  { to: '/configuracion', label: 'Configuración', icon: 'settings', roles: MANAGERS },
  { to: '/cuenta', label: 'Mi cuenta', icon: 'user', roles: ALL },
]

export function navFor(role: Role | undefined) {
  return role ? NAV.filter((n) => n.roles.includes(role)) : []
}

export function canAccess(path: string, role: Role | undefined) {
  const item = NAV.find((n) => n.to === path || path.startsWith(n.to + '/'))
  return Boolean(item && role && item.roles.includes(role))
}

export function canEditMembers(role: Role | undefined) {
  return role === 'owner' || role === 'admin' || role === 'reception'
}

/** Puede renovar, cobrar membresías y ver comprobantes (incluye entrenadores). */
export function canCharge(role: Role | undefined) {
  return canEditMembers(role) || role === 'trainer'
}

export function isManager(role: Role | undefined) {
  return role === 'owner' || role === 'admin'
}
