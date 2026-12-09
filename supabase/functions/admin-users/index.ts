// Gestión de usuarios del personal: crear, editar, activar/desactivar y cambiar contraseña.
// Usa la llave secreta (solo existe aquí, como variable del entorno de Supabase).
import { createClient } from 'npm:@supabase/supabase-js@2'

type Role = 'owner' | 'admin' | 'reception' | 'trainer'
const ROLES: Role[] = ['owner', 'admin', 'reception', 'trainer']
// Dominio reservado (RFC 2606): nunca recibe correos, así nadie puede recuperar estas cuentas por correo.
const STAFF_EMAIL_DOMAIN = 'usuarios.yettosgym.invalid'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
)

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

function cleanUsername(v: unknown): string {
  const u = String(v ?? '').trim().toLowerCase()
  if (!/^[a-z0-9._-]{3,30}$/.test(u)) {
    throw new HttpError(400, 'El usuario debe tener de 3 a 30 caracteres: letras minúsculas, números, punto, guion o guion bajo, sin espacios.')
  }
  return u
}

function cleanName(v: unknown): string {
  const n = String(v ?? '').trim().replace(/\s+/g, ' ')
  if (n.length < 2 || n.length > 120) throw new HttpError(400, 'Escribe el nombre completo.')
  return n
}

function cleanPassword(v: unknown): string {
  const p = String(v ?? '')
  if (p.length < 8) throw new HttpError(400, 'La contraseña debe tener al menos 8 caracteres.')
  if (p.length > 72) throw new HttpError(400, 'La contraseña es demasiado larga (máximo 72 caracteres).')
  return p
}

function cleanRole(v: unknown): Role {
  if (!ROLES.includes(v as Role)) throw new HttpError(400, 'Rol no válido.')
  return v as Role
}

function tempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

async function getProfile(id: string) {
  const { data, error } = await admin.from('profiles').select('*').eq('id', id).maybeSingle()
  if (error) throw new HttpError(500, 'No se pudo leer el perfil.')
  return data as { id: string; username: string; full_name: string; role: Role; active: boolean } | null
}

async function getCaller(req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) throw new HttpError(401, 'Debes iniciar sesión.')
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'Sesión no válida. Vuelve a iniciar sesión.')
  const profile = await getProfile(data.user.id)
  if (!profile || !profile.active) throw new HttpError(403, 'Tu usuario no está activo.')
  return profile
}

// ¿Puede quien llama gestionar a un usuario con este rol?
function canManage(callerRole: Role, targetRole: Role) {
  // Administrador tiene los mismos permisos que el Dueño, menos tocar al Dueño.
  if (targetRole === 'owner') return false
  return callerRole === 'owner' || callerRole === 'admin'
}

function cleanEmail(v: unknown): string {
  const email = String(v ?? '').trim().toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Correo no válido.')
  return email
}

// Crea el usuario de Auth y su perfil; si el perfil falla, deshace el usuario.
async function insertUser(opts: {
  email: string; password: string; username: string; fullName: string; role: Role; createdBy?: string
}) {
  const { data, error } = await admin.auth.admin.createUser({
    email: opts.email, password: opts.password, email_confirm: true, user_metadata: { username: opts.username },
  })
  if (error || !data.user) throw new HttpError(400, `No se pudo crear el usuario: ${error?.message}`)
  const { error: pe } = await admin.from('profiles').insert({
    id: data.user.id, username: opts.username, full_name: opts.fullName, role: opts.role,
    must_change_password: true, updated_by: opts.createdBy ?? null,
  })
  if (pe) {
    await admin.auth.admin.deleteUser(data.user.id)
    throw new HttpError(400, `No se pudo crear el perfil: ${pe.message}`)
  }
  return data.user.id
}

// Solo funciona una vez: crea el Dueño (y, opcionalmente, un primer administrador)
// cuando todavía no existe ningún usuario. Las contraseñas temporales se devuelven una sola vez.
async function bootstrapOwner(body: Record<string, unknown>) {
  const { count, error } = await admin.from('profiles').select('id', { count: 'exact', head: true })
  if (error) throw new HttpError(500, 'No se pudo verificar los usuarios.')
  if ((count ?? 0) > 0) throw new HttpError(409, 'El usuario Dueño ya existe.')

  const username = cleanUsername(body.username)
  const fullName = cleanName(body.full_name)
  const email = body.email ? cleanEmail(body.email) : `${username}@${STAFF_EMAIL_DOMAIN}`
  const password = tempPassword()
  const ownerId = await insertUser({ email, password, username, fullName, role: 'owner' })
  const result: Record<string, unknown> = { owner: { username, email, temporary_password: password } }

  const a = body.admin as Record<string, unknown> | undefined
  if (a) {
    const aUser = cleanUsername(a.username)
    const aEmail = a.email ? cleanEmail(a.email) : `${aUser}@${STAFF_EMAIL_DOMAIN}`
    const aPass = tempPassword()
    await insertUser({ email: aEmail, password: aPass, username: aUser, fullName: cleanName(a.full_name), role: 'admin', createdBy: ownerId })
    result.admin = { username: aUser, email: aEmail, temporary_password: aPass }
  }
  return result
}

