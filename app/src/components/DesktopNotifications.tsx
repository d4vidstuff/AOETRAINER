import { useEffect, useRef } from 'react'

import { useApp } from '@/app/appState'
import { useSocial } from '@/app/socialState'
import { civByKey } from '@/coach/gameData'
import { appInBackground, friendChanges, notifyDesktop, preview, useNotificationSettings, type FriendLike } from '@/lib/notify'
import { roomDetail } from '@/lib/social'

/** Avisos de Windows mientras la app está detrás o minimizada. No dibuja nada. */
export function DesktopNotifications() {
  const social = useSocial()
  const { liveMatch } = useApp()
  const [settings] = useNotificationSettings()
  const settingsRef = useRef(settings)
  const friendsRef = useRef(social.friends)
  const meRef = useRef(social.me)
  useEffect(() => {
    settingsRef.current = settings
    friendsRef.current = social.friends
    meRef.current = social.me
  })

  // Mensajes nuevos e invitaciones a salas (tiempo real).
  const { listen } = social
  useEffect(
    () =>
      listen(({ table, type, row }) => {
        const me = meRef.current
        if (!me || type !== 'INSERT' || !settingsRef.current.social || !appInBackground()) return
        const nameOf = (id: unknown) => friendsRef.current.find((f) => f.id === id)?.display_name ?? 'Un amigo'
        if (table === 'messages' && row.recipient === me.id) {
          void notifyDesktop(`Mensaje de ${nameOf(row.sender)}`, preview(String(row.body ?? '')))
        }
        if (table === 'room_members' && row.user_id === me.id && typeof row.room_id === 'string') {
          void roomDetail(row.room_id)
            .then((room) => {
              if (room && room.owner !== me.id) void notifyDesktop(`${nameOf(room.owner)} te invitó a una sala`, room.name)
            })
            .catch(() => undefined)
        }
      }),
    [listen],
  )

  // Solicitudes de amistad nuevas y solicitudes tuyas aceptadas. La primera carga no avisa.
  const previous = useRef<FriendLike[] | null>(null)
  useEffect(() => {
    if (social.status !== 'ready') {
      previous.current = null
      return
    }
    const before = previous.current
    previous.current = social.friends
    if (!before || !settingsRef.current.social || !appInBackground()) return
    const { requests, accepted } = friendChanges(before, social.friends)
    for (const friend of requests) void notifyDesktop('Solicitud de amistad', `${friend.display_name} quiere ser tu amigo.`)
    for (const friend of accepted) void notifyDesktop('Solicitud aceptada', `${friend.display_name} ahora es tu amigo.`)
  }, [social.status, social.friends])

  // Partida nueva: quién es el rival (una vez por partida, cuando ya está su resumen).
  const announced = useRef<number | null>(null)
  const { match, rivals, loading } = liveMatch
  useEffect(() => {
    if (!match || loading || announced.current === match.match_id) return
    announced.current = match.match_id
    if (!settingsRef.current.liveMatch || !appInBackground() || rivals.length === 0) return
    const text = rivals
      .map(({ player, summary }) => {
        const civ = civByKey(player.civ)?.name ?? player.civ_name ?? '?'
        const record = summary ? `, ${summary.wins} de ${summary.games} ganadas` : ''
        return `${player.name} (${civ}, ELO ${player.rating ?? '—'}${record})`
      })
      .join(' · ')
    void notifyDesktop(`Partida en ${match.map ?? 'curso'}`, text)
  }, [match, rivals, loading])

  return null
}
