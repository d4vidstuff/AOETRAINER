import { createContext, useContext } from 'react'

import type { Friend, MyProfile } from '@/lib/social'

export type SocialStatus = 'checking' | 'none' | 'loading' | 'ready' | 'error'

export type Listener = (event: { table: string; type: string; row: Record<string, unknown> }) => void

export interface SocialState {
  status: SocialStatus
  error: string | null
  me: MyProfile | null
  friends: Friend[]
  unread: Record<string, number>
  totalUnread: number
  pendingIncoming: number
  join: (displayName: string) => Promise<void>
  rename: (displayName: string) => Promise<void>
  refresh: () => Promise<void>
  refreshUnread: () => Promise<void>
  // Cambios en tiempo real (mensajes, salas): cada vista escucha lo suyo.
  listen: (listener: Listener) => () => void
}

export const SocialContext = createContext<SocialState | null>(null)

export function useSocial(): SocialState {
  const value = useContext(SocialContext)
  if (!value) throw new Error('useSocial fuera de SocialProvider')
  return value
}

