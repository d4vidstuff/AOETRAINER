import { Bot, FileText, Plus, Send, Square, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { useApp } from '@/app/appState'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { civByKey } from '@/coach/gameData'
import { useSelection } from '@/coach/store'
import { chat, type ChatMessage, type LibraryItem } from '@/lib/coachApi'
import { cn } from '@/lib/utils'

import { Markdown } from './Markdown'

interface Turn extends ChatMessage {
  sources?: string[]
  error?: string
  pending?: boolean
}

const STORAGE_KEY = 'aoetrainer.coach-chat'

function loadTurns(): Turn[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]') as Turn[]
    return Array.isArray(parsed) ? parsed.filter((t) => t && (t.role === 'user' || t.role === 'assistant')).slice(-40) : []
  } catch {
    return []
  }
}

export interface ReplayChoice {
  label: string
  replayId?: string
  item?: LibraryItem
}

export function ChatPanel({
  ready,
  notReadyReason,
  replays,
}: {
  ready: boolean
  notReadyReason: string | null
  replays: LibraryItem[]
}) {
  const { coachAttachment, clearCoachAttachment } = useApp()
  const [selection] = useSelection()
  const civ = civByKey(selection.civ)
  const [turns, setTurns] = useState<Turn[]>(loadTurns)
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [replay, setReplay] = useState<ReplayChoice | null>(null)
  const abort = useRef<AbortController | null>(null)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(turns.filter((t) => !t.pending).slice(-40)))
    } catch {
      // Sin almacenamiento: la conversación vive solo en memoria.
    }
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [turns])

  const attachmentLabel = coachAttachment ? coachAttachment.label : replay?.label ?? null

  const suggestions = attachmentLabel
    ? ['¿Qué hice mal en esta partida?', 'Comparame con los pros en esta partida', '¿Cómo mejoro mi Feudal?']
    : [
    '¿Cómo vengo en mis partidas?',
    'Comparame con los pros en Feudal y aldeanos',
    civ ? `¿Qué bonus tienen los ${civ.name.toLowerCase()} y qué me conviene?` : '¿Qué civilización me conviene contra la IA?',
    '¿Por qué llego tarde a Feudal?',
  ]

  async function send(text: string) {
    const question = text.trim()
    if (!question || streaming || !ready) return
    const history: ChatMessage[] = [...turns.filter((t) => !t.error).map(({ role, content }) => ({ role, content })), { role: 'user', content: question }]
    setTurns((prev) => [...prev, { role: 'user', content: question }, { role: 'assistant', content: '', pending: true }])
    setInput('')
    setStreaming(true)
    const controller = new AbortController()
    abort.current = controller
    const attachment = coachAttachment ? { report: coachAttachment.report } : replay?.replayId ? { replayId: replay.replayId } : null
    const update = (fn: (turn: Turn) => Turn) =>
      setTurns((prev) => {
        const next = [...prev]
        next[next.length - 1] = fn(next[next.length - 1])
        return next
      })
    try {
      await chat(
        history,
        attachment,
        (event) => {
          if (event.type === 'sources') update((t) => ({ ...t, sources: event.sources }))
          else if (event.type === 'token') update((t) => ({ ...t, content: t.content + event.text }))
          else if (event.type === 'error') update((t) => ({ ...t, error: event.message }))
        },
        controller.signal,
      )
    } catch (caught) {
      if (!(caught instanceof DOMException && caught.name === 'AbortError')) {
        update((t) => ({ ...t, error: caught instanceof Error ? caught.message : String(caught) }))
      }
    } finally {
      update((t) => ({ ...t, pending: false }))
      setStreaming(false)
      abort.current = null
    }
  }

  return (
    <Card className="flex min-h-[560px] flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bot className="size-4 text-primary" />
          Chat con el coach
        </CardTitle>
        <CardAction>
          <Button
            size="sm"
            variant="ghost"
            disabled={streaming || turns.length === 0}
            onClick={() => {
              setTurns([])
              clearCoachAttachment()
              setReplay(null)
            }}
          >
            <Plus data-icon="inline-start" />
            Nueva conversación
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1" aria-live="polite">
          {turns.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center">
              <p className="max-w-md text-sm text-muted-foreground">
                Preguntale sobre builds, civilizaciones o tus partidas. Usa los datos del juego, tus replays y las de los PRO
                para no inventar números.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {suggestions.map((s) => (
                  <Button key={s} size="sm" variant="outline" disabled={!ready} onClick={() => void send(s)}>
                    {s}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn, index) => (
              <div key={index} className={cn('flex', turn.role === 'user' ? 'justify-end' : 'justify-start')}>
                <div
                  className={cn(
                    'max-w-[85%] rounded-xl px-3.5 py-2.5',
                    turn.role === 'user' ? 'bg-primary/15 text-sm' : 'border bg-card/80',
                  )}
                >
                  {turn.role === 'user' ? (
                    <p className="whitespace-pre-line">{turn.content}</p>
                  ) : turn.content ? (
                    <Markdown text={turn.content} />
                  ) : turn.pending ? (
                    <span className="text-sm text-muted-foreground">Pensando…</span>
                  ) : null}
                  {turn.error ? <p className="mt-1 text-sm text-destructive">{turn.error}</p> : null}
                  {turn.sources && turn.sources.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {turn.sources.map((source) => (
                        <Badge key={source} variant="outline" className="font-normal text-muted-foreground">
                          {source}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            ))
          )}
          <div ref={bottom} />
        </div>

        {attachmentLabel ? (
          <div className="flex items-center gap-2 self-start rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs">
            <FileText className="size-3.5 text-primary" />
            Preguntando sobre: {attachmentLabel}
            <button
              type="button"
              aria-label="Quitar la partida"
              onClick={() => {
                clearCoachAttachment()
                setReplay(null)
              }}
            >
              <X className="size-3.5" />
            </button>
          </div>
        ) : null}

        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void send(input)
          }}
        >
          <div className="flex items-end gap-2">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void send(input)
                }
              }}
              rows={2}
              disabled={!ready}
              placeholder={ready ? 'Escribí tu pregunta (Enter envía, Shift+Enter baja de línea)' : (notReadyReason ?? '')}
              aria-label="Pregunta para el coach"
              className="min-h-[44px] flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            />
            {streaming ? (
              <Button type="button" variant="outline" onClick={() => abort.current?.abort()}>
                <Square data-icon="inline-start" />
                Detener
              </Button>
            ) : (
              <Button type="submit" disabled={!ready || !input.trim()}>
                <Send data-icon="inline-start" />
                Enviar
              </Button>
            )}
          </div>
          {!coachAttachment && replays.length > 0 ? (
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Preguntar sobre una replay:
              <select
                value={replay?.replayId ?? ''}
                onChange={(event) => {
                  const item = replays.find((r) => r.id === event.target.value)
                  setReplay(item ? { label: `${item.map} · ${item.player} (${item.played_at.slice(0, 10)})`, replayId: item.id, item } : null)
                }}
                className="h-7 max-w-80 flex-1 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              >
                <option value="">Ninguna en particular</option>
                {replays.slice(0, 60).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.source === 'game' ? 'Tuya' : item.source === 'pro' ? 'PRO' : 'Descargada'} · {item.played_at.slice(0, 10)} ·{' '}
                    {item.map} · {item.player}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </form>
      </CardContent>
    </Card>
  )
}
