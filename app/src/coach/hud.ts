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
  known_digits: Record<string, string>
  learned_digits: string
  frame_age: number | null
}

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

/** Consulta la lectura cada medio segundo mientras `enabled` sea verdadero. */
export function useHud(enabled: boolean, speedHint: number | null, intervalMs = 500): HudState | null {
  const [state, setState] = useState<HudState | null>(null)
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
      setState(next)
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
  speech: string
  level: 'warning' | 'danger' | 'info'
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
      alerts.push({ key: 'house', text: '¡Sin población! Hacé casas ya', speech: 'Sin población. Hacé casas.', level: 'danger' })
    } else if (free <= 2) {
      const text = free === 1 ? 'Queda 1 lugar de población: hacé una casa' : `Quedan ${free} lugares de población: hacé una casa`
      alerts.push({ key: 'house', text, speech: 'Hacé una casa.', level: 'warning' })
    }
  }

  const housed = hud.population !== null && hud.population.current >= hud.population.cap
  const idleFor = context.tcIdleSeconds ?? null
  if (enabled.tcIdle && !housed && idleFor !== null && idleFor >= tcIdleLimit(context.step)) {
    alerts.push({
      key: 'tcIdle',
      text: `Centro urbano sin producir hace ${Math.floor(idleFor)} s`,
      speech: 'Centro urbano inactivo.',
      level: 'danger',
    })
  }

  if (enabled.idle && hud.has_idle) {
    const count = hud.idle && hud.idle > 1 ? `${hud.idle} aldeanos ociosos` : 'Aldeano ocioso'
    alerts.push({ key: 'idle', text: count, speech: hud.idle && hud.idle > 1 ? `${hud.idle} aldeanos ociosos.` : 'Aldeano ocioso.', level: 'warning' })
  }

  const ageUp = context.step?.tc && context.step.tc in AGE_UP_COST ? AGE_UP_COST[context.step.tc as keyof typeof AGE_UP_COST] : null
  if (enabled.ageUp && ageUp) {
    const food = hud.resources.food
    const gold = hud.resources.gold
    if (food !== null && food >= ageUp.food && (ageUp.gold === 0 || (gold !== null && gold >= ageUp.gold))) {
      alerts.push({ key: 'ageUp', text: `Ya podés subir a ${ageUp.next}`, speech: `Subí a ${ageUp.next}.`, level: 'info' })
    }
  }

  if (enabled.floating) {
    const limit = FLOATING_LIMIT[context.age]
    const saving = ageUp ? new Set<ResourceKey>(ageUp.gold ? ['food', 'gold'] : ['food']) : new Set<ResourceKey>()
    const floating = (Object.keys(RESOURCE_LABELS) as ResourceKey[]).filter((key) => {
      const value = hud.resources[key]
      return !saving.has(key) && value !== null && value >= limit
    })
    if (floating.length > 0) {
      const names = floating.map((key) => RESOURCE_LABELS[key].toLowerCase()).join(' y ')
      alerts.push({ key: 'floating', text: `Te sobra ${names}: gastalo`, speech: `Te sobra ${names}.`, level: 'info' })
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

/**
 * Mide cuánto tiempo de juego pasó sin que suban los aldeanos (o la población, si los
 * aldeanos todavía no se pueden leer). Usa el reloj del juego, así que en pausa no avanza.
 */
export class TcIdleTracker {
  private source: 'villagers' | 'population' | null = null
  private count: number | null = null
  private since: number | null = null

  update(hud: HudState | null): number | null {
    if (!hud || hud.status !== 'reading' || hud.clock.seconds === null) return null
    const now = hud.clock.seconds
    const source = hud.villagers !== null ? 'villagers' : hud.population ? 'population' : null
    const value = source === 'villagers' ? hud.villagers : (hud.population?.current ?? null)
    if (source === null || value === null) return this.since === null ? null : Math.max(0, now - this.since)
    // Primera lectura, otra fuente o el reloj volvió atrás (partida nueva): se empieza de cero.
    if (this.since === null || this.source !== source || now < this.since - 5) {
      this.source = source
      this.count = value
      this.since = now
      return 0
    }
    if (this.count !== null && value > this.count) this.since = now
    this.count = value
    return Math.max(0, now - this.since)
  }

  reset(): void {
    this.source = null
    this.count = null
    this.since = null
  }
}

// --- Avance automático de la build ---

/**
 * Paso al que corresponde la cantidad de aldeanos leída. Solo avanza (nunca vuelve) y
 * se detiene en los pasos del centro urbano (telar, subir de edad...), que se confirman
 * a mano porque no se pueden ver en la barra.
 */
export function autoStep(steps: TimedStep[], current: number, villagers: number | null): number {
  if (villagers === null) return current
  let index = current
  while (index < steps.length - 1 && !steps[index].tc && steps[index].villagers <= villagers) index += 1
  return index
}

// --- Enseñar los números que no conoce (ventana principal) ---

export interface UnknownGroup {
  id: string
  font: 'big' | 'small' | 'clock'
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
}

export const FONT_LABELS: Record<UnknownGroup['font'], string> = {
  big: 'Recursos y población',
  clock: 'Reloj',
  small: 'Aldeanos (números chicos)',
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
