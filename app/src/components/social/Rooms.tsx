import { Check, Copy, DoorOpen, LoaderCircle, Play, Plus, Search, Swords, Trash2, UserPlus, X } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'

import { useApp } from '@/app/appState'
import { useSocial } from '@/app/socialState'
import { CivIcon } from '@/components/coach/GameIcon'
import { FilterSelect } from '@/components/search/Filters'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { civByKey, civs } from '@/coach/gameData'
import { matchesOf, toCommunity, type SearchMatch } from '@/lib/search'
import {
  createRoom,
  deleteRoom,
  findRoomMatch,
  inviteToRoom,
  leaveRoom,
  myRooms,
  roomDetail,
  roomMessages,
  roomSetMatch,
  roomStart,
  roster,
  sendRoomMessage,
  updateMember,
  updateRoom,
  type Room,
  type RoomDetail,
  type RoomMessage,
  type RosterEntry,
} from '@/lib/social'
import { serverMessage } from '@/lib/supabase'
import { cn } from '@/lib/utils'

import { MessageInput, MessageList } from './DirectChat'

const STATUS_LABELS: Record<Room['status'], string> = { open: 'Armando', playing: 'Jugando', finished: 'Terminada' }
const SEARCH_EVERY_MS = 2 * 60 * 1000

