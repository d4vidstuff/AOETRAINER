import { invoke, isTauri } from '@tauri-apps/api/core'

import type { MatchReport } from './report'

// En la app de escritorio, Tauri elige el puerto del núcleo y lo informa con core_url.
// En el navegador (npm run dev), se usa VITE_CORE_URL o el puerto por defecto del núcleo.
const DEV_CORE_URL = import.meta.env.VITE_CORE_URL ?? 'http://127.0.0.1:8765'

let cachedUrl: Promise<string> | null = null

export function coreUrl(): Promise<string> {
  if (!cachedUrl) {
    cachedUrl = isTauri() ? invoke<string>('core_url') : Promise.resolve(DEV_CORE_URL)
  }
  return cachedUrl
}

export class CoreError extends Error {}

export async function checkHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${await coreUrl()}/health`)
    return response.ok
  } catch {
    return false
  }
}

// El núcleo tarda unos segundos en arrancar la primera vez: se reintenta hasta el límite.
export async function waitForCore(timeoutMs = 30_000, intervalMs = 500): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await checkHealth()) return true
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  return false
}

export async function analyzeReplay(file: File): Promise<MatchReport> {
  let response: Response
  try {
    response = await fetch(`${await coreUrl()}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    })
  } catch {
    throw new CoreError('No se pudo conectar con el núcleo de análisis.')
  }
  if (!response.ok) {
    let detail = `El núcleo respondió con el código ${response.status}.`
    try {
      const body = (await response.json()) as { detail?: unknown }
      if (typeof body.detail === 'string') detail = body.detail
    } catch {
      // Respuesta sin JSON: se usa el mensaje genérico.
    }
    throw new CoreError(detail)
  }
  return (await response.json()) as MatchReport
}

// --- Buscador de partidas (API comunitaria del juego, a través del núcleo) ---

export interface CommunityPlayer {
  profile_id: number
  name: string
  country: string | null
  platform: string
  recent_matches: number
  last_played_at: string | null
}

export interface CommunityMatchPlayer {
  profile_id: number
  name: string
  team: number | null
  won: boolean | null
  rating_before: number | null
  rating_after: number | null
}

export interface CommunityMatch {
  match_id: number
  started_at: string | null
  duration_s: number | null
  map: string
  automatch: boolean
  format: string
  players: CommunityMatchPlayer[]
  replay_available: boolean
  replay_profile_ids: number[]
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${await coreUrl()}${path}`, init)
  } catch {
    throw new CoreError('No se pudo conectar con el núcleo de análisis.')
  }
  if (!response.ok) {
    let detail = `El núcleo respondió con el código ${response.status}.`
    try {
      const body = (await response.json()) as { detail?: unknown }
      if (typeof body.detail === 'string') detail = body.detail
    } catch {
      // Respuesta sin JSON: se usa el mensaje genérico.
    }
    throw new CoreError(detail)
  }
  return (await response.json()) as T
}

export async function searchPlayers(name: string): Promise<CommunityPlayer[]> {
  const body = await request<{ players: CommunityPlayer[] }>(
    `/community/players?name=${encodeURIComponent(name)}`,
  )
  return body.players
}

export async function playerMatches(profileId: number): Promise<CommunityMatch[]> {
  const body = await request<{ matches: CommunityMatch[] }>(`/community/players/${profileId}/matches`)
  return body.matches
}

export function analyzeCommunityMatch(matchId: number, profileId: number): Promise<MatchReport> {
  return request<MatchReport>(`/community/matches/${matchId}/analyze?profile_id=${profileId}`, {
    method: 'POST',
  })
}
