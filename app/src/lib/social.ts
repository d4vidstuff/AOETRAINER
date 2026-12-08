// Amigos, chat y salas sobre el servidor de AoE2 Trainer (Supabase). Cada PC es una cuenta
// anónima con un código de amigo; las reglas de la base deciden qué ve cada uno (solo lo suyo y
// lo de sus amigos). Ver supabase/README.md.

import { serverMessage, ServerError, supabase } from '@/lib/supabase'

export interface MyProfile {
  id: string
  friend_code: string
  display_name: string
  aoe_profile_id: number | null
  aoe_name: string | null
  country: string | null
}

export interface Friend {
  id: string
  display_name: string
  friend_code: string
  aoe_profile_id: number | null
  aoe_name: string | null
  country: string | null
  last_seen: string
  status: 'pending' | 'accepted'
  incoming: boolean
  since: string
}

export interface Message {
  id: number
  sender: string
  recipient: string
  body: string
  created_at: string
  read_at: string | null
}

export interface Room {
  id: string
  owner: string
  owner_name: string
  name: string
  map: string | null
  status: 'open' | 'playing' | 'finished'
  started_at: string | null
  match_id: number | null
  members: number
  updated_at: string
}

export interface RoomDetail {
  id: string
  owner: string
  name: string
  map: string | null
  lobby_password: string | null
  notes: string | null
  status: Room['status']
  started_at: string | null
  match_id: number | null
}

export interface RosterEntry {
  user_id: string
  display_name: string
  aoe_profile_id: number | null
  aoe_name: string | null
  team: number | null
  civ: string | null
  ready: boolean
}

export interface RoomMessage {
  id: number
  room_id: string
  sender: string
  body: string
  created_at: string
}

export const MAX_MESSAGE = 1000
export const ONLINE_MS = 2 * 60 * 1000

export function isOnline(lastSeen: string, now = Date.now()): boolean {
  return now - Date.parse(lastSeen) < ONLINE_MS
}

/** "k7mq 2xpa" → "K7MQ-2XPA" (así se puede pegar el código como venga). */
export function normalizeCode(text: string): string {
  const clean = text.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean
}

/** Mensaje claro cuando el servidor rechaza algo. */
function fail(error: unknown): never {
  const text = serverMessage(error)
  if (/anonymous sign-ins are disabled/i.test(text)) {
    throw new ServerError('El servidor todavía no acepta cuentas nuevas (falta activar las cuentas anónimas en Supabase).')
  }
  if (/row-level security/i.test(text)) throw new ServerError('No tenés permiso para eso (¿siguen siendo amigos?).')
  throw new ServerError(text)
}

async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase().rpc(name, args)
  if (error) fail(error)
  return data as T
}

// ---------- Sesión y perfil ----------

export async function currentUserId(): Promise<string | null> {
  const { data } = await supabase().auth.getSession()
  return data.session?.user.id ?? null
}

/** Crea la cuenta anónima de esta PC si no existe. */
export async function signIn(): Promise<string> {
  const existing = await currentUserId()
  if (existing) return existing
  const { data, error } = await supabase().auth.signInAnonymously()
  if (error || !data.user) fail(error ?? new Error('No se pudo crear la cuenta.'))
  return data.user.id
}

export async function ensureProfile(input: {
  displayName: string
  aoeProfileId: number | null
  aoeName: string | null
  country: string | null
}): Promise<MyProfile> {
  return call<MyProfile>('ensure_profile', {
    p_display_name: input.displayName,
    p_aoe_profile_id: input.aoeProfileId,
    p_aoe_name: input.aoeName,
    p_country: input.country,
  })
}

export async function myProfile(userId: string): Promise<MyProfile | null> {
  const { data, error } = await supabase()
    .from('profiles')
    .select('id, friend_code, display_name, aoe_profile_id, aoe_name, country')
    .eq('id', userId)
    .maybeSingle()
  if (error) fail(error)
  return data as MyProfile | null
}

export const touch = () => call<void>('touch')

// ---------- Amigos ----------

export const friendList = () => call<Friend[]>('friend_list')

export type RequestResult = 'sent' | 'accepted' | 'pending' | 'already'

export const sendRequest = (code: string) => call<RequestResult>('send_friend_request', { p_code: normalizeCode(code) })

export const respondRequest = (other: string, accept: boolean) =>
  call<void>('respond_friend_request', { p_other: other, p_accept: accept })

/** Quita un amigo o cancela una solicitud (en cualquier dirección). */
export async function removeFriend(me: string, other: string): Promise<void> {
  const [a, b] = me < other ? [me, other] : [other, me]
  const { error } = await supabase().from('friendships').delete().eq('user_a', a).eq('user_b', b)
  if (error) fail(error)
}

export const blockUser = (other: string) => call<void>('block_user', { p_other: other })

// ---------- Chat ----------

