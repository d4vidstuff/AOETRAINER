import { createContext, useContext } from 'react'

import type { PageId } from '@/app/navigation'
import type { AutoNotice } from '@/lib/autoReplays'
import type { CommunityMatch, CommunityPlayer } from '@/lib/core'
import type { HistoryEntry } from '@/lib/history'
import type { MatchReport } from '@/lib/report'
import type { Updater } from '@/lib/useUpdater'

export type CoreStatus = 'starting' | 'ready' | 'offline'

export interface OpenReport {
  report: MatchReport
  label: string
  // false: partida de otro jugador (no se muestra como tuya ni se guarda en el historial).
  own?: boolean
}

export interface ViewedProfile {
  profileId: number
  name: string | null
}

export interface AppState {
  page: PageId
  go: (page: PageId) => void
  version: string | null
  core: CoreStatus
  retryCore: () => Promise<void>
  updater: Updater
  analysis: {
    busy: boolean
    error: string | null
    current: OpenReport | null
    analyzingMatchId: number | null
    analyzeFile: (file: File) => void
    analyzeMatch: (match: CommunityMatch, player: CommunityPlayer) => Promise<void>
    open: (entry: HistoryEntry) => void
    close: () => void
  }
  // Tus partidas nuevas se analizan solas (con la cuenta vinculada).
  autoReplays: {
    enabled: boolean
    setEnabled: (enabled: boolean) => void
    working: boolean
    notice: AutoNotice | null
    dismiss: () => void
  }
  // Perfil que se está mirando en Perfiles (null: el tuyo).
  profile: ViewedProfile | null
  openProfile: (profile: ViewedProfile | null) => void
  // Partida que se le pasa al coach con IA para preguntarle sobre ella.
  coachAttachment: OpenReport | null
  askCoach: (attachment: OpenReport) => void
  clearCoachAttachment: () => void
}

export const AppContext = createContext<AppState | null>(null)

export function useApp(): AppState {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp fuera de AppProvider')
  return value
}
