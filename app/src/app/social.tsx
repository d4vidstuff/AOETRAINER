import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { SocialContext, type Listener, type SocialState, type SocialStatus } from '@/app/socialState'

import { useAccount } from '@/coach/store'
import {
  currentUserId,
  ensureProfile,
  friendList,
  myProfile,
  signIn,
  touch,
  unreadCounts,
  type Friend,
  type MyProfile,
} from '@/lib/social'
import { serverMessage, supabase } from '@/lib/supabase'

// Estado de amigos para toda la ventana principal: sesión, perfil, amigos, mensajes sin leer y
// tiempo real. Hasta que el usuario crea su perfil en Amigos, no se conecta a nada.

export function SocialProvider({ children }: { children: ReactNode }) {
  const [account] = useAccount()
  const [status, setStatus] = useState<SocialStatus>('checking')
  const [error, setError] = useState<string | null>(null)
  const [me, setMe] = useState<MyProfile | null>(null)
  const [friends, setFriends] = useState<Friend[]>([])
  const [unread, setUnread] = useState<Record<string, number>>({})
  const listeners = useRef(new Set<Listener>())

  const refresh = useCallback(async () => {
    try {
      setFriends(await friendList())
    } catch (caught) {
      setError(serverMessage(caught))
    }
  }, [])

  const refreshUnread = useCallback(async () => {
    try {
      setUnread(await unreadCounts())
    } catch {
      // Sin conexión: se reintenta en la próxima vuelta.
    }
  }, [])

  // Al abrir la app: si esta PC ya tiene perfil, se conecta sola.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const id = await currentUserId()
        if (!id) {
          if (!cancelled) setStatus('none')
          return
        }
        const profile = await myProfile(id)
        if (cancelled) return
        if (profile) {
          setMe(profile)
          setStatus('ready')
        } else {
          setStatus('none')
        }
      } catch (caught) {
        if (!cancelled) {
          setError(serverMessage(caught))
          setStatus('error')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const join = useCallback(
    async (displayName: string) => {
      setStatus('loading')
      setError(null)
      try {
        await signIn()
        const profile = await ensureProfile({
          displayName,
          aoeProfileId: account.profileId,
          aoeName: account.name,
          country: account.country,
        })
        setMe(profile)
        setStatus('ready')
      } catch (caught) {
        setError(serverMessage(caught))
        setStatus('none')
      }
    },
    [account.profileId, account.name, account.country],
  )

  const rename = useCallback(
    async (displayName: string) => {
      const profile = await ensureProfile({
        displayName,
        aoeProfileId: account.profileId,
        aoeName: account.name,
        country: account.country,
      })
      setMe(profile)
    },
    [account.profileId, account.name, account.country],
  )

  // Si cambia la cuenta del juego vinculada, se actualiza en el perfil (tus amigos la usan para
  // ver tu perfil y encontrar las partidas de las salas).
  const linked = me ? `${me.aoe_profile_id}|${me.aoe_name}|${me.country}` : null
  const wanted = `${account.profileId}|${account.name}|${account.country}`
  useEffect(() => {
    if (status !== 'ready' || !me || linked === wanted) return
    void ensureProfile({
      displayName: me.display_name,
      aoeProfileId: account.profileId,
      aoeName: account.name,
      country: account.country,
    })
      .then(setMe)
      .catch(() => undefined)
  }, [status, me, linked, wanted, account.profileId, account.name, account.country])

  // Conectado: lista, sin leer, "en línea" cada minuto y cambios en tiempo real.
  useEffect(() => {
    if (status !== 'ready' || !me) return
    friendList()
      .then(setFriends)
      .catch((caught: unknown) => setError(serverMessage(caught)))
    unreadCounts()
      .then(setUnread)
      .catch(() => undefined)
    void touch().catch(() => undefined)
    const timer = window.setInterval(() => {
      void touch().catch(() => undefined)
      void refresh()
    }, 60 * 1000)
    const channel = supabase().channel(`social-${me.id}`)
    for (const table of ['messages', 'friendships', 'rooms', 'room_members', 'room_messages']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
        const row = (payload.new && Object.keys(payload.new).length ? payload.new : payload.old) as Record<string, unknown>
        if (table === 'friendships') void refresh()
        if (table === 'messages') void refreshUnread()
        for (const listener of listeners.current) listener({ table, type: payload.eventType, row })
      })
    }
    channel.subscribe()
    return () => {
      window.clearInterval(timer)
      void supabase().removeChannel(channel)
    }
  }, [status, me, refresh, refreshUnread])

  const listen = useCallback((listener: Listener) => {
    listeners.current.add(listener)
    return () => {
      listeners.current.delete(listener)
    }
  }, [])

  const value = useMemo<SocialState>(() => {
    const accepted = new Set(friends.filter((f) => f.status === 'accepted').map((f) => f.id))
    return {
      status,
      error,
      me,
      friends,
      unread,
      totalUnread: Object.entries(unread).reduce((sum, [id, n]) => sum + (accepted.has(id) ? n : 0), 0),
      pendingIncoming: friends.filter((f) => f.status === 'pending' && f.incoming).length,
      join,
      rename,
      refresh,
      refreshUnread,
      listen,
    }
  }, [status, error, me, friends, unread, join, rename, refresh, refreshUnread, listen])

  return <SocialContext.Provider value={value}>{children}</SocialContext.Provider>
}

