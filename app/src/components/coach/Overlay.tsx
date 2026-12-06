import {
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Ghost,
  GripVertical,
  Lightbulb,
  Move,
  Pause,
  Play,
  RotateCcw,
  Rows3,
  Settings2,
  Shuffle,
  Swords,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { Checkbox } from '@/components/ui/checkbox'
import { buildById, GENERAL_CHECKLIST } from '@/coach/builds'
import {
  AlertDisplay,
  AlertScheduler,
  TcIdleTracker,
  evaluateAlerts,
  hudClockAvailable,
  syncClock,
  useHud,
  type Alert,
} from '@/coach/hud'
import { attackAdvice } from '@/coach/counters'
import { civByKey, civs, VILLAGER_TRAIN_SECONDS } from '@/coach/gameData'
import { AGE_LABELS, AGES, ageAtLeast, unitName, type Age } from '@/coach/lines'
import { useLiveCoach } from '@/coach/liveCoach'
import { AgeTracker, stepFromEvidence, VillagerEstimate } from '@/coach/progressTracker'
import { FREE_BLOCK_WIDTH, useFreeLayout } from '@/coach/freeLayout'
import { normalizeOrder, useReorder } from '@/coach/reorder'
import {
  coverMonitor,
  fitOverlayWindow,
  followPointer,
  hideOverlay,
  isDesktop,
  onClickThroughChange,
  onHotkey,
  placeAtRight,
  setCaptureHidden,
  setClickThrough,
} from '@/coach/native'
import { DEFAULT_PROGRESS, PANEL_LABELS, useOverlaySettings, useProgress, useSelection, type PanelKey } from '@/coach/store'
import { personalize, strategiesFor } from '@/coach/strategies'
import {
  formatClock,
  gameSeconds,
  idealVillagersAt,
  pauseClock,
  resetClock,
  setClock,
  setSpeed,
  startClock,
  GAME_SPEEDS,
  tcEventSeconds,
  timeline,
} from '@/coach/timing'
import { playSound, soundFor, soundLength } from '@/coach/sounds'
import { say } from '@/coach/voice'
import { BrandMark } from '@/components/BrandMark'
import { cn } from '@/lib/utils'

import { ResourceSplit } from './BuildParts'
import { GamePanel } from './GamePanel'
import { CivIcon, GameIcons, UnitIcon } from './GameIcon'
import { NativeSelect } from './NativeSelect'
import { OverlayCoach } from './OverlayCoach'
import { OverlaySettingsForm } from './OverlaySettingsForm'

const CIV_OPTIONS = civs.map((civ) => ({ value: civ.key, label: civ.name }))

const TC_LABELS = {
  loom: 'Telar',
  feudal_age: 'Clic a Feudal',
  castle_age: 'Clic a Castillos',
  imperial_age: 'Clic a Imperial',
  wheelbarrow: 'Carretilla',
  hand_cart: 'Carro de mano',
} as const

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [active])
  return now
}

function Panel({
  title,
  icon,
  children,
  background,
  collapsed,
  onToggle,
  grip,
}: {
  title: string
  icon?: ReactNode
  children: ReactNode
  background: string
  collapsed?: boolean
  onToggle?: () => void
  // Asa para arrastrar el panel y cambiarlo de lugar.
  grip?: (event: React.PointerEvent<HTMLElement>) => void
}) {
  const heading = (
    <>
      {icon}
      <span className="min-w-0 flex-1 truncate text-left">{title}</span>
      {onToggle ? <ChevronDown className={cn('size-3.5 shrink-0 transition-transform', collapsed && '-rotate-90')} /> : null}
    </>
  )
  return (
    <section className="overlay-panel rounded-lg border border-primary/25 px-2.5 py-2" style={{ background }}>
      <h2 className="flex items-center gap-1.5 font-heading text-[11px] font-semibold tracking-wider text-primary uppercase">
        {grip ? (
          <span
            role="button"
            tabIndex={-1}
            aria-label={`Arrastrar ${title} para cambiarlo de lugar`}
            title="Arrastrá para cambiar el orden"
            onPointerDown={grip}
            className="-ml-1 flex shrink-0 cursor-grab touch-none items-center text-foreground/40 hover:text-primary active:cursor-grabbing"
          >
            <GripVertical className="size-3.5" />
          </span>
        ) : null}
        {onToggle ? (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={!collapsed}
            className="flex min-w-0 flex-1 items-center gap-1.5 hover:text-primary/80"
          >
            {heading}
          </button>
        ) : (
          heading
        )}
      </h2>
      {collapsed ? null : <div className="mt-1.5">{children}</div>}
    </section>
  )
}

function IconButton({ label, onClick, children, active }: { label: string; onClick: () => void; children: ReactNode; active?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        'inline-flex size-7 items-center justify-center rounded-md text-foreground/80 hover:bg-primary/15 hover:text-primary',
        active && 'bg-primary/25 text-foreground',
      )}
    >
      {children}
    </button>
  )
}

