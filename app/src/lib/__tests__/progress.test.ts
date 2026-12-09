import { describe, expect, it } from 'vitest'

import type { HistoryEntry } from '../history'
import { METRIC_BY_ID, metricValues, parseClock, progressGames, summarize } from '../progress'
import type { MatchReport, PlayerReport } from '../report'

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
      feudal: { clicked_s: 500, reached_s: 630 },
      castle: { clicked_s: 1000, reached_s: 1160 },
      imperial: { clicked_s: null, reached_s: null },
    },
    villagers_queued_total: 60,
    villagers_queued_before_feudal_click: 19,
    villagers_queued_by_minute: [2, 4, 7, 9, 11, 13, 15, 16, 18, 20, 23],
    eco_techs: [],
    tc_idle_before_feudal_s: 40,
    ...overrides,
  }
}

function entry(id: string, playedAt: string, me: Partial<PlayerReport> = {}, duration = 1800): HistoryEntry {
  const report = {
    schema_version: 2,
    match: { map: 'Arabia', duration_s: duration, played_at: playedAt, restored: false },
    players: [player(me), player({ number: 2, name: 'Rival', is_perspective: false, winner: false })],
    insights: [],
  } as unknown as MatchReport
  return { id, label: id, source: 'file', analyzedAt: playedAt, report, own: true }
}

describe('progreso', () => {
  it('saca las métricas de tu jugador', () => {
    const e = entry('a', '2026-12-01T10:00:00Z')
    const values = metricValues(e.report, e.report.players[0])
    // Francos arrancan con 3 aldeanos: 3 + los encolados hasta el minuto 10 (la serie es acumulada).
    expect(values).toEqual({ feudal: 630, castle: 1160, villagers10: 23, tcIdle: 40, eapm: 30 })
    // Partida de menos de 10 minutos: no hay aldeanos a los 10.
    const short = entry('b', '2026-12-01T10:00:00Z', {}, 400)
    expect(metricValues(short.report, short.report.players[0]).villagers10).toBeNull()
  })

  it('ordena de la más vieja a la más nueva y se queda con las últimas', () => {
    const entries = [entry('c', '2026-12-03T00:00:00Z'), entry('a', '2026-12-01T00:00:00Z'), entry('b', '2026-12-02T00:00:00Z')]
    expect(progressGames(entries).map((g) => g.id)).toEqual(['a', 'b', 'c'])
    expect(progressGames(entries, 2).map((g) => g.id)).toEqual(['b', 'c'])
  })

  it('resume tendencia y objetivo', () => {
    const feudal = METRIC_BY_ID.feudal
    const times = [700, 690, 710, 700, 705, 620, 610, 600, 615, 590]
    const games = times.map((t, i) =>
      progressGames([entry(String(i), `2026-12-${String(i + 1).padStart(2, '0')}T00:00:00Z`, { ages: { feudal: { clicked_s: t - 130, reached_s: t }, castle: { clicked_s: null, reached_s: null }, imperial: { clicked_s: null, reached_s: null } } })])[0],
    )
    const summary = summarize(games, feudal, 615)
    expect(summary.recent).toBe(607)
    expect(summary.previous).toBe(701)
    expect(summary.trend).toBe('better')
    expect(summary.goalHits).toBe(4)
    expect(summary.goalOf).toBe(10)
    expect(summary.best).toBe(590)
    // Con pocas partidas no hay tendencia.
    expect(summarize(games.slice(0, 4), feudal, 615).trend).toBeNull()
  })

  it('entiende los objetivos escritos como m:ss o minutos', () => {
    expect(parseClock('9:45')).toBe(585)
    expect(parseClock('12')).toBe(720)
    expect(parseClock('0:30')).toBe(30)
    expect(parseClock('9:75')).toBeNull()
    expect(parseClock('abc')).toBeNull()
  })
})
