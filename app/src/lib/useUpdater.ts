import { useCallback, useEffect, useRef, useState } from 'react'

import { openExternal } from '@/coach/native'
import {
  checkForUpdate,
  installUpdate,
  updatesSupported,
  type DownloadProgress,
  type UpdateStatus,
} from '@/lib/updates'

export type UpdatePhase = 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'installing' | 'error'

export interface Updater {
  supported: boolean
  phase: UpdatePhase
  status: UpdateStatus | null
  progress: DownloadProgress | null
  error: string | null
  /** El aviso flotante está visible. */
  noticeOpen: boolean
  check: (manual: boolean) => Promise<void>
  install: () => Promise<void>
  openReleasePage: () => void
  showNotice: () => void
  dismiss: () => void
}

/**
 * Consulta si hay una versión nueva al abrir la app. La consulta automática no muestra
 * errores (por ejemplo, sin internet); la manual sí.
 */
export function useUpdater(): Updater {
  const [phase, setPhase] = useState<UpdatePhase>('idle')
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const [progress, setProgress] = useState<DownloadProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [noticeOpen, setNoticeOpen] = useState(false)
  const autoChecked = useRef(false)

  const check = useCallback(async (manual: boolean) => {
    if (!updatesSupported) return
    setPhase('checking')
    setError(null)
    try {
      const result = await checkForUpdate()
      setStatus(result)
      setPhase(result.available ? 'available' : 'current')
      setNoticeOpen(result.available)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
      setPhase(manual ? 'error' : 'idle')
      setNoticeOpen(manual)
    }
  }, [])

  const install = useCallback(async () => {
    setError(null)
    setProgress(null)
    setPhase('downloading')
    setNoticeOpen(true)
    try {
      await installUpdate((next) => {
        setProgress(next)
        if (next.total > 0 && next.downloaded >= next.total) setPhase('installing')
      })
      // Si todo salió bien la app se cierra; esto queda por si tarda en hacerlo.
      setPhase('installing')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
      setPhase('error')
    }
  }, [])

  useEffect(() => {
    if (autoChecked.current) return
    autoChecked.current = true
    void check(false)
  }, [check])

  // "Estás al día" se muestra unos segundos y vuelve al botón normal.
  useEffect(() => {
    if (phase !== 'current') return
    const timer = window.setTimeout(() => setPhase('idle'), 5000)
    return () => window.clearTimeout(timer)
  }, [phase])

  const openReleasePage = useCallback(() => {
    if (status) void openExternal(status.releaseUrl)
  }, [status])

  return {
    supported: updatesSupported,
    phase,
    status,
    progress,
    error,
    noticeOpen,
    check,
    install,
    openReleasePage,
    showNotice: () => setNoticeOpen(true),
    dismiss: () => setNoticeOpen(false),
  }
}