export function RoomList({ selected, onSelect }: { selected: string | null; onSelect: (id: string | null) => void }) {
  const social = useSocial()
  const [rooms, setRooms] = useState<Room[]>([])
  const [name, setName] = useState('')
  const [map, setMap] = useState('Arabia')
  const [error, setError] = useState<string | null>(null)
  const { listen } = social

  const load = useCallback(async () => {
    try {
      setRooms(await myRooms())
    } catch (caught) {
      setError(serverMessage(caught))
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    myRooms()
      .then((list) => !cancelled && setRooms(list))
      .catch((caught: unknown) => !cancelled && setError(serverMessage(caught)))
    return () => {
      cancelled = true
    }
  }, [])
  useEffect(
    () =>
      listen(({ table }) => {
        if (table === 'rooms' || table === 'room_members') void load()
      }),
    [listen, load],
  )

  async function create(event: FormEvent) {
    event.preventDefault()
    try {
      const id = await createRoom(social.me!.id, { name: name || 'Partida entre amigos', map: map.trim() || null })
      setName('')
      await load()
      onSelect(id)
    } catch (caught) {
      setError(serverMessage(caught))
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Salas</CardTitle>
        <CardDescription>
          Armá la partida con tus amigos: mapa, equipos, civs y la contraseña del lobby. Cuando termine, la app encuentra la partida y
          baja la replay.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <form className="flex flex-wrap gap-2" onSubmit={(event) => void create(event)}>
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nombre de la sala" maxLength={48} className="h-8 min-w-40 flex-1" aria-label="Nombre de la sala" />
          <Input value={map} onChange={(event) => setMap(event.target.value)} placeholder="Mapa" maxLength={48} className="h-8 w-32" aria-label="Mapa" />
          <Button type="submit" size="sm">
            <Plus data-icon="inline-start" />
            Nueva sala
          </Button>
        </form>
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
        {rooms.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {rooms.map((room) => (
              <li key={room.id}>
                <button
                  type="button"
                  onClick={() => onSelect(room.id)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/40',
                    selected === room.id && 'bg-primary/10 text-primary',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{room.name}</span>
                    <span className="ml-1 text-xs text-muted-foreground">
                      {room.map ? `${room.map} · ` : ''}de {room.owner === social.me?.id ? 'vos' : room.owner_name} · {room.members}{' '}
                      {room.members === 1 ? 'jugador' : 'jugadores'}
                    </span>
                  </span>
                  <Badge variant={room.status === 'playing' ? 'default' : 'outline'}>{STATUS_LABELS[room.status]}</Badge>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No estás en ninguna sala. Creá una e invitá a tus amigos.</p>
        )}
      </CardContent>
    </Card>
  )
}

function Field({
  label,
  value,
  editable,
  secret,
  onSave,
}: {
  label: string
  value: string | null
  editable: boolean
  secret?: boolean
  onSave: (value: string | null) => Promise<void>
}) {
  const [draft, setDraft] = useState(value ?? '')
  const [copied, setCopied] = useState(false)
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <div className="flex gap-1.5">
        <Input
          value={draft}
          readOnly={!editable}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => editable && draft !== (value ?? '') && void onSave(draft.trim() || null)}
          placeholder={editable ? (secret ? 'La del lobby del juego' : '') : '—'}
          maxLength={secret ? 32 : 48}
          className={cn('h-8 text-sm text-foreground', secret && 'font-mono')}
        />
        {secret && value ? (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8"
            aria-label="Copiar contraseña"
            onClick={() =>
              void navigator.clipboard.writeText(value).then(() => {
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1500)
              })
            }
          >
            {copied ? <Check /> : <Copy />}
          </Button>
        ) : null}
      </div>
    </label>
  )
}

export function RoomView({ roomId, onClose }: { roomId: string; onClose: () => void }) {
  const social = useSocial()
  const { analysis, go } = useApp()
  const me = social.me!
  const [room, setRoom] = useState<RoomDetail | null>(null)
  const [members, setMembers] = useState<RosterEntry[]>([])
  const [messages, setMessages] = useState<RoomMessage[]>([])
  const [error, setError] = useState<string | null>(null)
  const [found, setFound] = useState<SearchMatch | null>(null)
  const [searching, setSearching] = useState(false)
  const { listen } = social

  const load = useCallback(async () => {
    try {
      const [detail, list, chat] = await Promise.all([roomDetail(roomId), roster(roomId), roomMessages(roomId)])
      if (!detail) {
        onClose()
        return
      }
      setRoom(detail)
      setMembers(list)
      setMessages(chat)
    } catch (caught) {
      setError(serverMessage(caught))
    }
  }, [roomId, onClose])

  useEffect(() => {
    let cancelled = false
    Promise.all([roomDetail(roomId), roster(roomId), roomMessages(roomId)])
      .then(([detail, list, chat]) => {
        if (cancelled) return
        if (!detail) {
          onClose()
          return
        }
        setRoom(detail)
        setMembers(list)
        setMessages(chat)
      })
      .catch((caught: unknown) => !cancelled && setError(serverMessage(caught)))
    return () => {
      cancelled = true
    }
  }, [roomId, onClose])

  useEffect(
    () =>
      listen(({ table, type, row }) => {
        if (table === 'room_messages' && type === 'INSERT' && row.room_id === roomId) {
          const message = row as unknown as RoomMessage
          setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]))
        } else if ((table === 'rooms' && row.id === roomId) || (table === 'room_members' && row.room_id === roomId)) {
          void load()
        }
      }),
    [listen, roomId, load],
  )

  const aoeIds = members.map((m) => m.aoe_profile_id).filter((id): id is number => typeof id === 'number')
  const aoeKey = aoeIds.join(',')

  // Mientras se juega, se busca la partida cada 2 minutos (aparece cuando termina).
  const startedAt = room?.started_at ?? null
  const matchId = room?.match_id ?? null
  const search = useCallback(async () => {
    if (!startedAt || aoeKey === '') return null
    setSearching(true)
    try {
      const list = await matchesOf(aoeKey.split(',').map(Number), null, 1)
      if (matchId) return list.find((m) => m.match_id === matchId) ?? null
      const match = findRoomMatch(list, startedAt, aoeKey.split(',').map(Number))
      if (match) await roomSetMatch(roomId, match.match_id)
      return match
    } catch {
      return null
    } finally {
      setSearching(false)
    }
  }, [startedAt, matchId, aoeKey, roomId])

  useEffect(() => {
    if (!room || room.status === 'open') return
    let cancelled = false
    const run = () =>
      void search().then((match) => {
        if (!cancelled && match) setFound(match)
      })
    run()
    if (room.status !== 'playing') return () => {
      cancelled = true
    }
    const id = window.setInterval(run, SEARCH_EVERY_MS)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [room, search])

  if (!room) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 text-sm text-muted-foreground">
          {error ?? (
            <>
              <LoaderCircle className="size-4 animate-spin" /> Cargando la sala…
            </>
          )}
        </CardContent>
      </Card>
    )
  }

  const owner = room.owner === me.id
  const mine = members.find((m) => m.user_id === me.id)
  const invitable = social.friends.filter((f) => f.status === 'accepted' && !members.some((m) => m.user_id === f.id))
  const nameOf = (id: string) => members.find((m) => m.user_id === id)?.display_name ?? 'Alguien que salió'
  const mySeat = found?.players.find((p) => p.profile_id === me.aoe_profile_id) ?? null

  async function act(task: () => Promise<void>) {
    try {
      await task()
      setError(null)
      await load()
    } catch (caught) {
      setError(serverMessage(caught))
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Swords className="size-4 text-primary" />
          {room.name}
          <Badge variant={room.status === 'playing' ? 'default' : 'outline'}>{STATUS_LABELS[room.status]}</Badge>
        </CardTitle>
        <CardDescription>{owner ? 'Sos el dueño: invitá, acomodá equipos y avisá cuando arranca.' : `Sala de ${nameOf(room.owner)}.`}</CardDescription>
        <CardAction className="flex gap-1">
          {owner ? (
            <Button variant="ghost" size="icon" className="size-8" aria-label="Borrar sala" title="Borrar sala" onClick={() => void act(async () => {
              await deleteRoom(room.id)
              onClose()
            })}>
              <Trash2 />
            </Button>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => void act(async () => {
              await leaveRoom(room.id, me.id)
              onClose()
            })}>
              <DoorOpen data-icon="inline-start" />
              Salir
            </Button>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field key={`Nombre-${room.name ?? ''}`} label="Nombre" value={room.name} editable={owner} onSave={(value) => act(() => updateRoom(room.id, { name: value ?? 'Partida' }))} />
          <Field key={`Mapa-${room.map ?? ''}`} label="Mapa" value={room.map} editable={owner} onSave={(value) => act(() => updateRoom(room.id, { map: value }))} />
          <Field key={`Contraseña del lobby-${room.lobby_password ?? ''}`} label="Contraseña del lobby" value={room.lobby_password} editable={owner} secret onSave={(value) => act(() => updateRoom(room.id, { lobby_password: value }))} />
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Jugadores</span>
          <ul className="flex flex-col gap-1.5">
            {members.map((member) => {
              const civ = civByKey(member.civ)
              const editable = member.user_id === me.id || owner
              return (
                <li key={member.user_id} className="flex flex-wrap items-center gap-2 rounded-lg border bg-card/40 px-2 py-1.5 text-sm">
                  {civ ? <CivIcon civ={civ} className="size-6" /> : <span className="size-6 rounded-full bg-muted" />}
                  <span className="min-w-28 flex-1 truncate">
                    {member.display_name}
                    {member.user_id === room.owner ? <span className="ml-1 text-xs text-primary">(dueño)</span> : null}
                    {member.aoe_name ? <span className="ml-1 text-xs text-muted-foreground">{member.aoe_name}</span> : (
                      <span className="ml-1 text-xs text-muted-foreground">sin cuenta del juego vinculada</span>
                    )}
                  </span>
                  {editable ? (
                    <>
                      <FilterSelect
                        id={`team-${member.user_id}`}
                        label="Equipo"
                        value={member.team ? String(member.team) : null}
                        onChange={(value) => void act(() => updateMember(room.id, member.user_id, { team: value ? Number(value) : null }))}
                        options={[1, 2, 3, 4].map((t) => ({ value: String(t), label: `Equipo ${t}` }))}
                        allLabel="Sin equipo"
                        className="flex w-32 flex-col gap-1"
                      />
                      <FilterSelect
                        id={`civ-${member.user_id}`}
                        label="Civilización"
                        value={member.civ}
                        onChange={(value) => void act(() => updateMember(room.id, member.user_id, { civ: value }))}
                        options={civs.map((c) => ({ value: c.key, label: c.name, icon: <CivIcon civ={c} className="size-4" /> }))}
                        allLabel="Al azar"
                        className="flex w-40 flex-col gap-1"
                      />
                    </>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {member.team ? `Equipo ${member.team}` : 'Sin equipo'} · {civ?.name ?? 'Al azar'}
                    </span>
                  )}
                  {member.user_id === me.id ? (
                    <Button size="sm" variant={member.ready ? 'default' : 'outline'} onClick={() => void act(() => updateMember(room.id, me.id, { ready: !member.ready }))}>
                      {member.ready ? 'Listo' : 'No listo'}
                    </Button>
                  ) : (
                    <Badge variant={member.ready ? 'default' : 'outline'}>{member.ready ? 'Listo' : 'No listo'}</Badge>
                  )}
                  {owner && member.user_id !== me.id ? (
                    <Button variant="ghost" size="icon" className="size-7" aria-label={`Sacar a ${member.display_name}`} onClick={() => void act(() => leaveRoom(room.id, member.user_id))}>
                      <X className="size-3.5" />
                    </Button>
                  ) : null}
                </li>
              )
            })}
          </ul>
          {owner && invitable.length > 0 ? (
            <FilterSelect
              id="invite"
              label="Invitar a un amigo"
              value={null}
              onChange={(value) => value && void act(() => inviteToRoom(room.id, value))}
              options={invitable.map((f) => ({ value: f.id, label: f.display_name }))}
              allLabel="Elegí a quién…"
              className="flex w-56 flex-col gap-1"
            />
          ) : null}
          {owner && invitable.length === 0 && members.length < 2 ? (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <UserPlus className="size-3.5" /> Agregá amigos para invitarlos.
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          {room.status === 'open' ? (
            <>
              <span className="flex-1">
                Creen el lobby en el juego (con la contraseña de arriba) y, cuando arranque la partida, {owner ? 'tocá' : 'el dueño toca'} “Arrancamos”.
              </span>
              {owner ? (
                <Button size="sm" onClick={() => void act(() => roomStart(room.id))}>
                  <Play data-icon="inline-start" />
                  Arrancamos
                </Button>
              ) : null}
            </>
          ) : room.status === 'playing' ? (
            <>
              <span className="flex flex-1 items-center gap-2">
                {searching ? <LoaderCircle className="size-4 animate-spin" /> : <Search className="size-4" />}
                Partida en curso. Cuando termine, la app la encuentra (puede tardar unos minutos) y baja la replay.
                {aoeIds.length === 0 ? ' Ojo: nadie de la sala tiene la cuenta del juego vinculada.' : ''}
              </span>
              {owner ? (
                <Button size="sm" variant="ghost" onClick={() => void act(() => updateRoom(room.id, { status: 'open' }))}>
                  Cancelar
                </Button>
              ) : null}
            </>
          ) : (
            <>
              <span className="flex-1">
                {found
                  ? `Partida encontrada: ${found.map ?? 'mapa desconocido'}${mySeat?.won === true ? ', ganaste' : mySeat?.won === false ? ', perdiste' : ''}.`
                  : 'Partida terminada.'}
              </span>
              {found && mySeat ? (
                <Button
                  size="sm"
                  disabled={analysis.busy}
                  onClick={() => {
                    const adapted = toCommunity(found, mySeat)
                    void analysis.analyzeMatch(adapted.match, adapted.player)
                    go('analyze')
                  }}
                >
                  Analizar mi replay
                </Button>
              ) : null}
              {owner ? (
                <Button size="sm" variant="outline" onClick={() => void act(() => roomStart(room.id))}>
                  Otra partida
                </Button>
              ) : null}
            </>
          )}
        </div>

        {error ? <p className="text-xs text-destructive">{error}</p> : null}

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">Chat de la sala</span>
          <MessageList messages={messages} mine={me.id} nameOf={nameOf} empty="Todavía no hay mensajes en la sala." />
          <MessageInput
            onSend={async (text) => {
              await sendRoomMessage(room.id, me.id, text)
              setMessages(await roomMessages(room.id))
            }}
            placeholder="Escribile a la sala…"
          />
        </div>
        {mine ? null : <p className="text-xs text-muted-foreground">Ya no estás en esta sala.</p>}
      </CardContent>
    </Card>
  )
}
