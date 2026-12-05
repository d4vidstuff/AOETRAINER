import type { Build, BuildStep, TcEvent } from './builds'
import { researchTime, VILLAGER_TRAIN_SECONDS } from './gameData'

// Reloj de partida y tiempos ideales.
//
// Tiempo ideal de un paso = aldeanos producidos desde el inicio × 25 s
// + las investigaciones del centro urbano que lo frenaron antes (Telar, edades, Carretilla).
// Es el máximo teórico con producción continua; los jugadores reales llegan algo después,
// por eso el overlay compara contra el ideal más una tolerancia según el nivel elegido.

export const GAME_SPEEDS = [
  { value: 1.0, label: 'Lenta (1.0)' },
  { value: 1.5, label: 'Casual (1.5)' },
  { value: 1.7, label: 'Normal (1.7)' },
  { value: 2.0, label: 'Rápida (2.0)' },
] as const

export const LEVELS = [
  { value: 0, label: 'Ideal (sin margen)' },
  { value: 30, label: 'Avanzado (+0:30)' },
  { value: 60, label: 'Intermedio (+1:00)' },
  { value: 120, label: 'Principiante (+2:00)' },
] as const

const TC_TECH: Record<TcEvent, string> = {
  loom: 'loom',
  feudal_age: 'feudal_age',
  castle_age: 'castle_age',
  imperial_age: 'imperial_age',
  wheelbarrow: 'wheelbarrow',
  hand_cart: 'hand_cart',
}

export function tcEventSeconds(event: TcEvent): number {
  return researchTime(TC_TECH[event])
}

export interface TimedStep extends BuildStep {
  index: number
  idealSeconds: number
}

export function timeline(build: Build, startVillagers: number): TimedStep[] {
  let delay = 0
  return build.steps.map((step, index) => {
    const produced = Math.max(0, step.villagers - startVillagers)
    const idealSeconds = produced * VILLAGER_TRAIN_SECONDS + delay
    if (step.tc) delay += tcEventSeconds(step.tc)
    return { ...step, index, idealSeconds }
  })
}

// Aldeanos que tendrías en el segundo t produciendo sin parar y siguiendo la build.
export function idealVillagersAt(steps: TimedStep[], startVillagers: number, seconds: number): number {
  // El centro urbano no produce aldeanos mientras investiga.
  let busy = 0
  for (const step of steps) {
    if (!step.tc) continue
    const start = step.idealSeconds
    const end = start + tcEventSeconds(step.tc)
    busy += Math.max(0, Math.min(seconds, end) - start)
  }
  const productive = Math.max(0, seconds - busy)
  return startVillagers + Math.floor(productive / VILLAGER_TRAIN_SECONDS)
}

export function formatClock(seconds: number): string {
  const sign = seconds < 0 ? '-' : ''
  const total = Math.floor(Math.abs(seconds))
  const minutes = Math.floor(total / 60)
  const secs = total % 60
  return `${sign}${minutes}:${String(secs).padStart(2, '0')}`
}

// Tiempo de juego a partir del reloj real: el juego en velocidad Normal corre 1.7 veces más rápido.
export interface ClockState {
  running: boolean
  // Segundos de juego acumulados hasta la última pausa.
  baseGameSeconds: number
  // Momento real (ms) en que se reanudó.
  startedAt: number | null
  speed: number
}

export function gameSeconds(clock: ClockState, now: number): number {
  if (!clock.running || clock.startedAt === null) return clock.baseGameSeconds
  return clock.baseGameSeconds + ((now - clock.startedAt) / 1000) * clock.speed
}

export function startClock(clock: ClockState, now: number): ClockState {
  if (clock.running) return clock
  return { ...clock, running: true, startedAt: now }
}

export function pauseClock(clock: ClockState, now: number): ClockState {
  if (!clock.running) return clock
  return { ...clock, running: false, startedAt: null, baseGameSeconds: gameSeconds(clock, now) }
}

export function resetClock(clock: ClockState): ClockState {
  return { ...clock, running: false, startedAt: null, baseGameSeconds: 0 }
}

export function setClock(clock: ClockState, seconds: number, now: number): ClockState {
  return { ...clock, baseGameSeconds: Math.max(0, seconds), startedAt: clock.running ? now : null }
}

export function setSpeed(clock: ClockState, speed: number, now: number): ClockState {
  return { ...clock, speed, baseGameSeconds: gameSeconds(clock, now), startedAt: clock.running ? now : null }
}

// Diferencia contra el objetivo: positivo = atrasado.
export function delta(nowSeconds: number, idealSeconds: number, tolerance: number): number {
  return nowSeconds - (idealSeconds + tolerance)
}
