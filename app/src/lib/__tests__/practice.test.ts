import { describe, expect, it } from 'vitest'

import type { HistoryEntry } from '../history'
import { DRILL_BY_ID, drillProgress, freshReplays, liveGoal, newAttempts, type Attempt } from '../practice'
import type { MatchReport, PlayerReport } from '../report'

function entry(id: string, playedAt: string, feudal: number | null, hasAi = true): HistoryEntry {
  const me = {
    name: 'Yo',
    civilization: 'Franks',
    is_ai: false,
    is_perspective: true,
    winner: true,
    eapm: 30,
    ages: {
      feudal: { clicked_s: feudal === null ? null : feudal - 130, reached_s: feudal },
      castle: { clicked_s: null, reached_s: null },
      imperial: { clicked_s: null, reached_s: null },
    },
    villagers_queued_by_minute: null,
  } as unknown as PlayerReport
  const report = { match: { map: 'Arabia', played_at: playedAt, has_ai: hasAi, duration_s: 1500 }, players: [me] } as unknown as MatchReport
  return { id, label: id, source: 'file', analyzedAt: playedAt, report, own: true }
}

const feudal10 = DRILL_BY_ID['feudal-10']
const START = '2026-12-09T20:00:00Z'

describe('práctica guiada', () => {
  it('cuenta solo partidas contra la IA jugadas después de empezar', () => {
    const entries = [
      entry('vieja', '2026-12-09T19:00:00Z', 580),
      entry('online', '2026-12-09T20:30:00Z', 590, false),
      entry('bien', '2026-12-09T20:40:00Z', 590),
      entry('tarde', '2026-12-09T21:10:00Z', 640),
    ]
    const attempts = newAttempts(feudal10, START, entries, [])
    expect(attempts.map((a) => [a.entryId, a.ok])).toEqual([
      ['bien', true],
      ['tarde', false],
    ])
    // Las ya contadas no se repiten.
    expect(newAttempts(feudal10, START, entries, attempts)).toEqual([])
  })

  it('da el ejercicio por dominado con 3 de los últimos 5', () => {
    const a = (ok: boolean, value: number): Attempt => ({ entryId: String(Math.random()), at: START, value, ok, map: 'Arabia', civilization: 'Franks' })
    const attempts = [a(false, 650), a(true, 590), a(false, 610), a(true, 595), a(true, 580)]
    const progress = drillProgress(feudal10, attempts)
    expect(progress).toMatchObject({ tries: 5, hits: 3, recentHits: 3, mastered: true, best: 580, streak: 2 })
    expect(drillProgress(feudal10, attempts.slice(0, 4)).mastered).toBe(false)
  })

  it('el overlay muestra cuánto falta y si se logró', () => {
    expect(liveGoal(feudal10, 420, 'dark', 18)).toEqual({ text: 'Feudal antes de 10:00: faltan 3:00', state: 'pending' })
    expect(liveGoal(feudal10, 590, 'feudal', 22).state).toBe('ok')
    expect(liveGoal(feudal10, 610, 'dark', 22).state).toBe('missed')
    const villagers = DRILL_BY_ID['villagers-10-28']
    expect(liveGoal(villagers, 300, null, 14).text).toBe('28 aldeanos a los 10:00 · ahora 14')
    expect(liveGoal(villagers, 601, null, 29).state).toBe('ok')
  })

  it('toma de la biblioteca solo replays nuevas del juego', () => {
    const items = [
      { id: 'g1', source: 'game', played_at: '2026-12-09T20:30:00Z' },
      { id: 'g0', source: 'game', played_at: '2026-12-09T19:30:00Z' },
      { id: 'p1', source: 'pro', played_at: '2026-12-09T20:30:00Z' },
      { id: 'g2', source: 'game', played_at: '2026-12-09T20:50:00Z' },
    ]
    expect(freshReplays(items, START, ['g2']).map((i) => i.id)).toEqual(['g1'])
  })
})
