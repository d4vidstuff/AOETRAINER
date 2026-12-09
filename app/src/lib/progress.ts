import { useCallback, useEffect, useState } from 'react'

import { civByName } from '@/coach/gameData'
import { mainPlayer, type HistoryEntry } from '@/lib/history'
import type { MatchReport, PlayerReport } from '@/lib/report'

// Tu progreso partida a partida, con lo que ya está en el historial. Los tiempos son de juego.

export type MetricId = 'feudal' | 'castle' | 'villagers10' | 'tcIdle' | 'eapm'

export interface MetricInfo {
  id: MetricId
  label: string
  short: string
  // 'time': segundos de juego (se muestran como m:ss); 'count': un número.
  kind: 'time' | 'count'
  // true si más bajo es mejor (llegar antes, menos tiempo parado).
  lowerIsBetter: boolean
  description: string
  // Objetivo que se propone si no elegiste otro.
  defaultGoal: number
}

export const METRICS: MetricInfo[] = [
  {
    id: 'feudal',
    label: 'Llegada a Feudal',
    short: 'Feudal',
    kind: 'time',
    lowerIsBetter: true,
    description: 'Cuándo llegaste a la Edad Feudal (tiempo de juego).',
    defaultGoal: 10 * 60,
  },
  {
    id: 'castle',
    label: 'Llegada a Castillos',
    short: 'Castillos',
    kind: 'time',
    lowerIsBetter: true,
    description: 'Cuándo llegaste a la Edad de los Castillos.',
    defaultGoal: 18 * 60,
  },
  {
    id: 'villagers10',
    label: 'Aldeanos a los 10 minutos',
    short: 'Aldeanos 10′',
    kind: 'count',
    lowerIsBetter: false,
    description: 'Aldeanos iniciales más los encolados hasta el minuto 10 (cota superior: no descuenta los que murieron).',
    defaultGoal: 26,
  },
  {
    id: 'tcIdle',
    label: 'Centro urbano parado antes de Feudal',
    short: 'CU parado',
    kind: 'time',
    lowerIsBetter: true,
    description: 'Tiempo mínimo sin producir hasta el clic a Feudal.',
    defaultGoal: 30,
  },
  {
    id: 'eapm',
    label: 'Acciones por minuto (eAPM)',
    short: 'eAPM',
    kind: 'count',
    lowerIsBetter: false,
    description: 'Acciones efectivas por minuto que registra el juego.',
    defaultGoal: 30,
  },
]

export const METRIC_BY_ID = Object.fromEntries(METRICS.map((m) => [m.id, m])) as Record<MetricId, MetricInfo>

/** Cuántas partidas se muestran en los gráficos. */
export const PROGRESS_GAMES = 20

export interface ProgressGame {
  id: string
  label: string
  playedAt: string
  map: string
  civilization: string
  won: boolean | null
  values: Record<MetricId, number | null>
}

function villagersAt10(player: PlayerReport, report: MatchReport): number | null {
  const byMinute = player.villagers_queued_by_minute
  // Sin los comandos completos o con una partida más corta, el dato no dice nada.
  if (!byMinute || report.match.duration_s < 10 * 60 || report.match.restored) return null
  // Acumulada: la posición 9 es lo encolado hasta el minuto 10.
  if (byMinute.length < 10) return null
  const start = civByName(player.civilization)?.start_villagers ?? 3
  return start + byMinute[9]
}

export function metricValues(report: MatchReport, player: PlayerReport): Record<MetricId, number | null> {
  return {
    feudal: player.ages.feudal.reached_s,
    castle: player.ages.castle.reached_s,
    villagers10: villagersAt10(player, report),
    tcIdle: player.tc_idle_before_feudal_s ?? null,
    eapm: player.eapm,
  }
}

/** Tus partidas del historial, de la más vieja a la más nueva (como se leen en un gráfico). */
export function progressGames(entries: HistoryEntry[], limit = PROGRESS_GAMES): ProgressGame[] {
  return entries
    .map((entry) => {
      const player = mainPlayer(entry.report)
      if (!player || player.is_ai) return null
      return {
        id: entry.id,
        label: entry.label,
        playedAt: entry.report.match.played_at ?? entry.analyzedAt,
        map: entry.report.match.map,
        civilization: player.civilization,
        won: player.winner,
        values: metricValues(entry.report, player),
      }
    })
    .filter((game): game is ProgressGame => game !== null)
    .sort((a, b) => a.playedAt.localeCompare(b.playedAt))
    .slice(-limit)
}

