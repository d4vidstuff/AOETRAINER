// Seguimiento de la build según lo que se ve en la barra del juego: cuántos aldeanos hay y en
// qué edad está la partida. Con eso se calcula qué pasos ya están hechos.

import type { HudState } from './hud'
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

/**
 * Edad de la partida según el escudo con el número romano. El "I" de la Alta Edad Media se
 * reconoce; cada escudo nuevo que aparece después es la edad siguiente (cambia recién cuando
 * se llega, no mientras se investiga).
 */
export class AgeTracker {
  private stable = new Stable<string>()
  private seen: string[] = []
  private age: Age | null = null

  update(hud: HudState | null, fallback: Age): Age | null {
    const emblem = hud?.status === 'reading' ? hud.age : undefined
    const signature = this.stable.update(emblem?.signature ?? null)
    if (!signature || !emblem) return this.age
    if (emblem.dark) {
      this.seen = [signature]
      this.age = 'dark'
    } else if (!this.seen.includes(signature)) {
      if (this.seen.length === 0) {
        // Se abrió el overlay con la partida empezada: se parte de la edad que tiene el overlay.
        this.age = fallback === 'dark' ? 'feudal' : fallback
      } else {
        this.age = AGES[Math.min(AGES.length - 1, ageIndex(this.age ?? 'dark') + 1)]
      }
      this.seen.push(signature)
    }
    return this.age
  }

  reset(): void {
    this.stable = new Stable<string>()
    this.seen = []
    this.age = null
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
