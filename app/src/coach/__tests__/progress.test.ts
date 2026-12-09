import { describe, expect, it } from 'vitest'

import { buildById } from '../builds'
import { civByKey } from '../gameData'
import type { HudState } from '../hud'
import type { Age } from '../lines'
import { AGE_CORRECTION_READS, AGE_READS, AgeTracker, EARLIEST_FEUDAL_S, MIN_AGE_UP_S, Stable, stepDone, stepFromEvidence, VillagerEstimate } from '../progressTracker'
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

  describe('edad por el número del escudo', () => {
    const ROMAN: Record<Age, string> = { dark: 'I', feudal: 'II', castle: 'III', imperial: 'IV' }
    const emblem = (age: Age | null, seconds = 600) =>
      hud({
        age: { numeral: age ? ROMAN[age] : null, age, strokes: null },
        clock: { seconds, text: null, speed: 1.7, paused: false, source: 'read' },
      })

    it('cambia de edad recién cuando el número se ve firme', () => {
      const tracker = new AgeTracker()
      expect(repeat(AGE_READS - 1, () => tracker.update(emblem('dark', 60)))).toBeNull()
      expect(tracker.update(emblem('dark', 61))).toBe('dark')
      expect(repeat(AGE_READS - 1, () => tracker.update(emblem('feudal', 600)))).toBe('dark')
      expect(tracker.update(emblem('feudal', 601))).toBe('feudal')
      expect(repeat(AGE_READS, () => tracker.update(emblem('castle', 1000)))).toBe('castle')
    })

    it('un escudo que no se reconoce no cambia la edad', () => {
      const tracker = new AgeTracker()
      repeat(AGE_READS, () => tracker.update(emblem('dark', 60)))
      // Antes cualquier dibujo distinto (más oscuro, tapado) contaba como la edad siguiente.
      expect(repeat(50, () => tracker.update(emblem(null, 120)))).toBe('dark')
      expect(tracker.update(hud({ status: 'no_game' }))).toBe('dark')
    })

    it('una lectura suelta en medio no corta ni adelanta', () => {
      const tracker = new AgeTracker()
      repeat(AGE_READS, () => tracker.update(emblem('dark', 400)))
      for (let i = 0; i < 20; i++) {
        tracker.update(emblem('dark', 400))
        tracker.update(emblem('feudal', 400))
      }
      expect(tracker.update(emblem('dark', 400))).toBe('dark')
    })

    it('no acepta Feudal antes de los 5 minutos ni dos avances seguidos', () => {
      const tracker = new AgeTracker()
      repeat(AGE_READS, () => tracker.update(emblem('dark', 60)))
      expect(repeat(20, () => tracker.update(emblem('feudal', EARLIEST_FEUDAL_S - 30)))).toBe('dark')
      expect(tracker.update(emblem('feudal', EARLIEST_FEUDAL_S))).toBe('feudal')
      expect(repeat(20, () => tracker.update(emblem('castle', EARLIEST_FEUDAL_S + 10)))).toBe('feudal')
      expect(tracker.update(emblem('castle', EARLIEST_FEUDAL_S + MIN_AGE_UP_S))).toBe('castle')
    })

    it('con el overlay abierto a mitad de partida parte de la edad que ve', () => {
      const tracker = new AgeTracker()
      expect(repeat(AGE_READS, () => tracker.update(emblem('castle', 20)))).toBe('castle')
      // Empire Wars arranca en Feudal: tampoco hace falta esperar.
      const wars = new AgeTracker()
      expect(repeat(AGE_READS, () => wars.update(emblem('feudal', 5)))).toBe('feudal')
    })

    it('retrocede solo si la edad anterior se ve mucho tiempo (corrige una lectura mala)', () => {
      const tracker = new AgeTracker()
      repeat(AGE_READS, () => tracker.update(emblem('castle', 900)))
      expect(repeat(AGE_CORRECTION_READS - 1, () => tracker.update(emblem('feudal', 900)))).toBe('castle')
      expect(tracker.update(emblem('feudal', 901))).toBe('feudal')
      tracker.reset()
      expect(tracker.update(emblem('dark', 5))).toBeNull()
    })
  })
})
