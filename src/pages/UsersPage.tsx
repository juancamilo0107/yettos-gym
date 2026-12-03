import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner } from '../components/ui'
import { Icon } from '../components/Icon'
import { callAdminUsers, errorMessage, supabase } from '../lib/supabase'
import { ROLE_LABEL, type Profile, type Role } from '../lib/types'

type Dialog =
  | { kind: 'create' }
  | { kind: 'edit'; user: Profile }
  | { kind: 'password'; user: Profile }
  | { kind: 'toggle'; user: Profile }
  | null

function canManage(caller: Role, target: Role) {
  if (target === 'owner') return false
  if (target === 'admin') return caller === 'owner'
  return caller === 'owner' || caller === 'admin'
}

function assignableRoles(caller: Role): Role[] {
  return caller === 'owner' ? ['admin', 'reception', 'trainer'] : ['reception', 'trainer']
}

export default function UsersPage() {
  const { profile } = useAuth()
  const [users, setUsers] = useState<Profile[] | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('profiles').select('*').order('active', { ascending: false }).order('full_name')
    if (error) setError(errorMessage(error))
    else setUsers(data as Profile[])
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (!profile) return null
  const me = profile.role

  function done(msg: string) {
    setDialog(null)
    setNotice(msg)
    load()
  }

  return (
    <>
      <PageHeader
        title="Usuarios"
        subtitle="Cada persona entra con su propio usuario. Los usuarios no se borran: se desactivan."
        actions={
          <Button onClick={() => { setNotice(''); setDialog({ kind: 'create' }) }}>
            <Icon name="plus" className="h-4 w-4" /> Nuevo usuario
          </Button>
        }
      />
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        {notice && <Alert kind="success">{notice}</Alert>}
        <Card>
          {!users ? (
            <Spinner />
          ) : (
            <div className="-mx-4 overflow-x-auto sm:-mx-5">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs tracking-wider text-muted uppercase">
                    <th className="px-4 py-2 font-medium sm:px-5">Nombre</th>
                    <th className="px-2 py-2 font-medium">Usuario</th>
                    <th className="px-2 py-2 font-medium">Rol</th>
                    <th className="px-2 py-2 font-medium">Estado</th>
                    <th className="px-4 py-2 sm:px-5" />
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const manageable = canManage(me, u.role)
                    return (
                      <tr key={u.id} className={`border-b border-line/60 last:border-0 ${u.active ? '' : 'opacity-50'}`}>
                        <td className="px-4 py-3 text-silver sm:px-5">{u.full_name}{u.id === profile.id && <span className="text-muted"> (tú)</span>}</td>
                        <td className="px-2 py-3 text-muted">{u.username}</td>
                        <td className="px-2 py-3"><Badge tone={u.role === 'owner' ? 'accent' : 'neutral'}>{ROLE_LABEL[u.role]}</Badge></td>
                        <td className="px-2 py-3">
                          {u.active ? <Badge tone="income">Activo</Badge> : <Badge tone="danger">Inactivo</Badge>}
                          {u.active && u.must_change_password && <span className="ml-2 text-xs text-muted">Debe cambiar contraseña</span>}
                        </td>
                        <td className="px-4 py-3 sm:px-5">
                          {manageable && (
                            <div className="flex justify-end gap-1">
                              <Button variant="ghost" className="px-2" title="Editar" aria-label="Editar" onClick={() => setDialog({ kind: 'edit', user: u })}>
                                <Icon name="edit" className="h-4 w-4" />
                              </Button>
                              <Button variant="ghost" className="px-2" title="Cambiar contraseña" aria-label="Cambiar contraseña" onClick={() => setDialog({ kind: 'password', user: u })}>
                                <Icon name="key" className="h-4 w-4" />
                              </Button>
                              <Button variant="ghost" className="px-2" title={u.active ? 'Desactivar' : 'Activar'} aria-label={u.active ? 'Desactivar' : 'Activar'} onClick={() => setDialog({ kind: 'toggle', user: u })}>
                                <Icon name="power" className="h-4 w-4" />
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {dialog?.kind === 'create' && <CreateDialog roles={assignableRoles(me)} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === 'edit' && <EditDialog user={dialog.user} roles={assignableRoles(me)} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === 'password' && <PasswordDialog user={dialog.user} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === 'toggle' && <ToggleDialog user={dialog.user} onClose={() => setDialog(null)} onDone={done} />}
    </>
  )
}

interface DialogProps {
  onClose: () => void
  onDone: (msg: string) => void
}

function CreateDialog({ roles, onClose, onDone }: DialogProps & { roles: Role[] }) {
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [role, setRole] = useState<Role>(roles.includes('reception') ? 'reception' : roles[0])
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const u = username.trim().toLowerCase()
    if (fullName.trim().length < 2) return setError('Escribe el nombre completo.')
    if (!/^[a-z0-9._-]{3,30}$/.test(u)) return setError('El usuario debe tener de 3 a 30 caracteres: letras minúsculas, números, punto o guion, sin espacios ni tildes.')
    if (password.length < 8) return setError('La contraseña temporal debe tener al menos 8 caracteres.')
    setBusy(true)
    try {
      await callAdminUsers({ action: 'create', full_name: fullName, username: u, role, password })
      onDone(`Usuario "${u}" creado. Entrega la contraseña temporal; se le pedirá cambiarla al entrar.`)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Modal title="Nuevo usuario" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nombre completo">
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} autoFocus />
        </Field>
        <Field label="Usuario" hint="Con este nombre inicia sesión. Ej.: maria.r">
          <Input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </Field>
        <Field label="Rol">
          <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </Select>
        </Field>
        <Field label="Contraseña temporal" hint="Mínimo 8 caracteres. Se pedirá cambiarla en el primer ingreso.">
          <Input type="text" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Crear usuario</Button>
        </div>
      </form>
    </Modal>
  )
}

function EditDialog({ user, roles, onClose, onDone }: DialogProps & { user: Profile; roles: Role[] }) {
  const [fullName, setFullName] = useState(user.full_name)
  const [role, setRole] = useState<Role>(user.role)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (fullName.trim().length < 2) return setError('Escribe el nombre completo.')
    setBusy(true)
    try {
      const body: Record<string, unknown> = { action: 'update', user_id: user.id, full_name: fullName }
      if (role !== user.role) body.role = role
      await callAdminUsers(body)
      onDone('Cambios guardados.')
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Modal title="Editar usuario" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nombre completo">
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </Field>
        <Field label="Usuario" hint="El nombre de usuario no se puede cambiar.">
          <Input value={user.username} disabled />
        </Field>
        <Field label="Rol">
          <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </Select>
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Guardar</Button>
        </div>
      </form>
    </Modal>
  )
}

function PasswordDialog({ user, onClose, onDone }: DialogProps & { user: Profile }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (password.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.')
    setBusy(true)
    try {
      await callAdminUsers({ action: 'set_password', user_id: user.id, password })
      onDone(`Contraseña de "${user.username}" cambiada. Se le pedirá cambiarla al entrar.`)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Modal title="Cambiar contraseña" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-muted">Nueva contraseña temporal para <span className="text-silver">{user.full_name}</span>.</p>
        <Field label="Contraseña temporal" hint="Mínimo 8 caracteres.">
          <Input type="text" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" autoFocus />
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Cambiar</Button>
        </div>
      </form>
    </Modal>
  )
}

function ToggleDialog({ user, onClose, onDone }: DialogProps & { user: Profile }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const activate = !user.active

  async function confirm() {
    setError('')
    setBusy(true)
    try {
      await callAdminUsers({ action: 'update', user_id: user.id, active: activate })
      onDone(activate ? `"${user.username}" está activo de nuevo.` : `"${user.username}" fue desactivado y ya no puede entrar.`)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Modal title={activate ? 'Activar usuario' : 'Desactivar usuario'} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted">
          {activate
            ? <>¿Activar a <span className="text-silver">{user.full_name}</span>? Podrá volver a entrar con su contraseña.</>
            : <>¿Desactivar a <span className="text-silver">{user.full_name}</span>? No podrá entrar al sistema. Su historial se conserva.</>}
        </p>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button variant={activate ? 'primary' : 'danger'} loading={busy} onClick={confirm}>{activate ? 'Activar' : 'Desactivar'}</Button>
        </div>
      </div>
    </Modal>
  )
}
