import { createContext, useContext } from 'react'

import type { PageId } from '@/app/navigation'
import type { AutoNotice } from '@/lib/autoReplays'
import type { CloudHistory } from '@/lib/cloudHistory'
import type { LiveMatchState } from '@/lib/liveMatch'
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

// Una pestaña de Informes: se abre al analizar (cargando) o al abrir una partida del historial.
export interface ReportTab {
  id: string
  label: string
  status: 'loading' | 'ready' | 'error'
  report: MatchReport | null
  error: string | null
  own: boolean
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
    // Hay un análisis en curso (uno a la vez).
    busy: boolean
    analyzingMatchId: number | null
    tabs: ReportTab[]
    activeTab: string | null
    analyzeFile: (file: File) => void
    analyzeMatch: (match: CommunityMatch, player: CommunityPlayer) => Promise<void>
    // Abre una partida del historial en su pestaña (o va a la que ya estaba abierta).
    open: (entry: HistoryEntry) => void
    selectTab: (id: string) => void
    closeTab: (id: string) => void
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
  // Tu partida en curso y lo público de tu rival (con la cuenta vinculada).
  liveMatch: LiveMatchState
  // Copia del historial en la nube.
  cloud: CloudHistory
  // Práctica guiada: buscar ya las replays nuevas del juego.
  practice: { checking: boolean; check: () => Promise<void> }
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
