import { useEffect, useRef, useState } from 'react'

import { coreUrl } from '@/lib/core'

import type { Age } from './lines'
import { VILLAGER_TRAIN_SECONDS } from './gameData'
import type { TimedStep } from './timing'
import { gameSeconds, tcEventSeconds, type ClockState } from './timing'

// Lectura de la barra del juego que hace el núcleo (ver core/src/aoetrainer_core/hud.py).

export type HudStatus = 'starting' | 'reading' | 'no_game' | 'no_image' | 'unsupported_resolution' | 'unavailable'
export type ResourceKey = 'wood' | 'food' | 'gold' | 'stone'

export interface HudState {
  status: HudStatus
  message: string | null
  clock: {
    seconds: number | null
    text: string | null
    speed: number | null
    paused: boolean
    source: 'read' | 'partial' | 'predicted' | null
  }
  resources: Record<ResourceKey, number | null>
  population: { current: number; cap: number } | null
  villagers: number | null
  gatherers: Record<ResourceKey, number | null>
  idle: number | null
  has_idle: boolean | null
  // Huella del dibujo de cada contador: cambia cuando cambia el número, aunque no se reconozca.
  signatures?: { villagers: string | null; population: string | null }
  // Escudo de la edad: el número romano reconocido (I, II, III, IV) y la edad; null si no se ve.
  age?: { numeral: string | null; age: Age | null; strokes: number | null }
  known_digits: Record<string, string>
  learned_digits: string
  frame_age: number | null
  // Qué impide leer la partida (null si se lee bien) y cómo se capturó.
  problem?: HudProblem | null
  profile?: string
  diagnostics?: HudDiagnostics | null
}

export type HudProblem = 'no_window' | 'minimized' | 'black' | 'resolution' | 'no_bar' | 'error'

export interface HudDiagnostics {
  capture: {
    source?: 'window' | 'monitor'
    title?: string
    process?: string | null
    method?: string
    area?: { left: number; top: number; width: number; height: number }
    screen_brightness?: number
    window_brightness?: number
    window_error?: string
    minimized?: boolean
  }
  size: [number, number]
  brightness: number
  // Corrección de blancos (rojo, verde, azul) si la captura salía oscura o teñida.
  white_balance?: [number, number, number] | null
  read_fields: string[]
}

/** Los casos que puede tener la lectura, en el orden en que se revisan. */
export const HUD_PROBLEMS: { key: HudProblem; title: string; fix: string }[] = [
  { key: 'no_window', title: 'No encuentra el juego', fix: 'Abrí Age of Empires II y que no esté minimizado.' },
  { key: 'minimized', title: 'El juego está minimizado', fix: 'Volvé a la partida.' },
  {
    key: 'black',
    title: 'La imagen sale negra',
    fix: 'Pantalla completa en ventana o Ventana; si sigue, apagá "Optimizaciones para juegos en ventana" en Windows.',
  },
  { key: 'resolution', title: 'Otra resolución', fix: 'Poné el juego a 1920 × 1080.' },
  {
    key: 'no_bar',
    title: 'No reconoce la barra',
    fix: 'Entrá a una partida. Si ya estás jugando, el tamaño de la interfaz del juego tiene que estar en el de fábrica.',
  },
  { key: 'error', title: 'Error al capturar', fix: 'Mandá el diagnóstico.' },
]

export const RESOURCE_LABELS: Record<ResourceKey, string> = {
  food: 'Comida',
  wood: 'Madera',
  gold: 'Oro',
  stone: 'Piedra',
}

export const STATUS_LABELS: Record<HudStatus, string> = {
  starting: 'Buscando la partida…',
  reading: 'Leyendo la partida',
  no_game: 'No se ve una partida',
  no_image: 'La captura sale negra',
  unsupported_resolution: 'Resolución no soportada',
  unavailable: 'No se pudo capturar la pantalla',
}

