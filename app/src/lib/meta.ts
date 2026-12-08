// Estadísticas del meta: partidas ranked recientes que junta el servidor de AoE2 Trainer desde
// aoe2companion (ver supabase/functions/meta-collect). Y la recomendación de civilizaciones,
// que cruza el meta en tu ELO con cómo te va a vos con cada una.

import { serverMessage, supabase, ServerError } from '@/lib/supabase'

export type MetaBoard = 'rm_1v1' | 'rm_team'

export const META_BOARDS: { value: MetaBoard; label: string }[] = [
  { value: 'rm_1v1', label: '1v1' },
  { value: 'rm_team', label: 'Por equipos' },
]

export const META_DAYS = [7, 14, 28] as const

export interface EloRange {
  label: string
  min: number | null
  max: number | null
}

export const ELO_RANGES: EloRange[] = [
  { label: 'Todos', min: null, max: null },
  { label: 'Hasta 900', min: null, max: 900 },
  { label: '900 a 1100', min: 900, max: 1100 },
  { label: '1100 a 1300', min: 1100, max: 1300 },
  { label: '1300 a 1500', min: 1300, max: 1500 },
  { label: '1500 a 1800', min: 1500, max: 1800 },
  { label: '1800 o más', min: 1800, max: null },
]

/** Tu rango: 150 de ELO para cada lado. */
export function eloAround(rating: number): EloRange {
  const min = Math.max(0, Math.round(rating - 150))
  const max = Math.round(rating + 150)
  return { label: `Tu ELO (${min} a ${max})`, min, max }
}

export interface MetaFilters {
  board: MetaBoard
  min: number | null
  max: number | null
  map: string | null
  days: number
}

export interface CivStat {
  civ: string
  games: number
  wins: number
  winRate: number
  pickRate: number
}

/** Menos partidas que esto: el win rate todavía se mueve mucho. */
export const FEW_GAMES = 60

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  try {
    const { data, error } = await supabase().rpc(name, args)
    if (error) throw new ServerError(serverMessage(error))
    return data as T
  } catch (error) {
    throw new ServerError(serverMessage(error))
  }
}

export async function civStats(filters: MetaFilters): Promise<{ stats: CivStat[]; total: number }> {
  const rows = await rpc<{ civ: string; games: number; wins: number; total: number }[]>('meta_civ_stats', {
    p_leaderboard: filters.board,
    p_min_elo: filters.min,
    p_max_elo: filters.max,
    p_map: filters.map,
    p_days: filters.days,
  })
  const total = Number(rows[0]?.total ?? 0)
  return { stats: toStats(rows, total), total }
}

export function toStats(rows: { civ: string; games: number; wins: number }[], total: number): CivStat[] {
  // En 1v1 cada partida tiene dos elecciones: la popularidad es sobre el total de elecciones.
  return rows.map((row) => {
    const games = Number(row.games)
    const wins = Number(row.wins)
    return { civ: row.civ, games, wins, winRate: games ? wins / games : 0, pickRate: total ? games / total : 0 }
  })
}

export interface Matchup {
  opponent: string
  games: number
  wins: number
}

export async function matchups(civ: string, filters: Pick<MetaFilters, 'min' | 'max' | 'days'>): Promise<Matchup[]> {
  const rows = await rpc<{ opponent: string; games: number; wins: number }[]>('meta_matchups', {
    p_civ: civ,
    p_min_elo: filters.min,
    p_max_elo: filters.max,
    p_days: filters.days,
  })
  return rows.map((row) => ({ opponent: row.opponent, games: Number(row.games), wins: Number(row.wins) }))
}

export async function metaMaps(board: MetaBoard, days: number): Promise<{ map: string; games: number }[]> {
  const rows = await rpc<{ map: string; games: number }[]>('meta_maps', { p_leaderboard: board, p_days: days })
  return rows.map((row) => ({ map: row.map, games: Number(row.games) }))
}

export interface MetaSummary {
  matches: number
  first: string | null
  last: string | null
}

export async function metaSummary(board: MetaBoard, days: number): Promise<MetaSummary> {
  const rows = await rpc<{ matches: number; first_match: string | null; last_match: string | null }[]>('meta_summary', {
    p_leaderboard: board,
    p_days: days,
  })
  return { matches: Number(rows[0]?.matches ?? 0), first: rows[0]?.first_match ?? null, last: rows[0]?.last_match ?? null }
}

/**
 * Win rate "con cautela": con pocas partidas se acerca al 50 % (o al valor de base que se pase).
 * Así una civ con 3 de 3 no queda arriba de una con 540 de 1000.
 */
export function shrunk(wins: number, games: number, prior = 0.5, weight = 40): number {
  return (wins + prior * weight) / (games + weight)
}

/** Margen del win rate (95 %), en puntos de porcentaje. */
export function margin(winRate: number, games: number): number {
  if (games <= 0) return 0
  return 1.96 * Math.sqrt((winRate * (1 - winRate)) / games)
}

export interface CivRecord {
  games: number
  wins: number
}

export interface Recommendation {
  civ: string
  score: number
  reasons: string[]
}

const pct = (value: number) => `${(value * 100).toFixed(1).replace('.', ',')} %`

/**
 * Las civilizaciones que más te convienen: parte del meta en tu ELO (con cautela si hay pocas
 * partidas) y lo corrige con tu propio historial con cada civ. Con `against`, el meta es el de
 * cada civ contra esa (solo 1v1).
 */
export function recommendCivs({
  meta,
  own,
  against,
  limit = 5,
}: {
  meta: CivStat[]
  own: { [civ: string]: CivRecord }
  against?: { civ: string; name: string; matchups: Matchup[] } | null
  limit?: number
}): Recommendation[] {
  const candidates: Recommendation[] = []
  if (against) {
    // matchups vienen desde la civ rival: sus derrotas son las victorias de la otra.
    for (const m of against.matchups) {
      const wins = m.games - m.wins
      const base = shrunk(wins, m.games, 0.5, 20)
      const mine = own[m.opponent]
      const score = mine ? shrunk(mine.wins, mine.games, base, 10) : base
      const reasons = [`Gana ${pct(wins / m.games)} contra ${against.name} (${m.games} partidas)`]
      if (mine) reasons.push(`Vos: ${mine.wins} de ${mine.games} ganadas con ella`)
      candidates.push({ civ: m.opponent, score, reasons })
    }
  } else {
    for (const stat of meta) {
      const base = shrunk(stat.wins, stat.games)
      const mine = own[stat.civ]
      const score = mine ? shrunk(mine.wins, mine.games, base, 10) : base
      const reasons = [`Gana ${pct(stat.winRate)} en este filtro (${stat.games} partidas)`]
      if (mine) reasons.push(`Vos: ${mine.wins} de ${mine.games} ganadas con ella`)
      candidates.push({ civ: stat.civ, score, reasons })
    }
  }
  return candidates.sort((a, b) => b.score - a.score).slice(0, limit)
}
