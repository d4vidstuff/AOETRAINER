import { ExternalLink, MonitorUp } from 'lucide-react'
import { useMemo } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { BuildTimeline } from '@/components/coach/BuildTimeline'
import { CivPicker } from '@/components/coach/CivPicker'
import { TAG_LABELS } from '@/coach/civFilter'
import { CivSelect } from '@/components/coach/CivSelect'
import { CivIcon, GameImage } from '@/components/coach/GameIcon'
import { civByKey, type Civ } from '@/coach/gameData'
import { isDesktop, openExternal, openOverlay, youtubeSearchUrl } from '@/coach/native'
import {
  DEFAULT_PROGRESS,
  pushRecent,
  toggleFavorite,
  useFavoriteCivs,
  useOverlaySettings,
  useProgress,
  useRecentCivs,
  useSelection,
} from '@/coach/store'
import { iconForLine, strategiesFor, type Strategy } from '@/coach/strategies'
import { formatClock, timeline } from '@/coach/timing'
import { cn } from '@/lib/utils'

function CivHeader({ civ, rival, onRival }: { civ: Civ; rival: string | null; onRival: (key: string | null) => void }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <CivIcon civ={civ} className="size-16 ring-2 ring-primary/50" />
            <div className="min-w-0">
              <h2 className="font-heading text-2xl font-semibold tracking-wide">{civ.name}</h2>
              <p className="text-sm text-muted-foreground">{civ.description}</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {civ.tags.map((tag) => (
                  <Badge key={tag} variant="secondary" className="font-normal">
                    {TAG_LABELS[tag]}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
          <div className="flex w-56 flex-col gap-1">
            <span className="text-xs text-muted-foreground">Rival (opcional)</span>
            <CivSelect
              value={rival}
              onChange={onRival}
              placeholder="Sin rival elegido"
              allowNone="Sin rival elegido"
              className="w-full"
              ariaLabel="Civilización rival"
            />
            <span className="text-[11px] text-muted-foreground">Con el rival, "¿Con qué ataco?" compara los dos árboles.</span>
          </div>
        </div>
        <div className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {civ.bonuses.map((bonus) => (
            <div key={bonus} className="flex gap-2">
              <span className="mt-1.5 size-1.5 shrink-0 rotate-45 bg-primary/80" aria-hidden />
              <span>{bonus}</span>
            </div>
          ))}
        </div>
        {civ.unique_units.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-muted-foreground">Unidad única:</span>
            {civ.unique_units.map((unit) => (
              <span key={unit.id} className="inline-flex items-center gap-1.5">
                <GameImage src={unit.icon} label={unit.name} className="size-7" />
                {unit.name}
              </span>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

function StrategyRow({
  strategy,
  civ,
  rank,
  selected,
  onChoose,
}: {
  strategy: Strategy
  civ: Civ
  rank: number
  selected: boolean
  onChoose: () => void
}) {
  const steps = useMemo(() => timeline(strategy.build, civ.start_villagers), [strategy.build, civ.start_villagers])
  const feudal = steps.find((s) => s.tc === 'feudal_age')
  const castle = steps.find((s) => s.tc === 'castle_age')
  const units = strategy.build.requires
    .map((line) => iconForLine(civ, line))
    .filter((icon): icon is string => icon !== null)

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onChoose}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onChoose()
        }
      }}
      aria-pressed={selected}
      className={cn(
        'flex cursor-pointer flex-col gap-2 rounded-xl border p-3 transition-colors outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring',
        selected && 'border-primary/70 bg-primary/10 hover:bg-primary/15',
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'flex size-7 shrink-0 items-center justify-center rounded-full border font-heading text-sm font-semibold',
            selected ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground',
          )}
        >
          {rank}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{strategy.name}</span>
            <Badge variant="outline" className="font-normal">
              {strategy.build.difficulty}
            </Badge>
            {rank === 1 ? <Badge className="bg-crimson font-normal text-crimson-foreground">Recomendada</Badge> : null}
          </div>
          <p className="text-sm text-muted-foreground">{strategy.summary}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          {units.map((icon) => (
            <GameImage key={icon} src={icon} label="" className="size-9" />
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-10 text-xs text-muted-foreground">
        {feudal ? (
          <span>
            Clic a Feudal <strong className="text-foreground tabular-nums">{formatClock(feudal.idealSeconds)}</strong>
          </span>
        ) : null}
        {castle ? (
          <span>
            Clic a Castillos <strong className="text-foreground tabular-nums">{formatClock(castle.idealSeconds)}</strong>
          </span>
        ) : null}
        <span>{strategy.build.steps.length} pasos</span>
        {strategy.reasons.slice(0, 2).map((reason) => (
          <span key={reason} className="text-primary/90">
            ◆ {reason}
          </span>
        ))}
      </div>
    </div>
  )
}

export function StrategiesPage() {
  const [selection, setSelection] = useSelection()
  const [settings] = useOverlaySettings()
  const [, setProgress] = useProgress()
  const [favorites, setFavorites] = useFavoriteCivs()
  const [recents, setRecents] = useRecentCivs()
  const civ = civByKey(selection.civ)
  const strategies = useMemo(() => (civ ? strategiesFor(civ) : []), [civ])
  const chosen = strategies.find((s) => s.build.id === selection.build) ?? null
  const steps = useMemo(() => (civ && chosen ? timeline(chosen.build, civ.start_villagers) : []), [civ, chosen])

  function chooseCiv(key: string) {
    const next = civByKey(key)
    if (!next) return
    const options = strategiesFor(next)
    const keep = options.some((s) => s.build.id === selection.build)
    setSelection({ ...selection, civ: key, build: keep ? selection.build : (options[0]?.build.id ?? null) })
    setRecents(pushRecent(recents, key))
  }

  function chooseBuild(id: string) {
    if (selection.build === id) return
    setSelection({ ...selection, build: id })
    setProgress({ ...DEFAULT_PROGRESS, clock: { ...DEFAULT_PROGRESS.clock, speed: settings.speed } })
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[290px_minmax(0,1fr)]">
      <Card className="lg:sticky lg:top-0">
        <CardHeader>
          <CardTitle>Tu civilización</CardTitle>
          <CardDescription>Marcá con ★ las que más jugás.</CardDescription>
        </CardHeader>
        <CardContent>
          <CivPicker
            selected={selection.civ}
            favorites={favorites}
            recents={recents}
            onSelect={chooseCiv}
            onToggleFavorite={(key) => setFavorites(toggleFavorite(favorites, key))}
          />
        </CardContent>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        {civ ? (
          <>
            <CivHeader civ={civ} rival={selection.rival} onRival={(rival) => setSelection({ ...selection, rival })} />

            <Card>
              <CardHeader>
                <CardTitle>Estrategias para {civ.name}</CardTitle>
                <CardDescription>
                  Ordenadas según el tipo de civilización, sus bonus y su árbol. Tocá una para elegirla y ver la build.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                {strategies.map((strategy, index) => (
                  <StrategyRow
                    key={strategy.build.id}
                    strategy={strategy}
                    civ={civ}
                    rank={index + 1}
                    selected={chosen?.build.id === strategy.build.id}
                    onChoose={() => chooseBuild(strategy.build.id)}
                  />
                ))}
              </CardContent>
            </Card>

            {chosen ? (
              <Card>
                <CardHeader>
                  <CardTitle>Build: {chosen.name}</CardTitle>
                  <CardDescription>
                    Tiempos ideales con producción continua de aldeanos. Referencia: {chosen.build.reference}
                  </CardDescription>
                  <CardAction className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => void openExternal(youtubeSearchUrl(chosen.build.youtube))}>
                      <ExternalLink data-icon="inline-start" />
                      Videos
                    </Button>
                    <Button size="sm" onClick={() => void openOverlay()}>
                      <MonitorUp data-icon="inline-start" />
                      {isDesktop ? 'Abrir overlay' : 'Vista previa'}
                    </Button>
                  </CardAction>
                </CardHeader>
                <CardContent>
                  <BuildTimeline steps={steps} civ={civ} />
                </CardContent>
              </Card>
            ) : null}
          </>
        ) : (
          <Card>
            <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
              <span className="font-heading text-lg">Elegí tu civilización</span>
              <span className="text-sm text-muted-foreground">
                Buscala a la izquierda. Te mostramos sus bonus, las estrategias que mejor le quedan y cada build paso a paso.
              </span>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
