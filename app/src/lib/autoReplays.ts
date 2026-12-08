// Replays automáticas: con la cuenta vinculada, cada 3 minutos se miran tus últimas partidas y
// las nuevas que terminaron se analizan solas y quedan en el Historial. La replay a veces tarda
// en estar disponible: se reintenta un rato antes de dejarla.

import { useCallback, useEffect, useRef, useState } from 'react'

import { useSharedState } from '@/coach/store'
import { analyzeCommunityMatch } from '@/lib/core'
import { formatDate } from '@/lib/format'
import { addToHistory, type HistoryEntry } from '@/lib/history'
import { matchesOf, type SearchMatch } from '@/lib/search'

export const POLL_MS = 3 * 60 * 1000
export const MAX_TRIES = 6
const SEEN_LIMIT = 200

export interface AutoReplayState {
  enabled: boolean
  // Solo se analizan las partidas que empezaron después de esto (al activar, no se repasa todo).
  since: string | null
  // Partidas ya analizadas o descartadas.
  seen: number[]
}

export const DEFAULT_AUTO: AutoReplayState = { enabled: true, since: null, seen: [] }

/** Partidas tuyas terminadas, nuevas y sin analizar, de la más vieja a la más nueva. */
export function pendingMatches(matches: SearchMatch[], profileId: number, since: string, seen: number[]): SearchMatch[] {
  const done = new Set(seen)
  return matches
    .filter(
      (m) =>
        m.finished_at !== null &&
        m.started_at !== null &&
        m.started_at > since &&
        !done.has(m.match_id) &&
        m.players.some((p) => p.profile_id === profileId),
    )
    .sort((a, b) => (a.started_at ?? '').localeCompare(b.started_at ?? ''))
}

export interface AutoNotice {
  entry: HistoryEntry
  won: boolean | null
}

export function useAutoReplays(profileId: number | null, coreReady: boolean) {
  const [state, setState] = useSharedState<AutoReplayState>('auto-replays', DEFAULT_AUTO)
  const [notice, setNotice] = useState<AutoNotice | null>(null)
  const [working, setWorking] = useState(false)
  const tries = useRef(new Map<number, number>())
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])

  // Al activar (o al vincular la cuenta) se arranca desde ahora.
  useEffect(() => {
    if (state.enabled && profileId && !state.since) setState((prev) => ({ ...prev, since: new Date().toISOString() }))
  }, [state.enabled, state.since, profileId, setState])

  const check = useCallback(async () => {
    const current = stateRef.current
    if (!profileId || !current.enabled || !current.since) return
    let recent: SearchMatch[]
    try {
      recent = await matchesOf([profileId], null, 1)
    } catch {
      return
    }
    const pending = pendingMatches(recent, profileId, current.since, current.seen)
    for (const match of pending) {
      setWorking(true)
      const seat = match.players.find((p) => p.profile_id === profileId) ?? null
      try {
        const report = await analyzeCommunityMatch(match.match_id, profileId)
        if (match.map) report.match.map = match.map
        const entry = addToHistory({
          label: `Partida ${match.match_id} de ${seat?.name ?? 'vos'} (${formatDate(match.started_at)})`,
          source: 'community',
          report,
          own: true,
        })
        setNotice({ entry, won: seat?.won ?? null })
        setState((prev) => ({ ...prev, seen: [match.match_id, ...prev.seen].slice(0, SEEN_LIMIT) }))
      } catch {
        // La replay todavía no está (o falló la descarga): se reintenta en la próxima vuelta.
        const count = (tries.current.get(match.match_id) ?? 0) + 1
        tries.current.set(match.match_id, count)
        if (count >= MAX_TRIES) setState((prev) => ({ ...prev, seen: [match.match_id, ...prev.seen].slice(0, SEEN_LIMIT) }))
      } finally {
        setWorking(false)
      }
    }
  }, [profileId, setState])

  useEffect(() => {
    if (!coreReady || !profileId || !state.enabled) return
    void check()
    const id = window.setInterval(() => void check(), POLL_MS)
    return () => window.clearInterval(id)
  }, [coreReady, profileId, state.enabled, check])

  return {
    enabled: state.enabled,
    setEnabled: (enabled: boolean) => setState((prev) => ({ ...prev, enabled, since: enabled ? new Date().toISOString() : prev.since })),
    working,
    notice,
    dismiss: () => setNotice(null),
  }
}
