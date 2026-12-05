import { request, type CommunityMatch, type CommunityPlayer } from '@/lib/core'

// Búsqueda de partidas con aoe2companion (a través del núcleo) y filtros locales.

export type Leaderboard = 'rm_1v1' | 'rm_team' | 'ew_1v1' | 'ew_team'

export const LEADERBOARDS: { value: Leaderboard; label: string }[] = [
  { value: 'rm_1v1', label: 'Mapa aleatorio 1v1' },
  { value: 'rm_team', label: 'Mapa aleatorio por equipos' },
  { value: 'ew_1v1', label: 'Guerras imperiales 1v1' },
  { value: 'ew_team', label: 'Guerras imperiales por equipos' },
]

export interface RankedPlayer {
  profile_id: number
  name: string
  rank: number | null
  rating: number | null
  max_rating: number | null
  games: number | null
  wins: number | null
  country: string | null
  clan: string | null
  last_match: string | null
}

export interface Profile {
  profile_id: number
  name: string
  country: string | null
  clan: string | null
  games: number | null
  platform: string | null
  verified: boolean
}

export interface MatchPlayer {
  profile_id: number
  name: string
  civ: string | null
  civ_name: string | null
  rating: number | null
  rating_diff: number | null
  won: boolean | null
  team: number | null
  country: string | null
  color: string | null
  verified: boolean
}

export interface SearchMatch {
  match_id: number
  started_at: string | null
  finished_at: string | null
  leaderboard: string | null
  leaderboard_name: string | null
  map: string | null
  server: string | null
  speed: string | null
  avg_rating: number | null
  players: MatchPlayer[]
}

export async function searchRanked(params: {
  leaderboard: Leaderboard
  country?: string | null
  minElo?: number | null
  maxElo?: number | null
  limit?: number
}): Promise<RankedPlayer[]> {
  const query = new URLSearchParams({ leaderboard: params.leaderboard, limit: String(params.limit ?? 12) })
  if (params.country) query.set('country', params.country)
  if (params.minElo) query.set('min_elo', String(params.minElo))
  if (params.maxElo) query.set('max_elo', String(params.maxElo))
  return (await request<{ players: RankedPlayer[] }>(`/search/players?${query}`)).players
}

export async function recommendedPros(leaderboard: Leaderboard, limit = 8): Promise<RankedPlayer[]> {
  return (await request<{ players: RankedPlayer[] }>(`/search/pros?leaderboard=${leaderboard}&limit=${limit}`)).players
}

export async function searchProfiles(name: string): Promise<Profile[]> {
  return (await request<{ profiles: Profile[] }>(`/search/profiles?name=${encodeURIComponent(name)}`)).profiles
}

/** Partidas de varios jugadores (la API acepta 20 por consulta: se divide y se une). */
export async function matchesOf(profileIds: number[], leaderboard?: Leaderboard | null, page = 1): Promise<SearchMatch[]> {
  const chunks: number[][] = []
  for (let i = 0; i < Math.min(profileIds.length, 60); i += 20) chunks.push(profileIds.slice(i, i + 20))
  const lists = await Promise.all(
    chunks.map(async (ids) => {
      const query = new URLSearchParams({ profile_ids: ids.join(','), page: String(page) })
      if (leaderboard) query.set('leaderboard', leaderboard)
      return (await request<{ matches: SearchMatch[] }>(`/search/matches?${query}`)).matches
    }),
  )
  return mergeMatches(...lists)
}

// --- Regiones (servidores del juego) ---

export type Region = 'europe' | 'north_america' | 'south_america' | 'asia' | 'oceania' | 'africa_middle_east'

export const REGION_LABELS: Record<Region, string> = {
  south_america: 'Sudamérica',
  north_america: 'Norteamérica',
  europe: 'Europa',
  asia: 'Asia',
  oceania: 'Oceanía',
  africa_middle_east: 'África y Medio Oriente',
}

