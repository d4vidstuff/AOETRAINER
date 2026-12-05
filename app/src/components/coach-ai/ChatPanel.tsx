import { ArrowUp, Check, Copy, FileText, History, Paperclip, Search, Square, Trophy, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { useApp } from '@/app/appState'
import { civByKey, iconUrl } from '@/coach/gameData'
import { useSelection } from '@/coach/store'
import { CivIcon, UnitIcon } from '@/components/coach/GameIcon'
import { chat, type ChatMessage, type LibraryItem } from '@/lib/coachApi'
import { cn } from '@/lib/utils'

import { Markdown } from './Markdown'

interface Turn extends ChatMessage {
  sources?: string[]
  error?: string
  pending?: boolean
  startedAt?: number
  seconds?: number
}

const STORAGE_KEY = 'aoetrainer.coach-chat'
const COACH_AVATAR = 'game/units/125.png'

function loadTurns(): Turn[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]') as Turn[]
    return Array.isArray(parsed)
      ? parsed.filter((t) => t && (t.role === 'user' || t.role === 'assistant') && !t.pending).slice(-40)
      : []
  } catch {
    return []
  }
}

const SOURCE_LABELS: Record<LibraryItem['source'], string> = { game: 'Tuya', trainer: 'Descargada', pro: 'PRO' }

function replayLabel(item: LibraryItem): string {
  return `${item.map} · ${item.player} · ${item.played_at.slice(0, 10)}`
}

function Avatar() {
  return (
    <img
      src={iconUrl(COACH_AVATAR)}
      alt=""
      draggable={false}
      className="size-8 shrink-0 rounded-full object-cover ring-1 ring-primary/50"
    />
  )
}

function useElapsed(since: number | undefined): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!since) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [since])
  return since ? Math.max(0, Math.round((now - since) / 1000)) : 0
}

function Thinking({ since }: { since: number | undefined }) {
  const seconds = useElapsed(since)
  return (
    <div className="flex items-center gap-2 py-1 text-sm text-muted-foreground">
      <span className="flex gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className="size-1.5 animate-bounce rounded-full bg-primary/70" style={{ animationDelay: `${i * 150}ms` }} />
        ))}
      </span>
      Pensando{seconds >= 3 ? ` · ${seconds} s` : '…'}
      {seconds >= 20 ? <span className="text-xs">(sin placa de video tarda más)</span> : null}
    </div>
  )
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true)
          window.setTimeout(() => setDone(false), 1500)
        })
      }}
      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {done ? 'Copiado' : 'Copiar'}
    </button>
  )
}

