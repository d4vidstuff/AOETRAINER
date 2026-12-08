import { ArrowDownWideNarrow, LoaderCircle, Swords, Trophy } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { useApp } from '@/app/appState'
import { CivIcon } from '@/components/coach/GameIcon'
import { ChipFilter, FilterSelect } from '@/components/search/Filters'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { civByKey, civs } from '@/coach/gameData'
import { DEFAULT_PROGRESS, useAccount, useProgress, useSelection } from '@/coach/store'
import { strategiesFor } from '@/coach/strategies'
import {
  civStats,
  ELO_RANGES,
  eloAround,
  FEW_GAMES,
  margin,
  META_BOARDS,
  META_DAYS,
  matchups,
  metaMaps,
  metaSummary,
  recommendCivs,
  type CivStat,
  type EloRange,
  type Matchup,
  type MetaBoard,
  type MetaSummary,
} from '@/lib/meta'
import { civRecords, recentMatches, summarize } from '@/lib/profile'
import type { SearchMatch } from '@/lib/search'
import { cn } from '@/lib/utils'

const pct = (value: number, digits = 1) => `${(value * 100).toFixed(digits).replace('.', ',')} %`

function civLabel(key: string): string {
  return civByKey(key)?.name ?? key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ')
}

function CivCell({ civKey }: { civKey: string }) {
  const civ = civByKey(civKey)
  return (
    <span className="flex min-w-0 items-center gap-2">
      {civ ? <CivIcon civ={civ} className="size-7 shrink-0" /> : <span className="size-7 shrink-0 rounded-full bg-muted" />}
      <span className="truncate font-medium">{civLabel(civKey)}</span>
    </span>
  )
}

/** Barra centrada en 50 %: a la derecha gana más de lo que pierde, a la izquierda al revés. */
function WinBar({ winRate }: { winRate: number }) {
  const offset = Math.max(-0.1, Math.min(0.1, winRate - 0.5)) / 0.1
  const width = Math.abs(offset) * 50
  return (
    <div className="relative h-1.5 w-full rounded-full bg-muted" aria-hidden>
      <span className="absolute top-[-2px] left-1/2 h-2.5 w-px bg-foreground/40" />
      <span
        className={cn('absolute top-0 h-1.5 rounded-full', offset >= 0 ? 'bg-emerald-500/80' : 'bg-[var(--crimson)]')}
        style={offset >= 0 ? { left: '50%', width: `${width}%` } : { right: '50%', width: `${width}%` }}
      />
    </div>
  )
}

type Sort = 'win' | 'pick'

