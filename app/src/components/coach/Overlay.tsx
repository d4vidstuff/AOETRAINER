import {
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ghost,
  GripVertical,
  LayoutGrid,
  Lightbulb,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  Shuffle,
  Swords,
  X,
} from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'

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
import {
  coverMonitor,
  hideOverlay,
  isDesktop,
  monitorCount,
  nextMonitor,
  onClickThroughChange,
  onHotkey,
  setCaptureHidden,
  setClickThrough,
  setOverlayRegions,
  type Region,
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
import {
  CURSORS,
  DEFAULT_WIDTH,
  normalizeWindows,
  RESIZE_DIRS,
  useWindowLayout,
  type ResizeDir,
  type View,
  type WinRect,
} from '@/coach/windowLayout'
import { BrandMark } from '@/components/BrandMark'
import { cn } from '@/lib/utils'

import { ResourceSplit } from './BuildParts'
import { GamePanel } from './GamePanel'
import { CivIcon, GameIcons, UnitIcon } from './GameIcon'
import { NativeSelect } from './NativeSelect'
import { OverlayCoach } from './OverlayCoach'
import { OverlaySettingsForm } from './OverlaySettingsForm'
import { DRILL_BY_ID, liveGoal, usePractice, type Drill } from '@/lib/practice'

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

// Bordes y esquinas para cambiar el tamaño: finos sobre el borde, un poco más grandes en las esquinas.
const HANDLE_CLASSES: Record<ResizeDir, string> = {
  n: '-top-1 left-3 right-3 h-2',
  s: '-bottom-1 left-3 right-3 h-2',
  e: '-right-1 top-3 bottom-3 w-2',
  w: '-left-1 top-3 bottom-3 w-2',
  ne: '-top-1 -right-1 size-3.5',
  nw: '-top-1 -left-1 size-3.5',
  se: '-bottom-1 -right-1 size-3.5',
  sw: '-bottom-1 -left-1 size-3.5',
}

interface WinProps {
  winKey: string
  rect: WinRect | null
  z: number
  // Tamaño del texto: el general del overlay por el de la ventana.
  textZoom: number
  maxHeight: number
  moving: boolean
  collapsed: boolean
  onToggle: () => void
  onClose?: () => void
  onMove: (event: ReactPointerEvent<HTMLElement>) => void
  onResize: (dir: ResizeDir) => (event: ReactPointerEvent<HTMLElement>) => void
  onFront: () => void
}

/** Una ventana del overlay: se mueve desde el título y cambia de tamaño desde bordes y esquinas. */
function Panel({
  title,
  icon,
  header,
  children,
  background,
  win,
}: {
  title: string
  icon?: ReactNode
  // Título propio (la ventana principal muestra la civilización y los botones).
  header?: ReactNode
  children?: ReactNode
  background: string
  win: WinProps
}) {
  const { rect } = win
  const style: CSSProperties = rect
    ? {
        left: rect.x,
        top: rect.y,
        width: rect.w,
        height: win.collapsed ? undefined : (rect.h ?? undefined),
        maxHeight: win.maxHeight,
        zIndex: win.z,
        background,
      }
    : // Todavía sin lugar: se dibuja oculta para medirla y acomodarla.
      { left: 0, top: 0, width: DEFAULT_WIDTH * win.textZoom, visibility: 'hidden', background }
  const body = win.collapsed ? null : children
  return (
    <section
      data-win={win.winKey}
      aria-label={title}
      onPointerDownCapture={win.onFront}
      className={cn(
        'overlay-panel absolute flex flex-col rounded-lg border border-primary/30',
        win.moving && 'border-primary/70 shadow-[0_10px_30px_rgba(0,0,0,0.6)]',
      )}
      style={style}
    >
      <div
        onPointerDown={(event) => {
          if (!(event.target as HTMLElement).closest('button, select, input, textarea')) win.onMove(event)
        }}
        onDoubleClick={(event) => {
          if (!(event.target as HTMLElement).closest('button, select, input, textarea')) win.onToggle()
        }}
        title="Arrastrá para moverla. Bordes y esquinas: tamaño. Ctrl + rueda: texto. Doble clic: plegar."
        className="flex shrink-0 cursor-move touch-none items-center"
        style={{ zoom: win.textZoom }}
      >
        {header ?? (
          <h2 className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 font-heading text-[11px] font-semibold tracking-wider text-primary uppercase">
            <GripVertical className="size-3.5 shrink-0 text-foreground/35" />
            {icon}
            <span className="min-w-0 flex-1 truncate text-left">{title}</span>
            <WindowButton label={win.collapsed ? 'Desplegar' : 'Plegar'} onClick={win.onToggle}>
              <ChevronDown className={cn('size-3.5 transition-transform', win.collapsed && '-rotate-90')} />
            </WindowButton>
            {win.onClose ? (
              <WindowButton label="Cerrar (se vuelve a abrir desde Configuración)" onClick={win.onClose}>
                <X className="size-3.5" />
              </WindowButton>
            ) : null}
          </h2>
        )}
      </div>
      {body ? (
        <div className="overlay-scroll min-h-0 flex-1 overflow-auto px-2.5 pb-2">
          <div style={{ zoom: win.textZoom }}>{body}</div>
        </div>
      ) : null}
      {rect
        ? (win.collapsed ? (['e', 'w'] as ResizeDir[]) : RESIZE_DIRS).map((dir) => (
            <span
              key={dir}
              aria-hidden
              onPointerDown={win.onResize(dir)}
              className={cn('absolute touch-none', HANDLE_CLASSES[dir])}
              style={{ cursor: CURSORS[dir] }}
            />
          ))
        : null}
    </section>
  )
}

function WindowButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="inline-flex size-5 shrink-0 items-center justify-center rounded text-foreground/55 hover:bg-primary/15 hover:text-primary"
    >
      {children}
    </button>
  )
}