async function createUser(caller: { id: string; role: Role }, body: Record<string, unknown>) {
  const role = cleanRole(body.role)
  if (!canManage(caller.role, role)) throw new HttpError(403, 'No tienes permiso para crear usuarios con ese rol.')
  const username = cleanUsername(body.username)
  const fullName = cleanName(body.full_name)
  const password = cleanPassword(body.password)

  const { data: existing } = await admin.from('profiles').select('id').eq('username', username).maybeSingle()
  if (existing) throw new HttpError(409, 'Ese nombre de usuario ya existe.')

  // Correo real opcional (permite recuperar la contraseña); si no, correo interno ficticio.
  const email = body.email ? cleanEmail(body.email) : `${username}@${STAFF_EMAIL_DOMAIN}`
  const id = await insertUser({ email, password, username, fullName, role, createdBy: caller.id })
  return { id }
}

async function updateUser(caller: { id: string; role: Role }, body: Record<string, unknown>) {
  const target = await getProfile(String(body.user_id ?? ''))
  if (!target) throw new HttpError(404, 'Usuario no encontrado.')

  const changes: Record<string, unknown> = { updated_by: caller.id }
  const isSelf = target.id === caller.id

  if (body.full_name !== undefined) {
    if (!isSelf && !canManage(caller.role, target.role)) throw new HttpError(403, 'No tienes permiso para editar este usuario.')
    changes.full_name = cleanName(body.full_name)
  }
  if (body.role !== undefined) {
    const role = cleanRole(body.role)
    if (isSelf) throw new HttpError(403, 'No puedes cambiar tu propio rol.')
    if (!canManage(caller.role, target.role) || !canManage(caller.role, role)) {
      throw new HttpError(403, 'No tienes permiso para asignar ese rol.')
    }
    changes.role = role
  }
  if (body.active !== undefined) {
    const active = Boolean(body.active)
    if (target.role === 'owner') throw new HttpError(403, 'El usuario Dueño no se puede desactivar.')
    if (isSelf) throw new HttpError(403, 'No puedes desactivar tu propio usuario.')
    if (!canManage(caller.role, target.role)) throw new HttpError(403, 'No tienes permiso para cambiar este usuario.')
    changes.active = active
    const { error } = await admin.auth.admin.updateUserById(target.id, {
      ban_duration: active ? 'none' : '876000h',
    })
    if (error) throw new HttpError(400, `No se pudo cambiar el acceso: ${error.message}`)
  }

  const { error } = await admin.from('profiles').update(changes).eq('id', target.id)
  if (error) throw new HttpError(400, `No se pudo guardar: ${error.message}`)
  return { ok: true }
}

async function setPassword(caller: { id: string; role: Role }, body: Record<string, unknown>) {
  const target = await getProfile(String(body.user_id ?? ''))
  if (!target) throw new HttpError(404, 'Usuario no encontrado.')
  if (target.id === caller.id) throw new HttpError(400, 'Para tu propia contraseña usa la opción "Mi cuenta".')
  if (!canManage(caller.role, target.role)) throw new HttpError(403, 'No tienes permiso para cambiar esta contraseña.')
  const password = cleanPassword(body.password)
  const { error } = await admin.auth.admin.updateUserById(target.id, { password })
  if (error) throw new HttpError(400, `No se pudo cambiar la contraseña: ${error.message}`)
  await admin.from('profiles').update({ must_change_password: true, updated_by: caller.id }).eq('id', target.id)
  return { ok: true }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const action = String(body.action ?? '')
    if (action === 'bootstrap_owner') return json(await bootstrapOwner(body))

    const caller = await getCaller(req)
    if (caller.role !== 'owner' && caller.role !== 'admin') {
      throw new HttpError(403, 'Solo el Dueño y los Administradores gestionan usuarios.')
    }
    switch (action) {
      case 'create': return json(await createUser(caller, body))
      case 'update': return json(await updateUser(caller, body))
      case 'set_password': return json(await setPassword(caller, body))
      default: throw new HttpError(400, 'Acción no válida.')
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status)
    console.error(e)
    return json({ error: 'Error inesperado.' }, 500)
  }
})
