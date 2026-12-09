import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { getLibrary } from '@/lib/coachApi'
import { request } from '@/lib/core'
import { addToHistory, useHistory } from '@/lib/history'
import { DRILL_BY_ID, freshReplays, newAttempts, PRACTICE_POLL_MS, usePractice } from '@/lib/practice'
import type { MatchReport } from '@/lib/report'

/**
 * Corre en la ventana principal: con un ejercicio activo, cada minuto toma las replays nuevas del
 * juego (la biblioteca las analiza sola), las suma al historial y anota los intentos.
 */
export function usePracticeRunner(coreReady: boolean) {
  const [practice, setPractice] = usePractice()
  const entries = useHistory()
  const [checking, setChecking] = useState(false)
  const busy = useRef(false)
  const drill = practice.active ? DRILL_BY_ID[practice.active] : null
  const startedAt = practice.startedAt

  const check = useCallback(async () => {
    if (!drill || !startedAt || busy.current) return
    busy.current = true
    setChecking(true)
    try {
      const { items } = await getLibrary()
      const fresh = freshReplays(items, startedAt, practice.seenReplays)
      for (const item of fresh) {
        const report = await request<MatchReport>(`/library/${encodeURIComponent(item.id)}`)
        addToHistory({ label: `Práctica: ${drill.title} (${item.map})`, source: 'file', report, own: true })
      }
      if (fresh.length) {
        setPractice((prev) => ({ ...prev, seenReplays: [...prev.seenReplays, ...fresh.map((i) => i.id)].slice(-200) }))
      }
    } catch {
      // El núcleo no responde: se reintenta en la próxima vuelta.
    } finally {
      busy.current = false
      setChecking(false)
    }
  }, [drill, startedAt, practice.seenReplays, setPractice])

  useEffect(() => {
    if (!drill || !coreReady) return
    const first = window.setTimeout(() => void check(), 1500)
    const timer = window.setInterval(() => void check(), PRACTICE_POLL_MS)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [drill, coreReady, check])

  // Cada partida nueva del historial (también las que analizás a mano) se evalúa.
  useEffect(() => {
    if (!drill || !startedAt) return
    const known = practice.attempts[drill.id] ?? []
    const added = newAttempts(drill, startedAt, entries, known)
    if (added.length === 0) return
    setPractice((prev) => ({
      ...prev,
      attempts: { ...prev.attempts, [drill.id]: [...(prev.attempts[drill.id] ?? []), ...added].slice(-50) },
    }))
  }, [drill, startedAt, entries, practice.attempts, setPractice])

  return useMemo(() => ({ checking, check }), [checking, check])
}
