// Coach con IA en vivo dentro del overlay: consejos cada tantos segundos de juego y preguntas
// rápidas, con el estado de la partida que lee el overlay (ver core/src/aoetrainer_core/live.py).

import { useCallback, useEffect, useRef, useState } from 'react'

import { getCoachStatus, liveAdvice, type ChatMessage, type LiveState } from '@/lib/coachApi'

import { speak } from './voice'

export interface LiveEntry {
  id: number
  question: string | null
  text: string
  error: string | null
  pending: boolean
  // Minuto de juego en que se pidió y momento real en que terminó (para el cartel del consejo).
  at: number | null
  doneAt: number | null
}

export const LIVE_TIP_INTERVALS = [30, 60, 90, 120] as const
// El primer consejo automático llega pasado este tiempo de juego (al principio no hay nada que decir).
export const FIRST_TIP_AT = 45
const MAX_ENTRIES = 8

/** Hace falta un consejo automático: la partida corre y pasó el intervalo desde el último. */
export function tipDue(seconds: number | null, lastTipAt: number | null, every: number): boolean {
  if (seconds === null || seconds < FIRST_TIP_AT) return false
  return lastTipAt === null || seconds < lastTipAt || seconds - lastTipAt >= every
}

/** Coach en vivo: listo o no, consejos automáticos y preguntas. */
export function useLiveCoach({
  active,
  auto,
  every,
  readAloud,
  seconds,
  running,
  buildState,
}: {
  active: boolean
  auto: boolean
  every: number
  readAloud: boolean
  seconds: number | null
  running: boolean
  buildState: () => LiveState
}) {
  const [ready, setReady] = useState<boolean | null>(null)
  const [entries, setEntries] = useState<LiveEntry[]>([])
  const pending = useRef(false)
  const lastTipAt = useRef<number | null>(null)
  const nextId = useRef(1)
  const abort = useRef<AbortController | null>(null)
  const latest = useRef({ buildState, readAloud, entries })
  useEffect(() => {
    latest.current = { buildState, readAloud, entries }
  })

  // Si el coach está instalado y Ollama funcionando (se revisa cada 20 s).
  useEffect(() => {
    if (!active) return
    let cancelled = false
    let timer: number | undefined
    const check = async () => {
      try {
        const status = await getCoachStatus()
        if (!cancelled) setReady(Boolean(status.ollama.running && status.model.coach_ready))
      } catch {
        if (!cancelled) setReady(false)
      }
      if (!cancelled) timer = window.setTimeout(() => void check(), 20_000)
    }
    void check()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [active])

  const ask = useCallback(
    async (question: string | null) => {
      if (pending.current) return
      pending.current = true
      const id = nextId.current++
      const { buildState: build, entries: previous } = latest.current
      const state = build()
      // Para las preguntas, las dos últimas preguntas con su respuesta.
      const history: ChatMessage[] = previous
        .filter((e) => e.question && e.text && !e.error)
        .slice(0, 2)
        .reverse()
        .flatMap((e) => [
          { role: 'user' as const, content: e.question as string },
          { role: 'assistant' as const, content: e.text },
        ])
      setEntries((prev) => [{ id, question, text: '', error: null, pending: true, at: state.seconds, doneAt: null }, ...prev].slice(0, MAX_ENTRIES))
      const update = (fn: (entry: LiveEntry) => LiveEntry) => setEntries((prev) => prev.map((e) => (e.id === id ? fn(e) : e)))
      const controller = new AbortController()
      abort.current = controller
      let text = ''
      try {
        await liveAdvice(
          state,
          question,
          question ? history : [],
          (event) => {
            if (event.type === 'token') {
              text += event.text
              update((e) => ({ ...e, text }))
            } else if (event.type === 'error') update((e) => ({ ...e, error: event.message }))
          },
          controller.signal,
        )
        if (text && latest.current.readAloud) speak(text)
      } catch (caught) {
        if (!(caught instanceof DOMException && caught.name === 'AbortError')) {
          update((e) => ({ ...e, error: caught instanceof Error ? caught.message : String(caught) }))
        }
      } finally {
        update((e) => ({ ...e, pending: false, doneAt: Date.now() }))
        pending.current = false
        abort.current = null
      }
    },
    [],
  )

  // Consejos automáticos cada `every` segundos de juego, mientras la partida corre.
  useEffect(() => {
    if (!active || !auto || !ready || !running || pending.current) return
    if (seconds !== null && lastTipAt.current !== null && seconds < lastTipAt.current) lastTipAt.current = null
    if (!tipDue(seconds, lastTipAt.current, every)) return
    lastTipAt.current = seconds
    void ask(null)
  }, [active, auto, ready, running, seconds, every, ask])

  useEffect(() => () => abort.current?.abort(), [])

  const stop = useCallback(() => abort.current?.abort(), [])
  const clear = useCallback(() => setEntries([]), [])

  return { ready, entries, ask, stop, clear, busy: entries.some((e) => e.pending) }
}
