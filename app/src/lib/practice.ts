// Práctica guiada contra la IA: ejercicios con una meta (llegar a Feudal antes de cierta hora,
// no dejar parado el centro urbano...). Cada partida contra la IA que termina mientras hay un
// ejercicio activo cuenta como intento: se toma la replay del juego, se analiza y se compara.

import { useSharedState } from '@/coach/store'
import { mainPlayer, type HistoryEntry } from '@/lib/history'
import { meetsGoal, METRIC_BY_ID, metricValues, type MetricId } from '@/lib/progress'

export interface Drill {
  id: string
  title: string
  description: string
  metric: MetricId
  target: number
  // Build sugerida (se elige en el overlay al empezar, si tu civilización puede hacerla).
  build: string | null
  level: 'Fácil' | 'Intermedia' | 'Avanzada'
  // Intentos logrados de los últimos 5 para darlo por dominado.
  toMaster: number
}

export const DRILLS: Drill[] = [
  {
    id: 'feudal-10',
    title: 'Feudal antes de 10:00',
    description: 'Exploradores con 21 de población: producí aldeanos sin parar y hacé clic a Feudal a tiempo.',
    metric: 'feudal',
    target: 10 * 60,
    build: 'scouts',
    level: 'Fácil',
    toMaster: 3,
  },
  {
    id: 'tc-idle-20',
    title: 'Centro urbano sin parar',
    description: 'Que tu centro urbano no quede más de 20 segundos sin producir hasta el clic a Feudal.',
    metric: 'tcIdle',
    target: 20,
    build: 'scouts',
    level: 'Fácil',
    toMaster: 3,
  },
  {
    id: 'villagers-10-28',
    title: '28 aldeanos a los 10 minutos',
    description: 'Economía de Arabia: casas a tiempo y comida para seguir encolando.',
    metric: 'villagers10',
    target: 28,
    build: 'archers',
    level: 'Intermedia',
    toMaster: 3,
  },
  {
    id: 'feudal-9',
    title: 'Feudal antes de 9:00',
    description: 'Exploradores rápidos: menos margen para casas tarde y jabalíes mal atraídos.',
    metric: 'feudal',
    target: 9 * 60,
    build: 'scouts',
    level: 'Intermedia',
    toMaster: 3,
  },
  {
    id: 'castle-17',
    title: 'Castillos antes de 17:00',
    description: 'Castillos rápido con boom: oro a tiempo y el clic sin dejar de producir.',
    metric: 'castle',
    target: 17 * 60,
    build: 'fc_boom',
    level: 'Intermedia',
    toMaster: 3,
  },
  {
    id: 'castle-15',
    title: 'Castillos antes de 15:30',
    description: 'Castillos rápido de nivel alto: cada segundo de centro urbano parado se nota.',
    metric: 'castle',
    target: 15 * 60 + 30,
    build: 'fc_knights',
    level: 'Avanzada',
    toMaster: 3,
  },
]

export const DRILL_BY_ID = Object.fromEntries(DRILLS.map((d) => [d.id, d])) as Record<string, Drill>

export interface Attempt {
  entryId: string
  at: string
  value: number | null
  ok: boolean
  map: string
  civilization: string
}

export interface PracticeState {
  active: string | null
  startedAt: string | null
  // Intentos por ejercicio, del más viejo al más nuevo.
  attempts: Record<string, Attempt[]>
  // Replays del juego ya tomadas (para no repetirlas).
  seenReplays: string[]
}

export const DEFAULT_PRACTICE: PracticeState = { active: null, startedAt: null, attempts: {}, seenReplays: [] }

export function usePractice() {
  return useSharedState<PracticeState>('practice', DEFAULT_PRACTICE)
}

/** Fecha de la partida (o de su análisis si la replay no la trae). */
function playedAt(entry: HistoryEntry): string {
  return entry.report.match.played_at ?? entry.analyzedAt
}

