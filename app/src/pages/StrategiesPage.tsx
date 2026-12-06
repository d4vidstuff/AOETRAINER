import { ChevronDown, ExternalLink, MonitorUp } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { BuildTimeline } from '@/components/coach/BuildTimeline'
import { CivPicker } from '@/components/coach/CivPicker'
import { TAG_LABELS } from '@/coach/civFilter'
import { CivSelect } from '@/components/coach/CivSelect'
import { CivIcon, GameImage } from '@/components/coach/GameIcon'
import { civByKey, gameData, type Civ } from '@/coach/gameData'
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
import { iconForLine, strategiesFor, TIER_LABELS, TIERS, type Strategy, type Tier } from '@/coach/strategies'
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

const TIER_STYLES: Record<Tier, string> = {
  S: 'bg-crimson text-crimson-foreground',
  A: 'bg-amber-700 text-amber-50',
  B: 'bg-primary text-primary-foreground',
  C: 'bg-emerald-800 text-emerald-50',
  D: 'bg-slate-700 text-slate-100',
}

function StrategyItem({
  strategy,
  civ,
  chosen,
  open,
  onToggle,
}: {
  strategy: Strategy
  civ: Civ
  chosen: boolean
  open: boolean
  onToggle: () => void
}) {
  const steps = useMemo(() => timeline(strategy.build, civ.start_villagers), [strategy.build, civ.start_villagers])
  const feudal = steps.find((s) => s.tc === 'feudal_age')
  const castle = steps.find((s) => s.tc === 'castle_age')
  const imperial = steps.find((s) => s.tc === 'imperial_age')
  const units = strategy.build.requires
    .map((line) => iconForLine(civ, line))
    .filter((icon): icon is string => icon !== null)
  const panelId = `build-${strategy.build.id}`
  const itemRef = useRef<HTMLLIElement>(null)

  // Al desplegarla, que se vea desde el título (si estaba abajo, la build quedaba fuera de pantalla).
  useEffect(() => {
    if (open) itemRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [open])

  return (
    <li ref={itemRef} className={cn('scroll-mt-3 rounded-lg border bg-card/40 transition-colors', chosen && 'border-primary/60 bg-primary/5')}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-center gap-3 rounded-lg p-2.5 text-left outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex shrink-0 gap-1">
          {units.length > 0 ? (
            units.map((icon) => <GameImage key={icon} src={icon} label="" className="size-8" />)
          ) : strategy.build.needsUnique && civ.unique_units[0] ? (
            <GameImage src={civ.unique_units[0].icon} label="" className="size-8" />
          ) : (
            <GameImage src={gameData.units.villager.icon} label="" className="size-8" />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-semibold">{strategy.name}</span>
            {chosen ? <Badge className="font-normal">Elegida</Badge> : null}
          </div>
          <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            <span>{strategy.build.difficulty}</span>
            {feudal ? (
              <span>
                Feudal <strong className="text-foreground tabular-nums">{formatClock(feudal.idealSeconds)}</strong>
              </span>
            ) : null}
            {castle ? (
              <span>
                Castillos <strong className="text-foreground tabular-nums">{formatClock(castle.idealSeconds)}</strong>
              </span>
            ) : null}
            {imperial ? (
              <span>
                Imperial <strong className="text-foreground tabular-nums">{formatClock(imperial.idealSeconds)}</strong>
              </span>
            ) : null}
          </div>
        </div>
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <div id={panelId} className="flex flex-col gap-4 border-t px-3 pt-3 pb-4">
          <div className="flex flex-col gap-2">
            <p className="text-sm">{strategy.summary}</p>
            {strategy.reasons.length > 0 ? (
              <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
                {strategy.reasons.slice(0, 3).map((reason) => (
                  <li key={reason} className="flex gap-2">
                    <span className="mt-1 size-1.5 shrink-0 rotate-45 bg-primary/80" aria-hidden />
                    {reason}
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Tiempos ideales con producción continua de aldeanos. Referencia: {strategy.build.reference}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void openOverlay()}>
                <MonitorUp data-icon="inline-start" />
                {isDesktop ? 'Abrir overlay' : 'Vista previa'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => void openExternal(youtubeSearchUrl(strategy.build.youtube))}>
                <ExternalLink data-icon="inline-start" />
                Videos
              </Button>
            </div>
          </div>
          <BuildTimeline steps={steps} civ={civ} />
        </div>
      ) : null}
    </li>
  )
}

function TierList({
  strategies,
  civ,
  chosenId,
  openId,
  onToggle,
}: {
  strategies: Strategy[]
  civ: Civ
  chosenId: string | null
  openId: string | null
  onToggle: (id: string) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      {TIERS.map((tier) => {
        const items = strategies.filter((s) => s.tier === tier)
        if (items.length === 0) return null
        return (
          <section key={tier} className="flex gap-3" aria-label={`Tier ${tier}`}>
            <div
              className={cn(
                'flex w-12 shrink-0 flex-col items-center justify-start rounded-lg pt-2 font-heading text-2xl font-bold',
                TIER_STYLES[tier],
              )}
              title={TIER_LABELS[tier]}
            >
              {tier}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">{TIER_LABELS[tier]}</span>
              <ul className="flex flex-col gap-1.5">
                {items.map((strategy) => (
                  <StrategyItem
                    key={strategy.build.id}
                    strategy={strategy}
                    civ={civ}
                    chosen={chosenId === strategy.build.id}
                    open={openId === strategy.build.id}
                    onToggle={() => onToggle(strategy.build.id)}
                  />
                ))}
              </ul>
            </div>
          </section>
        )
      })}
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
  const [openId, setOpenId] = useState<string | null>(null)

  function chooseCiv(key: string) {
    const next = civByKey(key)
    if (!next) return
    const options = strategiesFor(next)
    const keep = options.some((s) => s.build.id === selection.build)
    setSelection({ ...selection, civ: key, build: keep ? selection.build : (options[0]?.build.id ?? null) })
    setRecents(pushRecent(recents, key))
    setOpenId(null)
  }

  function chooseBuild(id: string) {
    if (selection.build === id) return
    setSelection({ ...selection, build: id })
    setProgress({ ...DEFAULT_PROGRESS, clock: { ...DEFAULT_PROGRESS.clock, speed: settings.speed } })
  }

  // Al tocar una estrategia se elige y se despliega su build; tocarla abierta la cierra.
  function toggle(id: string) {
    if (openId === id) {
      setOpenId(null)
      return
    }
    chooseBuild(id)
    setOpenId(id)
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
                  Ordenadas por tier según el tipo de civilización, sus bonus y su árbol. Tocá una para elegirla y ver la build
                  paso a paso.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <TierList
                  strategies={strategies}
                  civ={civ}
                  chosenId={chosen?.build.id ?? null}
                  openId={openId}
                  onToggle={toggle}
                />
              </CardContent>
            </Card>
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