export async function fetchHud(speedHint: number | null): Promise<HudState | null> {
  try {
    const query = speedHint ? `?speed=${speedHint}` : ''
    const response = await fetch(`${await coreUrl()}/hud${query}`)
    if (!response.ok) return null
    return (await response.json()) as HudState
  } catch {
    return null
  }
}

// Si la partida deja de verse un momento (una lectura fallida, algo que pasa por encima de la
// barra), se sigue mostrando la última lectura buena este tiempo antes de darla por perdida.
export const HUD_HOLD_MS = 3_000

export interface HeldHud {
  state: HudState
  at: number
}

/**
 * Lectura a mostrar: la nueva si se leyó la partida; si no, la última buena (sin reloj, para que
 * no corrija el del overlay con un valor viejo) mientras no pasen `HUD_HOLD_MS`.
 */
export function holdHud(last: HeldHud | null, next: HudState | null, now: number): { shown: HudState | null; last: HeldHud | null } {
  if (next?.status === 'reading') return { shown: next, last: { state: next, at: now } }
  if (last && now - last.at < HUD_HOLD_MS) {
    return { shown: { ...last.state, clock: { ...last.state.clock, source: null } }, last }
  }
  return { shown: next, last: null }
}

/** Consulta la lectura cada medio segundo mientras `enabled` sea verdadero. */
export function useHud(enabled: boolean, speedHint: number | null, intervalMs = 500): HudState | null {
  const [state, setState] = useState<HudState | null>(null)
  const held = useRef<HeldHud | null>(null)
  const hint = useRef(speedHint)
  useEffect(() => {
    hint.current = speedHint
  }, [speedHint])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let timer: number | undefined
    const tick = async () => {
      const next = await fetchHud(hint.current)
      if (cancelled) return
      const { shown, last } = holdHud(held.current, next, Date.now())
      held.current = last
      setState(shown)
      timer = window.setTimeout(() => void tick(), intervalMs)
    }
    void tick()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [enabled, intervalMs])

  return enabled ? state : null
}

/** El reloj del juego está disponible (leído o calculado a partir de una lectura reciente). */
export function hudClockAvailable(hud: HudState | null): boolean {
  return Boolean(hud && hud.status === 'reading' && hud.clock.seconds !== null && hud.clock.source !== null)
}

/**
 * Ajusta el reloj del overlay al del juego. Devuelve null si no hace falta cambiarlo
 * (diferencia menor a 1 segundo y mismo estado), para no reescribir el estado compartido
 * cada medio segundo.
 */
export function syncClock(clock: ClockState, hud: HudState | null, now: number): ClockState | null {
  if (!hud || !hudClockAvailable(hud)) return null
  const seconds = hud.clock.seconds as number
  const speed = hud.clock.speed ?? clock.speed
  const running = !hud.clock.paused
  const current = gameSeconds(clock, now)
  if (Math.abs(current - seconds) < 1 && clock.running === running && clock.speed === speed) return null
  return { running, baseGameSeconds: seconds, startedAt: running ? now : null, speed }
}

// --- Avisos ---

export type AlertKey = 'house' | 'idle' | 'tcIdle' | 'floating' | 'ageUp'

export const ALERT_LABELS: Record<AlertKey, string> = {
  house: 'Casas (población)',
  idle: 'Aldeanos ociosos',
  tcIdle: 'Centro urbano sin producir',
  floating: 'Recursos acumulados',
  ageUp: 'Subir de edad',
}

export interface Alert {
  key: AlertKey
  text: string
  // Frase grabada (ver data/voice-phrases.json); `speech` es la misma para la voz de Windows.
  clip: string
  speech: string
  level: 'warning' | 'danger' | 'info'
}

const RESOURCE_ORDER: ResourceKey[] = ['food', 'wood', 'gold', 'stone']

