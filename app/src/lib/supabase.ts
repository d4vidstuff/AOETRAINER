import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Servidor de AoE2 Trainer (Supabase): estadísticas del meta, amigos, chat y salas.
// La clave publicable puede ir en la app: lo que cada uno puede leer o escribir lo deciden las
// reglas de la base (RLS), no la clave.
export const SUPABASE_URL = 'https://bgmmhhggpdnaormdvbpx.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_e1AdTe27msSOXTjzvSKy-g_wmnBULmt'

let client: SupabaseClient | null = null

export function supabase(): SupabaseClient {
  client ??= createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'aoetrainer.auth' },
  })
  return client
}

export class ServerError extends Error {}

/** Mensaje claro para los errores del servidor (sin conexión, servidor pausado, etc.). */
export function serverMessage(error: unknown): string {
  if (error instanceof ServerError) return error.message
  const text = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String(error.message) : ''
  if (/fetch|network|Failed to fetch|NetworkError/i.test(text)) return 'No se pudo conectar con el servidor de AoE2 Trainer. Revisá tu conexión.'
  return text || 'El servidor de AoE2 Trainer respondió con un error.'
}
