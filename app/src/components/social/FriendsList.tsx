import { Check, Copy, LoaderCircle, Pencil, UserPlus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { useSocial } from '@/app/socialState'
import { Flag } from '@/components/search/Flag'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { countryName } from '@/lib/search'
import { isOnline, normalizeCode, removeFriend, respondRequest, sendRequest, type Friend } from '@/lib/social'
import { serverMessage } from '@/lib/supabase'
import { cn } from '@/lib/utils'

const REQUEST_RESULT = {
  sent: 'Solicitud enviada. Cuando la acepte, aparece en tu lista.',
  accepted: 'Ya son amigos: esa persona también te había mandado una solicitud.',
  pending: 'Ya le habías mandado una solicitud: falta que la acepte.',
  already: 'Ya son amigos.',
} as const

function MyCode() {
  const social = useSocial()
  const me = social.me!
  const [copied, setCopied] = useState(false)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(me.display_name)
  const [error, setError] = useState<string | null>(null)

  async function copy() {
    try {
      await navigator.clipboard.writeText(me.friend_code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    try {
      await social.rename(name)
      setEditing(false)
      setError(null)
    } catch (caught) {
      setError(serverMessage(caught))
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tu código de amigo</CardTitle>
        <CardDescription>Pasáselo a tus amigos por WhatsApp o Discord: con él te mandan la solicitud.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <code className="flex-1 rounded-lg border border-primary/40 bg-background/60 px-3 py-2 text-center font-mono text-xl tracking-[0.2em] text-primary">
            {me.friend_code}
          </code>
          <Button variant="outline" size="icon" onClick={() => void copy()} aria-label="Copiar código">
            {copied ? <Check /> : <Copy />}
          </Button>
        </div>
        {editing ? (
          <form className="flex gap-2" onSubmit={(event) => void save(event)}>
            <Input value={name} maxLength={32} onChange={(event) => setName(event.target.value)} aria-label="Tu nombre" className="h-8" />
            <Button type="submit" size="sm">
              Guardar
            </Button>
          </form>
        ) : (
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Te ven como</span>
            <strong>{me.display_name}</strong>
            <Button variant="ghost" size="icon" className="size-7" onClick={() => setEditing(true)} aria-label="Cambiar nombre">
              <Pencil className="size-3.5" />
            </Button>
          </div>
        )}
        {me.aoe_name ? (
          <p className="text-xs text-muted-foreground">Cuenta del juego vinculada: {me.aoe_name} (la ven tus amigos).</p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Vinculá tu cuenta del juego en Configuración para que tus amigos vean tu perfil y las salas encuentren la partida.
          </p>
        )}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </CardContent>
    </Card>
  )
}

function AddFriend() {
  const social = useSocial()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (normalizeCode(code).length !== 9) {
      setMessage({ ok: false, text: 'El código tiene 8 letras y números, como K7MQ-2XPA.' })
      return
    }
    setBusy(true)
    try {
      const result = await sendRequest(code)
      setMessage({ ok: true, text: REQUEST_RESULT[result] })
      setCode('')
      await social.refresh()
    } catch (caught) {
      setMessage({ ok: false, text: serverMessage(caught) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Agregar un amigo</CardTitle>
        <CardDescription>Con su código. Le llega una solicitud y la tiene que aceptar.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <form className="flex gap-2" onSubmit={(event) => void submit(event)}>
          <Input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="XXXX-XXXX"
            aria-label="Código de amigo"
            className="h-8 font-mono uppercase"
            maxLength={12}
          />
          <Button type="submit" size="sm" disabled={busy || !code.trim()}>
            {busy ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <UserPlus data-icon="inline-start" />}
            Enviar
          </Button>
        </form>
        {message ? <p className={cn('text-xs', message.ok ? 'text-emerald-400' : 'text-destructive')}>{message.text}</p> : null}
      </CardContent>
    </Card>
  )
}

function OnlineDot({ friend }: { friend: Friend }) {
  const online = isOnline(friend.last_seen)
  return (
    <span
      className={cn('size-2 shrink-0 rounded-full', online ? 'bg-emerald-400' : 'bg-muted-foreground/40')}
      title={online ? 'En línea' : 'Desconectado'}
    />
  )
}

function Requests() {
  const social = useSocial()
  const [error, setError] = useState<string | null>(null)
  const pending = social.friends.filter((f) => f.status === 'pending')
  if (pending.length === 0) return null

  async function act(task: () => Promise<void>) {
    try {
      await task()
      setError(null)
      await social.refresh()
    } catch (caught) {
      setError(serverMessage(caught))
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Solicitudes</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {pending.map((friend) => (
          <div key={friend.id} className="flex items-center gap-2 text-sm">
            <Flag code={friend.country} title={countryName(friend.country)} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{friend.display_name}</div>
              <div className="truncate text-[11px] text-muted-foreground">
                {friend.incoming ? 'Te quiere agregar' : 'Esperando que acepte'}
                {friend.aoe_name ? ` · ${friend.aoe_name} en el juego` : ''}
              </div>
            </div>
            {friend.incoming ? (
              <>
                <Button size="sm" onClick={() => void act(() => respondRequest(friend.id, true))}>
                  Aceptar
                </Button>
                <Button size="icon" variant="ghost" className="size-8" aria-label="Rechazar" onClick={() => void act(() => respondRequest(friend.id, false))}>
                  <X />
                </Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => void act(() => removeFriend(social.me!.id, friend.id))}>
                Cancelar
              </Button>
            )}
          </div>
        ))}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </CardContent>
    </Card>
  )
}

export function FriendsList({ selected, onSelect }: { selected: string | null; onSelect: (id: string) => void }) {
  const social = useSocial()
  const accepted = social.friends.filter((f) => f.status === 'accepted')
  const sorted = [...accepted].sort(
    (a, b) => Number(isOnline(b.last_seen)) - Number(isOnline(a.last_seen)) || a.display_name.localeCompare(b.display_name, 'es'),
  )
  return (
    <div className="flex flex-col gap-4">
      <MyCode />
      <Requests />
      <Card>
        <CardHeader>
          <CardTitle>Amigos</CardTitle>
          <CardDescription>
            {accepted.length === 0 ? 'Todavía no tenés amigos agregados.' : `${accepted.length} en tu lista. Tocá uno para chatear.`}
          </CardDescription>
        </CardHeader>
        {sorted.length > 0 ? (
          <CardContent>
            <ul className="flex flex-col gap-1">
              {sorted.map((friend) => (
                <li key={friend.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(friend.id)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/40',
                      selected === friend.id && 'bg-primary/10 text-primary',
                    )}
                  >
                    <OnlineDot friend={friend} />
                    <Flag code={friend.country} title={countryName(friend.country)} />
                    <span className="min-w-0 flex-1 truncate">
                      {friend.display_name}
                      {friend.aoe_name && friend.aoe_name !== friend.display_name ? (
                        <span className="ml-1 text-xs text-muted-foreground">({friend.aoe_name})</span>
                      ) : null}
                    </span>
                    {social.unread[friend.id] ? <Badge className="rounded-full">{social.unread[friend.id]}</Badge> : null}
                  </button>
                </li>
              ))}
            </ul>
          </CardContent>
        ) : null}
      </Card>
      <AddFriend />
    </div>
  )
}