export function regionOf(server: string | null): Region | null {
  if (!server) return null
  const s = server.toLowerCase()
  // El orden importa: "australiasoutheast" contiene "us" y "southeastasia" contiene "east".
  if (/australia|newzealand/.test(s)) return 'oceania'
  if (/brazil|chile|argentina|southamerica/.test(s)) return 'south_america'
  if (/asia|india|japan|korea|china|singapore|hongkong|taiwan|indonesia/.test(s)) return 'asia'
  if (/uae|qatar|israel|africa/.test(s)) return 'africa_middle_east'
  if (/^uk|europe|france|germany|norway|sweden|switzerland|poland|italy|spain|netherlands/.test(s)) return 'europe'
  if (/us|canada|mexico/.test(s)) return 'north_america'
  return null
}

/** País y nombre del servidor del juego (centros de datos de Azure). */
const SERVERS: { match: RegExp; country: string; label: string }[] = [
  { match: /^ukwest|^uksouth/, country: 'gb', label: 'Reino Unido' },
  { match: /^westeurope/, country: 'nl', label: 'Países Bajos' },
  { match: /^northeurope/, country: 'ie', label: 'Irlanda' },
  { match: /^france/, country: 'fr', label: 'Francia' },
  { match: /^germany/, country: 'de', label: 'Alemania' },
  { match: /^sweden/, country: 'se', label: 'Suecia' },
  { match: /^norway/, country: 'no', label: 'Noruega' },
  { match: /^poland/, country: 'pl', label: 'Polonia' },
  { match: /^italy/, country: 'it', label: 'Italia' },
  { match: /^spain/, country: 'es', label: 'España' },
  { match: /^switzerland/, country: 'ch', label: 'Suiza' },
  { match: /^(east|west|central|northcentral|southcentral|westcentral)us/, country: 'us', label: 'Estados Unidos' },
  { match: /^canada/, country: 'ca', label: 'Canadá' },
  { match: /^mexico/, country: 'mx', label: 'México' },
  { match: /^brazil/, country: 'br', label: 'Brasil' },
  { match: /^chile/, country: 'cl', label: 'Chile' },
  { match: /^southeastasia/, country: 'sg', label: 'Singapur' },
  { match: /^eastasia/, country: 'hk', label: 'Hong Kong' },
  { match: /india/, country: 'in', label: 'India' },
  { match: /^korea/, country: 'kr', label: 'Corea del Sur' },
  { match: /^japan/, country: 'jp', label: 'Japón' },
  { match: /^australia/, country: 'au', label: 'Australia' },
  { match: /^uae/, country: 'ae', label: 'Emiratos Árabes' },
  { match: /^qatar/, country: 'qa', label: 'Catar' },
  { match: /^israel/, country: 'il', label: 'Israel' },
  { match: /^southafrica/, country: 'za', label: 'Sudáfrica' },
]

export function serverInfo(server: string | null): { country: string | null; label: string } | null {
  if (!server) return null
  const s = server.toLowerCase()
  const hit = SERVERS.find((entry) => entry.match.test(s))
  return hit ? { country: hit.country, label: hit.label } : { country: null, label: server }
}

/** Bandera que representa cada región en los filtros. */
export const REGION_FLAGS: Record<Region, string> = {
  south_america: 'br',
  north_america: 'us',
  europe: 'eu',
  asia: 'sg',
  oceania: 'au',
  africa_middle_east: 'ae',
}

// --- Países ---

export const COUNTRIES = [
  'ar', 'bo', 'br', 'cl', 'co', 'cr', 'ec', 'mx', 'pe', 'py', 'uy', 've', 'us', 'ca', 'es', 'pt', 'fr', 'de', 'it', 'gb',
  'nl', 'be', 'pl', 'cz', 'at', 'ch', 'se', 'no', 'dk', 'fi', 'ru', 'ua', 'by', 'tr', 'gr', 'ro', 'rs', 'hr', 'hu',
  'cn', 'tw', 'hk', 'vn', 'jp', 'kr', 'in', 'th', 'ph', 'id', 'my', 'sg', 'au', 'nz', 'za',
]

const regionNames = (() => {
  try {
    return new Intl.DisplayNames(['es'], { type: 'region' })
  } catch {
    return null
  }
})()