function CivTable({ stats, onPick }: { stats: CivStat[]; onPick: (civ: string) => void }) {
  const [sort, setSort] = useState<Sort>('win')
  const rows = useMemo(
    () => [...stats].sort((a, b) => (sort === 'win' ? b.winRate - a.winRate : b.games - a.games)),
    [stats, sort],
  )
  return (
    <div className="flex flex-col">
      <div className="grid grid-cols-[2rem_minmax(0,1fr)_7.5rem_5rem_5rem] items-center gap-3 border-b px-2 pb-2 text-xs text-muted-foreground">
        <span>#</span>
        <span>Civilización</span>
        <button
          type="button"
          onClick={() => setSort('win')}
          className={cn('inline-flex items-center gap-1 text-left', sort === 'win' && 'text-primary')}
        >
          Win rate {sort === 'win' ? <ArrowDownWideNarrow className="size-3" /> : null}
        </button>
        <span className="text-right">Partidas</span>
        <button
          type="button"
          onClick={() => setSort('pick')}
          className={cn('inline-flex items-center justify-end gap-1', sort === 'pick' && 'text-primary')}
        >
          Elegida {sort === 'pick' ? <ArrowDownWideNarrow className="size-3" /> : null}
        </button>
      </div>
      <ul className="flex flex-col">
        {rows.map((stat, index) => {
          const few = stat.games < FEW_GAMES
          return (
            <li key={stat.civ}>
              <button
                type="button"
                onClick={() => onPick(stat.civ)}
                title={`Ver estrategias de ${civLabel(stat.civ)}`}
                className={cn(
                  'grid w-full grid-cols-[2rem_minmax(0,1fr)_7.5rem_5rem_5rem] items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/40',
                  few && 'opacity-60',
                )}
              >
                <span className="text-xs text-muted-foreground tabular-nums">{index + 1}</span>
                <CivCell civKey={stat.civ} />
                <span className="flex flex-col gap-1">
                  <span className="tabular-nums">
                    {pct(stat.winRate)}
                    <span className="ml-1 text-[11px] text-muted-foreground">± {pct(margin(stat.winRate, stat.games), 0)}</span>
                  </span>
                  <WinBar winRate={stat.winRate} />
                </span>
                <span className="text-right tabular-nums" title={few ? 'Pocas partidas: el win rate todavía se mueve mucho' : undefined}>
                  {stat.games.toLocaleString('es-AR')}
                </span>
                <span className="text-right text-muted-foreground tabular-nums">{pct(stat.pickRate)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function MetaPage() {
  const { go } = useApp()
  const [account] = useAccount()
  const [selection, setSelection] = useSelection()
  const [, setProgress] = useProgress()
  const [board, setBoard] = useState<MetaBoard>('rm_1v1')
  const [range, setRange] = useState<string>('Todos')
  const [map, setMap] = useState<string | null>(null)
  const [days, setDays] = useState<number>(28)
  const [against, setAgainst] = useState<string | null>(null)

  // Cada respuesta guarda los filtros con los que se pidió: así se sabe si está al día.
  const [result, setResult] = useState<{
    key: string
    stats: CivStat[]
    summary: MetaSummary
    maps: { map: string; games: number }[]
  } | null>(null)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)
  const [rival, setRival] = useState<{ key: string; matchups: Matchup[] } | null>(null)

  // Tus partidas: tu ELO y cómo te va con cada civ.
  const [own, setOwn] = useState<SearchMatch[] | null>(null)
  useEffect(() => {
    if (!account.profileId) return
    let cancelled = false
    recentMatches(account.profileId)
      .then((list) => !cancelled && setOwn(list))
      .catch(() => !cancelled && setOwn([]))
    return () => {
      cancelled = true
    }
  }, [account.profileId])
  const mine = useMemo(() => (account.profileId && own ? summarize(account.profileId, own) : null), [account.profileId, own])
  const myRating = mine?.ratings.find((r) => r.board === board)?.rating ?? null
  const records = useMemo(
    () => (account.profileId && own ? civRecords(account.profileId, own, board) : {}),
    [account.profileId, own, board],
  )

  const ranges: EloRange[] = useMemo(() => (myRating ? [eloAround(myRating), ...ELO_RANGES] : ELO_RANGES), [myRating])
  const elo = ranges.find((r) => r.label === range) ?? ELO_RANGES[0]

  const key = JSON.stringify([board, elo.min, elo.max, map, days])
  useEffect(() => {
    let cancelled = false
    Promise.all([
      civStats({ board, min: elo.min, max: elo.max, map, days }),
      metaSummary(board, days),
      metaMaps(board, days),
    ])
      .then(([data, info, mapList]) => {
        if (!cancelled) setResult({ key, stats: data.stats, summary: info, maps: mapList })
      })
      .catch((caught: unknown) => {
        if (!cancelled) setFailure({ key, message: caught instanceof Error ? caught.message : String(caught) })
      })
    return () => {
      cancelled = true
    }
  }, [key, board, elo.min, elo.max, map, days])
  const stats = result?.stats ?? null
  const summary = result?.summary ?? null
  const maps = result?.maps ?? []
  const error = failure?.key === key ? failure.message : null
  const loading = result?.key !== key && !error

  const rivalKey = against && board === 'rm_1v1' ? JSON.stringify([against, elo.min, elo.max, days]) : null
  useEffect(() => {
    if (!rivalKey || !against) return
    let cancelled = false
    matchups(against, { min: elo.min, max: elo.max, days })
      .then((list) => !cancelled && setRival({ key: rivalKey, matchups: list }))
      .catch(() => !cancelled && setRival({ key: rivalKey, matchups: [] }))
    return () => {
      cancelled = true
    }
  }, [rivalKey, against, elo.min, elo.max, days])
  const rivalMatchups = rivalKey && rival?.key === rivalKey ? rival.matchups : null

  const recommendations = useMemo(() => {
    if (!stats) return []
    if (against && board === 'rm_1v1') {
      if (!rivalMatchups) return []
      return recommendCivs({ meta: stats, own: records, against: { civ: against, name: civLabel(against), matchups: rivalMatchups } })
    }
    return recommendCivs({ meta: stats, own: records })
  }, [stats, records, against, board, rivalMatchups])

  function pickCiv(key: string) {
    const civ = civByKey(key)
    if (!civ) return
    const options = strategiesFor(civ)
    setSelection({ ...selection, civ: key, build: options[0]?.build.id ?? null })
    setProgress(DEFAULT_PROGRESS)
    go('strategies')
  }

  const gathering = summary !== null && summary.matches < 300

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Ranking</span>
            <Tabs value={board} onValueChange={(value) => setBoard(value as MetaBoard)}>
              <TabsList>
                {META_BOARDS.map((b) => (
                  <TabsTrigger key={b.value} value={b.value}>
                    {b.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
          <ChipFilter
            label="ELO"
            value={range === 'Todos' ? null : range}
            onChange={(value) => setRange(value ?? 'Todos')}
            options={ranges.filter((r) => r.label !== 'Todos').map((r) => ({ value: r.label, label: r.label }))}
            allLabel="Todos"
          />
          <FilterSelect
            id="meta-map"
            label="Mapa"
            value={map}
            onChange={setMap}
            options={maps.map((m) => ({ value: m.map, label: `${m.map} (${m.games})` }))}
            allLabel="Todos los mapas"
            className="flex w-56 flex-col gap-1"
          />
          <ChipFilter
            label="Período"
            value={String(days)}
            onChange={(value) => setDays(Number(value ?? 28))}
            options={META_DAYS.filter((d) => d !== 28).map((d) => ({ value: String(d), label: `${d} días` }))}
            allLabel="28 días"
          />
        </CardContent>
      </Card>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {gathering ? (
        <Alert>
          <AlertDescription>
            Todavía se están juntando partidas ({summary?.matches ?? 0} hasta ahora): los números se van a ir afinando en los
            próximos días.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card>
          <CardHeader>
            <CardTitle>Civilizaciones</CardTitle>
            <CardDescription>
              Tocá una para ver sus estrategias. En 1v1 no cuentan los espejos. Las más claras tienen menos de {FEW_GAMES}{' '}
              partidas.
            </CardDescription>
            {loading ? (
              <CardAction>
                <LoaderCircle className="size-4 animate-spin text-muted-foreground" />
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            {stats && stats.length > 0 ? (
              <CivTable stats={stats} onPick={pickCiv} />
            ) : !loading ? (
              <p className="text-sm text-muted-foreground">No hay partidas con estos filtros todavía.</p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy className="size-4 text-primary" />
              Recomendadas para vos
            </CardTitle>
            <CardDescription>
              {account.profileId
                ? 'El meta con estos filtros, corregido con cómo te fue a vos con cada civ en tus últimas partidas.'
                : 'El meta con estos filtros. Vinculá tu cuenta en Configuración para sumar tu historial.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {board === 'rm_1v1' ? (
              <FilterSelect
                id="meta-against"
                label="Contra"
                value={against}
                onChange={setAgainst}
                options={civs.map((c) => ({ value: c.key, label: c.name, icon: <CivIcon civ={c} className="size-4" /> }))}
                allLabel="Cualquier rival"
              />
            ) : null}
            {recommendations.length > 0 ? (
              <ol className="flex flex-col gap-2">
                {recommendations.map((rec, index) => (
                  <li key={rec.civ}>
                    <button
                      type="button"
                      onClick={() => pickCiv(rec.civ)}
                      className="flex w-full items-start gap-3 rounded-lg border bg-card/40 p-2.5 text-left hover:bg-accent/40"
                    >
                      <span className="font-heading text-lg leading-7 font-bold text-primary">{index + 1}</span>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <CivCell civKey={rec.civ} />
                        {rec.reasons.map((reason) => (
                          <span key={reason} className="text-xs text-muted-foreground">
                            {reason}
                          </span>
                        ))}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">
                {against ? 'Todavía no hay partidas contra esa civilización con estos filtros.' : 'Sin datos todavía.'}
              </p>
            )}
            {against ? (
              <Button variant="outline" size="sm" className="self-start" onClick={() => setAgainst(null)}>
                <Swords data-icon="inline-start" />
                Quitar rival
              </Button>
            ) : null}
            {mine && myRating ? (
              <Badge variant="outline" className="self-start font-normal">
                Tu ELO en {board === 'rm_1v1' ? '1v1' : 'equipos'}: {myRating}
              </Badge>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {summary ? (
        <p className="text-xs text-muted-foreground">
          {summary.matches.toLocaleString('es-AR')} partidas ranked de los últimos {days} días, tomadas al azar de todo el
          ranking por el servidor de AoE2 Trainer (datos de aoe2companion). Se actualiza cada 30 minutos.
        </p>
      ) : null}
    </div>
  )
}
