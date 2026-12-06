import { describe, expect, it } from 'vitest'

import { BUILDS, buildById } from '../builds'
import { attackAdvice } from '../counters'
import { civByKey, civs, gameData } from '../gameData'
import { resolveLine } from '../lines'
import { isAvailable, personalize, strategiesFor, tierFor, TIERS } from '../strategies'
import {
  delta,
  formatClock,
  gameSeconds,
  idealVillagersAt,
  pauseClock,
  resetClock,
  setClock,
  startClock,
  timeline,
} from '../timing'

const franks = civByKey('franks')!
const britons = civByKey('britons')!
const aztecs = civByKey('aztecs')!
const chinese = civByKey('chinese')!

describe('datos del juego', () => {
  it('tiene las 56 civilizaciones con icono, nombre en español y bonus', () => {
    expect(civs).toHaveLength(56)
    for (const civ of civs) {
      expect(civ.name).toBeTruthy()
      expect(civ.icon).toMatch(/^game\/civs\/.+\.png$/)
      expect(civ.bonuses.length).toBe(civ.bonuses_en.length)
    }
  })

  it('usa los tiempos reales del juego', () => {
    expect(gameData.units.villager.train_time).toBe(25)
    expect(gameData.techs.loom.research_time).toBe(25)
    expect(gameData.techs.feudal_age.research_time).toBe(130)
    expect(gameData.techs.castle_age.research_time).toBe(160)
  })

  it('aldeanos iniciales según el bonus oficial', () => {
    expect(chinese.start_villagers).toBe(6)
    expect(civByKey('mayans')!.start_villagers).toBe(4)
    expect(franks.start_villagers).toBe(3)
  })
})

describe('tiempos ideales', () => {
  it('21 de población a Feudal: clic a las 7:30 con producción perfecta', () => {
    const steps = timeline(buildById('scouts')!, 3)
    const click = steps.find((s) => s.tc === 'feudal_age')!
    expect(click.idealSeconds).toBe(450)
    const firstFeudal = steps.find((s) => s.age === 'feudal')!
    expect(firstFeudal.idealSeconds).toBe(450 + 130)
  })

  it('27+2 a Castillos: clic a Feudal 10:00 y a Castillos 13:00', () => {
    const steps = timeline(buildById('fc_boom')!, 3)
    expect(steps.find((s) => s.tc === 'feudal_age')!.idealSeconds).toBe(600)
    expect(steps.find((s) => s.tc === 'castle_age')!.idealSeconds).toBe(780)
  })

  it('los chinos empiezan con más aldeanos y llegan antes', () => {
    const steps = timeline(buildById('scouts')!, chinese.start_villagers)
    expect(steps.find((s) => s.tc === 'feudal_age')!.idealSeconds).toBe((20 - 6) * 25 + 25)
  })

  it('aldeanos ideales: el centro urbano se frena mientras investiga', () => {
    const steps = timeline(buildById('scouts')!, 3)
    expect(idealVillagersAt(steps, 3, 0)).toBe(3)
    expect(idealVillagersAt(steps, 3, 425)).toBe(20)
    // Durante Telar y Feudal no hay aldeanos nuevos.
    expect(idealVillagersAt(steps, 3, 500)).toBe(20)
    expect(idealVillagersAt(steps, 3, 579)).toBe(20)
    expect(idealVillagersAt(steps, 3, 605)).toBe(21)
  })

  it('los pasos están ordenados por aldeanos y edad', () => {
    const order = { dark: 0, feudal: 1, castle: 2, imperial: 3 }
    for (const build of BUILDS) {
      for (let i = 1; i < build.steps.length; i++) {
        expect(build.steps[i].villagers).toBeGreaterThanOrEqual(build.steps[i - 1].villagers)
        expect(order[build.steps[i].age]).toBeGreaterThanOrEqual(order[build.steps[i - 1].age])
      }
      expect(build.steps.some((s) => s.tc === 'feudal_age')).toBe(true)
    }
  })

  it('todos los iconos de las builds existen en los datos', () => {
    for (const build of BUILDS) {
      for (const icon of [...build.steps.flatMap((s) => s.icons), ...build.checklist.flatMap((c) => c.icons)]) {
        const [kind, key] = icon.split(':')
        if (kind === 'unit') expect(gameData.units[key], icon).toBeTruthy()
        if (kind === 'tech') expect(gameData.techs[key], icon).toBeTruthy()
        if (kind === 'building') expect(gameData.buildings[key], icon).toBeTruthy()
      }
    }
  })
})

