// Partida en curso de tu cuenta (aoe2companion, a través del núcleo) y lo público de tu rival:
// ELO, civilizaciones que más juega, cómo le va con la de hoy y en este mapa, y cuánto duran sus
// partidas. Solo datos que cualquiera ve en su perfil: nada de lo que pasa dentro de la partida.

import { useCallback, useEffect, useRef, useState } from 'react'

import { recentMatches, seatOf, summarize, type PlayerSummary } from '@/lib/profile'
import { durationSeconds, matchesOf, type MatchPlayer, type SearchMatch } from '@/lib/search'

// Cada cuánto se mira si empezó una partida (solo con la app abierta y la cuenta vinculada).
export const LIVE_POLL_MS = 60 * 1000
// Una partida "en curso" que empezó hace más que esto ya terminó (aoe2companion a veces no se entera).
export const STALE_AFTER_MS = 2 * 60 * 60 * 1000

export function currentMatch(matches: SearchMatch[], profileId: number, now = Date.now()): SearchMatch | null {
  return (
    matches
      .filter((m) => m.finished_at === null && m.started_at !== null && seatOf(m, profileId) !== null)
      .filter((m) => now - Date.parse(m.started_at!) < STALE_AFTER_MS)
      .sort((a, b) => (b.started_at ?? '').localeCompare(a.started_at ?? ''))[0] ?? null
  )
}

/** Los rivales: los del otro equipo (en 1v1, el otro jugador). */
export function rivalsOf(match: SearchMatch, profileId: number): MatchPlayer[] {
  const me = seatOf(match, profileId)
  if (!me) return []
  return match.players.filter((p) => p.profile_id !== profileId && (me.team === null || p.team !== me.team))
}

export interface WinRecord {
  games: number
  wins: number
}

export interface RivalScouting {
  player: MatchPlayer
  summary: PlayerSummary | null
  // Con la civilización que eligió hoy y en este mapa (sus partidas recientes).
  withCiv: WinRecord | null
  onMap: WinRecord | null
  // Duración media de sus partidas ganadas y perdidas (minutos de reloj real).
  winMinutes: number | null
  lossMinutes: number | null
  // Qué tan seguido elige esta civilización (0 a 1).
  civShare: number | null
}

function averageMinutes(matches: SearchMatch[]): number | null {
  const durations = matches.map(durationSeconds).filter((d): d is number => d !== null && d > 60)
  if (durations.length === 0) return null
  return Math.round(durations.reduce((sum, d) => sum + d, 0) / durations.length / 60)
}

export function scout(player: MatchPlayer, matches: SearchMatch[], map: string | null, currentId: number): RivalScouting {
  const past = matches.filter((m) => m.match_id !== currentId)
  const summary = summarize(player.profile_id, past)
  const decided = past
    .map((match) => ({ match, seat: seatOf(match, player.profile_id) }))
    .filter((x): x is { match: SearchMatch; seat: MatchPlayer } => x.seat !== null && typeof x.seat.won === 'boolean')
  const record = (list: typeof decided): WinRecord | null =>
    list.length ? { games: list.length, wins: list.filter((x) => x.seat.won).length } : null
  const civGames = player.civ ? decided.filter((x) => x.seat.civ === player.civ) : []
  return {
    player,
    summary,
    withCiv: record(civGames),
    onMap: map ? record(decided.filter((x) => x.match.map === map)) : null,
    winMinutes: averageMinutes(decided.filter((x) => x.seat.won).map((x) => x.match)),
    lossMinutes: averageMinutes(decided.filter((x) => !x.seat.won).map((x) => x.match)),
    civShare: decided.length && player.civ ? civGames.length / decided.length : null,
  }
}

export interface LiveMatchState {
  match: SearchMatch | null
  me: MatchPlayer | null
  rivals: RivalScouting[]
  loading: boolean
  // La partida se vio recién (para mostrar el aviso una sola vez por partida).
  fresh: boolean
  dismiss: () => void
}

export function useLiveMatch(profileId: number | null, coreReady: boolean): LiveMatchState {
  const [match, setMatch] = useState<SearchMatch | null>(null)
  const [rivals, setRivals] = useState<RivalScouting[]>([])
  const [loading, setLoading] = useState(false)
  const [dismissed, setDismissed] = useState<number | null>(null)
  const current = useRef<number | null>(null)

  const check = useCallback(async () => {
    if (!profileId) return
    let found: SearchMatch | null
    try {
      found = currentMatch(await matchesOf([profileId], null, 1), profileId)
    } catch {
      return
    }
    setMatch(found)
    if (!found) {
      current.current = null
      setRivals([])
      return
    }
    if (current.current === found.match_id) return
    current.current = found.match_id
    setRivals(rivalsOf(found, profileId).map((player) => scout(player, [], found.map, found.match_id)))
    setLoading(true)
    try {
      const scouted = await Promise.all(
        rivalsOf(found, profileId).map(async (player) =>
          scout(player, await recentMatches(player.profile_id, 2).catch(() => []), found.map, found.match_id),
        ),
      )
      if (current.current === found.match_id) setRivals(scouted)
    } finally {
      setLoading(false)
    }
  }, [profileId])

  useEffect(() => {
    if (!profileId || !coreReady) return
    const first = window.setTimeout(() => void check(), 2000)
    const timer = window.setInterval(() => void check(), LIVE_POLL_MS)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [profileId, coreReady, check])

  const me = match && profileId ? seatOf(match, profileId) : null
  return {
    match: profileId ? match : null,
    me,
    rivals: profileId ? rivals : [],
    loading,
    fresh: match !== null && dismissed !== match.match_id,
    dismiss: () => setDismissed(match?.match_id ?? null),
  }
}
