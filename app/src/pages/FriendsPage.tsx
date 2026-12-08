import { LoaderCircle, MessagesSquare, ShieldCheck, Swords, Users } from 'lucide-react'
import { useCallback, useState, type FormEvent } from 'react'

import { useSocial } from '@/app/socialState'
import { DirectChat } from '@/components/social/DirectChat'
import { FriendsList } from '@/components/social/FriendsList'
import { RoomList, RoomView } from '@/components/social/Rooms'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAccount } from '@/coach/store'

function Join() {
  const social = useSocial()
  const [account] = useAccount()
  const [name, setName] = useState(account.name ?? '')

  function submit(event: FormEvent) {
    event.preventDefault()
    void social.join(name)
  }

  return (
    <Card className="mx-auto w-full max-w-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="size-5 text-primary" />
          Jugá con tus amigos
        </CardTitle>
        <CardDescription>Chat y salas para armar partidas, solo entre amigos de AoE2 Trainer.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="flex flex-col gap-2 text-sm">
          <li className="flex gap-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
            Te damos un código de amigo. Solo te puede agregar quien lo tenga, y vos aceptás o rechazás cada solicitud.
          </li>
          <li className="flex gap-2">
            <MessagesSquare className="mt-0.5 size-4 shrink-0 text-primary" />
            Chateás solo con tus amigos. Podés quitar o bloquear a cualquiera.
          </li>
          <li className="flex gap-2">
            <Swords className="mt-0.5 size-4 shrink-0 text-primary" />
            En una sala arman mapa, equipos y civs; al terminar, la app encuentra la partida y baja la replay.
          </li>
        </ul>
        <p className="text-xs text-muted-foreground">
          No pide mail ni contraseña: la cuenta queda guardada en esta PC. Si borrás los datos de la app, perdés el código y la lista
          de amigos. Los mensajes se guardan en el servidor de AoE2 Trainer.
        </p>
        <form className="flex gap-2" onSubmit={submit}>
          <Input value={name} maxLength={32} onChange={(event) => setName(event.target.value)} placeholder="Cómo te van a ver" aria-label="Tu nombre" />
          <Button type="submit" disabled={social.status === 'loading' || !name.trim()}>
            {social.status === 'loading' ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : null}
            Crear mi perfil
          </Button>
        </form>
        {social.error ? <p className="text-sm text-destructive">{social.error}</p> : null}
      </CardContent>
    </Card>
  )
}

export function FriendsPage() {
  const social = useSocial()
  const [view, setView] = useState<'chat' | 'rooms'>('chat')
  const [chatWith, setChatWith] = useState<string | null>(null)
  const [room, setRoom] = useState<string | null>(null)
  const closeRoom = useCallback(() => setRoom(null), [])
  const closeChat = useCallback(() => setChatWith(null), [])

  if (social.status === 'checking') {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" /> Conectando…
      </p>
    )
  }
  if (social.status === 'error') {
    return (
      <Alert variant="destructive">
        <AlertDescription>{social.error}</AlertDescription>
      </Alert>
    )
  }
  if (social.status !== 'ready' || !social.me) return <Join />

  const friend = social.friends.find((f) => f.id === chatWith && f.status === 'accepted') ?? null

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <FriendsList
        selected={view === 'chat' ? chatWith : null}
        onSelect={(id) => {
          setChatWith(id)
          setView('chat')
        }}
      />
      <div className="flex flex-col gap-4">
        <Tabs value={view} onValueChange={(value) => setView(value as 'chat' | 'rooms')}>
          <TabsList>
            <TabsTrigger value="chat">
              <MessagesSquare />
              Chat
            </TabsTrigger>
            <TabsTrigger value="rooms">
              <Swords />
              Salas
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {view === 'chat' ? (
          friend ? (
            <DirectChat key={friend.id} friend={friend} onGone={closeChat} />
          ) : (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                Elegí un amigo de la lista para chatear.
              </CardContent>
            </Card>
          )
        ) : (
          <>
            <RoomList selected={room} onSelect={setRoom} />
            {room ? <RoomView key={room} roomId={room} onClose={closeRoom} /> : null}
          </>
        )}
      </div>
    </div>
  )
}
