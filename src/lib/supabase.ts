import { createClient } from '@supabase/supabase-js'

// Se limpian espacios y saltos de línea, y si los dos valores quedaron cruzados en la configuración, se corrigen.
const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()
const swapped = !!rawUrl && !/^https?:\/\//.test(rawUrl) && !!rawKey && /^https?:\/\//.test(rawKey)
const url = swapped ? rawKey : rawUrl
const key = swapped ? rawUrl : rawKey

export const isConfigured = Boolean(url && key)

// Solo la llave pública va en el navegador. La llave secreta vive en las Edge Functions.
export const supabase = createClient(url ?? 'http://localhost', key ?? 'missing', {
  auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true },
})

// Los usuarios del personal entran con usuario; internamente se usa un correo ficticio
// en un dominio reservado que nunca recibe correos.
export const STAFF_EMAIL_DOMAIN = 'usuarios.yettosgym.invalid'

export function loginEmail(input: string) {
  const v = input.trim().toLowerCase()
  return v.includes('@') ? v : `${v}@${STAFF_EMAIL_DOMAIN}`
}

/** Traduce los errores más comunes de Supabase a mensajes en español. */
export function errorMessage(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e)
  if (/Invalid login credentials/i.test(msg)) return 'Usuario o contraseña incorrectos.'
  if (/User is banned/i.test(msg)) return 'Este usuario está desactivado.'
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Sin conexión con el servidor. Revisa el internet e intenta de nuevo.'
  if (/should be different from the old password/i.test(msg)) return 'La nueva contraseña debe ser distinta a la anterior.'
  if (/Password should be at least/i.test(msg)) return 'La contraseña es muy corta.'
  if (/row-level security|permission denied/i.test(msg)) return 'No tienes permiso para hacer esto.'
  if (/rate limit/i.test(msg)) return 'Demasiados intentos. Espera un momento e intenta de nuevo.'
  return msg
}

/** Llama a la Edge Function de usuarios y devuelve el error en español si falla. */
export async function callAdminUsers<T = unknown>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (error) {
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      const payload = await ctx.json().catch(() => null)
      if (payload?.error) throw new Error(payload.error)
    }
    throw new Error(errorMessage(error))
  }
  return data as T
}

/** Clave única para cada formulario de cobro: si se envía dos veces, la base de datos no cobra doble. */
export function newIdempotencyKey(): string {
  return crypto.randomUUID()
}