/** Meta del ejercicio de práctica: cuánto falta o si ya se logró. */
function DrillGoal({ drill, seconds, age, villagers }: { drill: Drill; seconds: number; age: Age | null; villagers: number | null }) {
  const goal = liveGoal(drill, seconds, age, villagers)
  return (
    <p
      className={cn(
        'mt-1 flex items-center gap-1.5 rounded border px-2 py-1 text-xs',
        goal.state === 'ok' && 'border-emerald-400/50 text-emerald-300',
        goal.state === 'missed' && 'border-red-400/50 text-red-300',
        goal.state === 'pending' && 'border-primary/40 text-foreground/90',
      )}
    >
      <span className="font-semibold text-primary">Práctica</span>
      {goal.text}
    </p>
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

  // Ejercicio de práctica activo (se elige en la ventana principal).
  const [practice] = usePractice()
  const drill = practice.active ? (DRILL_BY_ID[practice.active] ?? null) : null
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
    const detectedAge = ageTracker.current.update(hud)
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

  // El overlay cubre todo el monitor elegido; las ventanas se ubican cuando ya lo cubre.
  const rootRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>(() => ({ width: window.innerWidth, height: window.innerHeight }))
  const [placed, setPlaced] = useState(!isDesktop)
  const [monitors, setMonitors] = useState(1)
  useEffect(() => {
    const onResize = () => setView({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  useEffect(() => {
    let cancelled = false
    void coverMonitor(settings.monitor)
      .then((name) => {
        if (cancelled) return
        setView({ width: window.innerWidth, height: window.innerHeight })
        setPlaced(true)
        if (name && name !== settings.monitor) setSettings((prev) => ({ ...prev, monitor: name }))
      })
      .catch(() => setPlaced(true))
    void monitorCount()
      .then((count) => !cancelled && setMonitors(count))
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [settings.monitor, setSettings])

  // Le dice a la app dónde hay ventanas: fuera de ellas, los clics pasan al juego.
  const holdRef = useRef(false)
  const lastRegions = useRef('')
  const sendRegions = useCallback(() => {
    const root = rootRef.current
    if (!root) return
    // Unos píxeles de más alrededor, para agarrar los bordes.
    const regions: Region[] = [...root.querySelectorAll<HTMLElement>('[data-win]')]
      .filter((element) => element.style.visibility !== 'hidden')
      .map((element) => {
        const r = element.getBoundingClientRect()
        return { x: Math.floor(r.left - 6), y: Math.floor(r.top - 6), width: Math.ceil(r.width + 12), height: Math.ceil(r.height + 12) }
      })
    const signature = `${holdRef.current}|${JSON.stringify(regions)}`
    if (signature === lastRegions.current) return
    lastRegions.current = signature
    void setOverlayRegions(regions, holdRef.current).catch(() => {
      lastRegions.current = ''
    })
  }, [])
  useEffect(() => {
    if (!placed) return
    sendRegions()
    const id = window.setInterval(sendRegions, 150)
    return () => window.clearInterval(id)
  }, [placed, sendRegions])
  const onHold = useCallback(
    (hold: boolean) => {
      holdRef.current = hold
      sendRegions()
    },
    [sendRegions],
  )

  // Color del tema (--overlay-panel) con la opacidad elegida.
  const background = `color-mix(in oklab, var(--overlay-panel) ${Math.round(settings.opacity * 100)}%, transparent)`
  const savedWindows = useMemo(() => normalizeWindows(settings.windows), [settings.windows])
  const commitWindows = useCallback((windows: Record<string, WinRect>) => setSettings((prev) => ({ ...prev, windows })), [setSettings])
  const showSwitcherPanel = showSwitcher || !civ || !build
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
  const reading = hud?.status === 'reading' && !hud.clock.paused
  const live = useLiveCoach({
    active: settings.liveTips || settings.aiOpen,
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
  const showTip = !settings.aiOpen && settings.liveTips && latestTip && latestTip.doneAt !== null && now - latestTip.doneAt < 30_000

  const checklist = [...GENERAL_CHECKLIST, ...(build?.checklist ?? [])].filter((item) => ageAtLeast(age, item.age))
  const currentChecklist = checklist.filter((item) => item.age === age || !progress.checked.includes(`${item.age}:${item.text}`))
  const advice = civ ? attackAdvice(civ, rival, age) : null

  // Ventanas abiertas: la principal, las de elegir y configurar, el Coach IA y los paneles.
  const panelVisible: Record<PanelKey, boolean> = {
    clock: settings.panels.clock,
    game: settings.panels.game && settings.readGame,
    build: settings.panels.build && Boolean(step && civ),
    coach: settings.panels.coach && Boolean(step),
    checklist: settings.panels.checklist && Boolean(civ),
    attack: settings.panels.attack && Boolean(civ && advice),
  }
  const panelKeys = (Object.keys(PANEL_LABELS) as PanelKey[]).filter((key) => panelVisible[key])
  const windowKeys = [
    'main',
    ...(showSwitcherPanel ? ['switcher'] : []),
    ...(showSettings ? ['settings'] : []),
    ...(settings.aiOpen ? ['coach-ai'] : []),
    ...panelKeys,
  ]
  const layout = useWindowLayout({
    active: placed,
    keys: windowKeys,
    saved: savedWindows,
    view,
    scale: settings.scale,
    container: rootRef,
    onCommit: commitWindows,
    onHold,
  })

  // Ctrl + rueda sobre una ventana agranda o achica su texto (y nunca hace zoom en todo el overlay).
  const zoomBy = useRef(layout.zoomBy)
  useEffect(() => {
    zoomBy.current = layout.zoomBy
  })
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return
      event.preventDefault()
      const key = (event.target as Element | null)?.closest<HTMLElement>('[data-win]')?.dataset.win
      if (key) zoomBy.current(key, event.deltaY < 0 ? 0.1 : -0.1)
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => window.removeEventListener('wheel', onWheel)
  }, [])

  const win = (key: string, onClose?: () => void): { win: WinProps } => {
    const rect = layout.rect(key)
    return {
      win: {
        winKey: key,
        rect,
        z: layout.z(key),
        textZoom: settings.scale * (rect?.zoom ?? 1),
        maxHeight: view.height - (rect?.y ?? 0),
        moving: layout.busy === key,
        collapsed: Boolean(settings.collapsed[key]),
        onToggle: () => setSettings((prev) => ({ ...prev, collapsed: { ...prev.collapsed, [key]: !prev.collapsed[key] } })),
        onClose,
        onMove: layout.startMove(key),
        onResize: (dir) => layout.startResize(key, dir),
        onFront: () => layout.front(key),
      },
    }
  }
  // Los paneles se cierran con la X y se vuelven a abrir desde Configuración.
  const collapse = (key: PanelKey) =>
    win(key, () => setSettings((prev) => ({ ...prev, panels: { ...prev.panels, [key]: false } })))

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
            {drill ? (
              <DrillGoal drill={drill} seconds={seconds} age={seen.age} villagers={seen.villagers} />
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

  const switcherPanel = (
    <Panel
      title="Civilización y estrategia"
      background={background}
      {...win('switcher', civ && build ? () => setShowSwitcher(false) : undefined)}
    >
      <div className="flex flex-col gap-2 pt-0.5">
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
    <Panel title="Configuración" background={background} {...win('settings', () => setShowSettings(false))}>
      <div className="flex flex-col gap-3 pt-0.5">
        <div className="flex flex-wrap gap-1.5">
          <TextButton onClick={layout.reset} title="Vuelve a poner todas las ventanas en columna a la derecha, con su tamaño original">
            <LayoutGrid className="size-3.5" />
            Reacomodar ventanas
          </TextButton>
          {monitors > 1 ? (
            <TextButton
              onClick={() =>
                void nextMonitor(settings.monitor).then((name) => {
                  if (name) setSettings((prev) => ({ ...prev, monitor: name }))
                })
              }
              title="Pasa el overlay al otro monitor"
            >
              <Monitor className="size-3.5" />
              Otro monitor
            </TextButton>
          ) : null}
        </div>
        <OverlaySettingsForm settings={settings} onChange={setSettings} compact native />
      </div>
    </Panel>
  )

  const coachPanel = (
    <Panel
      title="Coach IA en vivo"
      icon={<Bot className="size-3.5" />}
      background={background}
      {...win('coach-ai', () => setSettings((prev) => ({ ...prev, aiOpen: false })))}
    >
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

  const mainHeader = (
    <div className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5">
      {civ ? <CivIcon civ={civ} className="pointer-events-none size-6" /> : <BrandMark className="pointer-events-none size-5 text-primary" />}
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-semibold">{civ ? civ.name : 'AoE2 Trainer'}</div>
        <div className="truncate text-[11px] text-foreground/60">
          {build && civ ? personalize(build.name, civ) : 'Elegí civilización y estrategia'}
        </div>
      </div>
      <IconButton label="Cambiar civilización o estrategia" onClick={() => setShowSwitcher((v) => !v)} active={showSwitcherPanel}>
        <Shuffle className="size-4" />
      </IconButton>
      <IconButton
        label="Coach IA en vivo"
        onClick={() => setSettings((prev) => ({ ...prev, aiOpen: !prev.aiOpen }))}
        active={settings.aiOpen}
      >
        <span className="relative">
          <Bot className="size-4" />
          {live.busy ? <span className="absolute -top-0.5 -right-0.5 size-1.5 animate-pulse rounded-full bg-primary" /> : null}
        </span>
      </IconButton>
      <IconButton label="Configuración y ventanas" onClick={() => setShowSettings((v) => !v)} active={showSettings}>
        <Settings2 className="size-4" />
      </IconButton>
      {isDesktop ? (
        <>
          <IconButton label="Modo fantasma: los clics pasan al juego (Ctrl+Alt+F)" onClick={() => void setClickThrough(!ghost)} active={ghost}>
            <Ghost className="size-4" />
          </IconButton>
          <IconButton label="Ocultar (Ctrl+Alt+O)" onClick={() => void hideOverlay()}>
            <X className="size-4" />
          </IconButton>
        </>
      ) : null}
    </div>
  )

  // Debajo del título de la ventana principal: modo fantasma, pausa, avisos y consejo de la IA.
  const notices =
    ghost || (hud?.status === 'reading' && hud.clock.paused) || alerts.length > 0 || showTip ? (
      <div className="flex flex-col gap-1 pt-0.5">
        {ghost ? (
          <div className="text-[11px] text-foreground/80">Modo fantasma: los clics pasan al juego. Ctrl+Alt+F para salir.</div>
        ) : null}
        {hud?.status === 'reading' && hud.clock.paused ? (
          <div
            role="status"
            className="rounded-md border border-primary/50 bg-background/85 px-2.5 py-1 text-center font-heading text-sm font-semibold tracking-wider text-primary"
          >
            Partida en pausa
          </div>
        ) : null}
        {alerts.map((alert) => (
          <div
            key={alert.key}
            role="status"
            className={cn(
              'rounded-md border px-2.5 py-1.5 text-sm font-semibold',
              alert.level === 'danger' && 'border-destructive/70 bg-crimson/90',
              alert.level === 'warning' && 'border-primary/60 bg-[oklch(0.5_0.1_70/0.9)]',
              alert.level === 'info' && 'border-chart-2/60 bg-[oklch(0.42_0.07_200/0.9)]',
            )}
          >
            {alert.text}
          </div>
        ))}
        {showTip ? (
          <div role="status" className="flex items-start gap-2 rounded-md border border-primary/40 px-2 py-1.5">
            <Lightbulb className="mt-0.5 size-4 shrink-0 text-primary" />
            <p className="text-[13px] leading-snug">{latestTip.text}</p>
          </div>
        ) : null}
      </div>
    ) : null

  // Una capa transparente del tamaño del monitor; cada ventana va donde se la dejó.
  return (
    <div ref={rootRef} className="relative h-screen w-screen overflow-hidden text-foreground select-none">
      {placed ? (
        <>
          <Panel title="AoE2 Trainer" header={mainHeader} background={background} {...win('main')}>
            {notices}
          </Panel>
          {showSwitcherPanel ? switcherPanel : null}
          {showSettings ? settingsPanel : null}
          {settings.aiOpen ? coachPanel : null}
          {panelKeys.map((key) => (
            <Fragment key={key}>{panelNodes[key]}</Fragment>
          ))}
        </>
      ) : null}
    </div>
  )
}

function TextButton({ onClick, title, children }: { onClick: () => void; title: string; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-md border border-primary/30 px-2 py-1 text-[11px] text-foreground/85 hover:bg-primary/15 hover:text-primary"
    >
      {children}
    </button>
  )
}
