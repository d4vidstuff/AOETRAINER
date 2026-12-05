import { describe, expect, it } from 'vitest'

import { formatBytes, formatEta, readEvents, type ChatEvent } from '@/lib/coachApi'
import { parseBlocks } from '@/lib/markdown'
import {
  filterMatches,
  guessCountry,
  mergeMatches,
  NO_FILTERS,
  regionOf,
  teamsOf,
  timeAgo,
  toCommunity,
  type MatchPlayer,
  type SearchMatch,
} from '@/lib/search'

function player(id: number, civ: string, team: number, won: boolean | null = null): MatchPlayer {
  return {
    profile_id: id,
    name: `p${id}`,
    civ,
    civ_name: civ,
    rating: 1000 + id,
    rating_diff: won ? 12 : -12,
    won,
    team,
    country: 'ar',
    color: null,
    verified: false,
  }
}

function match(id: number, overrides: Partial<SearchMatch> = {}): SearchMatch {
  return {
    match_id: id,
    started_at: `2026-12-0${id}T10:00:00.000Z`,
    finished_at: `2026-12-0${id}T10:30:00.000Z`,
    leaderboard: 'rm_1v1',
    leaderboard_name: '1v1 Random Map',
    map: 'Arabia',
    server: 'brazilsouth',
    speed: 'Normal',
    avg_rating: 1500,
    players: [player(1, 'franks', 1, true), player(2, 'mayans', 2, false)],
    ...overrides,
  }
}

describe('regiones de los servidores', () => {
  it.each([
    ['brazilsouth', 'south_america'],
    ['eastus', 'north_america'],
    ['westus2', 'north_america'],
    ['ukwest', 'europe'],
    ['westeurope', 'europe'],
    ['southeastasia', 'asia'],
    ['koreacentral', 'asia'],
    ['westindia', 'asia'],
    ['australiasoutheast', 'oceania'],
    ['uaenorth', 'africa_middle_east'],
  ])('%s → %s', (server, region) => {
    expect(regionOf(server)).toBe(region)
  })

  it('devuelve null si no hay servidor o no se reconoce', () => {
    expect(regionOf(null)).toBeNull()
    expect(regionOf('marte')).toBeNull()
  })
})

describe('filtros de partidas', () => {
  const list = [
    match(1),
    match(2, { map: 'Arena', server: 'westeurope', avg_rating: 2100 }),
    match(3, { players: [player(3, 'britons', 1), player(4, 'franks', 2)], avg_rating: 900 }),
  ]

  it('sin filtros devuelve todo', () => {
    expect(filterMatches(list, NO_FILTERS)).toHaveLength(3)
  })

  it('filtra por civ, mapa, región y ELO', () => {
    expect(filterMatches(list, { ...NO_FILTERS, civ: 'franks' }).map((m) => m.match_id)).toEqual([1, 2, 3])
    expect(filterMatches(list, { ...NO_FILTERS, civ: 'britons' }).map((m) => m.match_id)).toEqual([3])
    expect(filterMatches(list, { ...NO_FILTERS, map: 'Arena' }).map((m) => m.match_id)).toEqual([2])
    expect(filterMatches(list, { ...NO_FILTERS, region: 'europe' }).map((m) => m.match_id)).toEqual([2])
    expect(filterMatches(list, { ...NO_FILTERS, minElo: 1000, maxElo: 2000 }).map((m) => m.match_id)).toEqual([1])
  })

  it('une listas sin repetir y ordena de la más nueva a la más vieja', () => {
    const merged = mergeMatches([match(1), match(3)], [match(3), match(2)])
    expect(merged.map((m) => m.match_id)).toEqual([3, 2, 1])
  })

  it('agrupa los jugadores por equipo', () => {
    const teams = teamsOf(match(1, { players: [player(1, 'a', 2), player(2, 'b', 1), player(3, 'c', 2)] }))
    expect(teams.map((t) => t.map((p) => p.profile_id))).toEqual([[2], [1, 3]])
  })

  it('adapta la partida al análisis online', () => {
    const m = match(1)
    const { match: adapted, player: who } = toCommunity(m, m.players[1])
    expect(adapted.match_id).toBe(1)
    expect(adapted.map).toBe('Arabia')
    expect(adapted.duration_s).toBe(1800)
    expect(who).toMatchObject({ profile_id: 2, name: 'p2' })
  })
})

describe('textos de la búsqueda', () => {
  it('dice hace cuánto se jugó', () => {
    const now = Date.parse('2026-12-05T12:00:00Z')
    expect(timeAgo('2026-12-05T11:30:00Z', now)).toBe('hace 30 min')
    expect(timeAgo('2026-12-05T07:00:00Z', now)).toBe('hace 5 h')
    expect(timeAgo('2026-12-04T12:00:00Z', now)).toBe('hace 1 día')
    expect(timeAgo('2026-12-01T12:00:00Z', now)).toBe('hace 4 días')
  })

  it('adivina el país por la zona horaria', () => {
    expect(guessCountry('America/Argentina/Buenos_Aires')).toBe('ar')
    expect(guessCountry('America/Santiago')).toBe('cl')
    expect(guessCountry('Pacific/Fiji')).toBeNull()
  })
})

describe('coach con IA', () => {
  it('arma bloques de Markdown simples', () => {
    const blocks = parseBlocks('## Plan\nHacé **aldeanos**.\nSin parar.\n\n- uno\n- dos\n1. tres\n2) cuatro')
    expect(blocks).toEqual([
      { kind: 'h', text: 'Plan' },
      { kind: 'p', text: 'Hacé **aldeanos**.\nSin parar.' },
      { kind: 'ul', items: ['uno', 'dos'] },
      { kind: 'ol', items: ['tres', 'cuatro'] },
    ])
  })

  it('lee eventos NDJSON aunque lleguen cortados', async () => {
    const encoder = new TextEncoder()
    const chunks = ['{"type":"sources","sources":["a"]}\n{"type":"tok', 'en","text":"Ho"}\n', '{"type":"token","text":"la"}\n{"type":"done"}']
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
        controller.close()
      },
    })
    const events: ChatEvent[] = []
    await readEvents(body, (event) => events.push(event))
    expect(events.map((e) => e.type)).toEqual(['sources', 'token', 'token', 'done'])
  })

  it('formatea tamaños y tiempos de descarga', () => {
    expect(formatBytes(2.5 * 1024 ** 3)).toBe('2,50 GB')
    expect(formatBytes(300 * 1024 ** 2)).toBe('300 MB')
    expect(formatEta(45)).toBe('45 s')
    expect(formatEta(600)).toBe('10 min')
    expect(formatEta(3900)).toBe('1 h 5 min')
    expect(formatEta(null)).toBe('')
  })
})