describe('reloj de partida', () => {
  it('corre a velocidad Normal (1.7) y se pausa', () => {
    let clock = resetClock({ running: false, baseGameSeconds: 0, startedAt: null, speed: 1.7 })
    clock = startClock(clock, 1000)
    expect(gameSeconds(clock, 11000)).toBeCloseTo(17)
    clock = pauseClock(clock, 11000)
    expect(gameSeconds(clock, 50000)).toBeCloseTo(17)
    clock = setClock(clock, 120, 50000)
    expect(gameSeconds(clock, 60000)).toBe(120)
  })

  it('formatea y compara contra el objetivo', () => {
    expect(formatClock(450)).toBe('7:30')
    expect(formatClock(-15)).toBe('-0:15')
    expect(delta(500, 450, 30)).toBe(20)
  })
})

describe('estrategias por civilización', () => {
  it('todas las civilizaciones tienen al menos 3 estrategias', () => {
    for (const civ of civs) {
      expect(strategiesFor(civ).length, civ.key).toBeGreaterThanOrEqual(3)
    }
  })

  it('los francos priorizan caballería', () => {
    const ids = strategiesFor(franks).map((s) => s.build.id)
    expect(ids.slice(0, 2)).toEqual(expect.arrayContaining(['scouts', 'fc_knights']))
  })

  it('los britanos priorizan arqueros', () => {
    expect(strategiesFor(britons)[0].build.id).toBe('archers')
  })

  it('los aztecas no pueden abrir con exploradores pero sí con águilas', () => {
    const ids = strategiesFor(aztecs).map((s) => s.build.id)
    expect(ids).not.toContain('scouts')
    expect(ids).not.toContain('fc_knights')
    expect(ids).toContain('eagles')
  })

  it('reparte las estrategias en tiers: la mejor es S y las que no encajan, D', () => {
    expect(tierFor(5, 5)).toBe('S')
    expect(tierFor(4, 5)).toBe('A')
    expect(tierFor(2, 5)).toBe('B')
    expect(tierFor(0, 5)).toBe('C')
    expect(tierFor(-1, 5)).toBe('D')
    for (const civ of civs) {
      const list = strategiesFor(civ)
      expect(list[0].tier, civ.key).toBe('S')
      for (let i = 1; i < list.length; i++) {
        expect(TIERS.indexOf(list[i].tier)).toBeGreaterThanOrEqual(TIERS.indexOf(list[i - 1].tier))
      }
    }
  })

  it('las builds nuevas aparecen solo si la civilización tiene las unidades', () => {
    const ids = (key: string) => strategiesFor(civByKey(key)!).map((s) => s.build.id)
    expect(ids('saracens')).toContain('fc_camels')
    expect(ids('franks')).not.toContain('fc_camels')
    expect(ids('khmer')).toContain('fc_elephants')
    expect(ids('franks')).not.toContain('fc_elephants')
    expect(ids('aztecs')).toContain('fc_monks')
    expect(ids('britons')).toContain('trush')
    expect(ids('turks')).toContain('fast_imperial')
    expect(ids('magyars')).toContain('scouts_archers')
  })

  it('Imperial rápido llega a Imperial después de Castillos', () => {
    const steps = timeline(buildById('fast_imperial')!, 3)
    const castle = steps.find((s) => s.tc === 'castle_age')!
    const imperial = steps.find((s) => s.tc === 'imperial_age')!
    expect(imperial.idealSeconds).toBeGreaterThan(castle.idealSeconds)
  })

  it('personaliza los nombres de unidades', () => {
    expect(personalize('{heavy_cav} y {unique}', franks)).toBe('Jinete y Lanzador de hachas')
    const wei = civByKey('wei')!
    expect(personalize('{heavy_cav}', wei)).toBe('Caballería Hei Guang')
    expect(isAvailable(buildById('fc_knights')!, wei)).toBe(true)
  })
})

describe('¿con qué ataco?', () => {
  it('contra una civ de arqueros en Feudal recomienda algo que les gane', () => {
    const advice = attackAdvice(franks, britons, 'feudal')
    expect(advice.recommendations.length).toBeGreaterThan(0)
    expect(['light_cav', 'skirm', 'eagle']).toContain(advice.recommendations[0].line)
    expect(advice.threats.map((t) => t.line)).toContain('archer')
  })

  it('en Castillos los francos contra britanos van a caballería pesada', () => {
    const advice = attackAdvice(franks, britons, 'castle')
    expect(advice.recommendations[0].line).toBe('heavy_cav')
  })

  it('sin rival elegido recomienda según la propia civ', () => {
    const advice = attackAdvice(britons, null, 'castle')
    expect(advice.recommendations[0].line).toBe('archer')
    expect(advice.threats).toEqual([])
  })

  it('nunca recomienda unidades que la civ no tiene', () => {
    for (const civ of civs) {
      for (const age of ['feudal', 'castle', 'imperial'] as const) {
        for (const rec of attackAdvice(civ, britons, age).recommendations) {
          expect(civ.units, `${civ.key} ${rec.unit}`).toContain(rec.unit)
          expect(resolveLine(civ, rec.line)).not.toBeNull()
        }
      }
    }
  })
})
