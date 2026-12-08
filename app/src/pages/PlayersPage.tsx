import { LoaderCircle, RotateCcw, UserRound } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useApp } from '@/app/appState'
import { ReportArea } from '@/components/ReportArea'
import { CivGridPicker } from '@/components/search/CivGridPicker'
import { ChipFilter, EloInput, FilterSelect } from '@/components/search/Filters'
import { Flag } from '@/components/search/Flag'
import { MatchCard } from '@/components/search/MatchCard'
import { ProfileSearch } from '@/components/search/ProfileSearch'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { civByKey } from '@/coach/gameData'
import { useAccount, useSelection } from '@/coach/store'
import {
  COUNTRIES,
  countryName,
  filterMatches,
  guessCountry,
  LEADERBOARDS,
  matchesOf,
  mergeMatches,
  NO_FILTERS,
  recommendedPros,
  REGION_FLAGS,
  REGION_LABELS,
  searchRanked,
  toCommunity,
  type Leaderboard,
  type MatchFilters,
  type MatchPlayer,
  type Profile,
  type RankedPlayer,
  type Region,
  type SearchMatch,
} from '@/lib/search'
import { cn } from '@/lib/utils'

type View = 'pros' | 'country' | 'civ' | 'player'

interface Source {
  players: RankedPlayer[]
  matches: SearchMatch[]
  page: number
  loading: boolean
  error: string | null
}

const EMPTY: Source = { players: [], matches: [], page: 0, loading: false, error: null }

function errorText(caught: unknown): string {
  return caught instanceof Error ? caught.message : String(caught)
}

function useDebounced<T>(value: T, delay = 600): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

/** Carga jugadores y sus partidas; `more()` trae la página siguiente de partidas. */
function useSource(enabled: boolean, loadPlayers: (() => Promise<RankedPlayer[]>) | null, leaderboard: Leaderboard) {
  const [source, setSource] = useState<Source>(EMPTY)
  const token = useRef(0)

  useEffect(() => {
    if (!enabled || !loadPlayers) return
    const current = ++token.current
    setSource({ ...EMPTY, loading: true })
    ;(async () => {
      try {
        const players = await loadPlayers()
        const matches = await matchesOf(
          players.map((p) => p.profile_id),
          leaderboard,
          1,
        )
        if (token.current === current) setSource({ players, matches, page: 1, loading: false, error: null })
      } catch (caught) {
        if (token.current === current) setSource({ ...EMPTY, error: errorText(caught) })
      }
    })()
  }, [enabled, loadPlayers, leaderboard])

  const latest = useRef(source)
  useEffect(() => {
    latest.current = source
  }, [source])

  const more = useCallback(async () => {
    const current = token.current
    const prev = latest.current
    if (prev.loading || prev.players.length === 0) return
    setSource((s) => ({ ...s, loading: true }))
    try {
      const next = await matchesOf(
        prev.players.map((p) => p.profile_id),
        leaderboard,
        prev.page + 1,
      )
      if (token.current === current)
        setSource((s) => ({ ...s, matches: mergeMatches(s.matches, next), page: s.page + 1, loading: false }))
    } catch (caught) {
      if (token.current === current) setSource((s) => ({ ...s, loading: false, error: errorText(caught) }))
    }
  }, [leaderboard])

  return { source, more }
}