export function Overlay() {
  const [selection, setSelection] = useSelection()
  const [settings, setSettings] = useOverlaySettings()
  const [progress, setProgress] = useProgress()
  const [showSettings, setShowSettings] = useState(false)
  const [showSwitcher, setShowSwitcher] = useState(false)
  const [ghost, setGhost] = useState(false)
  const hud = useHud(settings.readGame, settings.speed)
  const now = useNow(progress.clock.running)

  const civ = civByKey(selection.civ)
  const rival = civByKey(selection.rival)
  const build = buildById(selection.build)
  const steps = useMemo(() => (civ && build ? timeline(build, civ.start_villagers) : []), [civ, build])
  const stepIndex = Math.min(progress.step, Math.max(0, steps.length - 1))
  const step = steps[stepIndex]
  const next = steps[stepIndex + 1]
  const seconds = gameSeconds(progress.clock, now)
  const age: Age = progress.ageOverride ?? step?.age ?? 'dark'

  // Fondo transparente: solo los paneles se ven.
  useEffect(() => {
    document.documentElement.classList.add('overlay-window')
    return () => document.documentElement.classList.remove('overlay-window')
  }, [])

  const gameClock = hudClockAvailable(hud)

  // La velocidad del reloj sigue a la configuración (si el reloj no viene del juego).
  useEffect(() => {
    if (!gameClock && progress.clock.speed !== settings.speed) {
      setProgress((prev) => ({ ...prev, clock: setSpeed(prev.clock, settings.speed, Date.now()) }))
    }
  }, [gameClock, settings.speed, progress.clock.speed, setProgress])

  // Lectura del juego: reloj, velocidad, partida nueva, avance de la build y avisos.
  const latest = useRef({ progress, steps, stepIndex, step, age, settings })
  useEffect(() => {
    latest.current = { progress, steps, stepIndex, step, age, settings }
  })
  const scheduler = useRef(new AlertScheduler())
  const tcTracker = useRef(new TcIdleTracker())
  const ageTracker = useRef(new AgeTracker())
  const villagerEstimate = useRef(new VillagerEstimate())
  // Último paso al que llevó lo que se ve: si lo movés a mano, se respeta hasta que haya algo nuevo.
  const lastAutoStep = useRef(-1)
  const [seen, setSeen] = useState<{ villagers: number | null; estimated: boolean; age: Age | null }>({
    villagers: null,
    estimated: false,
    age: null,
  })
  const [tcIdleSeconds, setTcIdleSeconds] = useState<number | null>(null)
  const display = useRef(new AlertDisplay())
  const [alerts, setAlerts] = useState<Alert[]>([])

  useEffect(() => {
    if (!hud) return
    const { progress: current, steps: allSteps, stepIndex: index, step: currentStep, age: currentAge, settings: config } = latest.current
    const nowMs = Date.now()

    if (hudClockAvailable(hud)) {
      const hudSeconds = hud.clock.seconds as number
      // El reloj del juego volvió a 0: empezó otra partida.
      if (hudSeconds < 10 && gameSeconds(current.clock, nowMs) > 60) {
        setProgress((prev) => ({ ...DEFAULT_PROGRESS, clock: resetClock(prev.clock) }))
        ageTracker.current.reset()
        villagerEstimate.current.reset()
        lastAutoStep.current = -1
      }
      const synced = syncClock(current.clock, hud, nowMs)
      if (synced) setProgress((prev) => ({ ...prev, clock: synced }))
      // Velocidad medida en el juego: queda también en la configuración.
      const measured = hud.clock.speed
      if (measured && measured !== config.speed && GAME_SPEEDS.some((s) => s.value === measured)) {
        setSettings((prev) => ({ ...prev, speed: measured }))
      }
    }

    // La build sigue lo que se ve: aldeanos (leídos o calculados por la población) y la edad
    // del escudo. Con cada lectura se recalcula qué pasos ya están hechos.
    const detectedAge = ageTracker.current.update(hud, currentAge)
    const { count, estimated } = villagerEstimate.current.update(hud, detectedAge ?? currentAge)
    setSeen((prev) =>
      prev.villagers === count && prev.estimated === estimated && prev.age === detectedAge
        ? prev
        : { villagers: count, estimated, age: detectedAge },
    )
    if (config.autoAdvance && (count !== null || detectedAge !== null)) {
      const target = stepFromEvidence(allSteps, { villagers: count, age: detectedAge })
      if (target !== lastAutoStep.current) {
        lastAutoStep.current = target
        if (target > index) setProgress((prev) => ({ ...prev, step: target, ageOverride: null }))
      }
    }

    const idleFor = tcTracker.current.update(hud)
    setTcIdleSeconds(idleFor)
    const active = evaluateAlerts(hud, { step: currentStep, age: currentAge, enabled: config.alerts, tcIdleSeconds: idleFor })
    const shown = display.current.update(active, nowMs)
    setAlerts((prev) =>
      prev.length === shown.length && prev.every((a, i) => a.key === shown[i].key && a.text === shown[i].text) ? prev : shown,
    )
    const due = scheduler.current.update(active, nowMs)
    for (const alert of due) {
      // Primero el sonido (si el aviso tiene) y después la voz, para que no se pisen.
      const sound = config.sounds ? soundFor(alert.key) : null
      if (sound) playSound(sound, config.soundVolume)
      if (config.voice) {
        const delay = sound ? soundLength(sound) * 1000 + 150 : 0
        window.setTimeout(() => say(config.voiceName, alert.clip, alert.speech), delay)
      }
    }
  }, [hud, setProgress, setSettings])

  const toggleClock = useCallback(() => {
    setProgress((prev) => ({
      ...prev,
      clock: prev.clock.running ? pauseClock(prev.clock, Date.now()) : startClock(prev.clock, Date.now()),
    }))
  }, [setProgress])

  const moveStep = useCallback(
    (delta: number) => {
      setProgress((prev) => ({ ...prev, step: Math.max(0, Math.min(steps.length - 1, prev.step + delta)), ageOverride: null }))
    },
    [setProgress, steps.length],
  )

  const resetGame = useCallback(() => {
    setProgress((prev) => ({ ...DEFAULT_PROGRESS, clock: resetClock(prev.clock) }))
  }, [setProgress])

  const scaleBy = useCallback(
    (delta: number) => setSettings((prev) => ({ ...prev, scale: Math.min(2, Math.max(0.7, Math.round((prev.scale + delta) * 100) / 100)) })),
    [setSettings],
  )

  useEffect(
    () =>
      onHotkey((action) => {
        if (action === 'toggle-clock') toggleClock()
        else if (action === 'next-step') moveStep(1)
        else if (action === 'prev-step') moveStep(-1)
        else if (action === 'reset') resetGame()
        else if (action === 'scale-up') scaleBy(0.1)
        else if (action === 'scale-down') scaleBy(-0.1)
      }),
    [toggleClock, moveStep, resetGame, scaleBy],
  )

  useEffect(() => onClickThroughChange(setGhost), [])

  // Que el overlay no salga en la captura que lee la barra del juego (si no, la tapa).
  useEffect(() => {
    void setCaptureHidden(settings.hideFromCapture).catch(() => undefined)
  }, [settings.hideFromCapture])

  // La ventana se ajusta al contenido (incluido el zoom).
  const rootRef = useRef<HTMLDivElement>(null)
  const free = settings.layout === 'free'
  useLayoutEffect(() => {
    const element = rootRef.current
    if (!element || free) return
    // Crece enseguida, pero se achica recién si el contenido queda más chico un rato: así un
    // aviso que aparece y se va no hace saltar la ventana.
    let height = 0
    let shrink: number | undefined
    const fit = (width: number, next: number) => {
      height = next
      void fitOverlayWindow(width, next)
    }
    const observer = new ResizeObserver(() => {
      const rect = element.getBoundingClientRect()
      window.clearTimeout(shrink)
      if (rect.height >= height) fit(rect.width, rect.height)
      else shrink = window.setTimeout(() => {
        const latest = element.getBoundingClientRect()
        fit(latest.width, latest.height)
      }, 1_500)
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      window.clearTimeout(shrink)
    }
  }, [free])

  // Modo libre: la ventana cubre el monitor y los clics pasan al juego salvo sobre un bloque.
  const ghostRef = useRef(ghost)
  useEffect(() => {
    ghostRef.current = ghost
  }, [ghost])
  useEffect(() => {
    if (!free) return
    void coverMonitor()
    const stop = followPointer(
      () => [...(rootRef.current?.querySelectorAll<HTMLElement>('[data-free]') ?? [])].map((el) => el.getBoundingClientRect()),
      () => ghostRef.current,
    )
    return () => {
      stop()
      void setClickThrough(ghostRef.current)
      void placeAtRight(340)
    }
  }, [free])

  const background = `rgba(38, 27, 18, ${settings.opacity})`
  const horizontal = settings.layout === 'horizontal'
  const savedOrder = useMemo(() => normalizeOrder(settings.panelOrder, Object.keys(PANEL_LABELS) as PanelKey[]), [settings.panelOrder])
  const commitOrder = useCallback((panelOrder: PanelKey[]) => setSettings((prev) => ({ ...prev, panelOrder })), [setSettings])
  const panelsRef = useRef<HTMLDivElement>(null)
  const reorder = useReorder(savedOrder, commitOrder, horizontal ? 'x' : 'y', panelsRef)
  const { order, dragging } = reorder
  const commitFree = useCallback(
    (freePositions: Record<string, { x: number; y: number }>) => setSettings((prev) => ({ ...prev, freePositions })),
    [setSettings],
  )
  const freeKeys = [
    'header',
    ...(showSwitcher || !civ || !build ? ['switcher'] : []),
    ...(showSettings ? ['settings'] : []),
    ...(settings.overlayTab === 'coach' ? ['coach-ai'] : order.filter((key) => settings.panels[key])),
  ]
  const freeLayout = useFreeLayout(free, freeKeys, settings.freePositions, commitFree, rootRef)
  const collapse = (key: PanelKey) => ({
    grip: free ? freeLayout.start(key) : reorder.start(key),
    collapsed: Boolean(settings.collapsed[key]),
    onToggle: () =>
      setSettings((prev) => ({ ...prev, collapsed: { ...prev.collapsed, [key]: !prev.collapsed[key] } })),
  })
  // Que el overlay nunca sea más alto que la pantalla: los paneles se desplazan.
  const maxPanelsHeight = Math.max(240, (window.screen.availHeight - 80) / settings.scale - 60)
  // En barra, el ancho tampoco pasa el de la pantalla (los paneles se desplazan de costado).
  const maxPanelsWidth = Math.max(320, (window.screen.availWidth - 40) / settings.scale - 320)
  const strategies = civ ? strategiesFor(civ) : []

  const target = step ? step.idealSeconds + settings.tolerance : 0
  const remaining = target - seconds
  const status = !step
    ? null
    : remaining >= 0
      ? { text: `A tiempo · quedan ${formatClock(remaining)}`, className: 'text-emerald-300' }
      : remaining > -30
        ? { text: `Atrasado ${formatClock(-remaining)}`, className: 'text-amber-300' }
        : { text: `Atrasado ${formatClock(-remaining)}`, className: 'text-red-300' }

  const idealVillagers = steps.length > 0 && civ ? idealVillagersAt(steps, civ.start_villagers, seconds) : null
  const upcoming = steps
    .slice(stepIndex)
    .filter((s) => s.tc)
    .slice(0, 2)
    .map((s) => ({ label: TC_LABELS[s.tc!], at: s.idealSeconds + settings.tolerance, duration: tcEventSeconds(s.tc!) }))

  // Coach con IA en vivo: consejos con lo que lee el overlay.
  const tab = settings.overlayTab
  const reading = hud?.status === 'reading' && !hud.clock.paused
  const live = useLiveCoach({
    active: settings.liveTips || tab === 'coach',
    auto: settings.liveTips,
    every: settings.liveTipEvery,
    readAloud: settings.liveTipVoice,
    seconds: reading ? seconds : null,
    running: reading,
    buildState: () => ({
      seconds: Math.round(seconds),
      civ: civ?.name ?? null,
      rival: rival?.name ?? null,
      strategy: build && civ ? personalize(build.name, civ) : null,
      age,
      step: step && civ ? `${personalize(step.text, civ)} (objetivo: ${step.villagers} aldeanos)` : null,
      villagers: hud?.villagers ?? null,
      ideal_villagers: idealVillagers,
      population: hud?.population ?? null,
      resources: hud?.resources ?? {},
      idle: hud?.idle ?? null,
      tc_idle_seconds: tcIdleSeconds,
      alerts: alerts.map((a) => a.text),
    }),
  })
  const latestTip = live.entries.find((e) => !e.question && !e.pending && e.text && !e.error)
  const showTip = tab === 'game' && settings.liveTips && latestTip && latestTip.doneAt !== null && now - latestTip.doneAt < 30_000

  const checklist = [...GENERAL_CHECKLIST, ...(build?.checklist ?? [])].filter((item) => ageAtLeast(age, item.age))
  const currentChecklist = checklist.filter((item) => item.age === age || !progress.checked.includes(`${item.age}:${item.text}`))
  const advice = civ ? attackAdvice(civ, rival, age) : null

  // Paneles de la pestaña Partida, en el orden que eligió el usuario (se arrastran del asa).
  const panelNodes: Record<PanelKey, ReactNode> = {
    clock: (
      settings.panels.clock ? (
          <Panel title="Reloj de partida" background={background} {...collapse('clock')}>
            <div className="flex items-center gap-2">
              <span className="text-3xl font-semibold tabular-nums">{formatClock(seconds)}</span>
              <div className="ml-auto flex items-center gap-0.5">
                <IconButton label="-10 s" onClick={() => setProgress((p) => ({ ...p, clock: setClock(p.clock, gameSeconds(p.clock, Date.now()) - 10, Date.now()) }))}>
                  <span className="text-[11px]">-10</span>
                </IconButton>
                <IconButton label="+10 s" onClick={() => setProgress((p) => ({ ...p, clock: setClock(p.clock, gameSeconds(p.clock, Date.now()) + 10, Date.now()) }))}>
                  <span className="text-[11px]">+10</span>
                </IconButton>
                <IconButton label={progress.clock.running ? 'Pausar (Ctrl+Alt+Espacio)' : 'Iniciar (Ctrl+Alt+Espacio)'} onClick={toggleClock}>
                  {progress.clock.running ? <Pause className="size-4" /> : <Play className="size-4" />}
                </IconButton>
                <IconButton label="Reiniciar partida (Ctrl+Alt+R)" onClick={resetGame}>
                  <RotateCcw className="size-4" />
                </IconButton>
              </div>
            </div>
            {idealVillagers !== null ? (
              <div className="mt-1 flex items-center gap-2 text-xs text-foreground/80">
                <UnitIcon unit="villager" className="size-5" />
                <span>
                  Aldeanos ideales ahora: <strong className="tabular-nums">{idealVillagers}</strong>
                </span>
                <div className="ml-auto h-1.5 w-20 overflow-hidden rounded bg-foreground/15" title="Ritmo de producción: un aldeano cada 25 s">
                  <div
                    className="h-full bg-primary"
                    style={{ width: `${((seconds % VILLAGER_TRAIN_SECONDS) / VILLAGER_TRAIN_SECONDS) * 100}%` }}
                  />
                </div>
              </div>
            ) : null}
            {gameClock && hud ? (
              <p className="mt-1 text-[11px] text-emerald-300/90">
                {hud.clock.paused ? 'Partida en pausa' : 'Reloj del juego'}
                {hud.clock.speed ? ` · ${GAME_SPEEDS.find((s) => s.value === hud.clock.speed)?.label ?? hud.clock.speed}` : ''}
              </p>
            ) : !progress.clock.running && seconds === 0 ? (
              <p className="mt-1 text-[11px] text-foreground/60">
                {settings.readGame
                  ? 'El reloj arranca solo al leer el del juego. Si no lo lee, Ctrl+Alt+Espacio.'
                  : 'Iniciá el reloj cuando empiece la partida (Ctrl+Alt+Espacio).'}
              </p>
            ) : null}
          </Panel>
        ) : null
    ),
    game: (
      settings.panels.game && settings.readGame ? (
          <Panel title="Partida" background={background} {...collapse('game')}>
            <GamePanel hud={hud} idealVillagers={idealVillagers} tcIdleSeconds={tcIdleSeconds} />
          </Panel>
        ) : null
    ),
    build: (
      settings.panels.build && step && civ ? (
          <Panel title={`Build · paso ${stepIndex + 1} de ${steps.length} · ${AGE_LABELS[step.age]}`} background={background} {...collapse('build')}>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-start gap-2">
                <div className="w-10 shrink-0 text-center">
                  <div className="text-xl leading-none font-semibold text-primary tabular-nums">{step.villagers}</div>
                  <div className="text-[10px] text-foreground/60">aldeanos</div>
                </div>
                <p className="flex-1 text-[13px] leading-snug">{personalize(step.text, civ)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <GameIcons icons={step.icons} civ={civ} />
                <ResourceSplit split={step.split} />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-foreground/70">
                  Objetivo {formatClock(step.idealSeconds + settings.tolerance)}
                </span>
                {status ? <span className={cn('font-medium', status.className)}>{status.text}</span> : null}
              </div>
              {settings.showNextStep && next ? (
                <div className="flex items-start gap-2 border-t border-primary/15 pt-1.5 text-[11px] text-foreground/60">
                  <span className="w-10 shrink-0 text-center tabular-nums">{next.villagers}</span>
                  <span className="flex-1">Después: {personalize(next.text, civ)}</span>
                </div>
              ) : null}
              <div className="flex items-center justify-between">
                <IconButton label="Paso anterior (Ctrl+Alt+←)" onClick={() => moveStep(-1)}>
                  <ChevronLeft className="size-4" />
                </IconButton>
                <span className="min-w-0 flex-1 truncate text-center text-[11px] text-foreground/50">
                  {settings.autoAdvance && settings.readGame && (seen.villagers !== null || seen.age)
                    ? `Ve ${seen.villagers ?? '—'} aldeanos${seen.estimated ? ' (por población)' : ''}${seen.age ? ` · ${AGE_LABELS[seen.age]}` : ''}`
                    : 'Ctrl+Alt+→ cuando lo termines'}
                </span>
                <IconButton label="Siguiente paso (Ctrl+Alt+→)" onClick={() => moveStep(1)}>
                  <ChevronRight className="size-4" />
                </IconButton>
              </div>
            </div>
          </Panel>
        ) : null
    ),
    coach: (
      settings.panels.coach && step ? (
          <Panel title="Coach" background={background} {...collapse('coach')}>
            <ul className="flex flex-col gap-1 text-xs">
              {upcoming.map((event) => {
                const inSeconds = event.at - seconds
                return (
                  <li key={event.label} className="flex justify-between gap-2">
                    <span>{event.label}</span>
                    <span className={cn('tabular-nums', inSeconds < 0 ? 'text-amber-300' : 'text-foreground/80')}>
                      {inSeconds >= 0 ? `en ${formatClock(inSeconds)}` : `debía ser hace ${formatClock(-inSeconds)}`}
                    </span>
                  </li>
                )
              })}
              {remaining < -60 ? (
                <li className="text-amber-200">Vas atrasado: no frenes el centro urbano y adelantá casas antes de seguir.</li>
              ) : null}
              {age === 'dark' ? <li className="text-foreground/70">Casa cada 5 aldeanos para no quedar sin población.</li> : null}
              {age === 'feudal' ? <li className="text-foreground/70">Explorá la base rival para saber con qué ataca.</li> : null}
              {ageAtLeast(age, 'castle') ? <li className="text-foreground/70">Más centros urbanos y mejoras de herrería.</li> : null}
            </ul>
          </Panel>
        ) : null
    ),
    checklist: (
      settings.panels.checklist && civ ? (
          <Panel title={`Checklist · ${AGE_LABELS[age]}`} background={background} {...collapse('checklist')}>
            <ul className="flex flex-col gap-1">
              {currentChecklist.map((item) => {
                const id = `${item.age}:${item.text}`
                const done = progress.checked.includes(id)
                return (
                  <li key={id} className="flex items-center gap-2 text-xs">
                    <Checkbox
                      checked={done}
                      onCheckedChange={(checked) =>
                        setProgress((prev) => ({
                          ...prev,
                          checked: checked ? [...prev.checked, id] : prev.checked.filter((x) => x !== id),
                        }))
                      }
                      aria-label={item.text}
                      className="border-primary/50"
                    />
                    <GameIcons icons={item.icons} civ={civ} className="size-5" />
                    <span className={cn('flex-1', done && 'text-foreground/40 line-through')}>{item.text}</span>
                  </li>
                )
              })}
            </ul>
          </Panel>
        ) : null
    ),
    attack: (
      settings.panels.attack && civ && advice ? (
          <Panel title="¿Con qué ataco?" icon={<Swords className="size-3.5" />} background={background} {...collapse('attack')}>
            <div className="mb-2 flex gap-1.5">
              <NativeSelect
                value={selection.rival ?? ''}
                onChange={(key) => setSelection({ ...selection, rival: key || null })}
                options={[{ value: '', label: 'Rival desconocido' }, ...CIV_OPTIONS]}
                ariaLabel="Civilización rival"
                className="min-w-0 flex-1"
              />
              <NativeSelect
                value={progress.ageOverride ?? 'auto'}
                onChange={(value) => setProgress((prev) => ({ ...prev, ageOverride: value === 'auto' ? null : (value as Age) }))}
                options={[
                  { value: 'auto', label: `Edad: ${AGE_LABELS[step?.age ?? 'dark']}` },
                  ...AGES.filter((a) => a !== 'dark').map((a) => ({ value: a, label: AGE_LABELS[a] })),
                ]}
                ariaLabel="Edad"
                className="w-32"
              />
            </div>
            <ol className="flex flex-col gap-1.5">
              {advice.recommendations.map((rec, index) => (
                <li key={rec.line} className="flex items-start gap-2 text-xs">
                  <UnitIcon unit={rec.unit} className="size-8" />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">
                      {index + 1}. {rec.unitLabel}
                    </div>
                    {rec.reasons[0] ? <div className="text-foreground/70">{rec.reasons[0]}</div> : null}
                  </div>
                </li>
              ))}
            </ol>
            {advice.threats.length > 0 ? (
              <div className="mt-2 flex flex-col gap-1 border-t border-primary/15 pt-2 text-xs">
                <span className="text-foreground/60">Cuidado con:</span>
                {advice.threats.map((threat) => (
                  <div key={threat.line} className="flex items-center gap-1.5">
                    <UnitIcon unit={threat.unit} className="size-6" />
                    <span className="w-24 truncate text-foreground/80">{unitName(threat.unit)}</span>
                    <span className="text-foreground/60">→</span>
                    {threat.answers.length > 0 ? (
                      threat.answers.map((answer) => <UnitIcon key={answer.line} unit={answer.unit} className="size-6" />)
                    ) : (
                      <span className="text-foreground/60">sin respuesta directa en tu árbol</span>
                    )}
                  </div>
                ))}
              </div>
            ) : null}
          </Panel>
        ) : null
    ),
  }

  const showSwitcherPanel = showSwitcher || !civ || !build
  const switcherPanel = (
    <Panel title="Civilización y estrategia" background={background} grip={free ? freeLayout.start('switcher') : undefined}>
            <div className="flex flex-col gap-2">
              <NativeSelect
                value={selection.civ ?? ''}
                onChange={(key) => {
                  const nextCiv = civByKey(key)
                  const options = nextCiv ? strategiesFor(nextCiv) : []
                  setSelection({ ...selection, civ: key, build: options[0]?.build.id ?? null })
                  setProgress((prev) => ({ ...prev, step: 0 }))
                }}
                options={[{ value: '', label: 'Tu civilización…' }, ...CIV_OPTIONS]}
                ariaLabel="Tu civilización"
              />
              {civ ? (
                <NativeSelect
                  value={selection.build ?? ''}
                  onChange={(id) => {
                    setSelection({ ...selection, build: id || null })
                    setProgress((prev) => ({ ...prev, step: 0 }))
                  }}
                  options={[{ value: '', label: 'Estrategia…' }, ...strategies.map((s) => ({ value: s.build.id, label: `${s.tier} · ${s.name}` }))]}
                  ariaLabel="Estrategia"
                />
              ) : null}
            </div>
          </Panel>
  )
  const settingsPanel = (
    <Panel title="Configuración" background={background} grip={free ? freeLayout.start('settings') : undefined}>
            <OverlaySettingsForm settings={settings} onChange={setSettings} compact native />
          </Panel>
  )
  const coachPanel = (
    <Panel title="Coach IA en vivo" background={background} grip={free ? freeLayout.start('coach-ai') : undefined}>
            <OverlayCoach
              settings={settings}
              onChange={setSettings}
              ready={live.ready}
              entries={live.entries}
              busy={live.busy}
              reading={reading}
              onAsk={(question) => void live.ask(question)}
              onStop={live.stop}
              onClear={live.clear}
            />
          </Panel>
  )
  const headerContent = (
    <>
        <header
          data-tauri-drag-region={free ? undefined : true}
          onPointerDown={
            free
              ? (event) => {
                  if (!(event.target as HTMLElement).closest('button')) freeLayout.start('header')(event)
                }
              : undefined
          }
          className="overlay-panel flex cursor-move items-center gap-2 rounded-lg border border-primary/40 px-2 py-1.5"
          style={{ background }}
        >
          {civ ? (
            <CivIcon civ={civ} className="pointer-events-none size-6" />
          ) : (
            <BrandMark className="pointer-events-none size-5 text-primary" />
          )}
          <div data-tauri-drag-region={free ? undefined : true} className="min-w-0 flex-1">
            <div data-tauri-drag-region={free ? undefined : true} className="truncate text-xs font-semibold">
              {civ ? civ.name : 'AoE2 Trainer'}
            </div>
            <div data-tauri-drag-region={free ? undefined : true} className="truncate text-[11px] text-foreground/60">
              {build && civ ? personalize(build.name, civ) : 'Elegí civilización y estrategia'}
            </div>
          </div>
          <IconButton label="Cambiar civilización o estrategia" onClick={() => setShowSwitcher((v) => !v)} active={showSwitcher}>
            <Shuffle className="size-4" />
          </IconButton>
          <IconButton
            label={
              free
                ? 'Volver a ponerlo en columna'
                : horizontal
                  ? 'Paneles libres por la pantalla'
                  : 'Ponerlo en barra horizontal'
            }
            onClick={() =>
              setSettings((prev) => ({
                ...prev,
                layout: prev.layout === 'vertical' ? 'horizontal' : prev.layout === 'horizontal' ? 'free' : 'vertical',
              }))
            }
          >
            {free ? <Rows3 className="size-4" /> : horizontal ? <Move className="size-4" /> : <Columns3 className="size-4" />}
          </IconButton>
          <IconButton label="Configuración" onClick={() => setShowSettings((v) => !v)} active={showSettings}>
            <Settings2 className="size-4" />
          </IconButton>
          {isDesktop ? (
            <>
              <IconButton label="Modo fantasma (Ctrl+Alt+F)" onClick={() => void setClickThrough(!ghost)} active={ghost}>
                <Ghost className="size-4" />
              </IconButton>
              <IconButton label="Ocultar (Ctrl+Alt+O)" onClick={() => void hideOverlay()}>
                <X className="size-4" />
              </IconButton>
            </>
          ) : null}
        </header>

        <div role="tablist" aria-label="Pestañas del overlay" className="grid grid-cols-2 gap-1 rounded-lg border border-primary/25 p-0.5" style={{ background }}>
          {(
            [
              ['game', 'Partida'],
              ['coach', 'Coach IA'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setSettings((prev) => ({ ...prev, overlayTab: key }))}
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-md py-1 text-xs font-medium transition-colors',
                tab === key ? 'bg-primary text-primary-foreground' : 'text-foreground/75 hover:bg-primary/15',
              )}
            >
              {key === 'coach' ? <Bot className="size-3.5" /> : null}
              {label}
              {key === 'coach' && live.busy ? <span className="size-1.5 animate-pulse rounded-full bg-current" /> : null}
            </button>
          ))}
        </div>

        {ghost ? (
          <div className="rounded-md px-2 py-1 text-[11px] text-foreground/80" style={{ background }}>
            Modo fantasma: los clics pasan al juego. Ctrl+Alt+F para salir.
          </div>
        ) : null}

        {hud?.status === 'reading' && hud.clock.paused ? (
          <div role="status" className="rounded-lg border border-primary/50 bg-background/85 px-2.5 py-1.5 text-center font-heading text-sm font-semibold tracking-wider text-primary">
            Partida en pausa
          </div>
        ) : null}

        {alerts.length > 0 ? (
          <div className="flex flex-col gap-1">
            {alerts.map((alert) => (
              <div
                key={alert.key}
                role="status"
                className={cn(
                  'rounded-lg border px-2.5 py-1.5 text-sm font-semibold',
                  alert.level === 'danger' && 'border-destructive/70 bg-crimson/90',
                  alert.level === 'warning' && 'border-primary/60 bg-[oklch(0.5_0.1_70/0.9)]',
                  alert.level === 'info' && 'border-chart-2/60 bg-[oklch(0.42_0.07_200/0.9)]',
                )}
              >
                {alert.text}
              </div>
            ))}
          </div>
        ) : null}

        {showTip ? (
          <div role="status" className="flex items-start gap-2 rounded-lg border border-primary/50 px-2.5 py-1.5" style={{ background }}>
            <Lightbulb className="mt-0.5 size-4 shrink-0 text-primary" />
            <p className="text-[13px] leading-snug">{latestTip.text}</p>
          </div>
        ) : null}

    </>
  )

  if (free) {
    // Cada bloque va donde se lo soltó; la ventana cubre el monitor (ver coverMonitor).
    const block = (key: string, content: ReactNode) => {
      const point = freeLayout.position(key)
      return (
        <div
          key={key}
          data-free={key}
          className={cn('absolute flex flex-col gap-1.5', freeLayout.dragging === key && 'drop-shadow-[0_8px_24px_rgba(0,0,0,0.6)]')}
          style={{
            left: point?.x ?? 0,
            top: point?.y ?? 0,
            width: FREE_BLOCK_WIDTH,
            zoom: settings.scale,
            visibility: point ? 'visible' : 'hidden',
          } as CSSProperties}
        >
          {content}
        </div>
      )
    }
    return (
      <div ref={rootRef} className="relative h-screen w-screen overflow-hidden text-foreground select-none">
        {block('header', headerContent)}
        {showSwitcherPanel ? block('switcher', switcherPanel) : null}
        {showSettings ? block('settings', settingsPanel) : null}
        {tab === 'coach' ? block('coach-ai', coachPanel) : null}
        {tab === 'game' ? order.map((key) => (panelNodes[key] ? block(key, panelNodes[key]) : null)) : null}
      </div>
    )
  }

  return (
    <div
      ref={rootRef}
      className={cn('p-1 text-foreground select-none', horizontal ? 'w-max' : 'w-[340px]')}
      style={{ zoom: settings.scale } as CSSProperties}
    >
      <div className={horizontal ? 'flex items-start gap-1.5' : 'flex flex-col gap-1.5'}>
        <div className={horizontal ? 'flex w-[300px] shrink-0 flex-col gap-1.5' : 'contents'}>
        {headerContent}
        </div>

        <div
          ref={panelsRef}
          className={cn(
            'overlay-scroll flex gap-1.5',
            horizontal
              ? 'items-start overflow-x-auto [&>*]:max-h-[var(--panel-max)] [&>*]:w-[300px] [&>*]:shrink-0 [&>*]:overflow-y-auto' : 'flex-col overflow-y-auto',
          )}
          style={
            (horizontal
              ? { maxWidth: maxPanelsWidth, ['--panel-max' as string]: `${maxPanelsHeight}px` }
              : { maxHeight: maxPanelsHeight }) as CSSProperties
          }
        >
        {showSwitcherPanel ? switcherPanel : null}
        {showSettings ? settingsPanel : null}
        {tab === 'coach' ? coachPanel : null}
        {tab === 'game'
          ? order.map((key) =>
              panelNodes[key] ? (
                <div
                  key={key}
                  data-panel={key}
                  className={cn(horizontal && 'w-[300px] shrink-0', dragging === key && 'opacity-60 ring-2 ring-primary/60 rounded-lg')}
                >
                  {panelNodes[key]}
                </div>
              ) : null,
            )
          : null}
        </div>
      </div>
    </div>
  )
}
