// Copia del historial en el servidor (Supabase), si la activás. Cada partida analizada se sube
// sola; con el código de recuperación se trae a otra PC. Se guardan hasta 300 en la nube
// (en esta computadora, las últimas 30).

import { useCallback, useEffect, useRef, useState } from 'react'

import { useSharedState } from '@/coach/store'
import { mergeIntoHistory, onHistoryRemoved, useHistory, type HistoryEntry } from '@/lib/history'
import { signIn } from '@/lib/social'
import { serverMessage, supabase } from '@/lib/supabase'

export const CLOUD_LIMIT = 300
// Partidas por pedido al subir (cada informe pesa entre 3 y 15 KB).
const BATCH = 10

export interface CloudSettings {
  enabled: boolean
  // Partidas que ya están en la nube (para no subirlas de nuevo).
  uploaded: string[]
}

export const DEFAULT_CLOUD: CloudSettings = { enabled: false, uploaded: [] }

interface Row {
  entry_id: string
  label: string
  source: 'file' | 'community'
  own: boolean
  analyzed_at: string
  played_at: string | null
  report: HistoryEntry['report']
}

export function toRow(entry: HistoryEntry): Row {
  return {
    entry_id: entry.id,
    label: entry.label.slice(0, 200),
    source: entry.source,
    own: entry.own !== false,
    analyzed_at: entry.analyzedAt,
    played_at: entry.report.match.played_at,
    report: entry.report,
  }
}

export function fromRow(row: Row): HistoryEntry {
  return { id: row.entry_id, label: row.label, source: row.source, own: row.own, analyzedAt: row.analyzed_at, report: row.report }
}

/** Las que faltan subir, de la más vieja a la más nueva (así la nube recorta las viejas). */
export function pendingUploads(entries: HistoryEntry[], uploaded: string[]): HistoryEntry[] {
  const done = new Set(uploaded)
  return entries.filter((e) => !done.has(e.id)).sort((a, b) => a.analyzedAt.localeCompare(b.analyzedAt))
}

export type CloudStatus = 'off' | 'connecting' | 'syncing' | 'ready' | 'error'

export interface CloudHistory {
  settings: CloudSettings
  status: CloudStatus
  error: string | null
  // Partidas guardadas en la nube (null si no se sabe).
  count: number | null
  enable: () => void
  disable: () => void
  backupCode: () => Promise<string>
  restore: (code: string) => Promise<{ copied: number; added: number }>
  download: () => Promise<number>
}

async function remoteCount(): Promise<number> {
  const { count, error } = await supabase().from('match_history').select('entry_id', { count: 'exact', head: true })
  if (error) throw error
  return count ?? 0
}

async function downloadAll(): Promise<HistoryEntry[]> {
  const { data, error } = await supabase()
    .from('match_history')
    .select('entry_id, label, source, own, analyzed_at, played_at, report')
    .order('analyzed_at', { ascending: false })
    .limit(CLOUD_LIMIT)
  if (error) throw error
  return (data as Row[]).map(fromRow)
}

export function useCloudHistory(): CloudHistory {
  const [settings, setSettings] = useSharedState<CloudSettings>('cloud-history', DEFAULT_CLOUD)
  const entries = useHistory()
  const [status, setStatus] = useState<CloudStatus>('off')
  const [error, setError] = useState<string | null>(null)
  const [count, setCount] = useState<number | null>(null)
  const busy = useRef(false)

  const fail = useCallback((caught: unknown) => {
    setError(serverMessage(caught))
    setStatus('error')
  }, [])

  // Con la copia activa: sesión y subida de lo que falte, cada vez que cambia el historial.
  useEffect(() => {
    if (!settings.enabled || busy.current) return
    const pending = pendingUploads(entries, settings.uploaded)
    busy.current = true
    void (async () => {
      try {
        setStatus((s) => (s === 'off' || s === 'error' ? 'connecting' : s))
        await signIn()
        if (pending.length) setStatus('syncing')
        const done: string[] = []
        for (let i = 0; i < pending.length; i += BATCH) {
          const batch = pending.slice(i, i + BATCH)
          const { error: upsertError } = await supabase()
            .from('match_history')
            .upsert(batch.map(toRow), { onConflict: 'user_id,entry_id', ignoreDuplicates: false })
          if (upsertError) throw upsertError
          done.push(...batch.map((e) => e.id))
        }
        if (done.length) {
          setSettings((prev) => ({ ...prev, uploaded: [...new Set([...prev.uploaded, ...done])].slice(-CLOUD_LIMIT * 2) }))
        }
        setCount(await remoteCount())
        setError(null)
        setStatus('ready')
      } catch (caught) {
        fail(caught)
      } finally {
        busy.current = false
      }
    })()
  }, [settings.enabled, settings.uploaded, entries, setSettings, fail])

  // Lo que borrás del historial se borra también de la nube.
  const enabled = settings.enabled
  useEffect(() => {
    if (!enabled) return
    return onHistoryRemoved((ids) => {
      void (async () => {
        try {
          const query = supabase().from('match_history').delete()
          const { error: deleteError } = ids === 'all' ? await query.neq('entry_id', '') : await query.in('entry_id', ids)
          if (deleteError) throw deleteError
          setSettings((prev) => ({
            ...prev,
            uploaded: ids === 'all' ? [] : prev.uploaded.filter((id) => !ids.includes(id)),
          }))
          setCount(await remoteCount())
        } catch (caught) {
          fail(caught)
        }
      })()
    })
  }, [enabled, setSettings, fail])

  const download = useCallback(async () => {
    await signIn()
    const remote = await downloadAll()
    // Lo que se baja ya está en la nube: no hace falta subirlo de nuevo.
    setSettings((prev) => ({ ...prev, uploaded: [...new Set([...prev.uploaded, ...remote.map((e) => e.id)])].slice(-CLOUD_LIMIT * 2) }))
    return mergeIntoHistory(remote)
  }, [setSettings])

  return {
    settings,
    status: settings.enabled ? status : 'off',
    error: settings.enabled ? error : null,
    count: settings.enabled ? count : null,
    enable: () => setSettings((prev) => ({ ...prev, enabled: true })),
    disable: () => {
      setSettings((prev) => ({ ...prev, enabled: false }))
      setStatus('off')
    },
    backupCode: async () => {
      await signIn()
      const { data, error: rpcError } = await supabase().rpc('history_backup_code')
      if (rpcError) throw new Error(serverMessage(rpcError))
      return data as string
    },
    restore: async (code: string) => {
      await signIn()
      const { data, error: rpcError } = await supabase().rpc('restore_history', { p_code: code })
      if (rpcError) throw new Error(serverMessage(rpcError))
      setSettings((prev) => ({ ...prev, enabled: true }))
      const added = await download()
      setCount(await remoteCount())
      return { copied: Number(data ?? 0), added }
    },
    download,
  }
}
