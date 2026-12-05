import { useCallback, useEffect, useState } from 'react'

import { getCoachStatus, type CoachStatus } from '@/lib/coachApi'

/** Estado del coach: rápido mientras hay algo en curso, cada 5 s el resto del tiempo. */
export function useCoachStatus(enabled: boolean) {
  const [status, setStatus] = useState<CoachStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const refresh = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let timer: number | undefined
    const load = async () => {
      let busy = false
      try {
        const next = await getCoachStatus()
        if (cancelled) return
        setStatus(next)
        setError(null)
        busy =
          Object.values(next.jobs).some((job) => job && ['downloading', 'paused', 'finishing'].includes(job.state)) ||
          next.pros.state === 'running' ||
          next.library.running
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught))
      }
      if (!cancelled) timer = window.setTimeout(() => void load(), busy ? 1000 : 5000)
    }
    void load()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [enabled, tick])

  return { status, error, refresh }
}
