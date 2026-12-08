import { BadgeCheck, LoaderCircle } from 'lucide-react'

import { CivIcon } from '@/components/coach/GameIcon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { civByKey } from '@/coach/gameData'
import { formatClock } from '@/lib/format'
import { countryName, durationSeconds, serverInfo, teamsOf, timeAgo, type MatchPlayer, type SearchMatch } from '@/lib/search'
import { cn } from '@/lib/utils'

import { Flag } from './Flag'

function PlayerRow({
  player,
  highlight,
  busy,
  disabled,
  onAnalyze,
  onOpenProfile,
}: {
  player: MatchPlayer
  highlight: boolean
  busy: boolean
  disabled: boolean
  onAnalyze: () => void
  onOpenProfile?: () => void
}) {
  const civ = civByKey(player.civ)
  return (
    <li className={cn('flex items-center gap-2 rounded-md px-1.5 py-1', highlight && 'bg-primary/10')}>
      {civ ? <CivIcon civ={civ} className="size-6 shrink-0" /> : <span className="size-6 shrink-0 rounded bg-muted" />}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1 truncate text-sm">
          <Flag code={player.country} title={countryName(player.country)} />
          {onOpenProfile ? (
            <button
              type="button"
              onClick={onOpenProfile}
              title={`Ver el perfil de ${player.name}`}
              className={cn('truncate hover:text-primary hover:underline', highlight && 'font-medium')}
            >
              {player.name}
            </button>
          ) : (
            <span className={cn('truncate', highlight && 'font-medium')}>{player.name}</span>
          )}
          {player.verified ? <BadgeCheck className="size-3.5 shrink-0 text-primary" aria-label="Verificado" /> : null}
        </div>
        <div className="truncate text-[11px] text-muted-foreground">
          {civ?.name ?? player.civ_name ?? 'Civilización desconocida'}
        </div>
      </div>
      <div className="text-right text-xs tabular-nums">
        {player.rating ?? '—'}
        {player.rating_diff !== null ? (
          <div className={player.rating_diff >= 0 ? 'text-emerald-400' : 'text-[var(--crimson)]'}>
            {player.rating_diff >= 0 ? '+' : ''}
            {player.rating_diff}
          </div>
        ) : null}
      </div>
      <Button
        size="sm"
        variant="ghost"
        className="h-7 px-2 text-xs"
        disabled={disabled}
        onClick={onAnalyze}
        aria-label={`Analizar la partida desde ${player.name}`}
      >
        {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
        Analizar
      </Button>
    </li>
  )
}

export function MatchCard({
  match,
  highlight,
  analyzingMatchId,
  disabled,
  onAnalyze,
  onOpenProfile,
  now,
}: {
  match: SearchMatch
  highlight: (player: MatchPlayer) => boolean
  analyzingMatchId: number | null
  disabled: boolean
  onAnalyze: (match: SearchMatch, player: MatchPlayer) => void
  onOpenProfile?: (player: MatchPlayer) => void
  now: number
}) {
  const server = serverInfo(match.server)
  const duration = durationSeconds(match)
  const teams = teamsOf(match)
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card/60 p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{match.map ?? 'Mapa desconocido'}</span>
        {match.avg_rating ? <Badge variant="outline">≈ {match.avg_rating} ELO</Badge> : null}
        {server ? (
          <span className="inline-flex items-center gap-1" title={`Servidor: ${match.server}`}>
            <Flag code={server.country} />
            {server.label}
          </span>
        ) : null}
        {duration ? <span>· {formatClock(duration)} reales</span> : null}
        <span className="ml-auto">{timeAgo(match.started_at, now)}</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {teams.map((team, index) => {
          const won = team.some((p) => p.won === true)
          return (
            <div key={index} className={cn('rounded-lg border p-1', won ? 'border-emerald-500/40' : 'border-border/60')}>
              <div className="px-1.5 pb-0.5 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                {won ? 'Ganó' : team.some((p) => p.won === false) ? 'Perdió' : `Equipo ${index + 1}`}
              </div>
              <ul className="flex flex-col">
                {team.map((player) => (
                  <PlayerRow
                    key={player.profile_id}
                    player={player}
                    highlight={highlight(player)}
                    busy={analyzingMatchId === match.match_id}
                    disabled={disabled || analyzingMatchId !== null}
                    onAnalyze={() => onAnalyze(match, player)}
                    onOpenProfile={onOpenProfile ? () => onOpenProfile(player) : undefined}
                  />
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    </div>
  )
}
