// Seguimiento de la build según lo que se ve en la barra del juego: cuántos aldeanos hay y en
// qué edad está la partida. Con eso se calcula qué pasos ya están hechos.

import { hudClockAvailable, type HudState } from './hud'
import { AGES, type Age } from './lines'
import type { TimedStep } from './timing'

// Lecturas seguidas iguales que hacen falta para creer un valor (cada medio segundo: 1,5 s).
export const STABLE_READS = 3

/** Da por buena una lectura solo cuando se repite varias veces seguidas. */
export class Stable<T> {
  private value: T | null = null
  private count = 0
  private readonly needed: number

  constructor(needed = STABLE_READS) {
    this.needed = needed
  }

  update(value: T | null): T | null {
    if (value === null) {
      this.value = null
      this.count = 0
      return null
    }
    if (value === this.value) this.count += 1
    else {
      this.value = value
      this.count = 1
    }
    return this.count >= this.needed ? value : null
  }
}

const AGE_EVENTS: Partial<Record<string, Age>> = { feudal_age: 'feudal', castle_age: 'castle', imperial_age: 'imperial' }

function ageIndex(age: Age): number {
  return AGES.indexOf(age)
}

// Lecturas seguidas del mismo número que hacen falta para cambiar de edad (cada medio segundo: 3 s).
export const AGE_READS = 6
// Para volver a una edad anterior (si una lectura anterior estuvo mal) hace falta mucho más: 15 s.
export const AGE_CORRECTION_READS = 30
// Segundos de partida antes de los cuales no se puede haber llegado a Feudal (lo más rápido ronda los 7 min).
export const EARLIEST_FEUDAL_S = 5 * 60
// Entre dos avances vistos en la partida pasa al menos lo que tarda investigar una edad.
export const MIN_AGE_UP_S = 60

/**
 * Edad de la partida según el número romano del escudo (I, II, III o IV, lo reconoce el núcleo).
 * Cambia recién cuando se llega, no mientras se investiga. Un escudo que no se reconoce no cambia
 * nada; para avanzar el número tiene que verse firme unos segundos y en un momento posible de la
 * partida, y para retroceder (corregir una lectura mala) tiene que verse mucho más tiempo.
 */
export class AgeTracker {
  private candidate: Age | null = null
  private count = 0
  private age: Age | null = null
  // Segundo de partida en que se vio el último avance (null si la edad es la del arranque).
  private advancedAt: number | null = null

  update(hud: HudState | null): Age | null {
    const read = hud?.status === 'reading' ? (hud.age?.age ?? null) : null
    if (read === null) {
      this.candidate = null
      this.count = 0
      return this.age
    }
    if (read === this.candidate) this.count += 1
    else {
      this.candidate = read
      this.count = 1
    }
    const seconds = hudClockAvailable(hud) ? (hud!.clock.seconds as number) : null

    if (this.age === null) {
      // Primera edad que se ve (al abrir el overlay, con la partida empezada o no).
      if (this.count >= AGE_READS) this.age = read
    } else if (ageIndex(read) > ageIndex(this.age)) {
      if (this.count >= AGE_READS && this.plausible(read, seconds)) {
        this.age = read
        this.advancedAt = seconds
      }
    } else if (ageIndex(read) < ageIndex(this.age) && this.count >= AGE_CORRECTION_READS) {
      this.age = read
      this.advancedAt = null
    }
    return this.age
  }

  private plausible(next: Age, seconds: number | null): boolean {
    if (seconds === null) return true
    if (this.age === 'dark' && next === 'feudal' && seconds < EARLIEST_FEUDAL_S) return false
    return this.advancedAt === null || seconds - this.advancedAt >= MIN_AGE_UP_S
  }

  reset(): void {
    this.candidate = null
    this.count = 0
    this.age = null
    this.advancedAt = null
  }
}

/**
 * Cantidad de aldeanos: la leída o, si esos números todavía no se conocen, la población menos
 * las unidades que no son aldeanos (el explorador al principio). Esa diferencia se aprende cada
 * vez que se leen las dos cosas; sin aprenderla, solo se usa en la Alta Edad Media.
 */
export class VillagerEstimate {
  private villagers = new Stable<number>()
  private population = new Stable<number>()
  private offset: number | null = null

  update(hud: HudState | null, age: Age): { count: number | null; estimated: boolean } {
    const reading = hud?.status === 'reading'
    const villagers = this.villagers.update(reading ? hud.villagers : null)
    const population = this.population.update(reading ? (hud.population?.current ?? null) : null)
    if (villagers !== null && population !== null && population >= villagers) this.offset = population - villagers
    if (villagers !== null) return { count: villagers, estimated: false }
    if (population !== null && (this.offset !== null || age === 'dark')) {
      return { count: Math.max(0, population - (this.offset ?? 1)), estimated: true }
    }
    return { count: null, estimated: false }
  }

  reset(): void {
    this.villagers = new Stable<number>()
    this.population = new Stable<number>()
    this.offset = null
  }
}

export interface Evidence {
  villagers: number | null
  age: Age | null
}

/** Si un paso ya está hecho según lo que se ve. */
export function stepDone(step: TimedStep, evidence: Evidence): boolean {
  const { villagers, age } = evidence
  // Todo lo de una edad anterior a la actual ya pasó.
  if (age && ageIndex(age) > ageIndex(step.age)) return true
  const reaches = step.tc ? AGE_EVENTS[step.tc] : undefined
  if (reaches) {
    if (age) return ageIndex(age) >= ageIndex(reaches)
    // Sin ver la edad: mientras se investiga no salen aldeanos, así que dos aldeanos más que el
    // paso quieren decir que la edad ya llegó.
    return villagers !== null && villagers >= step.villagers + 2
  }
  if (villagers === null) return false
  // Telar y mejoras del centro urbano: hecho cuando ya salió otro aldeano después.
  if (step.tc) return villagers > step.villagers
  return villagers >= step.villagers
}

/** Primer paso que todavía no está hecho (el último si ya están todos). */
export function stepFromEvidence(steps: TimedStep[], evidence: Evidence): number {
  if (steps.length === 0) return 0
  const index = steps.findIndex((step) => !stepDone(step, evidence))
  return index === -1 ? steps.length - 1 : index
}