export async function conversation(me: string, other: string, limit = 100): Promise<Message[]> {
  const { data, error } = await supabase()
    .from('messages')
    .select('id, sender, recipient, body, created_at, read_at')
    .or(`and(sender.eq.${me},recipient.eq.${other}),and(sender.eq.${other},recipient.eq.${me})`)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) fail(error)
  return ((data ?? []) as Message[]).reverse()
}

export async function sendMessage(me: string, other: string, body: string): Promise<Message> {
  const text = body.trim().slice(0, MAX_MESSAGE)
  if (!text) throw new ServerError('El mensaje está vacío.')
  const { data, error } = await supabase()
    .from('messages')
    .insert({ sender: me, recipient: other, body: text })
    .select('id, sender, recipient, body, created_at, read_at')
    .single()
  if (error) fail(error)
  return data as Message
}

export const markRead = (other: string) => call<number>('mark_read', { p_other: other })

export async function unreadCounts(): Promise<Record<string, number>> {
  const rows = await call<{ sender: string; unread: number }[]>('unread_counts')
  return Object.fromEntries(rows.map((row) => [row.sender, Number(row.unread)]))
}

// ---------- Salas ----------

export const myRooms = () => call<Room[]>('my_rooms')

export async function createRoom(owner: string, input: { name: string; map: string | null }): Promise<string> {
  const { data, error } = await supabase()
    .from('rooms')
    .insert({ owner, name: input.name.trim().slice(0, 48) || 'Partida', map: input.map })
    .select('id')
    .single()
  if (error) fail(error)
  return (data as { id: string }).id
}

export async function roomDetail(room: string): Promise<RoomDetail | null> {
  const { data, error } = await supabase()
    .from('rooms')
    .select('id, owner, name, map, lobby_password, notes, status, started_at, match_id')
    .eq('id', room)
    .maybeSingle()
  if (error) fail(error)
  return data as RoomDetail | null
}

export async function updateRoom(
  room: string,
  changes: Partial<Pick<RoomDetail, 'name' | 'map' | 'lobby_password' | 'notes' | 'status'>>,
): Promise<void> {
  const { error } = await supabase().from('rooms').update(changes).eq('id', room)
  if (error) fail(error)
}

export async function deleteRoom(room: string): Promise<void> {
  const { error } = await supabase().from('rooms').delete().eq('id', room)
  if (error) fail(error)
}

export const roster = (room: string) => call<RosterEntry[]>('room_roster', { p_room: room })

export const inviteToRoom = (room: string, friend: string) => call<void>('invite_to_room', { p_room: room, p_friend: friend })

export async function updateMember(
  room: string,
  user: string,
  changes: Partial<Pick<RosterEntry, 'team' | 'civ' | 'ready'>>,
): Promise<void> {
  const { error } = await supabase().from('room_members').update(changes).eq('room_id', room).eq('user_id', user)
  if (error) fail(error)
}

/** Salir de la sala (o que el dueño saque a alguien). */
export async function leaveRoom(room: string, user: string): Promise<void> {
  const { error } = await supabase().from('room_members').delete().eq('room_id', room).eq('user_id', user)
  if (error) fail(error)
}

export async function roomMessages(room: string, limit = 100): Promise<RoomMessage[]> {
  const { data, error } = await supabase()
    .from('room_messages')
    .select('id, room_id, sender, body, created_at')
    .eq('room_id', room)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) fail(error)
  return ((data ?? []) as RoomMessage[]).reverse()
}

export async function sendRoomMessage(room: string, me: string, body: string): Promise<void> {
  const text = body.trim().slice(0, MAX_MESSAGE)
  if (!text) throw new ServerError('El mensaje está vacío.')
  const { error } = await supabase().from('room_messages').insert({ room_id: room, sender: me, body: text })
  if (error) fail(error)
}

export const roomStart = (room: string) => call<void>('room_start', { p_room: room })

export const roomSetMatch = (room: string, match: number) => call<void>('room_set_match', { p_room: room, p_match: match })

/**
 * La partida de la sala: terminada, que empezó después de "Arrancamos" (con 15 minutos de margen
 * por si la arrancaron antes de tocar el botón) y con al menos dos integrantes de la sala adentro
 * (o el único que tiene la cuenta del juego vinculada, si es el único).
 */
export function findRoomMatch<T extends { started_at: string | null; finished_at: string | null; players: { profile_id: number }[] }>(
  matches: T[],
  startedAt: string,
  aoeIds: number[],
): T | null {
  const from = Date.parse(startedAt) - 15 * 60 * 1000
  const ids = new Set(aoeIds)
  const needed = Math.min(2, ids.size)
  const found = matches
    .filter((m) => m.finished_at && m.started_at && Date.parse(m.started_at) >= from)
    .filter((m) => m.players.filter((p) => ids.has(p.profile_id)).length >= needed)
    .sort((a, b) => (a.started_at ?? '').localeCompare(b.started_at ?? ''))
  return needed > 0 ? (found[0] ?? null) : null
}
