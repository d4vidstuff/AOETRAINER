import { LoaderCircle, Search } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  CoreError,
  playerMatches,
  searchPlayers,
  type CommunityMatch,
  type CommunityPlayer,
} from '@/lib/core'
import { formatClock, formatDate } from '@/lib/format'

interface MatchSearchProps {
  disabled: boolean
  analyzingMatchId: number | null
  onAnalyze: (match: CommunityMatch, player: CommunityPlayer) => void
}

function message(error: unknown): string {
  return error instanceof CoreError ? error.message : 'Ocurrió un error inesperado.'
}

function ratingChange(before: number | null, after: number | null): string | null {
  if (before === null || after === null || before <= 0) return null
  const diff = after - before
  return `${after} (${diff >= 0 ? '+' : ''}${diff})`
}

export function MatchSearch({ disabled, analyzingMatchId, onAnalyze }: MatchSearchProps) {
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [players, setPlayers] = useState<CommunityPlayer[] | null>(null)
  const [selected, setSelected] = useState<CommunityPlayer | null>(null)
  const [matches, setMatches] = useState<CommunityMatch[] | null>(null)
  const [loadingMatches, setLoadingMatches] = useState(false)

  async function handleSearch(event: FormEvent) {
    event.preventDefault()
    const name = query.trim()
    if (!name) return
    setSearching(true)
    setError(null)
    setPlayers(null)
    setSelected(null)
    setMatches(null)
    try {
      setPlayers(await searchPlayers(name))
    } catch (caught) {
      setError(message(caught))
    } finally {
      setSearching(false)
    }
  }

  async function handleSelect(player: CommunityPlayer) {
    setSelected(player)
    setMatches(null)
    setError(null)
    setLoadingMatches(true)
    try {
      setMatches(await playerMatches(player.profile_id))
    } catch (caught) {
      setError(message(caught))
    } finally {
      setLoadingMatches(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={(event) => void handleSearch(event)} className="flex gap-2">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Nombre exacto en el juego o ID de perfil"
          aria-label="Nombre del jugador"
          disabled={disabled}
        />
        <Button type="submit" disabled={disabled || searching || !query.trim()}>
          {searching ? (
            <LoaderCircle className="animate-spin" data-icon="inline-start" />
          ) : (
            <Search data-icon="inline-start" />
          )}
          Buscar
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        El nombre tiene que ser exacto, con mayúsculas y minúsculas. Los datos vienen de la API
        comunitaria del juego; solo hay replays de partidas online recientes.
      </p>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {players !== null && players.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No hay jugadores con ese nombre exacto que hayan jugado online hace poco.
        </p>
      ) : null}

      {players && players.length > 0 && !selected ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Jugador</TableHead>
              <TableHead>Plataforma</TableHead>
              <TableHead>País</TableHead>
              <TableHead className="text-right">Partidas recientes</TableHead>
              <TableHead>Última partida</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {players.map((player) => (
              <TableRow key={player.profile_id}>
                <TableCell>
                  <div className="font-medium">{player.name}</div>
                  <div className="text-xs text-muted-foreground">ID {player.profile_id}</div>
                </TableCell>
                <TableCell>{player.platform}</TableCell>
                <TableCell>{player.country ?? '—'}</TableCell>
                <TableCell className="text-right tabular-nums">{player.recent_matches}</TableCell>
                <TableCell>{formatDate(player.last_played_at)}</TableCell>
                <TableCell className="text-right">
                  <Button size="sm" variant="outline" onClick={() => void handleSelect(player)}>
                    Ver partidas
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}

      {selected ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm">
              Partidas recientes de <span className="font-medium">{selected.name}</span>
              <span className="text-muted-foreground"> · ID {selected.profile_id}</span>
            </p>
            {players && players.length > 1 ? (
              <Button size="sm" variant="ghost" onClick={() => setSelected(null)}>
                Elegir otro perfil
              </Button>
            ) : null}
          </div>

          {loadingMatches ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" /> Cargando partidas…
            </p>
          ) : null}

          {matches !== null && matches.length === 0 ? (
            <p className="text-sm text-muted-foreground">Este perfil no tiene partidas recientes.</p>
          ) : null}

          {matches && matches.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Mapa</TableHead>
                  <TableHead>Formato</TableHead>
                  <TableHead>Jugadores</TableHead>
                  <TableHead className="text-right">Duración real</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {matches.map((match) => {
                  const me = match.players.find((p) => p.profile_id === selected.profile_id)
                  return (
                    <TableRow key={match.match_id}>
                      <TableCell className="whitespace-nowrap">{formatDate(match.started_at)}</TableCell>
                      <TableCell>{match.map || '—'}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          {match.format}
                          <Badge variant="outline">{match.automatch ? 'Automatch' : 'Lobby'}</Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        <ul className="space-y-0.5 text-xs">
                          {match.players.map((p) => (
                            <li key={p.profile_id} className="flex gap-1.5">
                              <span className={p.profile_id === selected.profile_id ? 'font-medium' : undefined}>
                                {p.name}
                              </span>
                              {ratingChange(p.rating_before, p.rating_after) ? (
                                <span className="text-muted-foreground tabular-nums">
                                  {ratingChange(p.rating_before, p.rating_after)}
                                </span>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                        {me?.won === true ? <Badge variant="secondary" className="mt-1">Ganó</Badge> : null}
                        {me?.won === false ? <Badge variant="destructive" className="mt-1">Perdió</Badge> : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatClock(match.duration_s)}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          disabled={disabled || !match.replay_available || analyzingMatchId !== null}
                          onClick={() => onAnalyze(match, selected)}
                        >
                          {analyzingMatchId === match.match_id ? (
                            <LoaderCircle className="animate-spin" data-icon="inline-start" />
                          ) : null}
                          {match.replay_available ? 'Analizar' : 'Sin replay'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