export function meetsGoal(metric: MetricInfo, value: number, goal: number): boolean {
  return metric.lowerIsBetter ? value <= goal : value >= goal
}

const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length

export interface MetricSummary {
  // Partidas con el dato.
  count: number
  last: number | null
  // Promedio de las últimas 5 y de las 5 anteriores.
  recent: number | null
  previous: number | null
  // 'better' / 'worse' si cambió más que el margen; 'same' si no; null si faltan partidas.
  trend: 'better' | 'worse' | 'same' | null
  // De las últimas 10 con el dato, cuántas cumplieron el objetivo.
  goalHits: number
  goalOf: number
  best: number | null
}

// Cambios menores a esto no cuentan como mejora ni empeoramiento.
const TREND_MARGIN: Record<MetricInfo['kind'], number> = { time: 10, count: 1 }

export function summarize(games: ProgressGame[], metric: MetricInfo, goal: number): MetricSummary {
  const values = games.map((g) => g.values[metric.id]).filter((v): v is number => v !== null)
  const recentValues = values.slice(-5)
  const previousValues = values.slice(-10, -5)
  const recent = recentValues.length ? average(recentValues) : null
  const previous = previousValues.length >= 3 ? average(previousValues) : null
  let trend: MetricSummary['trend'] = null
  if (recent !== null && previous !== null && recentValues.length >= 3) {
    const delta = metric.lowerIsBetter ? previous - recent : recent - previous
    trend = delta > TREND_MARGIN[metric.kind] ? 'better' : delta < -TREND_MARGIN[metric.kind] ? 'worse' : 'same'
  }
  const lastTen = values.slice(-10)
  return {
    count: values.length,
    last: values.length ? values[values.length - 1] : null,
    recent,
    previous,
    trend,
    goalHits: lastTen.filter((v) => meetsGoal(metric, v, goal)).length,
    goalOf: lastTen.length,
    best: values.length ? (metric.lowerIsBetter ? Math.min(...values) : Math.max(...values)) : null,
  }
}

// --- objetivos, guardados en esta computadora ---

export const GOALS_KEY = 'aoetrainer.goals'
const GOALS_EVENT = 'aoetrainer-goals'

export type Goals = Record<MetricId, number>

export function defaultGoals(): Goals {
  return Object.fromEntries(METRICS.map((m) => [m.id, m.defaultGoal])) as Goals
}

export function readGoals(): Goals {
  const goals = defaultGoals()
  try {
    const saved = JSON.parse(window.localStorage.getItem(GOALS_KEY) ?? '{}') as Partial<Record<string, unknown>>
    for (const metric of METRICS) {
      const value = saved[metric.id]
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) goals[metric.id] = value
    }
  } catch {
    // Objetivos de fábrica.
  }
  return goals
}

export function saveGoal(id: MetricId, value: number): void {
  const goals = { ...readGoals(), [id]: value }
  try {
    window.localStorage.setItem(GOALS_KEY, JSON.stringify(goals))
  } catch {
    // Sin almacenamiento: el objetivo dura hasta cerrar la app.
  }
  window.dispatchEvent(new Event(GOALS_EVENT))
}

export function useGoals(): Goals {
  const [goals, setGoals] = useState<Goals>(readGoals)
  const refresh = useCallback(() => setGoals(readGoals()), [])
  useEffect(() => {
    window.addEventListener(GOALS_EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(GOALS_EVENT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [refresh])
  return goals
}

/** "9:45" → 585; "12" → 720 (minutos). null si no se entiende. */
export function parseClock(text: string): number | null {
  const trimmed = text.trim()
  const match = /^(\d{1,2})(?::([0-5]\d))?$/.exec(trimmed)
  if (!match) return null
  return Number(match[1]) * 60 + (match[2] ? Number(match[2]) : 0)
}
