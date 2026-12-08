// Junta partidas ranked recientes desde aoe2companion para las estadísticas del meta.
// La llama pg_cron cada 30 minutos. En cada pasada toma una página al azar del ranking de
// 1v1 y otra del de equipos, y trae las últimas partidas de 40 jugadores de cada una: pocos
// pedidos por vez para no cargar la API de la comunidad. Guarda 28 días.

import { createClient } from 'jsr:@supabase/supabase-js@2'

const API = 'https://data.aoe2companion.com/api'
const USER_AGENT = 'AOETRAINER-meta/1 (+https://github.com/d4vidstuff/AOETRAINER)'
const BOARDS = ['rm_1v1', 'rm_team'] as const
const PAGE_SIZE = 100
const IDS_PER_REQUEST = 20
const REQUESTS_PER_BOARD = 2
const KEEP_DAYS = 28
const TOTAL_TTL_MS = 6 * 60 * 60 * 1000

type Board = (typeof BOARDS)[number]

interface CompanionPlayer {
  profileId?: number
  civ?: string | null
  rating?: number | null
  won?: boolean | null
  team?: number | null
  active?: boolean | null
}

interface CompanionMatch {
  matchId?: number
  started?: string | null
  finished?: string | null
  abandoned?: boolean | null
  leaderboardId?: string | null
  mapName?: string | null
  teams?: { players?: CompanionPlayer[] }[]
}

async function get<T>(path: string): Promise<T> {
  const response = await fetch(API + path, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } })
  if (!response.ok) throw new Error(`aoe2companion ${response.status} en ${path}`)
  return (await response.json()) as T
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/** Una partida sirve si terminó, es del ranking pedido y todos tienen civ y resultado. */
function usable(match: CompanionMatch, board: Board) {
  if (!match.matchId || !match.started || !match.finished || match.abandoned) return null
  if (match.leaderboardId !== board) return null
  const players = (match.teams ?? []).flatMap((team) => team.players ?? [])
  if (players.some((p) => !p.profileId || !p.civ || typeof p.won !== 'boolean')) return null
  const winners = players.filter((p) => p.won).length
  if (board === 'rm_1v1' && (players.length !== 2 || winners !== 1)) return null
  if (board === 'rm_team' && (players.length < 4 || players.length % 2 !== 0 || winners !== players.length / 2)) return null
  const ratings = players.map((p) => p.rating).filter((r): r is number => typeof r === 'number')
  return {
    match: {
      match_id: match.matchId,
      leaderboard: board,
      started_at: match.started,
      map: match.mapName ?? null,
      avg_rating: ratings.length ? Math.round(ratings.reduce((a, b) => a + b, 0) / ratings.length) : null,
    },
    players: players.map((p) => ({
      match_id: match.matchId!,
      profile_id: p.profileId!,
      civ: p.civ!,
      team: p.team ?? null,
      won: p.won!,
      rating: typeof p.rating === 'number' ? p.rating : null,
    })),
  }
}

Deno.serve(async (request) => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  // La clave la guarda la base en meta_state (que nadie puede leer desde afuera) y la manda pg_cron.
  const { data: secret } = await db.from('meta_state').select('value').eq('key', 'collect_secret').maybeSingle()
  if (typeof secret?.value !== 'string' || request.headers.get('x-collect-secret') !== secret.value) {
    return new Response('No autorizado', { status: 401 })
  }
  const summary: Record<string, unknown> = {}

  for (const board of BOARDS) {
    try {
      // Total de jugadores del ranking (se renueva cada 6 horas).
      const { data: state } = await db.from('meta_state').select('value, updated_at').eq('key', `total:${board}`).maybeSingle()
      let total = typeof state?.value === 'number' ? state.value : 0
      if (!total || Date.now() - new Date(state!.updated_at).getTime() > TOTAL_TTL_MS) {
        const first = await get<{ total?: number }>(`/leaderboards/${board}?page=1`)
        total = first.total ?? 0
        await db.from('meta_state').upsert({ key: `total:${board}`, value: total, updated_at: new Date().toISOString() })
      }
      const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
      const page = 1 + Math.floor(Math.random() * pages)
      const ranking = await get<{ players?: CompanionPlayer[] }>(`/leaderboards/${board}?page=${page}`)
      const ids = shuffle((ranking.players ?? []).filter((p) => p.active !== false && p.profileId).map((p) => p.profileId!))

      const matches = new Map<number, ReturnType<typeof usable>>()
      for (let i = 0; i < REQUESTS_PER_BOARD; i++) {
        const chunk = ids.slice(i * IDS_PER_REQUEST, (i + 1) * IDS_PER_REQUEST)
        if (chunk.length === 0) break
        const data = await get<{ matches?: CompanionMatch[] }>(
          `/matches?profile_ids=${chunk.join(',')}&leaderboard_ids=${board}&page=1`,
        )
        for (const match of data.matches ?? []) {
          const row = usable(match, board)
          if (row) matches.set(row.match.match_id, row)
        }
      }

      const rows = [...matches.values()].filter((r) => r !== null)
      if (rows.length > 0) {
        const { error: matchError } = await db
          .from('meta_matches')
          .upsert(rows.map((r) => r.match), { onConflict: 'match_id', ignoreDuplicates: true })
        if (matchError) throw matchError
        const { error: playerError } = await db
          .from('meta_players')
          .upsert(rows.flatMap((r) => r.players), { onConflict: 'match_id,profile_id', ignoreDuplicates: true })
        if (playerError) throw playerError
      }
      summary[board] = { page, pages, matches: rows.length }
    } catch (error) {
      summary[board] = { error: error instanceof Error ? error.message : String(error) }
    }
  }

  const cutoff = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString()
  const { error: cleanupError } = await db.from('meta_matches').delete().lt('started_at', cutoff)
  if (cleanupError) summary.cleanup = cleanupError.message

  return Response.json(summary)
})
