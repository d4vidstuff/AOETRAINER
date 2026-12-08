import { describe, expect, it } from 'vitest'

import { pendingMatches } from '../autoReplays'
import { eloAround, margin, recommendCivs, shrunk, toStats } from '../meta'
import { civRecords, summarize } from '../profile'
import type { MatchPlayer, SearchMatch } from '../search'

const player = (over: Partial<MatchPlayer>): MatchPlayer => ({
  profile_id: 1,
  name: 'Yo',
  civ: 'franks',
  civ_name: null,
  rating: 1000,
  rating_diff: 10,
  won: true,
  team: 1,
  country: 'ar',
  color: null,
  verified: false,
  ...over,
})

const match = (id: number, started: string, me: Partial<MatchPlayer>, extra: Partial<SearchMatch> = {}): SearchMatch => ({
  match_id: id,
  started_at: started,
  finished_at: null,
  leaderboard: 'rm_1v1',
  leaderboard_name: null,
  map: 'Arabia',
  server: null,
  speed: null,
  avg_rating: 1000,
  players: [player(me), player({ profile_id: 2, name: 'Rival', civ: 'britons', won: !(me.won ?? true) })],
  ...extra,
})

describe('meta', () => {
  it('calcula win rate y popularidad', () => {
    const stats = toStats([{ civ: 'franks', games: 100, wins: 55 }, { civ: 'britons', games: 50, wins: 20 }], 300)
    expect(stats[0]).toEqual({ civ: 'franks', games: 100, wins: 55, winRate: 0.55, pickRate: 1 / 3 })
    expect(stats[1].winRate).toBe(0.4)
  })

  it('con pocas partidas el win rate se acerca al 50 %', () => {
    expect(shrunk(3, 3)).toBeLessThan(shrunk(540, 1000))
    expect(shrunk(0, 0)).toBe(0.5)
    expect(margin(0.5, 100)).toBeCloseTo(0.098, 3)
    expect(margin(0.5, 0)).toBe(0)
  })

  it('tu rango es 150 de ELO para cada lado', () => {
    expect(eloAround(1234)).toMatchObject({ min: 1084, max: 1384 })
    expect(eloAround(100).min).toBe(0)
  })

  it('recomienda por el meta y lo corrige con tu historial', () => {
    const meta = toStats(
      [
        { civ: 'franks', games: 1000, wins: 530 },
        { civ: 'britons', games: 1000, wins: 520 },
        { civ: 'goths', games: 1000, wins: 480 },
      ],
      3000,
    )
    expect(recommendCivs({ meta, own: {} }).map((r) => r.civ)).toEqual(['franks', 'britons', 'goths'])
    // Con los godos te va muy bien: suben.
    const own = { goths: { games: 30, wins: 25 }, franks: { games: 20, wins: 4 } }
    const ranked = recommendCivs({ meta, own })
    expect(ranked[0].civ).toBe('goths')
    expect(ranked.find((r) => r.civ === 'goths')!.reasons[1]).toBe('Vos: 25 de 30 ganadas con ella')
  })

  it('contra una civ, usa las derrotas de la rival', () => {
    const ranked = recommendCivs({
      meta: [],
      own: {},
      against: {
        civ: 'franks',
        name: 'Francos',
        matchups: [
          { opponent: 'britons', games: 200, wins: 80 },
          { opponent: 'goths', games: 200, wins: 130 },
        ],
      },
    })
    expect(ranked.map((r) => r.civ)).toEqual(['britons', 'goths'])
    expect(ranked[0].reasons[0]).toBe('Gana 60,0 % contra Francos (200 partidas)')
  })
})

describe('perfil de jugador', () => {
  const matches = [
    match(3, '2026-12-03T10:00:00Z', { civ: 'franks', won: true, rating: 1020, rating_diff: 12 }),
    match(2, '2026-12-02T10:00:00Z', { civ: 'franks', won: false, rating: 1030, rating_diff: -10 }),
    match(1, '2026-12-01T10:00:00Z', { civ: 'goths', won: true, rating: 1015, rating_diff: 15 }, { map: 'Arena' }),
    match(4, '2026-12-04T10:00:00Z', { civ: 'goths', won: true, rating: 1500, rating_diff: 20 }, { leaderboard: 'rm_team' }),
  ]

  it('resume ELO, racha, civs y mapas', () => {
    const summary = summarize(1, matches)!
    expect(summary).toMatchObject({ name: 'Yo', games: 4, wins: 3, form: [true, true, false, true] })
    expect(summary.ratings[0]).toMatchObject({ board: 'rm_1v1', rating: 1032, games: 3, wins: 2 })
    expect(summary.ratings[1]).toMatchObject({ board: 'rm_team', rating: 1520 })
    expect(summary.civs.map((c) => c.key)).toEqual(['goths', 'franks'])
    expect(summary.civs[1]).toMatchObject({ key: 'franks', games: 2, wins: 1 })
    expect(summary.maps.find((m) => m.key === 'Arena')).toMatchObject({ games: 1, wins: 1 })
    expect(summary.series?.points.map((p) => p.rating)).toEqual([1030, 1020, 1032])
  })

  it('no hay perfil sin partidas suyas', () => {
    expect(summarize(99, matches)).toBeNull()
  })

  it('cuenta el récord por civ de un ranking', () => {
    expect(civRecords(1, matches, 'rm_1v1')).toEqual({ franks: { games: 2, wins: 1 }, goths: { games: 1, wins: 1 } })
    expect(civRecords(1, matches)).toMatchObject({ goths: { games: 2, wins: 2 } })
  })
})

describe('replays automáticas', () => {
  const base = (id: number, started: string, finished: string | null, profileId = 1): SearchMatch => ({
    ...match(id, started, { profile_id: profileId }),
    finished_at: finished,
  })

  it('toma solo tus partidas nuevas, terminadas y sin analizar, de la más vieja a la más nueva', () => {
    const list = [
      base(5, '2026-12-08T12:00:00Z', '2026-12-08T12:30:00Z'),
      base(4, '2026-12-08T11:00:00Z', '2026-12-08T11:30:00Z'),
      base(6, '2026-12-08T13:00:00Z', null),
      base(3, '2026-12-08T09:00:00Z', '2026-12-08T09:30:00Z'),
      base(7, '2026-12-08T14:00:00Z', '2026-12-08T14:30:00Z', 9),
      base(8, '2026-12-08T10:30:00Z', '2026-12-08T10:50:00Z'),
    ]
    const ids = pendingMatches(list, 1, '2026-12-08T10:00:00Z', [8]).map((m) => m.match_id)
    expect(ids).toEqual([4, 5])
  })
})
