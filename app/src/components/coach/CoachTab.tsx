import { ChevronDown, ChevronUp, ExternalLink, MonitorUp, Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { civByKey, civs, gameData, type Civ } from '@/coach/gameData'
import { HOTKEYS, isDesktop, openExternal, openOverlay, youtubeSearchUrl } from '@/coach/native'
import { useOverlaySettings, useProgress, useSelection, DEFAULT_PROGRESS } from '@/coach/store'
import { strategiesFor, type Strategy } from '@/coach/strategies'
import { formatClock, timeline } from '@/coach/timing'
import { cn } from '@/lib/utils'

import { BuildStepsList } from './BuildParts'
import { CivSelect } from './CivSelect'
import { CivIcon, GameImage } from './GameIcon'
import { HudTeach } from './HudTeach'
import { OverlaySettingsForm } from './OverlaySettingsForm'

function CivPicker({ selected, onSelect }: { selected: string | null; onSelect: (key: string) => void }) {
  const [query, setQuery] = useState('')
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return civs
    return civs.filter((civ) => civ.name.toLowerCase().includes(q) || civ.name_en.toLowerCase().includes(q))
  }, [query])

  return (
    <Card>
      <CardHeader>
        <CardTitle>1. Tu civilización</CardTitle>
        <CardDescription>Elegila antes de la partida; también podés cambiarla desde el overlay.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar civilización"
            aria-label="Buscar civilización"
            className="pl-8"
          />
        </div>
        <div className="grid max-h-[420px] grid-cols-2 gap-1.5 overflow-y-auto pr-1">
          {filtered.map((civ) => (
            <button
              key={civ.key}
              type="button"
              onClick={() => onSelect(civ.key)}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted',
                selected === civ.key && 'border-primary bg-primary/10',
              )}
            >
              <CivIcon civ={civ} className="size-7" />
              <span className="min-w-0 leading-tight">{civ.name}</span>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

function CivSummary({ civ }: { civ: Civ }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <CivIcon civ={civ} className="size-12" />
        <div>
          <div className="text-lg font-semibold">{civ.name}</div>
          <div className="text-sm text-muted-foreground">{civ.description}</div>
        </div>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {civ.bonuses.map((bonus) => (
          <li key={bonus}>{bonus}</li>
        ))}
      </ul>
      {civ.unique_units.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Unidad única:</span>
          {civ.unique_units.map((unit) => (
            <span key={unit.id} className="inline-flex items-center gap-1.5">
              <GameImage src={unit.icon} label={unit.name} className="size-6" />
              {unit.name}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function StrategyCard({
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
  const [open, setOpen] = useState(false)
  const steps = useMemo(() => timeline(strategy.build, civ.start_villagers), [strategy.build, civ.start_villagers])
  const feudal = steps.find((s) => s.tc === 'feudal_age')

  return (
    <div className={cn('rounded-xl border p-4', selected && 'border-primary bg-primary/5')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">
              {rank}. {strategy.name}
            </span>
            <Badge variant="outline">{strategy.build.difficulty}</Badge>
            {selected ? <Badge>Elegida</Badge> : null}
          </div>
          <p className="text-sm text-muted-foreground">{strategy.summary}</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant={selected ? 'secondary' : 'default'} onClick={onChoose}>
            {selected ? 'Elegida' : 'Elegir'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void openExternal(youtubeSearchUrl(strategy.build.youtube))}
            title="Buscar videos de esta build en YouTube"
          >
            <ExternalLink data-icon="inline-start" />
            YouTube
          </Button>
        </div>
      </div>

      {strategy.reasons.length > 0 ? (
        <ul className="mt-3 list-disc space-y-0.5 pl-5 text-sm">
          {strategy.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : null}

      <p className="mt-3 text-xs text-muted-foreground">
        {feudal ? `Clic a Feudal ideal: ${formatClock(feudal.idealSeconds)}. ` : ''}
        Referencia: {strategy.build.reference}
      </p>

      <Button size="sm" variant="ghost" className="mt-2 -ml-2" onClick={() => setOpen((v) => !v)}>
        {open ? <ChevronUp data-icon="inline-start" /> : <ChevronDown data-icon="inline-start" />}
        {open ? 'Ocultar pasos' : `Ver los ${strategy.build.steps.length} pasos`}
      </Button>
      {open ? (
        <div className="mt-2">
          <BuildStepsList steps={steps} civ={civ} />
        </div>
      ) : null}
    </div>
  )
}

export function CoachTab() {
  const [selection, setSelection] = useSelection()
  const [settings, setSettings] = useOverlaySettings()
  const [, setProgress] = useProgress()
  const civ = civByKey(selection.civ)
  const strategies = useMemo(() => (civ ? strategiesFor(civ) : []), [civ])

  function chooseCiv(key: string) {
    const next = civByKey(key)!
    const options = strategiesFor(next)
    const keep = options.some((s) => s.build.id === selection.build)
    setSelection({ ...selection, civ: key, build: keep ? selection.build : (options[0]?.build.id ?? null) })
  }

  function chooseBuild(id: string) {
    setSelection({ ...selection, build: id })
    setProgress({ ...DEFAULT_PROGRESS, clock: { ...DEFAULT_PROGRESS.clock, speed: settings.speed } })
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        <CivPicker selected={selection.civ} onSelect={chooseCiv} />
        <Card>
          <CardHeader>
            <CardTitle>2. Rival (opcional)</CardTitle>
            <CardDescription>Con el rival, "¿Con qué ataco?" compara los dos árboles.</CardDescription>
          </CardHeader>
          <CardContent>
            <CivSelect
              value={selection.rival}
              onChange={(rival) => setSelection({ ...selection, rival })}
              placeholder="Sin rival elegido"
              allowNone="Sin rival elegido"
              className="w-full"
              ariaLabel="Civilización rival"
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Overlay</CardTitle>
            <CardDescription>
              Jugá en modo <strong>Ventana sin bordes</strong> para que el overlay quede encima del juego.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Button onClick={() => void openOverlay()} disabled={!civ}>
              <MonitorUp data-icon="inline-start" />
              {isDesktop ? 'Abrir overlay' : 'Abrir vista previa del overlay'}
            </Button>
            <OverlaySettingsForm settings={settings} onChange={setSettings} compact />
            <div className="flex flex-col gap-1.5 text-xs">
              <span className="font-medium">Atajos (funcionan con el juego en primer plano)</span>
              <ul className="space-y-1">
                {HOTKEYS.map((hotkey) => (
                  <li key={hotkey.keys} className="flex justify-between gap-3">
                    <kbd className="rounded border bg-muted px-1.5 font-mono text-[11px]">{hotkey.keys}</kbd>
                    <span className="text-right text-muted-foreground">{hotkey.action}</span>
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
        {settings.readGame ? <HudTeach /> : null}
      </div>

      <div className="flex flex-col gap-4">
        {civ ? (
          <>
            <Card>
              <CardContent className="pt-0">
                <CivSummary civ={civ} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>3. Estrategias para {civ.name}</CardTitle>
                <CardDescription>
                  Ordenadas según el tipo de civilización, sus bonus y su árbol. Los tiempos ideales suponen producción
                  continua de aldeanos.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {strategies.map((strategy, index) => (
                  <StrategyCard
                    key={strategy.build.id}
                    strategy={strategy}
                    civ={civ}
                    rank={index + 1}
                    selected={selection.build === strategy.build.id}
                    onChoose={() => chooseBuild(strategy.build.id)}
                  />
                ))}
              </CardContent>
            </Card>
          </>
        ) : (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Elegí tu civilización para ver sus estrategias.
            </CardContent>
          </Card>
        )}
        <p className="text-xs text-muted-foreground">
          Age of Empires II © Microsoft Corporation. AOETRAINER se creó bajo las{' '}
          <button type="button" className="underline" onClick={() => void openExternal('https://www.xbox.com/en-US/developers/rules')}>
            Game Content Usage Rules
          </button>{' '}
          de Microsoft con recursos de Age of Empires II, y no está respaldado por Microsoft ni afiliado a ella. Datos e
          iconos: aoe2techtree ({gameData.source.commit.slice(0, 7)}).
        </p>
      </div>
    </div>
  )
}