function AssistantTurn({ turn }: { turn: Turn }) {
  return (
    <div className="flex gap-3">
      <Avatar />
      <div className="min-w-0 flex-1 pt-1">
        <div className="mb-1 font-heading text-xs font-semibold tracking-wider text-primary">Coach</div>
        {turn.content ? (
          <div className="text-[15px]">
            <Markdown text={turn.content} />
            {turn.pending ? <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-primary/70 align-middle" /> : null}
          </div>
        ) : turn.pending ? (
          <Thinking since={turn.startedAt} />
        ) : null}
        {turn.error ? (
          <p className="mt-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{turn.error}</p>
        ) : null}
        {!turn.pending && (turn.content || (turn.sources && turn.sources.length > 0)) ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {turn.sources?.map((source) => (
              <span key={source} className="rounded-full border border-primary/25 bg-primary/5 px-2 py-0.5 text-[11px] text-muted-foreground">
                {source}
              </span>
            ))}
            {turn.content ? <CopyButton text={turn.content} /> : null}
            {turn.seconds ? <span className="text-[11px] text-muted-foreground">{turn.seconds} s</span> : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function Suggestion({
  icon,
  title,
  text,
  onClick,
  disabled,
}: {
  icon: ReactNode
  title: string
  text: string
  onClick: () => void
  disabled: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex items-center gap-3 rounded-xl border bg-card/60 p-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:opacity-50"
    >
      <span className="flex size-9 shrink-0 items-center justify-center">{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{text}</span>
      </span>
    </button>
  )
}

function ReplayPicker({
  replays,
  onPick,
  onClose,
}: {
  replays: LibraryItem[]
  onPick: (item: LibraryItem) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [source, setSource] = useState<LibraryItem['source'] | null>(null)
  const needle = query.trim().toLowerCase()
  const shown = replays
    .filter((r) => !source || r.source === source)
    .filter(
      (r) =>
        !needle ||
        `${r.map} ${r.player} ${r.players.map((p) => `${p.name} ${p.civilization}`).join(' ')}`.toLowerCase().includes(needle),
    )
    .slice(0, 60)
  return (
    <div className="mb-2 flex max-h-72 flex-col overflow-hidden rounded-xl border bg-popover shadow-lg">
      <div className="flex items-center gap-2 border-b p-2">
        <Search className="size-4 text-muted-foreground" />
        <input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar por mapa, jugador o civilización"
          aria-label="Buscar replay"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
        {(['game', 'trainer', 'pro'] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setSource(source === key ? null : key)}
            className={cn(
              'rounded-full border px-2 py-0.5 text-xs',
              source === key ? 'border-primary bg-primary/15 text-primary' : 'text-muted-foreground',
            )}
          >
            {SOURCE_LABELS[key]}
          </button>
        ))}
        <button type="button" aria-label="Cerrar" onClick={onClose} className="text-muted-foreground hover:text-foreground">
          <X className="size-4" />
        </button>
      </div>
      <ul className="overflow-y-auto">
        {shown.length === 0 ? <li className="p-3 text-sm text-muted-foreground">No hay replays con ese filtro.</li> : null}
        {shown.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onPick(item)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent"
            >
              <span className="w-20 shrink-0 text-xs text-muted-foreground">{SOURCE_LABELS[item.source]}</span>
              <span className="min-w-0 flex-1 truncate">
                {item.map} · <span className="font-medium">{item.player}</span>
              </span>
              {item.won !== null ? (
                <span className={cn('text-xs', item.won ? 'text-emerald-400' : 'text-destructive')}>{item.won ? 'Ganó' : 'Perdió'}</span>
              ) : null}
              <span className="text-xs text-muted-foreground tabular-nums">{item.played_at.slice(0, 10)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ChatPanel({
  ready,
  notReadyReason,
  replays,
  header,
}: {
  ready: boolean
  notReadyReason: string | null
  replays: LibraryItem[]
  header: ReactNode
}) {
  const { coachAttachment, clearCoachAttachment } = useApp()
  const [selection] = useSelection()
  const civ = civByKey(selection.civ)
  const [turns, setTurns] = useState<Turn[]>(loadTurns)
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [replay, setReplay] = useState<LibraryItem | null>(null)
  const [picking, setPicking] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(turns.filter((t) => !t.pending).slice(-40)))
    } catch {
      // Sin almacenamiento: la conversación vive solo en memoria.
    }
    const element = scroller.current
    if (element) element.scrollTop = element.scrollHeight
  }, [turns])

  // El cuadro de texto crece con lo que escribís, hasta unas 6 líneas.
  useLayoutEffect(() => {
    const element = textarea.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, 168)}px`
  }, [input])

  const attachmentLabel = coachAttachment ? coachAttachment.label : replay ? replayLabel(replay) : null

  const suggestions = useMemo(() => {
    if (attachmentLabel) {
      return [
        {
          icon: <UnitIcon unit="villager" className="size-8" />,
          title: '¿Qué hice mal?',
          text: 'Los errores más caros de esta partida',
          prompt: '¿Qué hice mal en esta partida? Decime los 3 errores más importantes.',
        },
        {
          icon: <Trophy className="size-6 text-primary" />,
          title: 'Comparame con los PRO',
          text: 'Feudal, Castillos y aldeanos',
          prompt: 'Comparame con los pros en esta partida.',
        },
        {
          icon: <History className="size-6 text-primary" />,
          title: 'Mi Feudal',
          text: 'Cómo llegar antes',
          prompt: '¿Cómo mejoro mi llegada a Feudal según esta partida?',
        },
        {
          icon: <FileText className="size-6 text-primary" />,
          title: 'Resumen',
          text: 'La partida en pocas líneas',
          prompt: 'Resumime esta partida en 5 líneas.',
        },
      ]
    }
    return [
      {
        icon: <History className="size-6 text-primary" />,
        title: '¿Cómo vengo?',
        text: 'Tus últimas partidas',
        prompt: '¿Cómo vengo en mis partidas?',
      },
      {
        icon: <Trophy className="size-6 text-primary" />,
        title: 'Contra los PRO',
        text: 'Feudal y aldeanos',
        prompt: 'Comparame con los pros en Feudal y aldeanos.',
      },
      civ
        ? {
            icon: <CivIcon civ={civ} className="size-8" />,
            title: civ.name,
            text: 'Bonus y qué me conviene',
            prompt: `¿Qué bonus tienen los ${civ.name.toLowerCase()} y qué me conviene hacer con ellos?`,
          }
        : {
            icon: <UnitIcon unit="knight" className="size-8" />,
            title: 'Contra la IA',
            text: 'Qué civilización me conviene',
            prompt: '¿Qué civilización me conviene para jugar contra la IA?',
          },
      {
        icon: <UnitIcon unit="villager" className="size-8" />,
        title: 'Llego tarde a Feudal',
        text: 'Por qué y cómo arreglarlo',
        prompt: '¿Por qué llego tarde a Feudal y cómo lo arreglo?',
      },
    ]
  }, [attachmentLabel, civ])

  function clearAttachment() {
    clearCoachAttachment()
    setReplay(null)
  }

  async function send(text: string) {
    const question = text.trim()
    if (!question || streaming || !ready) return
    const history: ChatMessage[] = [
      ...turns.filter((t) => !t.error && t.content).map(({ role, content }) => ({ role, content })),
      { role: 'user', content: question },
    ]
    const startedAt = Date.now()
    setTurns((prev) => [...prev, { role: 'user', content: question }, { role: 'assistant', content: '', pending: true, startedAt }])
    setInput('')
    setPicking(false)
    setStreaming(true)
    const controller = new AbortController()
    abort.current = controller
    const attachment = coachAttachment ? { report: coachAttachment.report } : replay ? { replayId: replay.id } : null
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
      update((t) => ({ ...t, pending: false, seconds: Math.round((Date.now() - startedAt) / 1000) }))
      setStreaming(false)
      abort.current = null
      textarea.current?.focus()
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b px-4 py-2">
        {header}
        <button
          type="button"
          disabled={streaming || turns.length === 0}
          onClick={() => {
            setTurns([])
            clearAttachment()
          }}
          className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
        >
          Nueva conversación
        </button>
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6">
          {turns.length === 0 ? (
            <div className="flex flex-col items-center gap-5 py-6 text-center">
              <img src={iconUrl(COACH_AVATAR)} alt="" className="size-16 rounded-full ring-2 ring-primary/50" draggable={false} />
              <div>
                <h2 className="font-heading text-xl font-semibold tracking-wide">¿En qué te ayudo?</h2>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                  Builds, civilizaciones y tus partidas. Respondo con los datos del juego, tus replays y las de los PRO.
                </p>
              </div>
              <div className="grid w-full max-w-xl gap-2 sm:grid-cols-2">
                {suggestions.map((s) => (
                  <Suggestion
                    key={s.title}
                    icon={s.icon}
                    title={s.title}
                    text={s.text}
                    disabled={!ready}
                    onClick={() => void send(s.prompt)}
                  />
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn, index) =>
              turn.role === 'user' ? (
                <div key={index} className="flex justify-end">
                  <p className="max-w-[80%] rounded-2xl rounded-br-md bg-primary/15 px-4 py-2.5 text-[15px] whitespace-pre-line ring-1 ring-primary/20">
                    {turn.content}
                  </p>
                </div>
              ) : (
                <AssistantTurn key={index} turn={turn} />
              ),
            )
          )}
        </div>
      </div>

      <div className="shrink-0 px-4 pb-4">
        <div className="mx-auto w-full max-w-3xl">
          {picking ? (
            <ReplayPicker
              replays={replays}
              onClose={() => setPicking(false)}
              onPick={(item) => {
                clearCoachAttachment()
                setReplay(item)
                setPicking(false)
                textarea.current?.focus()
              }}
            />
          ) : null}
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void send(input)
            }}
            className={cn(
              'rounded-2xl border bg-card/80 p-2 shadow-sm transition-colors focus-within:border-primary/60',
              !ready && 'opacity-70',
            )}
          >
            {attachmentLabel ? (
              <div className="mb-1.5 flex items-center gap-2 rounded-lg bg-primary/10 px-2.5 py-1.5 text-xs">
                <FileText className="size-3.5 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 truncate">Preguntando sobre: {attachmentLabel}</span>
                <button
                  type="button"
                  aria-label="Quitar la partida"
                  onClick={clearAttachment}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ) : null}
            <textarea
              ref={textarea}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void send(input)
                }
              }}
              rows={1}
              disabled={!ready}
              placeholder={ready ? 'Preguntale al coach…' : (notReadyReason ?? '')}
              aria-label="Pregunta para el coach"
              className="block w-full resize-none bg-transparent px-2 py-1.5 text-[15px] outline-none placeholder:text-muted-foreground"
            />
            <div className="mt-1 flex items-center gap-2">
              <button
                type="button"
                disabled={!ready || replays.length === 0}
                onClick={() => setPicking((v) => !v)}
                title={replays.length === 0 ? 'Todavía no hay replays analizadas' : 'Preguntar sobre una partida'}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:border-primary/50 hover:text-foreground disabled:opacity-40',
                  picking && 'border-primary/60 text-primary',
                )}
              >
                <Paperclip className="size-3.5" />
                Partida
              </button>
              <span className="hidden text-[11px] text-muted-foreground sm:inline">Enter envía · Shift+Enter baja de línea</span>
              {streaming ? (
                <button
                  type="button"
                  aria-label="Detener"
                  onClick={() => abort.current?.abort()}
                  className="ml-auto inline-flex size-8 items-center justify-center rounded-full border border-primary/50 text-primary hover:bg-primary/15"
                >
                  <Square className="size-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  aria-label="Enviar"
                  disabled={!ready || !input.trim()}
                  className="ml-auto inline-flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
                >
                  <ArrowUp className="size-4" />
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
