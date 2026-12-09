// Avisos de Windows (notificaciones del sistema) cuando la app no está al frente: mensajes y
// solicitudes de amigos, invitaciones a salas y la partida en curso. En la app de escritorio usa
// el plugin de notificaciones de Tauri; en el navegador (desarrollo), la API Notification.

import { isTauri } from '@tauri-apps/api/core'

import { useSharedState } from '@/coach/store'

export interface NotificationSettings {
  // Mensajes, solicitudes de amistad e invitaciones a salas.
  social: boolean
  // Al empezar una partida tuya: quién es tu rival.
  liveMatch: boolean
}

export const DEFAULT_NOTIFICATIONS: NotificationSettings = { social: true, liveMatch: false }

export function useNotificationSettings() {
  return useSharedState<NotificationSettings>('notifications', DEFAULT_NOTIFICATIONS)
}

/** true si la ventana principal no es la que tiene el foco (minimizada, detrás o en el juego). */
export function appInBackground(): boolean {
  return document.visibilityState === 'hidden' || !document.hasFocus()
}

let permission: Promise<boolean> | null = null

async function allowed(): Promise<boolean> {
  if (isTauri()) {
    const plugin = await import('@tauri-apps/plugin-notification')
    if (await plugin.isPermissionGranted()) return true
    return (await plugin.requestPermission()) === 'granted'
  }
  if (typeof Notification === 'undefined') return false
  if (Notification.permission === 'granted') return true
  if (Notification.permission === 'denied') return false
  return (await Notification.requestPermission()) === 'granted'
}

/** Muestra un aviso del sistema. No hace nada si no hay permiso o si falla. */
export async function notifyDesktop(title: string, body: string): Promise<void> {
  try {
    permission ??= allowed()
    if (!(await permission)) {
      permission = null
      return
    }
    if (isTauri()) {
      const plugin = await import('@tauri-apps/plugin-notification')
      plugin.sendNotification({ title, body })
    } else {
      new Notification(title, { body })
    }
  } catch {
    permission = null
  }
}

/** Recorta un mensaje para el aviso. */
export function preview(text: string, max = 120): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

export interface FriendLike {
  id: string
  display_name: string
  status: 'pending' | 'accepted'
  incoming: boolean
}

/** Qué cambió en la lista de amigos: solicitudes nuevas para vos y solicitudes tuyas aceptadas. */
export function friendChanges(before: FriendLike[], after: FriendLike[]): { requests: FriendLike[]; accepted: FriendLike[] } {
  const previous = new Map(before.map((f) => [f.id, f]))
  return {
    requests: after.filter((f) => f.status === 'pending' && f.incoming && !previous.has(f.id)),
    accepted: after.filter((f) => {
      const old = previous.get(f.id)
      return f.status === 'accepted' && old?.status === 'pending' && !old.incoming
    }),
  }
}
