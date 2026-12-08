import { LoaderCircle, RefreshCw, UserRound } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useApp } from '@/app/appState'
import { CivIcon } from '@/components/coach/GameIcon'
import { ReportArea } from '@/components/ReportArea'
import { Flag } from '@/components/search/Flag'
import { MatchCard } from '@/components/search/MatchCard'
import { ProfileSearch } from '@/components/search/ProfileSearch'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { civByKey } from '@/coach/gameData'
import { useAccount } from '@/coach/store'
import { BOARD_LABELS, recentMatches, summarize, type PlayerSummary, type Tally } from '@/lib/profile'
import { countryName, timeAgo, toCommunity, type MatchPlayer, type SearchMatch } from '@/lib/search'
import { cn } from '@/lib/utils'

const pct = (wins: number, games: number) => (games ? `${Math.round((wins / games) * 100)} %` : '—')

/** ELO de las últimas partidas, como una línea simple. */
function EloLine({ points }: { points: { at: string; rating: number }[] }) {
  const ratings = points.map((p) => p.rating)
  const min = Math.min(...ratings)
  const max = Math.max(...ratings)
  const span = Math.max(20, max - min)
  const width = 320
  const height = 80
  const path = points
    .map((p, i) => {
      const x = (i / Math.max(1, points.length - 1)) * width
      const y = height - ((p.rating - min) / span) * (height - 8) - 4
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  return (
    <div className="flex flex-col gap-1">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-20 w-full" preserveAspectRatio="none" role="img" aria-label="ELO en las últimas partidas">
        <path d={path} fill="none" stroke="var(--primary)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
        <span>mín. {min}</span>
        <span>máx. {max}</span>
      </div>
    </div>
  )
}

function TallyList({ items, civ }: { items: Tally[]; civ?: boolean }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {items.slice(0, 8).map((item) => {
        const civData = civ ? civByKey(item.key) : null
        return (
          <li key={item.key} className="flex items-center gap-2 text-sm">
            {civData ? <CivIcon civ={civData} className="size-6 shrink-0" /> : null}
            <span className="min-w-0 flex-1 truncate">{civData?.name ?? item.key}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {item.wins}-{item.games - item.wins}
            </span>
            <span
              className={cn(
                'w-11 text-right text-xs tabular-nums',
                item.wins / item.games >= 0.5 ? 'text-emerald-400' : 'text-[var(--crimson)]',
              )}
            >
              {pct(item.wins, item.games)}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function Summary({ summary }: { summary: PlayerSummary }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-3">
      <Card>
        <CardHeader>
          <CardTitle>ELO</CardTitle>
          <CardDescription>Después de su última partida en cada ranking.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {summary.ratings.length > 0 ? (
            summary.ratings.map((r) => (
              <div key={r.board} className="flex items-baseline justify-between gap-2">
                <span className="text-sm text-muted-foreground">{BOARD_LABELS[r.board] ?? r.board}</span>
                <span className="font-heading text-xl font-semibold text-primary tabular-nums">{r.rating}</span>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">Sin partidas ranked recientes.</p>
          )}
          {summary.series ? <EloLine points={summary.series.points} /> : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Civilizaciones</CardTitle>
          <CardDescription>Ganadas-perdidas en sus últimas {summary.games} partidas.</CardDescription>
        </CardHeader>
        <CardContent>
          <TallyList items={summary.civs} civ />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Mapas</CardTitle>
          <CardDescription>Los que más jugó.</CardDescription>
        </CardHeader>
        <CardContent>
          <TallyList items={summary.maps} />
        </CardContent>
      </Card>
    </div>
  )
}

export function ProfilePage() {
  const { core, analysis, profile, openProfile } = useApp()
  const [account] = useAccount()
  const viewed = profile ?? (account.profileId ? { profileId: account.profileId, name: account.name } : null)
  const own = viewed !== null && viewed.profileId === account.profileId
  const ready = core === 'ready'

  const profileId = viewed?.profileId ?? null
  const [loaded, setLoaded] = useState<{ profileId: number; matches: SearchMatch[]; at: number } | null>(null)
  const [failure, setFailure] = useState<{ profileId: number; message: string } | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const fetchFor = useCallback(async (id: number) => {
    try {
      setLoaded({ profileId: id, matches: await recentMatches(id), at: Date.now() })
      setFailure(null)
    } catch (caught) {
      setFailure({ profileId: id, message: caught instanceof Error ? caught.message : String(caught) })
    }
  }, [])

  useEffect(() => {
    if (!profileId || !ready) return
    let cancelled = false
    recentMatches(profileId)
      .then((list) => !cancelled && setLoaded({ profileId, matches: list, at: Date.now() }))
      .catch((caught: unknown) => {
        if (!cancelled) setFailure({ profileId, message: caught instanceof Error ? caught.message : String(caught) })
      })
    return () => {
      cancelled = true
    }
  }, [profileId, ready])

  async function refresh() {
    if (!profileId) return
    setRefreshing(true)
    await fetchFor(profileId)
    setRefreshing(false)
  }

  const matches = loaded && loaded.profileId === profileId ? loaded.matches : null
  const error = failure && failure.profileId === profileId ? failure.message : null
  const loading = refreshing || (profileId !== null && ready && matches === null && error === null)
  const now = loaded?.at ?? 0

  const summary = useMemo(() => (profileId && matches ? summarize(profileId, matches) : null), [profileId, matches])

  const top = useRef<HTMLDivElement>(null)
  function analyze(match: SearchMatch, player: MatchPlayer) {
    const adapted = toCommunity(match, player)
    top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    void analysis.analyzeMatch(adapted.match, adapted.player)
  }

  const name = summary?.name ?? viewed?.name ?? (profileId ? `Perfil ${profileId}` : null)
  const country = summary?.country ?? (own ? account.country : null)

  return (
    <div ref={top} className="flex scroll-mt-4 flex-col gap-4">
      <ReportArea />
      <Card>
        <CardHeader>
          <CardTitle>Buscar un jugador</CardTitle>
          <CardDescription>Por su nombre en el juego. También podés tocar el nombre de cualquiera en Buscar partidas.</CardDescription>
          {profile && account.profileId ? (
            <CardAction>
              <Button variant="outline" size="sm" onClick={() => openProfile(null)}>
                <UserRound data-icon="inline-start" />
                Mi perfil
              </Button>
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          <ProfileSearch
            disabled={!ready}
            actionLabel="Ver perfil"
            onPick={(picked) => openProfile({ profileId: picked.profile_id, name: picked.name })}
          />
        </CardContent>
      </Card>

      {!viewed ? (
        <Alert>
          <AlertDescription>
            Vinculá tu cuenta del juego en Configuración → Tu cuenta para ver tu perfil acá, o buscá a cualquier jugador.
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Flag code={country} title={countryName(country)} className="h-5 w-7" />
            <h2 className="font-heading text-2xl font-semibold text-primary">{name}</h2>
            {own ? <Badge>Tu perfil</Badge> : null}
            {summary ? (
              <span className="text-sm text-muted-foreground">
                {summary.wins} ganadas de {summary.games} ({pct(summary.wins, summary.games)})
                {summary.lastPlayed ? ` · jugó ${timeAgo(summary.lastPlayed, now)}` : ''}
              </span>
            ) : null}
            {summary ? (
              <span className="flex gap-1" aria-label="Últimos resultados">
                {summary.form.map((won, index) => (
                  <span
                    key={index}
                    title={won ? 'Ganó' : 'Perdió'}
                    className={cn(
                      'inline-flex size-5 items-center justify-center rounded text-[10px] font-bold',
                      won ? 'bg-emerald-600/80 text-white' : 'bg-[var(--crimson)] text-white',
                    )}
                  >
                    {won ? 'G' : 'P'}
                  </span>
                ))}
              </span>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              disabled={!ready || loading || !profileId}
              onClick={() => void refresh()}
            >
              {loading ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <RefreshCw data-icon="inline-start" />}
              Actualizar
            </Button>
          </div>

          {!ready ? (
            <Alert>
              <AlertDescription>Esperando al núcleo de la app para traer las partidas…</AlertDescription>
            </Alert>
          ) : null}
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          {matches !== null && !summary && !loading ? (
            <Alert>
              <AlertDescription>No encontré partidas recientes de este jugador.</AlertDescription>
            </Alert>
          ) : null}

          {summary ? <Summary summary={summary} /> : null}

          {matches && matches.length > 0 ? (
            <section className="flex flex-col gap-3">
              <h3 className="font-heading text-lg font-semibold">Últimas partidas</h3>
              <div className="grid gap-3 2xl:grid-cols-2">
                {matches.map((match) => (
                  <MatchCard
                    key={match.match_id}
                    match={match}
                    highlight={(p) => p.profile_id === profileId}
                    analyzingMatchId={analysis.analyzingMatchId}
                    disabled={!ready || analysis.busy}
                    onAnalyze={analyze}
                    onOpenProfile={(p) => openProfile({ profileId: p.profile_id, name: p.name })}
                    now={now}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  )
}
