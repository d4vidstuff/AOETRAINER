import { Ban, LoaderCircle, SendHorizontal, UserMinus, UserRound } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { useApp } from '@/app/appState'
import { useSocial } from '@/app/socialState'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { blockUser, conversation, isOnline, markRead, MAX_MESSAGE, removeFriend, sendMessage, type Friend, type Message } from '@/lib/social'
import { serverMessage } from '@/lib/supabase'
import { cn } from '@/lib/utils'

const time = (iso: string) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })

/** Lista de mensajes que baja sola al último cuando llega uno nuevo. */
export function MessageList({
  messages,
  mine,
  nameOf,
  empty,
}: {
  messages: { id: number; sender: string; body: string; created_at: string }[]
  mine: string
  nameOf?: (id: string) => string
  empty: string
}) {
  const end = useRef<HTMLDivElement>(null)
  const last = messages[messages.length - 1]?.id
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [last])
  return (
    <div className="flex h-80 flex-col gap-1.5 overflow-y-auto rounded-lg border bg-background/40 p-3">
      {messages.length === 0 ? <p className="m-auto text-sm text-muted-foreground">{empty}</p> : null}
      {messages.map((message) => {
        const own = message.sender === mine
        return (
          <div key={message.id} className={cn('flex max-w-[80%] flex-col', own ? 'self-end items-end' : 'self-start items-start')}>
            {!own && nameOf ? <span className="px-1 text-[11px] text-muted-foreground">{nameOf(message.sender)}</span> : null}
            <div
              className={cn(
                'rounded-2xl px-3 py-1.5 text-sm break-words whitespace-pre-wrap',
                own ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm bg-muted',
              )}
            >
              {message.body}
            </div>
            <span className="px-1 text-[10px] text-muted-foreground">{time(message.created_at)}</span>
          </div>
        )
      })}
      <div ref={end} />
    </div>
  )
}

export function MessageInput({ onSend, placeholder }: { onSend: (text: string) => Promise<void>; placeholder: string }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!text.trim()) return
    setBusy(true)
    try {
      await onSend(text)
      setText('')
      setError(null)
    } catch (caught) {
      setError(serverMessage(caught))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <form className="flex gap-2" onSubmit={(event) => void submit(event)}>
        <Input value={text} maxLength={MAX_MESSAGE} onChange={(event) => setText(event.target.value)} placeholder={placeholder} aria-label="Mensaje" />
        <Button type="submit" disabled={busy || !text.trim()} aria-label="Enviar">
          {busy ? <LoaderCircle className="animate-spin" /> : <SendHorizontal />}
        </Button>
      </form>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}

export function DirectChat({ friend, onGone }: { friend: Friend; onGone: () => void }) {
  const social = useSocial()
  const { openProfile } = useApp()
  const me = social.me!
  const [loaded, setLoaded] = useState<{ friend: string; messages: Message[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<'remove' | 'block' | null>(null)
  const { refreshUnread, refresh, listen } = social

  useEffect(() => {
    let cancelled = false
    conversation(me.id, friend.id)
      .then((messages) => {
        if (cancelled) return
        setLoaded({ friend: friend.id, messages })
        void markRead(friend.id).then(() => refreshUnread())
      })
      .catch((caught: unknown) => !cancelled && setError(serverMessage(caught)))
    return () => {
      cancelled = true
    }
  }, [me.id, friend.id, refreshUnread])

  // Los mensajes nuevos de esta conversación llegan en tiempo real.
  useEffect(
    () =>
      listen(({ table, type, row }) => {
        if (table !== 'messages' || type !== 'INSERT') return
        const message = row as unknown as Message
        const ours =
          (message.sender === me.id && message.recipient === friend.id) || (message.sender === friend.id && message.recipient === me.id)
        if (!ours) return
        setLoaded((prev) =>
          prev && prev.friend === friend.id && !prev.messages.some((m) => m.id === message.id)
            ? { ...prev, messages: [...prev.messages, message] }
            : prev,
        )
        if (message.sender === friend.id) void markRead(friend.id).then(() => refreshUnread())
      }),
    [listen, me.id, friend.id, refreshUnread],
  )

  async function send(text: string) {
    const message = await sendMessage(me.id, friend.id, text)
    setLoaded((prev) =>
      prev && !prev.messages.some((m) => m.id === message.id) ? { ...prev, messages: [...prev.messages, message] } : prev,
    )
  }

  async function act(kind: 'remove' | 'block') {
    try {
      if (kind === 'remove') await removeFriend(me.id, friend.id)
      else await blockUser(friend.id)
      await refresh()
      onGone()
    } catch (caught) {
      setError(serverMessage(caught))
    }
  }

  const messages = loaded?.friend === friend.id ? loaded.messages : []
  const online = isOnline(friend.last_seen)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className={cn('size-2 rounded-full', online ? 'bg-emerald-400' : 'bg-muted-foreground/40')} />
          {friend.display_name}
        </CardTitle>
        <CardDescription>
          {online ? 'En línea' : 'Desconectado'}
          {friend.aoe_name ? ` · ${friend.aoe_name} en el juego` : ''}
        </CardDescription>
        <CardAction className="flex gap-1">
          {friend.aoe_profile_id ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => openProfile({ profileId: friend.aoe_profile_id!, name: friend.aoe_name })}
            >
              <UserRound data-icon="inline-start" />
              Ver perfil
            </Button>
          ) : null}
          <Button variant="ghost" size="icon" className="size-8" aria-label="Quitar de amigos" title="Quitar de amigos" onClick={() => setConfirm('remove')}>
            <UserMinus />
          </Button>
          <Button variant="ghost" size="icon" className="size-8" aria-label="Bloquear" title="Bloquear" onClick={() => setConfirm('block')}>
            <Ban />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {confirm ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/50 bg-destructive/10 p-2 text-sm">
            <span className="flex-1">
              {confirm === 'remove'
                ? `¿Quitar a ${friend.display_name} de tus amigos? Para volver a chatear, uno le tiene que mandar otra solicitud al otro.`
                : `¿Bloquear a ${friend.display_name}? Se corta la amistad, sale de tus salas y no te puede volver a mandar solicitudes.`}
            </span>
            <Button size="sm" variant="destructive" onClick={() => void act(confirm)}>
              {confirm === 'remove' ? 'Quitar' : 'Bloquear'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
              No
            </Button>
          </div>
        ) : null}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
        <MessageList messages={messages} mine={me.id} empty={`Todavía no hay mensajes con ${friend.display_name}.`} />
        <MessageInput onSend={send} placeholder={`Escribile a ${friend.display_name}…`} />
      </CardContent>
    </Card>
  )
}