export function countryName(code: string | null | undefined): string {
  if (!code) return 'Sin país'
  return regionNames?.of(code.toUpperCase()) ?? code.toUpperCase()
}

/** País por defecto según la zona horaria (Argentina para America/Argentina/...). */
export function guessCountry(timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): string | null {
  const map: Record<string, string> = {
    'America/Argentina': 'ar',
    'America/Buenos_Aires': 'ar',
    'America/Santiago': 'cl',
    'America/Montevideo': 'uy',
    'America/Asuncion': 'py',
    'America/Lima': 'pe',
    'America/Bogota': 'co',
    'America/Mexico_City': 'mx',
    'America/Sao_Paulo': 'br',
    'Europe/Madrid': 'es',
  }
  const hit = Object.keys(map).find((prefix) => timeZone.startsWith(prefix))
  return hit ? map[hit] : null
}

// --- Filtros locales sobre las partidas ---

export interface MatchFilters {
  civ: string | null
  map: string | null
  region: Region | null
  minElo: number | null
  maxElo: number | null
}

export const NO_FILTERS: MatchFilters = { civ: null, map: null, region: null, minElo: null, maxElo: null }

export function filterMatches(matches: SearchMatch[], filters: MatchFilters): SearchMatch[] {
  return matches.filter((m) => {
    if (filters.civ && !m.players.some((p) => p.civ === filters.civ)) return false
    if (filters.map && m.map !== filters.map) return false
    if (filters.region && regionOf(m.server) !== filters.region) return false
    if (filters.minElo && (m.avg_rating ?? 0) < filters.minElo) return false
    if (filters.maxElo && (m.avg_rating ?? Infinity) > filters.maxElo) return false
    return true
  })
}

/** Une listas de partidas sin repetir, de la más reciente a la más vieja. */
export function mergeMatches(...lists: SearchMatch[][]): SearchMatch[] {
  const seen = new Map<number, SearchMatch>()
  for (const list of lists) for (const m of list) if (!seen.has(m.match_id)) seen.set(m.match_id, m)
  return [...seen.values()].sort((a, b) => (b.started_at ?? '').localeCompare(a.started_at ?? ''))
}

export function durationSeconds(match: SearchMatch): number | null {
  if (!match.started_at || !match.finished_at) return null
  const seconds = (Date.parse(match.finished_at) - Date.parse(match.started_at)) / 1000
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null
}

export function timeAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return ''
  const minutes = Math.round((now - Date.parse(iso)) / 60000)
  if (minutes < 60) return `hace ${Math.max(1, minutes)} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  const days = Math.round(hours / 24)
  return `hace ${days} ${days === 1 ? 'día' : 'días'}`
}

/** Adapta una partida de la búsqueda al formato que usa el análisis de partidas online. */
export function toCommunity(match: SearchMatch, player: MatchPlayer): { match: CommunityMatch; player: CommunityPlayer } {
  return {
    match: {
      match_id: match.match_id,
      started_at: match.started_at,
      duration_s: durationSeconds(match),
      map: match.map ?? '',
      automatch: true,
      format: match.leaderboard_name ?? '',
      players: match.players.map((p) => ({
        profile_id: p.profile_id,
        name: p.name,
        team: p.team,
        won: p.won,
        rating_before: p.rating,
        rating_after: null,
      })),
      replay_available: true,
      replay_profile_ids: match.players.map((p) => p.profile_id),
    },
    player: {
      profile_id: player.profile_id,
      name: player.name,
      country: player.country,
      platform: '',
      recent_matches: 0,
      last_played_at: match.started_at,
    },
  }
}

/** Equipos de una partida en orden, con los jugadores de cada uno. */
export function teamsOf(match: SearchMatch): MatchPlayer[][] {
  const teams = new Map<number, MatchPlayer[]>()
  match.players.forEach((p, index) => {
    const key = p.team ?? 100 + index
    teams.set(key, [...(teams.get(key) ?? []), p])
  })
  return [...teams.entries()].sort((a, b) => a[0] - b[0]).map(([, players]) => players)
}
