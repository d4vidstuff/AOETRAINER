import { Bot, Lightbulb, Send, Square, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { LIVE_TIP_INTERVALS, type LiveEntry } from '@/coach/liveCoach'
import type { OverlaySettings } from '@/coach/store'
import { formatClock } from '@/lib/format'
import { cn } from '@/lib/utils'

import { NativeSelect } from './NativeSelect'

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground/85">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="size-3.5 accent-primary" />
      {label}
    </label>
  )
}

function Entry({ entry }: { entry: LiveEntry }) {
  return (
    <li className="flex flex-col gap-1 rounded-md border border-primary/15 bg-background/40 px-2 py-1.5">
      <div className="flex items-center gap-1.5 text-[10px] text-foreground/55">
        {entry.question ? <Bot className="size-3" /> : <Lightbulb className="size-3 text-primary" />}
        {entry.at !== null ? formatClock(entry.at) : ''}
        {entry.question ? <span className="truncate">· {entry.question}</span> : <span>· consejo</span>}
      </div>
      {entry.text ? (
        <p className="font-serif text-[13px] leading-snug">
          {entry.text}
          {entry.pending ? <span className="ml-0.5 inline-block h-3 w-1 animate-pulse bg-primary/70 align-middle" /> : null}
        </p>
      ) : entry.pending ? (
        <p className="text-xs text-foreground/60">Pensando…</p>
      ) : null}
      {entry.error ? <p className="text-xs text-red-300">{entry.error}</p> : null}
    </li>
  )
}

/** Pestaña "Coach IA" del overlay: consejos en vivo y preguntas rápidas. */
export function OverlayCoach({
  settings,
  onChange,
  ready,
  entries,
  busy,
  reading,
  onAsk,
  onStop,
  onClear,
}: {
  settings: OverlaySettings
  onChange: (settings: OverlaySettings) => void
  ready: boolean | null
  entries: LiveEntry[]
  busy: boolean
  reading: boolean
  onAsk: (question: string | null) => void
  onStop: () => void
  onClear: () => void
}) {
  const [question, setQuestion] = useState('')

  if (ready === false) {
    return (
      <p className="text-xs text-foreground/75">
        El coach con IA no está listo. Instalalo desde la app, en <strong>Coach IA</strong>: hace falta Ollama con el modelo aoe2-coach.
      </p>
    )
  }

  function submit() {
    const text = question.trim()
    if (!text || busy) return
    onAsk(text)
    setQuestion('')
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <Check label="Consejos automáticos cada" checked={settings.liveTips} onChange={(liveTips) => onChange({ ...settings, liveTips })} />
          <div className="w-20">
            <NativeSelect
              value={String(settings.liveTipEvery)}
              onChange={(value) => onChange({ ...settings, liveTipEvery: Number(value) })}
              options={LIVE_TIP_INTERVALS.map((s) => ({ value: String(s), label: `${s} s` }))}
              ariaLabel="Cada cuántos segundos de juego"
            />
          </div>
        </div>
        <Check
          label="Leer los consejos en voz alta (voz de Windows)"
          checked={settings.liveTipVoice}
          onChange={(liveTipVoice) => onChange({ ...settings, liveTipVoice })}
        />
        {!reading ? <p className="text-[11px] text-foreground/55">Los consejos automáticos arrancan cuando el overlay lee la partida.</p> : null}
      </div>

      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={busy || ready === null}
          onClick={() => onAsk(null)}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-2 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          <Lightbulb className="size-3.5" />
          Pedir consejo ahora
        </button>
        {busy ? (
          <button
            type="button"
            onClick={onStop}
            title="Detener"
            aria-label="Detener"
            className="inline-flex size-7 items-center justify-center rounded-md border border-primary/40 text-primary hover:bg-primary/15"
          >
            <Square className="size-3 fill-current" />
          </button>
        ) : entries.length > 0 ? (
          <button
            type="button"
            onClick={onClear}
            title="Borrar"
            aria-label="Borrar los consejos"
            className="inline-flex size-7 items-center justify-center rounded-md text-foreground/70 hover:bg-primary/15 hover:text-primary"
          >
            <Trash2 className="size-3.5" />
          </button>
        ) : null}
      </div>

      <form
        className="flex gap-1.5"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <input
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Preguntá algo de esta partida…"
          aria-label="Pregunta para el coach"
          className="min-w-0 flex-1 rounded-md border border-primary/25 bg-background/60 px-2 py-1 text-xs outline-none focus:border-primary/60"
        />
        <button
          type="submit"
          disabled={busy || !question.trim() || ready === null}
          aria-label="Preguntar"
          className="inline-flex size-7 items-center justify-center rounded-md bg-primary/80 text-primary-foreground hover:bg-primary disabled:opacity-40"
        >
          <Send className="size-3.5" />
        </button>
      </form>

      {entries.length > 0 ? (
        <ul className={cn('flex flex-col gap-1.5')}>
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} />
          ))}
        </ul>
      ) : (
        <p className="text-[11px] text-foreground/55">
          Mira la barra del juego, la build y los avisos, y te dice qué hacer en una oración. Con placa de video tarda un par de segundos.
        </p>
      )}
    </div>
  )
}
