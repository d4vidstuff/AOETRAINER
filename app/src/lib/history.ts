import { useCallback, useEffect, useState } from 'react'

import type { MatchReport } from '@/lib/report'

// Historial de partidas analizadas, guardado en esta computadora (localStorage).

export interface HistoryEntry {
  id: string
  label: string
  source: 'file' | 'community'
  analyzedAt: string
  report: MatchReport
  // Partida online tuya (las de otros jugadores no se guardan).
  own?: boolean
}

export const HISTORY_KEY = 'aoetrainer.history'
export const HISTORY_LIMIT = 30
const EVENT = 'aoetrainer-history'

export function entryId(report: MatchReport, label: string): string {
  const names = report.players.map((p) => p.name).join('|')
  return `${report.match.played_at ?? ''}|${report.match.duration_s}|${names}|${label}`
}

export function readHistory(): HistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    // Las partidas online de otros jugadores (analizadas desde el buscador) no son tu historial.
    return Array.isArray(parsed)
      ? (parsed as HistoryEntry[]).filter((e) => e && e.report && e.id && (e.source !== 'community' || e.own === true))
      : []
  } catch {
    return []
  }
}

function writeHistory(entries: HistoryEntry[]): void {
  // Si no entra en el almacenamiento, se descartan las más viejas hasta que entre.
  let list = entries.slice(0, HISTORY_LIMIT)
  while (list.length > 0) {
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(list))
      break
    } catch {
      list = list.slice(0, -1)
    }
  }
  if (list.length === 0) {
    try {
      window.localStorage.removeItem(HISTORY_KEY)
    } catch {
      // Sin almacenamiento disponible.
    }
  }
  window.dispatchEvent(new Event(EVENT))
}

/** Agrega una partida al principio. Si ya estaba, la mueve arriba. */
export function addToHistory(entry: Omit<HistoryEntry, 'id' | 'analyzedAt'>, now = new Date()): HistoryEntry {
  const full: HistoryEntry = { ...entry, id: entryId(entry.report, entry.label), analyzedAt: now.toISOString() }
  writeHistory([full, ...readHistory().filter((e) => e.id !== full.id)])
  return full
}

export function removeFromHistory(id: string): void {
  writeHistory(readHistory().filter((e) => e.id !== id))
}

export function clearHistory(): void {
  writeHistory([])
}

export function useHistory(): HistoryEntry[] {
  const [entries, setEntries] = useState<HistoryEntry[]>(readHistory)
  const refresh = useCallback(() => setEntries(readHistory()), [])
  useEffect(() => {
    window.addEventListener(EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(EVENT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [refresh])
  return entries
}

/** Jugador de la perspectiva de la replay (o el primero humano si no hay). */
export function mainPlayer(report: MatchReport) {
  return report.players.find((p) => p.is_perspective) ?? report.players.find((p) => !p.is_ai) ?? report.players[0]
}