function PlayerList({
  title,
  players,
  loading,
  selected,
  onPick,
}: {
  title: string
  players: RankedPlayer[]
  loading: boolean
  selected: number | null
  onPick: (player: RankedPlayer) => void
}) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="px-1 font-heading text-xs font-semibold tracking-wide text-primary">{title}</h3>
      {loading && players.length === 0 ? <p className="px-1 text-xs text-muted-foreground">Cargando…</p> : null}
      {!loading && players.length === 0 ? <p className="px-1 text-xs text-muted-foreground">Sin jugadores.</p> : null}
      <ul className="flex flex-col">
        {players.map((player) => (
          <li key={player.profile_id}>
            <button
              type="button"
              onClick={() => onPick(player)}
              title={`Ver las partidas de ${player.name}`}
              className={cn(
                'flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-sm transition-colors hover:bg-primary/10',
                selected === player.profile_id && 'bg-primary/15',
              )}
            >
              <span className="w-7 shrink-0 text-right text-[11px] text-muted-foreground tabular-nums">
                {player.rank ? `#${player.rank}` : ''}
              </span>
              <Flag code={player.country} title={countryName(player.country)} />
              <span className="min-w-0 flex-1 truncate">{player.name}</span>
              <span className="font-medium text-primary tabular-nums">{player.rating ?? '—'}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function PlayersPage() {
  const { core, analysis, openProfile } = useApp()
  const [account, setAccount] = useAccount()
  const [selection] = useSelection()
  const ready = core === 'ready'

  const [view, setView] = useState<View>('pros')
  const [leaderboard, setLeaderboard] = useState<Leaderboard>('rm_1v1')
  const [country, setCountry] = useState<string>(account.country ?? guessCountry() ?? 'ar')
  const [filters, setFilters] = useState<MatchFilters>(NO_FILTERS)
  const [civ, setCiv] = useState<string | null>(selection.civ)
  const minElo = useDebounced(filters.minElo)
  const maxElo = useDebounced(filters.maxElo)
  const [player, setPlayer] = useState<{ profile: Pick<Profile, 'profile_id' | 'name' | 'country'>; source: Source } | null>(null)
  const [now] = useState(() => Date.now())
  const top = useRef<HTMLDivElement>(null)

  const loadPros = useCallback(() => recommendedPros(leaderboard, 8), [leaderboard])
  const loadCountry = useCallback(
    () => searchRanked({ leaderboard, country, minElo, maxElo, limit: 10 }),
    [leaderboard, country, minElo, maxElo],
  )
  const pros = useSource(ready, loadPros, leaderboard)
  const local = useSource(ready, loadCountry, leaderboard)
  // Con tu civ: la API no filtra por civilización, así que se miran las partidas de los 40 mejores
  // (en el rango de ELO elegido) y se cargan páginas hasta juntar varias.
  const loadCivPool = useCallback(
    () => searchRanked({ leaderboard, minElo, maxElo, limit: 40 }),
    [leaderboard, minElo, maxElo],
  )
  const civPool = useSource(ready && view === 'civ', loadCivPool, leaderboard)

  const openPlayer = useCallback(
    async (profile: Pick<Profile, 'profile_id' | 'name' | 'country'>) => {
      setView('player')
      setPlayer({ profile, source: { ...EMPTY, loading: true } })
      try {
        const matches = await matchesOf([profile.profile_id], null, 1)
        setPlayer((prev) =>
          prev?.profile.profile_id === profile.profile_id
            ? { profile, source: { players: [], matches, page: 1, loading: false, error: null } }
            : prev,
        )
      } catch (caught) {
        setPlayer((prev) =>
          prev?.profile.profile_id === profile.profile_id ? { profile, source: { ...EMPTY, error: errorText(caught) } } : prev,
        )
      }
    },
    [],
  )

  const playerMore = useCallback(async () => {
    if (!player) return
    const { profile, source } = player
    setPlayer({ profile, source: { ...source, loading: true } })
    try {
      const next = await matchesOf([profile.profile_id], null, source.page + 1)
      setPlayer((prev) =>
        prev?.profile.profile_id === profile.profile_id
          ? { profile, source: { ...prev.source, matches: mergeMatches(prev.source.matches, next), page: prev.source.page + 1, loading: false } }
          : prev,
      )
    } catch (caught) {
      setPlayer((prev) => (prev ? { profile, source: { ...prev.source, loading: false, error: errorText(caught) } } : prev))
    }
  }, [player])

  const active: Source =
    view === 'pros'
      ? pros.source
      : view === 'country'
        ? local.source
        : view === 'player'
          ? (player?.source ?? EMPTY)
          : civPool.source

  const effectiveFilters: MatchFilters = { ...filters, civ: view === 'civ' ? civ : filters.civ }
  const shown = filterMatches(active.matches, effectiveFilters)
  const maps = useMemo(() => {
    const all = new Set<string>()
    for (const m of [...pros.source.matches, ...local.source.matches, ...civPool.source.matches, ...(player?.source.matches ?? [])])
      if (m.map) all.add(m.map)
    return [...all].sort((a, b) => a.localeCompare(b))
  }, [pros.source.matches, local.source.matches, civPool.source.matches, player?.source.matches])

  // En "Con tu civ" se siguen cargando páginas hasta tener al menos 10 partidas con esa civ.
  const civMore = civPool.more
  const civSource = civPool.source
  const civShown = view === 'civ' ? shown.length : 0
  useEffect(() => {
    if (view !== 'civ' || !civ || civSource.loading || civSource.error || civSource.players.length === 0) return
    if (civShown < 10 && civSource.page > 0 && civSource.page < 5) void civMore()
  }, [view, civ, civShown, civSource.loading, civSource.error, civSource.players.length, civSource.page, civMore])

  const highlightIds = new Set<number>(
    view === 'pros'
      ? pros.source.players.map((p) => p.profile_id)
      : view === 'country'
        ? local.source.players.map((p) => p.profile_id)
        : view === 'player' && player
          ? [player.profile.profile_id]
          : [],
  )
  if (account.profileId) highlightIds.add(account.profileId)
  const highlight = (p: MatchPlayer) => highlightIds.has(p.profile_id) || (view === 'civ' && civ !== null && p.civ === civ)

  const selectedCiv = civByKey(civ)

  function analyze(match: SearchMatch, matchPlayer: MatchPlayer) {
    const adapted = toCommunity(match, matchPlayer)
    top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    void analysis.analyzeMatch(adapted.match, adapted.player)
  }

  function loadMore() {
    if (view === 'pros') void pros.more()
    else if (view === 'country') void local.more()
    else if (view === 'player') void playerMore()
    else void civPool.more()
  }

  const description: Record<View, string> = {
    pros: 'Partidas recientes de los mejores del ranking. Tocá un nombre en la lista de la derecha para ver solo las suyas.',
    country: `Los mejores de ${countryName(country)} en el rango de ELO elegido.`,
    civ: selectedCiv
      ? `Partidas recientes de los 40 mejores del ranking (en el ELO elegido) donde alguien jugó con ${selectedCiv.name}.`
      : 'Elegí una civilización para ver partidas con ella.',
    player: player
      ? `Partidas online recientes de ${player.profile.name}. Las partidas contra la IA no están acá: abrilas en Analizar replay.`
      : 'Buscá a cualquier jugador por su nombre.',
  }

  return (
    <div className="flex flex-col gap-4" ref={top}>
      <ReportArea />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_290px]">
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Partidas online</CardTitle>
          <CardDescription>
            Partidas online recientes (datos de aoe2companion). La replay se baja de los servidores del juego y se analiza acá.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ProfileSearch
            disabled={!ready}
            actionLabel="Ver partidas"
            placeholder="Buscar jugador por nombre (por ejemplo, Hera o TheViper)"
            onPick={(profile) => void openPlayer(profile)}
          />
          <Tabs value={view} onValueChange={(next) => setView(next as View)}>
            <TabsList className="flex-wrap">
              <TabsTrigger value="pros">Pros recomendados</TabsTrigger>
              <TabsTrigger value="country">Top de {countryName(country)}</TabsTrigger>
              <TabsTrigger value="civ">Con {selectedCiv ? selectedCiv.name : 'tu civ'}</TabsTrigger>
              <TabsTrigger value="player">{player ? player.profile.name : 'Buscar jugador'}</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex flex-wrap items-end gap-2">
            <FilterSelect
              id="search-leaderboard"
              label="Clasificación"
              value={leaderboard}
              onChange={(value) => setLeaderboard((value as Leaderboard | null) ?? 'rm_1v1')}
              options={LEADERBOARDS}
            />
            <FilterSelect
              id="search-country"
              label="País (top)"
              value={country}
              onChange={(value) => setCountry(value ?? 'ar')}
              options={COUNTRIES.map((code) => ({ value: code, label: countryName(code), icon: <Flag code={code} /> })).sort((a, b) =>
                a.label.localeCompare(b.label, 'es'),
              )}
            />
            <CivGridPicker
              id="search-civ"
              label="Civilización"
              value={view === 'civ' ? civ : filters.civ}
              onChange={(value) => (view === 'civ' ? setCiv(value) : setFilters({ ...filters, civ: value }))}
            />
            <FilterSelect
              id="search-map"
              label="Mapa"
              value={filters.map}
              onChange={(value) => setFilters({ ...filters, map: value })}
              options={maps.map((m) => ({ value: m, label: m }))}
              allLabel="Todos"
            />
            <EloInput id="search-min-elo" label="ELO mínimo" value={filters.minElo} onChange={(minElo) => setFilters({ ...filters, minElo })} />
            <EloInput id="search-max-elo" label="ELO máximo" value={filters.maxElo} onChange={(maxElo) => setFilters({ ...filters, maxElo })} />
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setFilters(NO_FILTERS)
                setCiv(selection.civ)
              }}
            >
              <RotateCcw data-icon="inline-start" />
              Limpiar
            </Button>
          </div>

          <ChipFilter
            label="Servidor"
            value={filters.region}
            onChange={(region) => setFilters({ ...filters, region })}
            allLabel="Todos"
            options={(Object.keys(REGION_LABELS) as Region[]).map((r) => ({
              value: r,
              label: REGION_LABELS[r],
              icon: <Flag code={REGION_FLAGS[r]} />,
            }))}
          />

          <p className="text-sm text-muted-foreground">{description[view]}</p>

          {view === 'player' ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-2">
                {account.profileId && account.name && player?.profile.profile_id !== account.profileId ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void openPlayer({ profile_id: account.profileId!, name: account.name!, country: account.country })}
                  >
                    <UserRound data-icon="inline-start" />
                    Mis partidas ({account.name})
                  </Button>
                ) : null}
                {player && player.profile.profile_id !== account.profileId ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setAccount({
                        profileId: player.profile.profile_id,
                        name: player.profile.name,
                        country: player.profile.country ?? account.country,
                      })
                    }
                  >
                    Este soy yo
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {active.error ? <p className="text-sm text-destructive">{active.error}</p> : null}

          {!ready ? <p className="text-sm text-muted-foreground">Esperando al núcleo de análisis…</p> : null}

          <div className="grid gap-3 2xl:grid-cols-2">
            {shown.map((match) => (
              <MatchCard
                key={match.match_id}
                match={match}
                highlight={highlight}
                analyzingMatchId={analysis.analyzingMatchId}
                disabled={!ready || analysis.busy}
                onAnalyze={analyze}
                onOpenProfile={(player) => openProfile({ profileId: player.profile_id, name: player.name })}
                now={now}
              />
            ))}
          </div>

          {active.loading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" /> Cargando partidas…
            </p>
          ) : null}

          {!active.loading && active.matches.length > 0 && shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Ninguna de las {active.matches.length} partidas cargadas pasa los filtros. Probá con “Cargar más”.
            </p>
          ) : null}
          {!active.loading && ready && active.matches.length === 0 && !active.error && (view !== 'player' || player) ? (
            <p className="text-sm text-muted-foreground">No hay partidas recientes para mostrar.</p>
          ) : null}

          {active.matches.length > 0 ? (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={active.loading} onClick={loadMore}>
                Cargar más
              </Button>
              <Badge variant="outline" className="font-normal text-muted-foreground">
                {shown.length} de {active.matches.length} partidas
              </Badge>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <aside className="flex flex-col gap-3 rounded-xl border bg-card/60 p-3 lg:sticky lg:top-0">
        <div className="px-1">
          <h2 className="font-heading text-sm font-semibold tracking-wide">Jugadores recomendados</h2>
          <p className="text-xs text-muted-foreground">Tocá uno para ver sus partidas.</p>
        </div>
        <PlayerList
          title={`Pros · ${LEADERBOARDS.find((l) => l.value === leaderboard)?.label ?? ''}`}
          players={pros.source.players}
          loading={pros.source.loading}
          selected={view === 'player' ? (player?.profile.profile_id ?? null) : null}
          onPick={(p) => void openPlayer(p)}
        />
        <PlayerList
          title={`Top de ${countryName(country)}`}
          players={local.source.players}
          loading={local.source.loading}
          selected={view === 'player' ? (player?.profile.profile_id ?? null) : null}
          onPick={(p) => void openPlayer(p)}
        />
      </aside>
      </div>
    </div>
  )
}
