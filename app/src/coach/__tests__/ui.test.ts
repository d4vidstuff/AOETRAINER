import { beforeEach, describe, expect, it } from 'vitest'

import { PAGES, PAGE_GROUPS, pageInfo } from '@/app/navigation'
import { addToHistory, clearHistory, HISTORY_KEY, HISTORY_LIMIT, mainPlayer, readHistory, removeFromHistory } from '@/lib/history'
import type { MatchReport, PlayerReport } from '@/lib/report'

import { buildById } from '../builds'
import { groupByAge } from '../buildView'
import { filterCivs, normalize } from '../civFilter'
import { civByKey, civByName, civs } from '../gameData'
import { pushRecent, toggleFavorite } from '../store'
import { timeline } from '../timing'

// --- almacenamiento simulado (los tests corren en Node) ---

class MemoryStorage {
  data = new Map<string, string>()
  limit = Infinity
  getItem(key: string) {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string) {
    if (value.length > this.limit) throw new Error('QuotaExceededError')
    this.data.set(key, value)
  }
  removeItem(key: string) {
    this.data.delete(key)
  }
}

let storage: MemoryStorage

beforeEach(() => {
  storage = new MemoryStorage()
  ;(globalThis as unknown as { window: unknown }).window = {
    localStorage: storage,
    dispatchEvent: () => true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }
})

function player(overrides: Partial<PlayerReport>): PlayerReport {
  return {
    number: 1,
    name: 'Yo',
    civilization: 'Britons',
    color: 'Blue',
    team: [],
    winner: true,
    eapm: 30,
    is_ai: false,
    profile_id: null,
    is_perspective: false,
    ages: { feudal: { clicked_s: 500, reached_s: 630 }, castle: { clicked_s: null, reached_s: null }, imperial: { clicked_s: null, reached_s: null } },
    villagers_queued_total: 40,
    villagers_queued_before_feudal_click: 22,
    villagers_queued_by_minute: null,
    eco_techs: [],
    ...overrides,
  }
}

function report(duration: number, players: PlayerReport[] = [player({})]): MatchReport {
  return {
    schema_version: 1,
    match: {
      map: 'Arabia',
      duration_s: duration,
      game_type: 'Random Map',
      difficulty: 'Hard',
      has_ai: true,
      speed: 'Normal',
      rated: null,
      completed: true,
      restored: false,
      game_version: 'x',
      save_version: 68.9,
      build_version: null,
      played_at: '2026-12-05T10:00:00Z',
      perspective_number: 1,
      parser: 'aoe2rec',
    },
    players,
    insights: [],
    data_quality: { commands_complete: true, undecoded_commands: 0, warnings: [] },
  }
}

describe('historial de partidas', () => {
  it('guarda la última primero y no repite la misma partida', () => {
    addToHistory({ label: 'a.aoe2record', source: 'file', report: report(600) })
    addToHistory({ label: 'b.aoe2record', source: 'file', report: report(900) })
    addToHistory({ label: 'a.aoe2record', source: 'file', report: report(600) })
    expect(readHistory().map((e) => e.label)).toEqual(['a.aoe2record', 'b.aoe2record'])
  })

  it('respeta el límite y se puede borrar', () => {
    for (let i = 0; i < HISTORY_LIMIT + 5; i += 1) addToHistory({ label: `p${i}`, source: 'file', report: report(i) })
    const entries = readHistory()
    expect(entries).toHaveLength(HISTORY_LIMIT)
    removeFromHistory(entries[0].id)
    expect(readHistory()).toHaveLength(HISTORY_LIMIT - 1)
    clearHistory()
    expect(readHistory()).toEqual([])
  })

  it('si no entra en el almacenamiento descarta las más viejas', () => {
    addToHistory({ label: 'vieja', source: 'file', report: report(1) })
    const size = (storage.getItem(HISTORY_KEY) ?? '').length
    storage.limit = size * 1.5
    addToHistory({ label: 'nueva', source: 'file', report: report(2) })
    expect(readHistory().map((e) => e.label)).toEqual(['nueva'])
  })

  it('ignora datos rotos', () => {
    storage.setItem(HISTORY_KEY, '{roto')
    expect(readHistory()).toEqual([])
  })

  it('el jugador principal es el de la perspectiva, o el primer humano', () => {
    const me = player({ name: 'Yo', is_perspective: true, number: 2 })
    expect(mainPlayer(report(1, [player({ name: 'IA', is_ai: true }), me]))?.name).toBe('Yo')
    expect(mainPlayer(report(1, [player({ name: 'IA', is_ai: true }), player({ name: 'Humano', number: 2 })]))?.name).toBe('Humano')
  })
})

describe('buscador de civilizaciones', () => {
  it('busca sin tildes, en español o inglés', () => {
    expect(normalize('Bizantinos Á')).toBe('bizantinos a')
    expect(filterCivs(civs, 'britons', null).map((c) => c.key)).toContain('britons')
    expect(filterCivs(civs, 'BRÍTANOS', null).map((c) => c.key)).toContain('britons')
  })

  it('filtra por tipo', () => {
    const cavalry = filterCivs(civs, '', 'cavalry')
    expect(cavalry.length).toBeGreaterThan(3)
    expect(cavalry.every((c) => c.tags.includes('cavalry'))).toBe(true)
    expect(filterCivs(civs, 'zzz', null)).toEqual([])
  })

  it('reconoce la civilización de una replay por su nombre en inglés', () => {
    expect(civByName('Lithuanians')?.key).toBe('lithuanians')
    expect(civByName('spanish')?.key).toBe('spanish')
    expect(civByName('Nadie')).toBeNull()
  })

  it('favoritas y recientes', () => {
    expect(toggleFavorite(['a'], 'b')).toEqual(['a', 'b'])
    expect(toggleFavorite(['a', 'b'], 'a')).toEqual(['b'])
    expect(pushRecent(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c'])
    expect(pushRecent(['1', '2', '3', '4', '5', '6'], '7')).toEqual(['7', '1', '2', '3', '4', '5'])
  })
})

describe('build por edades', () => {
  it('agrupa pasos consecutivos de la misma edad sin perder ninguno', () => {
    const civ = civByKey('franks')!
    const steps = timeline(buildById('fc_knights')!, civ.start_villagers)
    const groups = groupByAge(steps)
    expect(groups.map((g) => g.age)).toEqual(['dark', 'feudal', 'castle'])
    expect(groups.flatMap((g) => g.steps)).toHaveLength(steps.length)
  })
})

describe('secciones', () => {
  it('cada sección tiene grupo e icono del juego', () => {
    const groups = new Set(PAGE_GROUPS.map((g) => g.id))
    for (const page of PAGES) {
      expect(groups.has(page.group)).toBe(true)
      expect(page.icon).toMatch(/^game\/(buildings|units|techs)\/\d+\.png$/)
    }
    expect(pageInfo('history').title).toBe('Historial')
  })
})
