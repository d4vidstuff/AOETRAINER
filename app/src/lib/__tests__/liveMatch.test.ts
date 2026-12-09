import { describe, expect, it } from 'vitest'

import { currentMatch, rivalsOf, scout } from '../liveMatch'
import type { MatchPlayer, SearchMatch } from '../search'

const seat = (profile_id: number, team: number | null, extra: Partial<MatchPlayer> = {}): MatchPlayer => ({
  profile_id,
  name: `P${profile_id}`,
  civ: 'franks',
  civ_name: 'Franks',
  rating: 1200,
  rating_diff: null,
  won: null,
  team,
  country: null,
  color: null,
  verified: false,
  ...extra,
})

function match(id: number, started: string, finished: string | null, players: MatchPlayer[], map = 'Arabia'): SearchMatch {
  return {
    match_id: id,
    started_at: started,
    finished_at: finished,
    leaderboard: 'rm_1v1',
    leaderboard_name: 'RM 1v1',
    map,
    server: null,
    speed: null,
    avg_rating: null,
    players,
  }
}

const NOW = Date.parse('2026-12-09T22:00:00Z')

describe('partida en curso', () => {
  it('toma la tuya sin terminar más nueva, y no una vieja que quedó colgada', () => {
    const live = match(3, '2026-12-09T21:50:00Z', null, [seat(1, 1), seat(2, 2)])
    const done = match(2, '2026-12-09T21:00:00Z', '2026-12-09T21:30:00Z', [seat(1, 1), seat(2, 2)])
    const stale = match(1, '2026-12-09T10:00:00Z', null, [seat(1, 1), seat(2, 2)])
    expect(currentMatch([stale, done, live], 1, NOW)?.match_id).toBe(3)
    expect(currentMatch([stale, done], 1, NOW)).toBeNull()
    // Una partida en curso de otro jugador no es la tuya.
    expect(currentMatch([match(4, '2026-12-09T21:55:00Z', null, [seat(7, 1), seat(8, 2)])], 1, NOW)).toBeNull()
  })

  it('los rivales son los del otro equipo', () => {
    const team = match(5, '2026-12-09T21:50:00Z', null, [seat(1, 1), seat(2, 1), seat(3, 2), seat(4, 2)])
    expect(rivalsOf(team, 1).map((p) => p.profile_id)).toEqual([3, 4])
    const free = match(6, '2026-12-09T21:50:00Z', null, [seat(1, null), seat(9, null)])
    expect(rivalsOf(free, 1).map((p) => p.profile_id)).toEqual([9])
  })

  it('resume las partidas recientes del rival con su civ y el mapa de hoy', () => {
    const rival = seat(2, 2, { civ: 'britons' })
    const games = [
      match(10, '2026-12-08T20:00:00Z', '2026-12-08T20:20:00Z', [seat(5, 1), seat(2, 2, { civ: 'britons', won: true })]),
      match(11, '2026-12-08T21:00:00Z', '2026-12-08T21:40:00Z', [seat(5, 1), seat(2, 2, { civ: 'britons', won: false })], 'Arena'),
      match(12, '2026-12-08T22:00:00Z', '2026-12-08T22:30:00Z', [seat(5, 1), seat(2, 2, { civ: 'mayans', won: true })]),
      // La partida de hoy (sin terminar) no cuenta.
      match(13, '2026-12-09T21:50:00Z', null, [seat(1, 1), rival]),
    ]
    const result = scout(rival, games, 'Arabia', 13)
    expect(result.withCiv).toEqual({ games: 2, wins: 1 })
    expect(result.onMap).toEqual({ games: 2, wins: 2 })
    expect(result.civShare).toBeCloseTo(2 / 3)
    expect(result.winMinutes).toBe(25)
    expect(result.lossMinutes).toBe(40)
    expect(result.summary?.games).toBe(3)
  })
})
