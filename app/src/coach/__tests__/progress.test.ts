import { describe, expect, it } from 'vitest'

import { buildById } from '../builds'
import { civByKey } from '../gameData'
import type { HudState } from '../hud'
import { AgeTracker, Stable, stepDone, stepFromEvidence, VillagerEstimate } from '../progressTracker'
import { timeline } from '../timing'

const civ = civByKey('franks')!
const steps = timeline(buildById('scouts')!, civ.start_villagers)

function hud(overrides: Partial<HudState> = {}): HudState {
  return {
    status: 'reading',
    message: null,
    clock: { seconds: 100, text: null, speed: 1.7, paused: false, source: 'read' },
    resources: { wood: null, food: null, gold: null, stone: null },
    population: null,
    villagers: null,
    gatherers: { wood: null, food: null, gold: null, stone: null },
    idle: null,
    has_idle: null,
    known_digits: {},
    learned_digits: '',
    frame_age: 0,
    ...overrides,
  }
}

function repeat<T>(times: number, fn: () => T): T {
  let result = fn()
  for (let i = 1; i < times; i++) result = fn()
  return result
}

describe('pasos hechos según lo que se ve', () => {
  const loom = steps.findIndex((s) => s.tc === 'loom')
  const feudal = steps.findIndex((s) => s.tc === 'feudal_age')

  it('sin nada leído no avanza', () => {
    expect(stepFromEvidence(steps, { villagers: null, age: null })).toBe(0)
  })

  it('con los aldeanos marca hechos los pasos y se frena en el telar hasta que sale otro aldeano', () => {
    expect(stepFromEvidence(steps, { villagers: steps[0].villagers - 1, age: null })).toBe(0)
    expect(stepFromEvidence(steps, { villagers: steps[0].villagers, age: null })).toBe(1)
    expect(stepFromEvidence(steps, { villagers: steps[loom].villagers, age: 'dark' })).toBe(loom)
    expect(stepFromEvidence(steps, { villagers: steps[loom].villagers + 1, age: 'dark' })).toBeGreaterThan(loom)
  })

  it('la subida de edad se da por hecha al ver la edad nueva (o dos aldeanos más sin verla)', () => {
    const at = steps[feudal].villagers
    expect(stepDone(steps[feudal], { villagers: at + 5, age: 'dark' })).toBe(false)
    expect(stepDone(steps[feudal], { villagers: at, age: 'feudal' })).toBe(true)
    expect(stepDone(steps[feudal], { villagers: at + 1, age: null })).toBe(false)
    expect(stepDone(steps[feudal], { villagers: at + 2, age: null })).toBe(true)
    // En Feudal, todo lo de la Alta Edad Media ya pasó.
    expect(stepFromEvidence(steps, { villagers: null, age: 'feudal' })).toBeGreaterThan(feudal)
  })
})

describe('lecturas para seguir la build', () => {
  it('un valor vale cuando se repite', () => {
    const stable = new Stable<number>(3)
    expect([stable.update(6), stable.update(60), stable.update(6), stable.update(6), stable.update(6)]).toEqual([
      null,
      null,
      null,
      null,
      6,
    ])
    expect(stable.update(null)).toBeNull()
  })

  it('calcula los aldeanos por la población si no los puede leer', () => {
    const estimate = new VillagerEstimate()
    // En la Alta Edad Media, población menos el explorador.
    expect(repeat(3, () => estimate.update(hud({ population: { current: 8, cap: 15 } }), 'dark'))).toEqual({ count: 7, estimated: true })
    // Si alguna vez lee los dos, aprende la diferencia de verdad.
    repeat(3, () => estimate.update(hud({ population: { current: 12, cap: 20 }, villagers: 10 }), 'feudal'))
    expect(repeat(3, () => estimate.update(hud({ population: { current: 15, cap: 20 } }), 'feudal'))).toEqual({
      count: 13,
      estimated: true,
    })
    // Sin la diferencia aprendida, fuera de la Alta Edad Media no adivina.
    const fresh = new VillagerEstimate()
    expect(repeat(3, () => fresh.update(hud({ population: { current: 15, cap: 20 } }), 'feudal')).count).toBeNull()
  })

  it('reconoce la Alta Edad Media y cuenta cada escudo nuevo como la edad siguiente', () => {
    const tracker = new AgeTracker()
    const emblem = (signature: string, dark: boolean) => hud({ age: { signature, dark } })
    expect(repeat(3, () => tracker.update(emblem('I', true), 'dark'))).toBe('dark')
    expect(tracker.update(emblem('II', false), 'dark')).toBe('dark')
    expect(repeat(2, () => tracker.update(emblem('II', false), 'dark'))).toBe('feudal')
    expect(repeat(3, () => tracker.update(emblem('III', false), 'feudal'))).toBe('castle')
    // Volver a ver uno ya visto no cambia la edad.
    expect(repeat(3, () => tracker.update(emblem('II', false), 'castle'))).toBe('castle')
    // Overlay abierto con la partida empezada: parte de la edad que tenía el overlay.
    const late = new AgeTracker()
    expect(repeat(3, () => late.update(emblem('X', false), 'dark'))).toBe('feudal')
  })
})
