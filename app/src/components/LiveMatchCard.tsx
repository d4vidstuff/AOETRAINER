import { LoaderCircle, Swords, UserRound, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { useApp } from '@/app/appState'
import { CivIcon, UnitIcon } from '@/components/coach/GameIcon'
import { Flag } from '@/components/search/Flag'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { attackAdvice } from '@/coach/counters'
import { civByKey } from '@/coach/gameData'
import { unitName } from '@/coach/lines'
import type { RivalScouting, WinRecord } from '@/lib/liveMatch'
import { eloAround, matchups } from '@/lib/meta'
import { countryName, type MatchPlayer } from '@/lib/search'
import { cn } from '@/lib/utils'

function record(r: WinRecord | null): string {
  if (!r) return 'sin partidas recientes'
  return `${r.wins}-${r.games - r.wins} (${Math.round((100 * r.wins) / r.games)} %)`
}

function Form({ form }: { form: boolean[] }) {
  if (form.length === 0) return null
  return (
    <span className="inline-flex gap-0.5" aria-label={`Últimas: ${form.map((w) => (w ? 'ganó' : 'perdió')).join(', ')}`}>
      {form.map((won, i) => (
        <span key={i} className={cn('size-2 rounded-full', won ? 'bg-emerald-500' : 'bg-red-600')} />
      ))}
    </span>
  )
}

/** Win rate de tu civilización contra la del rival en tu rango de ELO (partidas del meta). */
function useMatchup(mine: string | null, theirs: string | null, rating: number | null) {
  const [result, setResult] = useState<{ key: string; games: number; wins: number } | null>(null)
  const key = `${mine}|${theirs}|${rating}`
  useEffect(() => {
    if (!mine || !theirs || rating === null) return
    const range = eloAround(rating)
    let cancelled = false
    matchups(mine, { min: range.min, max: range.max, days: 28 })
      .then((rows) => {
        const row = rows.find((r) => r.opponent === theirs)
        if (!cancelled) setResult(row ? { key, games: row.games, wins: row.wins } : { key, games: 0, wins: 0 })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [mine, theirs, rating, key])
  return result?.key === key ? result : null
}

function RivalBlock({ scouting, me, map }: { scouting: RivalScouting; me: MatchPlayer | null; map: string | null }) {
  const { openProfile } = useApp()
  const { player, summary } = scouting
  const civ = civByKey(player.civ)
  const myCiv = civByKey(me?.civ ?? null)
  const advice = myCiv ? attackAdvice(myCiv, civ, 'feudal') : null
  const matchup = useMatchup(me?.civ ?? null, player.civ, me?.rating ?? null)
  const topCivs = summary?.civs.slice(0, 3) ?? []

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-background/40 p-3">
      <div className="flex flex-wrap items-center gap-3">
        {civ ? <CivIcon civ={civ} className="size-12 ring-2 ring-[var(--crimson)]/60" /> : null}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 font-heading text-lg font-semibold">
            <Flag code={player.country} title={countryName(player.country)} />
            <span className="truncate">{player.name}</span>
          </div>
          <div className="text-sm text-muted-foreground">
            {civ?.name ?? player.civ_name ?? 'Civilización desconocida'} · ELO {player.rating ?? '—'}
            {summary ? (
              <>
                {' '}
                · {summary.wins} de {summary.games} ganadas hace poco
              </>
            ) : null}
          </div>
        </div>
        {summary ? <Form form={summary.form} /> : null}
        <Button size="sm" variant="outline" onClick={() => openProfile({ profileId: player.profile_id, name: player.name })}>
          <UserRound data-icon="inline-start" />
          Perfil
        </Button>
      </div>

      <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">Con {civ?.name ?? 'esta civilización'}</dt>
          <dd>
            {record(scouting.withCiv)}
            {scouting.civShare !== null ? (
              <span className="text-muted-foreground"> · la elige en el {Math.round(scouting.civShare * 100)} % de sus partidas</span>
            ) : null}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">En {map ?? 'este mapa'}</dt>
          <dd>{record(scouting.onMap)}</dd>
        </div>
        {topCivs.length ? (
          <div>
            <dt className="text-xs text-muted-foreground">Lo que más juega</dt>
            <dd className="flex flex-wrap gap-2">
              {topCivs.map((t) => {
                const c = civByKey(t.key)
                return (
                  <span key={t.key} className="inline-flex items-center gap-1">
                    {c ? <CivIcon civ={c} className="size-5" /> : null}
                    {c?.name ?? t.key} <span className="text-muted-foreground">{t.games}</span>
                  </span>
                )
              })}
            </dd>
          </div>
        ) : null}
        {scouting.winMinutes !== null || scouting.lossMinutes !== null ? (
          <div>
            <dt className="text-xs text-muted-foreground">Duración de sus partidas</dt>
            <dd>
              {scouting.winMinutes !== null ? `gana en ~${scouting.winMinutes} min` : ''}
              {scouting.winMinutes !== null && scouting.lossMinutes !== null ? ' · ' : ''}
              {scouting.lossMinutes !== null ? `pierde en ~${scouting.lossMinutes} min` : ''}
            </dd>
          </div>
        ) : null}
        {matchup && matchup.games >= 20 && myCiv && civ ? (
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted-foreground">En tu rango de ELO (últimas 4 semanas)</dt>
            <dd>
              {myCiv.name} contra {civ.name}: {Math.round((100 * matchup.wins) / matchup.games)} % de victorias en {matchup.games}{' '}
              partidas
            </dd>
          </div>
        ) : null}
      </dl>

      {advice && civ ? (
        <div className="flex flex-col gap-1.5 text-sm">
          <p className="text-xs text-muted-foreground">En Feudal, lo que suele hacer {civ.name} y cómo responder</p>
          <ul className="flex flex-col gap-1">
            {advice.threats.slice(0, 3).map((threat) => (
              <li key={threat.line} className="flex flex-wrap items-center gap-1.5">
                <UnitIcon unit={threat.unit} className="size-6" />
                <span>{unitName(threat.unit)}</span>
                <span className="text-muted-foreground">→</span>
                {threat.answers.slice(0, 2).map((answer) => (
                  <span key={answer.line} className="inline-flex items-center gap-1">
                    <UnitIcon unit={answer.unit} className="size-6" />
                    {unitName(answer.unit)}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

/** Tu partida en curso con lo público de tu rival. `compact` es el aviso de arriba de la app. */
export function LiveMatchCard({ compact = false }: { compact?: boolean }) {
  const { liveMatch, go } = useApp()
  const { match, me, rivals, loading } = liveMatch
  if (!match) return null
  if (compact && !liveMatch.fresh) return null
  const myCiv = civByKey(me?.civ ?? null)

  return (
    <Card className={cn('border-[var(--crimson)]/40 bg-gradient-to-br from-[var(--crimson)]/10 via-card to-card', !compact && 'md:col-span-2')}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Swords className="size-5 text-primary" />
          Estás en partida{match.map ? ` en ${match.map}` : ''}
          {loading ? <LoaderCircle className="size-4 animate-spin text-muted-foreground" /> : null}
        </CardTitle>
        <CardDescription>
          {match.leaderboard_name ?? 'Partida'}
          {myCiv ? ` · vos con ${myCiv.name}` : ''}. Datos públicos del perfil de tu rival, de sus partidas recientes.
        </CardDescription>
        <CardAction className="flex gap-1">
          {compact ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => go('home')}>
                Ver en Inicio
              </Button>
              <Button size="icon" variant="ghost" className="size-8" onClick={liveMatch.dismiss} aria-label="Cerrar el aviso">
                <X />
              </Button>
            </>
          ) : null}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {rivals.length === 0 ? <p className="text-sm text-muted-foreground">No veo a tu rival en la partida.</p> : null}
        {(compact ? rivals.slice(0, 1) : rivals).map((scouting) => (
          <RivalBlock key={scouting.player.profile_id} scouting={scouting} me={me} map={match.map} />
        ))}
        {compact && rivals.length > 1 ? (
          <Badge variant="outline" className="self-start">
            +{rivals.length - 1} rivales más en Inicio
          </Badge>
        ) : null}
      </CardContent>
    </Card>
  )
}