/** "comida", "comida y oro", "comida, madera y oro". */
export function joinWords(words: string[]): string {
  return words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} y ${words[words.length - 1]}`
}

// Costos de subir de edad.
const AGE_UP_COST: Record<'feudal_age' | 'castle_age' | 'imperial_age', { food: number; gold: number; next: string }> = {
  feudal_age: { food: 500, gold: 0, next: 'Feudal' },
  castle_age: { food: 800, gold: 200, next: 'Castillos' },
  imperial_age: { food: 1000, gold: 800, next: 'Imperial' },
}

const FLOATING_LIMIT: Record<Age, number> = { dark: 400, feudal: 600, castle: 900, imperial: 1500 }
const POP_CAP_LIMIT = 200

export interface AlertContext {
  step: TimedStep | undefined
  age: Age
  enabled: Record<AlertKey, boolean>
  // Segundos de juego sin que suban los aldeanos (ver TcIdleTracker).
  tcIdleSeconds?: number | null
}

// Margen sobre el tiempo de un aldeano antes de avisar (segundos de juego).
export const TC_IDLE_MARGIN = 12

/** Segundos de juego sin producir a partir de los cuales se avisa en el paso actual. */
export function tcIdleLimit(step: TimedStep | undefined): number {
  const research = step?.tc ? tcEventSeconds(step.tc) : 0
  return VILLAGER_TRAIN_SECONDS + TC_IDLE_MARGIN + research
}

/** Avisos que corresponden a la lectura actual (sin repetir: eso lo decide `AlertScheduler`). */
export function evaluateAlerts(hud: HudState | null, context: AlertContext): Alert[] {
  if (!hud || hud.status !== 'reading' || hud.clock.paused) return []
  const alerts: Alert[] = []
  const { enabled } = context

  if (enabled.house && hud.population && hud.population.cap < POP_CAP_LIMIT) {
    const free = hud.population.cap - hud.population.current
    if (free <= 0) {
      alerts.push({ key: 'house', text: '¡Sin población! Hacé casas ya', clip: 'house_full', speech: 'Sin población. Hacé casas.', level: 'danger' })
    } else if (free <= 2) {
      const text = free === 1 ? 'Queda 1 lugar de población: hacé una casa' : `Quedan ${free} lugares de población: hacé una casa`
      alerts.push({ key: 'house', text, clip: 'house', speech: 'Hacé una casa.', level: 'warning' })
    }
  }

  const housed = hud.population !== null && hud.population.current >= hud.population.cap
  const idleFor = context.tcIdleSeconds ?? null
  if (enabled.tcIdle && !housed && idleFor !== null && idleFor >= tcIdleLimit(context.step)) {
    alerts.push({
      key: 'tcIdle',
      text: `Centro urbano sin producir hace ${Math.floor(idleFor)} s`,
      clip: 'tc_idle',
      speech: 'Centro urbano inactivo.',
      level: 'danger',
    })
  }

  if (enabled.idle && hud.has_idle) {
    const many = hud.idle !== null && hud.idle > 1
    const count = many ? `${hud.idle} aldeanos ociosos` : 'Aldeano ocioso'
    const clip = !many ? 'idle_1' : (hud.idle as number) <= 10 ? `idle_${hud.idle}` : 'idle_many'
    alerts.push({ key: 'idle', text: count, clip, speech: `${count}.`, level: 'warning' })
  }

  const ageUp = context.step?.tc && context.step.tc in AGE_UP_COST ? AGE_UP_COST[context.step.tc as keyof typeof AGE_UP_COST] : null
  if (enabled.ageUp && ageUp) {
    const food = hud.resources.food
    const gold = hud.resources.gold
    if (food !== null && food >= ageUp.food && (ageUp.gold === 0 || (gold !== null && gold >= ageUp.gold))) {
      alerts.push({
        key: 'ageUp',
        text: `Ya podés subir a ${ageUp.next}`,
        clip: `age_${context.step!.tc}`,
        speech: `Subí a ${ageUp.next}.`,
        level: 'info',
      })
    }
  }

  if (enabled.floating) {
    const limit = FLOATING_LIMIT[context.age]
    const saving = ageUp ? new Set<ResourceKey>(ageUp.gold ? ['food', 'gold'] : ['food']) : new Set<ResourceKey>()
    const floating = RESOURCE_ORDER.filter((key) => {
      const value = hud.resources[key]
      return !saving.has(key) && value !== null && value >= limit
    })
    if (floating.length > 0) {
      const names = joinWords(floating.map((key) => RESOURCE_LABELS[key].toLowerCase()))
      alerts.push({
        key: 'floating',
        text: `Te sobra ${names}: gastalo`,
        clip: `floating_${floating.join('_')}`,
        speech: `Te sobra ${names}.`,
        level: 'info',
      })
    }
  }
  return alerts
}

// Cada aviso se repite como mucho cada tantos segundos reales mientras siga activo.
export const ALERT_COOLDOWN_MS: Record<AlertKey, number> = {
  house: 20_000,
  idle: 15_000,
  tcIdle: 20_000,
  floating: 45_000,
  ageUp: 30_000,
}
// Un aviso aparece en pantalla después de estar activo este tiempo, y se va recién cuando
// deja de estarlo este otro: así una lectura suelta no lo hace parpadear.
export const ALERT_SHOW_MS = 1_000
export const ALERT_HIDE_MS = 4_000

/** Avisos a mostrar, con un poco de memoria para que no aparezcan y desaparezcan solos. */
export class AlertDisplay {
  private since = new Map<AlertKey, number>()
  private lastActive = new Map<AlertKey, { alert: Alert; at: number }>()

  update(alerts: Alert[], now: number): Alert[] {
    const active = new Set(alerts.map((a) => a.key))
    for (const key of [...this.since.keys()]) if (!active.has(key)) this.since.delete(key)
    for (const alert of alerts) {
      if (!this.since.has(alert.key)) this.since.set(alert.key, now)
      if (now - (this.since.get(alert.key) as number) >= ALERT_SHOW_MS || this.lastActive.has(alert.key)) {
        this.lastActive.set(alert.key, { alert, at: now })
      }
    }
    const shown: Alert[] = []
    for (const [key, entry] of [...this.lastActive.entries()]) {
      if (now - entry.at > ALERT_HIDE_MS) this.lastActive.delete(key)
      else shown.push(entry.alert)
    }
    const order: AlertKey[] = ['house', 'tcIdle', 'idle', 'floating', 'ageUp']
    return shown.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
  }
}

// Un aviso tiene que mantenerse este tiempo antes de hablar (evita lecturas sueltas).
export const ALERT_CONFIRM_MS = 1_500

export class AlertScheduler {
  private since = new Map<AlertKey, number>()
  private spoken = new Map<AlertKey, number>()

  /** Devuelve los avisos que hay que anunciar ahora. */
  update(alerts: Alert[], now: number): Alert[] {
    const active = new Set(alerts.map((a) => a.key))
    for (const key of [...this.since.keys()]) {
      if (!active.has(key)) this.since.delete(key)
    }
    const due: Alert[] = []
    for (const alert of alerts) {
      const since = this.since.get(alert.key) ?? now
      this.since.set(alert.key, since)
      if (now - since < ALERT_CONFIRM_MS) continue
      const last = this.spoken.get(alert.key)
      if (last !== undefined && now - last < ALERT_COOLDOWN_MS[alert.key]) continue
      this.spoken.set(alert.key, now)
      due.push(alert)
    }
    return due
  }
}

// --- Centro urbano inactivo ---

// Si el contador deja de leerse más de este tiempo de juego, no se sabe si el centro urbano
// produce: se deja de medir (nunca se avisa a ciegas).
export const TC_IDLE_BLIND_SECONDS = 4

type TcSource = 'villagers' | 'villagers-drawing' | 'population' | 'population-drawing'

/**
 * Lo que se usa para saber si el centro urbano produce, en orden de preferencia: la cantidad de
 * aldeanos, el dibujo del contador de aldeanos (si cambia, cambió la cantidad aunque no se
 * conozcan esos números), y lo mismo con la población.
 */
export function tcCounter(hud: HudState): { source: TcSource; value: number | string } | null {
  if (hud.villagers !== null) return { source: 'villagers', value: hud.villagers }
  if (hud.signatures?.villagers) return { source: 'villagers-drawing', value: hud.signatures.villagers }
  if (hud.population) return { source: 'population', value: hud.population.current }
  if (hud.signatures?.population) return { source: 'population-drawing', value: hud.signatures.population }
  return null
}

/**
 * Mide cuánto tiempo de juego pasó sin que suban los aldeanos (ver `tcCounter`). Usa el reloj
 * del juego, así que en pausa no avanza. Devuelve null mientras no haya nada que mirar: sin
 * lectura no hay aviso.
 */
export class TcIdleTracker {
  private source: TcSource | null = null
  private value: number | string | null = null
  private since: number | null = null
  private lastRead: number | null = null

  update(hud: HudState | null): number | null {
    if (!hud || hud.status !== 'reading' || hud.clock.seconds === null) return null
    const now = hud.clock.seconds
    const counter = tcCounter(hud)
    if (counter === null) {
      if (this.lastRead === null || now - this.lastRead > TC_IDLE_BLIND_SECONDS) this.reset()
      return null
    }
    // Primera lectura (o después de un rato sin leer), otra fuente o el reloj volvió atrás
    // (partida nueva): se empieza de cero.
    if (this.since === null || this.source !== counter.source || now < this.since - 5) {
      this.source = counter.source
      this.value = counter.value
      this.since = now
      this.lastRead = now
      return 0
    }
    this.lastRead = now
    const changed =
      typeof counter.value === 'number' && typeof this.value === 'number'
        ? counter.value > this.value
        : counter.value !== this.value
    if (changed) this.since = now
    this.value = counter.value
    return Math.max(0, now - this.since)
  }

  reset(): void {
    this.source = null
    this.value = null
    this.since = null
    this.lastRead = null
  }
}

// --- Enseñar los números que no conoce (ventana principal) ---

export interface UnknownGroup {
  id: string
  font: HudFont
  regions: string[]
  count: number
  width: number
  height: number
  pixels: number[][]
  best: string | null
}

export interface UnknownDigits {
  groups: UnknownGroup[]
  known_digits: Record<string, string>
  learned_digits: string
  // Forma de la barra que se está leyendo ("serif" si es la de letra Times).
  profile?: string
}

// Fuentes de la barra: la normal y la de letra serif (Times) que tienen algunos jugadores.
export type HudFont = 'big' | 'small' | 'clock' | 'serif_big' | 'serif_small' | 'serif_clock'

export const FONT_LABELS: Record<HudFont, string> = {
  big: 'Recursos y población',
  clock: 'Reloj',
  small: 'Aldeanos (números chicos)',
  serif_big: 'Recursos y población (serif)',
  serif_clock: 'Reloj (serif)',
  serif_small: 'Aldeanos (serif)',
}

async function coreJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${await coreUrl()}${path}`, init)
  } catch {
    throw new Error('No se pudo conectar con el núcleo.')
  }
  if (!response.ok) {
    let detail = `El núcleo respondió con el código ${response.status}.`
    try {
      const body = (await response.json()) as { detail?: unknown }
      if (typeof body.detail === 'string') detail = body.detail
    } catch {
      // Sin JSON: queda el mensaje genérico.
    }
    throw new Error(detail)
  }
  return (await response.json()) as T
}

export function fetchUnknownDigits(): Promise<UnknownDigits> {
  return coreJson<UnknownDigits>('/hud/unknown')
}

/** Guarda el grupo como el dígito indicado; con "" lo descarta. */
export function teachDigit(groupId: string, label: string): Promise<UnknownDigits> {
  return coreJson<UnknownDigits>(`/hud/unknown/${encodeURIComponent(groupId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ label }),
  })
}

export function forgetLearnedDigits(): Promise<UnknownDigits> {
  return coreJson<UnknownDigits>('/hud/learned', { method: 'DELETE' })
}
