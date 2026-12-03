import type { Role } from './lib/types'

export interface NavItem {
  to: string
  label: string
  icon: string
  roles: Role[]
}

const ALL: Role[] = ['owner', 'admin', 'reception', 'trainer']
const MANAGERS: Role[] = ['owner', 'admin']

// Menú según el rol. Las secciones de las siguientes fases se agregan aquí a medida que se construyen.
export const NAV: NavItem[] = [
  { to: '/', label: 'Inicio', icon: 'home', roles: ALL },
  { to: '/usuarios', label: 'Usuarios', icon: 'users', roles: MANAGERS },
  { to: '/configuracion', label: 'Configuración', icon: 'settings', roles: MANAGERS },
  { to: '/cuenta', label: 'Mi cuenta', icon: 'user', roles: ALL },
]

export function navFor(role: Role | undefined) {
  return role ? NAV.filter((n) => n.roles.includes(role)) : []
}

export function canAccess(path: string, role: Role | undefined) {
  const item = NAV.find((n) => n.to === path)
  return Boolean(item && role && item.roles.includes(role))
}
