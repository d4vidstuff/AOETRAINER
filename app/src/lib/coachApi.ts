import { coreUrl, CoreError, request } from '@/lib/core'
import type { MatchReport } from '@/lib/report'

// Coach con IA (Ollama + Qwen 3 4B) a través del núcleo.

export type DownloadName = 'installer' | 'model'
export type DownloadState = 'downloading' | 'paused' | 'finishing' | 'done' | 'error' | 'cancelled'

export interface DownloadStatus {
  name: DownloadName
  state: DownloadState
  message: string | null
  downloaded: number
  total: number | null
  speed: number
  eta: number | null
  limit_kbps: number | null
}

export interface GpuInfo {
  name: string
  vram_bytes: number
  vram_gb: number
}

export interface LibraryStatus {
  done: number
  total: number
  running: boolean
  counts: Record<'game' | 'trainer' | 'pro', number>
  errors: number
  folders: Record<string, string[]>
}

export interface ProsStatus {
  state: 'idle' | 'running' | 'done' | 'error' | 'cancelled'
  message: string | null
  players: number
  players_done: number
  matches: number
  log: string[]
}

export interface CoachStatus {
  ollama: { installed: boolean; path: string | null; running: boolean; version: string | null }
  model: { coach: string; base: string; coach_ready: boolean; base_ready: boolean }
  vram: { gpus: GpuInfo[]; best: GpuInfo | null; required_gb: number; enough: boolean }
  jobs: Partial<Record<DownloadName, DownloadStatus>>
  message: string | null
  library: LibraryStatus
  pros: ProsStatus
}

export interface LibraryItem {
  id: string
  source: 'game' | 'trainer' | 'pro'
  file: string
  played_at: string
  map: string
  duration_s: number
  player: string
  won: boolean | null
  players: { name: string; civilization: string; winner: boolean | null; is_ai: boolean | null }[]
  metrics: { feudal: number | null; castle: number | null; vils_before_feudal: number | null }
}

export const getCoachStatus = () => request<CoachStatus>('/coach/status')

export const startOllama = () => request<{ ok: boolean }>('/coach/ollama/start', { method: 'POST' })

export const createCoachModel = () => request<{ ok: boolean }>('/coach/model/create', { method: 'POST' })

function json(body: unknown): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

export const startDownload = (name: DownloadName, limitKbps: number | null) =>
  request<DownloadStatus>(`/coach/downloads/${name}`, json({ limit_kbps: limitKbps }))

export const controlDownload = (name: DownloadName, action: 'pause' | 'resume' | 'cancel' | 'limit', limitKbps?: number | null) =>
  request<DownloadStatus>(`/coach/downloads/${name}/${action}`, json({ limit_kbps: limitKbps ?? null }))

export const getLibrary = () => request<{ status: LibraryStatus; items: LibraryItem[] }>('/library')

export const refreshLibrary = () => request<LibraryStatus>('/library/refresh', { method: 'POST' })

export const updatePros = (top: number, perPlayer: number) => request<ProsStatus>('/pros/update', json({ top, per_player: perPlayer }))

export const cancelPros = () => request<ProsStatus>('/pros/cancel', { method: 'POST' })

// --- Chat ---

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export type ChatEvent =
  | { type: 'sources'; sources: string[] }
  | { type: 'token'; text: string }
  | { type: 'done' }
  | { type: 'error'; message: string }

/** Lee líneas NDJSON de un stream y llama a `onEvent` por cada evento. */
export async function readEvents(body: ReadableStream<Uint8Array>, onEvent: (event: ChatEvent) => void): Promise<void> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (line.trim()) onEvent(JSON.parse(line) as ChatEvent)
    }
    if (done) break
  }
  if (buffer.trim()) onEvent(JSON.parse(buffer) as ChatEvent)
}

async function stream(path: string, body: unknown, onEvent: (event: ChatEvent) => void, signal?: AbortSignal): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${await coreUrl()}${path}`, { ...json(body), signal })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new CoreError('No se pudo conectar con el núcleo.')
  }
  if (!response.ok || !response.body) {
    let detail = `El núcleo respondió con el código ${response.status}.`
    try {
      const parsed = (await response.json()) as { detail?: unknown }
      if (typeof parsed.detail === 'string') detail = parsed.detail
    } catch {
      // Sin JSON.
    }
    throw new CoreError(detail)
  }
  await readEvents(response.body, onEvent)
}

export function chat(
  messages: ChatMessage[],
  attachment: { report?: MatchReport; replayId?: string } | null,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return stream(
    '/coach/chat',
    { messages, report: attachment?.report ?? null, replay_id: attachment?.replayId ?? null },
    onEvent,
    signal,
  )
}

/** Estado de la partida que se le pasa al coach en vivo (ver core/src/aoetrainer_core/live.py). */
export interface LiveState {
  seconds: number | null
  civ: string | null
  rival: string | null
  strategy: string | null
  age: string
  step: string | null
  villagers: number | null
  ideal_villagers: number | null
  population: { current: number; cap: number } | null
  resources: Record<string, number | null>
  idle: number | null
  tc_idle_seconds: number | null
  alerts: string[]
}

/** Consejo en vivo (sin pregunta) o respuesta corta a una pregunta durante la partida. */
export function liveAdvice(
  state: LiveState,
  question: string | null,
  history: ChatMessage[],
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  return stream('/coach/live', { state, question, history }, onEvent, signal)
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2).replace('.', ',')} GB`
  return `${(bytes / 1024 ** 2).toFixed(0)} MB`
}

export function formatEta(seconds: number | null): string {
  if (seconds === null) return ''
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

export const LIMIT_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: 'Sin límite' },
  { value: 500, label: '500 KB/s' },
  { value: 1024, label: '1 MB/s' },
  { value: 2048, label: '2 MB/s' },
  { value: 5120, label: '5 MB/s' },
  { value: 10240, label: '10 MB/s' },
]
