// Perfil de un jugador armado con sus partidas recientes (aoe2companion, a través del núcleo):
// ELO por ranking, racha, civilizaciones y mapas con su win rate.

import type { CivRecord } from '@/lib/meta'
import { matchesOf, type MatchPlayer, type SearchMatch } from '@/lib/search'

export const BOARD_LABELS: { [board: string]: string } = {
  rm_1v1: 'Mapa aleatorio 1v1',
  rm_team: 'Mapa aleatorio por equipos',
  ew_1v1: 'Guerras imperiales 1v1',
  ew_team: 'Guerras imperiales por equipos',
}

export interface BoardRating {
  board: string
  // ELO después de su última partida en ese ranking.
  rating: number
  at: string | null
  games: number
  wins: number
}

export interface Tally extends CivRecord {
  key: string
}

export interface PlayerSummary {
  profileId: number
  name: string
  country: string | null
  games: number
  wins: number
  // Últimos resultados, del más nuevo al más viejo (true = ganó).
  form: boolean[]
  ratings: BoardRating[]
  civs: Tally[]
  maps: Tally[]
  // ELO de cada partida del ranking principal, de la más vieja a la más nueva.
  series: { board: string; points: { at: string; rating: number }[] } | null
  lastPlayed: string | null
}

export function seatOf(match: SearchMatch, profileId: number): MatchPlayer | null {
  return match.players.find((p) => p.profile_id === profileId) ?? null
}

function tally(map: Map<string, CivRecord>, key: string | null, won: boolean) {
  if (!key) return
  const entry = map.get(key) ?? { games: 0, wins: 0 }
  entry.games += 1
  if (won) entry.wins += 1
  map.set(key, entry)
}

const sorted = (map: Map<string, CivRecord>): Tally[] =>
  [...map.entries()].map(([key, value]) => ({ key, ...value })).sort((a, b) => b.games - a.games || b.wins - a.wins)

/** Resume las partidas de un jugador (las que no terminaron con resultado no cuentan). */
export function summarize(profileId: number, matches: SearchMatch[]): PlayerSummary | null {
  const mine = matches
    .map((match) => ({ match, seat: seatOf(match, profileId) }))
    .filter((x): x is { match: SearchMatch; seat: MatchPlayer } => x.seat !== null)
    .sort((a, b) => (b.match.started_at ?? '').localeCompare(a.match.started_at ?? ''))
  if (mine.length === 0) return null
  const decided = mine.filter((x) => typeof x.seat.won === 'boolean')
  const civs = new Map<string, CivRecord>()
  const maps = new Map<string, CivRecord>()
  const boards = new Map<string, BoardRating>()
  for (const { match, seat } of decided) {
    tally(civs, seat.civ, seat.won === true)
    tally(maps, match.map, seat.won === true)
    if (match.leaderboard) {
      const board = boards.get(match.leaderboard)
      if (board) {
        board.games += 1
        if (seat.won) board.wins += 1
      } else if (typeof seat.rating === 'number') {
        // La primera (la más nueva) da el ELO actual: el de antes de la partida más lo que ganó o perdió.
        boards.set(match.leaderboard, {
          board: match.leaderboard,
          rating: seat.rating + (seat.rating_diff ?? 0),
          at: match.started_at,
          games: 1,
          wins: seat.won ? 1 : 0,
        })
      }
    }
  }
  const ratings = [...boards.values()].sort((a, b) => b.games - a.games)
  const main = ratings[0]?.board ?? null
  const points = main
    ? decided
        .filter((x) => x.match.leaderboard === main && typeof x.seat.rating === 'number' && x.match.started_at)
        .map((x) => ({ at: x.match.started_at!, rating: x.seat.rating! + (x.seat.rating_diff ?? 0) }))
        .reverse()
    : []
  return {
    profileId,
    name: mine[0].seat.name,
    country: mine[0].seat.country,
    games: decided.length,
    wins: decided.filter((x) => x.seat.won).length,
    form: decided.slice(0, 10).map((x) => x.seat.won === true),
    ratings,
    civs: sorted(civs),
    maps: sorted(maps),
    series: main && points.length > 1 ? { board: main, points } : null,
    lastPlayed: mine[0].match.started_at,
  }
}

/** Récord por civilización (para la recomendación), solo de un ranking si se indica. */
export function civRecords(profileId: number, matches: SearchMatch[], board?: string): { [civ: string]: CivRecord } {
  const result: { [civ: string]: CivRecord } = {}
  for (const match of matches) {
    if (board && match.leaderboard !== board) continue
    const seat = seatOf(match, profileId)
    if (!seat?.civ || typeof seat.won !== 'boolean') continue
    const entry = (result[seat.civ] ??= { games: 0, wins: 0 })
    entry.games += 1
    if (seat.won) entry.wins += 1
  }
  return result
}

/** Las últimas partidas de un jugador (3 páginas de aoe2companion: unas 60). */
export async function recentMatches(profileId: number, pages = 3): Promise<SearchMatch[]> {
  const lists: SearchMatch[][] = []
  for (let page = 1; page <= pages; page++) {
    const list = await matchesOf([profileId], null, page)
    lists.push(list)
    if (list.length === 0) break
  }
  const seen = new Map<number, SearchMatch>()
  for (const list of lists) for (const m of list) seen.set(m.match_id, m)
  return [...seen.values()].sort((a, b) => (b.started_at ?? '').localeCompare(a.started_at ?? ''))
}
