import { useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { navFor } from '../nav'
import { ROLE_LABEL } from '../lib/types'
import { Brand } from './Logo'
import { Icon } from './Icon'

export function Layout() {
  const { profile, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const items = navFor(profile?.role)

  const nav = (
    <nav className="flex flex-col gap-1">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            `flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition ${
              isActive ? 'bg-accent/10 font-semibold text-accent' : 'text-muted hover:bg-card-2 hover:text-silver'
            }`
          }
        >
          <Icon name={item.icon} />
          {item.label}
        </NavLink>
      ))}
    </nav>
  )

  const userBox = profile && (
    <div className="border-t border-line pt-4">
      <div className="truncate text-sm font-medium text-silver">{profile.full_name}</div>
      <div className="text-xs text-muted">{ROLE_LABEL[profile.role]}</div>
      <button onClick={signOut} className="mt-3 flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-sm text-muted hover:bg-card-2 hover:text-silver">
        <Icon name="logout" className="h-4 w-4" /> Cerrar sesión
      </button>
    </div>
  )

  return (
    <div className="min-h-screen lg:flex">
      {/* Barra lateral en computador */}
      <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col justify-between border-r border-line bg-card p-4 lg:flex">
        <div>
          <div className="mb-6 px-1">
            <Brand />
          </div>
          {nav}
        </div>
        {userBox}
      </aside>

      {/* Barra superior en tablet y celular */}
      <header className="no-print sticky top-0 z-40 flex items-center justify-between border-b border-line bg-card/95 px-4 py-3 backdrop-blur lg:hidden">
        <Brand compact />
        <button onClick={() => setOpen(true)} className="rounded-lg p-2 text-silver hover:bg-card-2" aria-label="Abrir menú">
          <Icon name="menu" className="h-6 w-6" />
        </button>
      </header>

      {open && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 lg:hidden" onClick={() => setOpen(false)}>
          <div className="flex h-full w-72 max-w-[85vw] flex-col justify-between border-r border-line bg-card p-4" onClick={(e) => e.stopPropagation()}>
            <div>
              <div className="mb-6 flex items-center justify-between">
                <Brand compact />
                <button onClick={() => setOpen(false)} className="rounded-lg p-2 text-muted hover:bg-card-2" aria-label="Cerrar menú">
                  <Icon name="close" />
                </button>
              </div>
              {nav}
            </div>
            {userBox}
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
        <Outlet />
      </main>
    </div>
  )
}
