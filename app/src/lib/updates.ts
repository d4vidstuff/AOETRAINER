import { Channel, invoke, isTauri } from '@tauri-apps/api/core'

/** Resultado de consultar la última release publicada (ver `src-tauri/src/updater.rs`). */
export interface UpdateStatus {
  currentVersion: string
  latestVersion: string
  available: boolean
  notes: string
  publishedAt: string | null
  releaseUrl: string
  /** La app puede descargar e instalar sola. Si no (versión portable), se abre la página. */
  canInstall: boolean
  downloadSize: number | null
}

export interface DownloadProgress {
  downloaded: number
  total: number
}

export const updatesSupported = isTauri()

function errorMessage(error: unknown): string {
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message
  return 'Ocurrió un error inesperado.'
}

export class UpdateError extends Error {}

export async function checkForUpdate(): Promise<UpdateStatus> {
  try {
    return await invoke<UpdateStatus>('check_update')
  } catch (error) {
    throw new UpdateError(errorMessage(error))
  }
}

/** Descarga e instala la versión nueva. Si sale bien, la app se cierra y el instalador la reabre. */
export async function installUpdate(onProgress: (progress: DownloadProgress) => void): Promise<void> {
  const channel = new Channel<DownloadProgress>()
  channel.onmessage = onProgress
  try {
    await invoke('install_update', { onProgress: channel })
  } catch (error) {
    throw new UpdateError(errorMessage(error))
  }
}

/**
 * Notas de la release listas para mostrar: sin líneas de firma de commits ni el enlace
 * automático de GitHub, y recortadas a unas pocas líneas.
 */
export function releaseNotes(notes: string, maxLines = 8): string[] {
  const lines = notes
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => !/^(Co-Authored-By|Claude-Session):/i.test(line.trim()))
    .filter((line) => !/^\*\*Full Changelog\*\*/i.test(line.trim()))
    .map((line) => line.replace(/^\s*[-*]\s+/, '• '))
  while (lines.length > 0 && lines[0].trim() === '') lines.shift()
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop()
  const collapsed = lines.filter((line, index) => line.trim() !== '' || (lines[index - 1] ?? '').trim() !== '')
  if (collapsed.length <= maxLines) return collapsed
  return [...collapsed.slice(0, maxLines), '…']
}

export function formatMegabytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}

export function progressPercent({ downloaded, total }: DownloadProgress): number {
  if (total <= 0) return 0
  return Math.min(100, Math.round((downloaded / total) * 100))
}
