import { getVersion } from '@tauri-apps/api/app'
import { isTauri } from '@tauri-apps/api/core'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import { AppContext, type AppState, type CoreStatus, type OpenReport, type ViewedProfile } from '@/app/appState'
import { usePage } from '@/app/navigation'
import { useAccount } from '@/coach/store'
import { useAutoReplays } from '@/lib/autoReplays'
import { analyzeCommunityMatch, analyzeReplay, CoreError, waitForCore, type CommunityMatch, type CommunityPlayer } from '@/lib/core'
import { formatDate } from '@/lib/format'
import { addToHistory, type HistoryEntry } from '@/lib/history'
import type { MatchReport } from '@/lib/report'
import { useUpdater } from '@/lib/useUpdater'

export function AppProvider({ children }: { children: ReactNode }) {
  const [page, go] = usePage()
  const [version, setVersion] = useState<string | null>(null)
  const [core, setCore] = useState<CoreStatus>('starting')
  const updater = useUpdater()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [account] = useAccount()
  const [current, setCurrent] = useState<OpenReport | null>(null)
  const [analyzingMatchId, setAnalyzingMatchId] = useState<number | null>(null)
  const [coachAttachment, setCoachAttachment] = useState<OpenReport | null>(null)
  const [profile, setProfile] = useState<ViewedProfile | null>(null)
  const autoReplays = useAutoReplays(account.profileId, core === 'ready')

  useEffect(() => {
    if (!isTauri()) return
    getVersion()
      .then(setVersion)
      .catch(() => setVersion(null))
  }, [])

  useEffect(() => {
    let active = true
    void waitForCore().then((ok) => {
      if (active) setCore(ok ? 'ready' : 'offline')
    })
    return () => {
      active = false
    }
  }, [])

  const retryCore = useCallback(async () => {
    setCore('starting')
    setCore((await waitForCore()) ? 'ready' : 'offline')
  }, [])

  const run = useCallback(async (label: string, source: HistoryEntry['source'], task: () => Promise<MatchReport>, own = true) => {
    setBusy(true)
    setError(null)
    setCurrent(null)
    try {
      const report = await task()
      if (own) addToHistory({ label, source, report, own })
      setCurrent({ report, label, own })
    } catch (caught) {
      setError(caught instanceof CoreError ? caught.message : 'Ocurrió un error inesperado.')
    } finally {
      setBusy(false)
    }
  }, [])

  const analyzeFile = useCallback((file: File) => void run(file.name, 'file', () => analyzeReplay(file)), [run])

  const analyzeMatch = useCallback(
    async (match: CommunityMatch, player: CommunityPlayer) => {
      setAnalyzingMatchId(match.match_id)
      const own = account.profileId !== null && account.profileId === player.profile_id
      const label = `Partida ${match.match_id} de ${player.name} (${formatDate(match.started_at)})`
      await run(
        label,
        'community',
        async () => {
        const report = await analyzeCommunityMatch(match.match_id, player.profile_id)
        // En partidas recientes la replay guarda la ubicación base (por ejemplo "Arena") y el
        // servidor del juego el mapa exacto que se jugó ("Arabian Desert"): se muestra el exacto.
        if (match.map) report.match.map = match.map
        return report
        },
        own,
      )
      setAnalyzingMatchId(null)
    },
    [run, account.profileId],
  )

  const value = useMemo<AppState>(
    () => ({
      page,
      go,
      version,
      core,
      retryCore,
      updater,
      analysis: {
        busy,
        error,
        current,
        analyzingMatchId,
        analyzeFile,
        analyzeMatch,
        open: (entry) => {
          setError(null)
          setCurrent({ report: entry.report, label: entry.label })
        },
        close: () => setCurrent(null),
      },
      autoReplays,
      profile,
      openProfile: (next) => {
        setProfile(next)
        go('profile')
      },
      coachAttachment,
      askCoach: (attachment) => {
        setCoachAttachment(attachment)
        go('coach-ai')
      },
      clearCoachAttachment: () => setCoachAttachment(null),
    }),
    [page, go, version, core, retryCore, updater, busy, error, current, analyzingMatchId, analyzeFile, analyzeMatch, autoReplays, profile, coachAttachment],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
