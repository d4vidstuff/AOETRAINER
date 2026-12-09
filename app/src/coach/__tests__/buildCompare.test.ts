import { describe, expect, it } from 'vitest'

import type { PlayerReport } from '@/lib/report'

import { compareBuild, rankBuilds, worstVillagerStretch } from '../buildCompare'
import { buildById } from '../builds'
import { civByKey, gameData } from '../gameData'
import { timeline } from '../timing'

const franks = civByKey('franks')!
const scouts = buildById('scouts')!
const ideal = Object.fromEntries(timeline(scouts, 3).flatMap((s) => s.icons.map((i) => [i, s.idealSeconds])).reverse())

function player(overrides: Partial<PlayerReport> = {}): PlayerReport {
  return {
    number: 1,
    name: 'Yo',
    civilization: 'Franks',
    color: 'Blue',
    team: [1],
    winner: true,
    eapm: 30,
    is_ai: false,
    profile_id: null,
    is_perspective: true,
    ages: {
      feudal: { clicked_s: ideal['tech:feudal_age'] + 20, reached_s: ideal['tech:feudal_age'] + 150 },
      castle: { clicked_s: null, reached_s: null },
      imperial: { clicked_s: null, reached_s: null },
    },
    villagers_queued_total: 30,
    villagers_queued_before_feudal_click: 17,
    villagers_queued_by_minute: [2, 4, 7, 9, 11, 13, 15, 17, 17, 17, 19, 21],
    eco_techs: [],
    production: [{ unit_id: gameData.units.scout.id, category: 'cavalry', count: 6, first_s: ideal['building:stable'] + 400 }],
    buildings: [
      { building_id: gameData.buildings.lumber_camp.id, count: 2, first_s: ideal['building:lumber_camp'] + 10 },
      { building_id: gameData.buildings.mill.id, count: 1, first_s: ideal['building:mill'] },
      { building_id: gameData.buildings.barracks.id, count: 1, first_s: ideal['building:barracks'] + 30 },
      { building_id: gameData.buildings.stable.id, count: 1, first_s: ideal['building:stable'] + 40 },
    ],
    research: [{ tech_id: gameData.techs.loom.id, time_s: ideal['tech:loom'] }],
    ...overrides,
  }
}

describe('replay contra build', () => {
  it('marca lo que llegó tarde respecto de tu ritmo y lo que no hiciste', () => {
    const cmp = compareBuild(scouts, player(), franks, 1200)
    const by = Object.fromEntries(cmp.milestones.map((m) => [m.icon, m]))
    expect(by['tech:feudal_age'].status).toBe('on_time')
    expect(by['building:lumber_camp'].status).toBe('on_time')
    // El establo 40 s tarde, con el clic a Feudal 20 s tarde: a tu ritmo, a tiempo.
    expect(by['building:stable'].behindPace).toBe(20)
    expect(by['building:stable'].status).toBe('on_time')
    // Los exploradores salen casi 7 minutos después de lo que pide la build.
    expect(by['line:light_cav'] ?? by['unit:scout']).toBeDefined()
    const scoutsRow = cmp.milestones.find((m) => m.kind === 'unit')!
    expect(scoutsRow.status).toBe('late')
    // Sin granjas en la replay y con la partida bien pasada: "no lo hiciste".
    expect(by['building:farm'].status).toBe('missing')
    expect(cmp.summary.some((l) => l.startsWith('No hiciste:') && l.includes('Granja'))).toBe(true)
    expect(cmp.summary[0]).toContain('Edad Feudal: clic')
  })

  it('sin el detalle de la replay compara solo edades y aldeanos', () => {
    const cmp = compareBuild(scouts, player({ research: undefined, buildings: undefined, production: null }), franks, 1200)
    expect(cmp.detailed).toBe(false)
    expect(cmp.milestones.every((m) => m.kind === 'age')).toBe(true)
    expect(cmp.summary.at(-1)).toContain('solo se comparan los clics de edad')
  })

  it('una partida corta no cuenta como "no lo hiciste"', () => {
    const cmp = compareBuild(scouts, player(), franks, 300)
    expect(cmp.milestones.filter((m) => m.ideal > 300).every((m) => m.status !== 'missing')).toBe(true)
  })

  it('encuentra el tramo en que más te atrasaste en aldeanos', () => {
    const rows = (you: number[]) => you.map((v, i) => ({ minute: i + 1, build: 4 + 2 * (i + 1), you: v }))
    expect(worstVillagerStretch(rows([6, 8, 10, 10, 10, 16]))).toEqual({ from: 3, to: 5, lost: 4 })
    // Si ibas adelantado y la ventaja se achica, no es atraso.
    expect(worstVillagerStretch(rows([12, 14, 16, 16, 16, 18]))).toBeNull()
  })

  it('elige primero la build que más se parece a lo que jugaste', () => {
    const ranked = rankBuilds(player(), franks, 1200)
    expect(ranked[0].id).toBe('scouts')
  })
})