/** Intentos nuevos: partidas tuyas contra la IA jugadas después de empezar el ejercicio. */
export function newAttempts(drill: Drill, startedAt: string, entries: HistoryEntry[], known: Attempt[]): Attempt[] {
  const counted = new Set(known.map((a) => a.entryId))
  const metric = METRIC_BY_ID[drill.metric]
  return entries
    .filter((e) => e.report.match.has_ai && playedAt(e) >= startedAt && !counted.has(e.id))
    .map((entry) => {
      const player = mainPlayer(entry.report)
      if (!player || player.is_ai) return null
      const value = metricValues(entry.report, player)[drill.metric]
      return {
        entryId: entry.id,
        at: playedAt(entry),
        value,
        ok: value !== null && meetsGoal(metric, value, drill.target),
        map: entry.report.match.map,
        civilization: player.civilization,
      }
    })
    .filter((a): a is Attempt => a !== null)
    .sort((a, b) => a.at.localeCompare(b.at))
}

export interface DrillProgress {
  tries: number
  hits: number
  // De los últimos 5.
  recentHits: number
  mastered: boolean
  best: number | null
  streak: number
}

export function drillProgress(drill: Drill, attempts: Attempt[]): DrillProgress {
  const metric = METRIC_BY_ID[drill.metric]
  const values = attempts.map((a) => a.value).filter((v): v is number => v !== null)
  let streak = 0
  for (let i = attempts.length - 1; i >= 0 && attempts[i].ok; i--) streak++
  const recentHits = attempts.slice(-5).filter((a) => a.ok).length
  return {
    tries: attempts.length,
    hits: attempts.filter((a) => a.ok).length,
    recentHits,
    mastered: recentHits >= drill.toMaster,
    best: values.length ? (metric.lowerIsBetter ? Math.min(...values) : Math.max(...values)) : null,
    streak,
  }
}

/** Lo que muestra el overlay durante la partida: cuánto falta para la meta o si ya se cumplió. */
export function liveGoal(
  drill: Drill,
  seconds: number,
  reached: 'dark' | 'feudal' | 'castle' | 'imperial' | null,
  villagers: number | null,
): { text: string; state: 'pending' | 'ok' | 'missed' } {
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  if (drill.metric === 'feudal' || drill.metric === 'castle') {
    const order = ['dark', 'feudal', 'castle', 'imperial']
    const done = reached !== null && order.indexOf(reached) >= order.indexOf(drill.metric)
    const label = drill.metric === 'feudal' ? 'Feudal' : 'Castillos'
    if (done) return { text: `${label} antes de ${clock(drill.target)}: logrado`, state: 'ok' }
    if (seconds > drill.target) return { text: `${label} antes de ${clock(drill.target)}: se pasó la hora`, state: 'missed' }
    return { text: `${label} antes de ${clock(drill.target)}: faltan ${clock(drill.target - seconds)}`, state: 'pending' }
  }
  if (drill.metric === 'villagers10') {
    if (seconds >= 600) {
      return villagers !== null && villagers >= drill.target
        ? { text: `${drill.target} aldeanos a los 10:00: logrado`, state: 'ok' }
        : { text: `${drill.target} aldeanos a los 10:00: el informe lo confirma`, state: 'pending' }
    }
    return { text: `${drill.target} aldeanos a los 10:00 · ahora ${villagers ?? '—'}`, state: 'pending' }
  }
  return { text: `${drill.title}: lo mide el informe al terminar`, state: 'pending' }
}

// --- Mientras hay un ejercicio activo: replays nuevas del juego → historial → intentos ---

export const PRACTICE_POLL_MS = 60 * 1000

/** Replays del juego que terminaron después de empezar el ejercicio y todavía no se tomaron. */
export function freshReplays<T extends { id: string; source: string; played_at: string }>(items: T[], startedAt: string, seen: string[]): T[] {
  const done = new Set(seen)
  return items.filter((item) => item.source === 'game' && item.played_at >= startedAt && !done.has(item.id))
}
