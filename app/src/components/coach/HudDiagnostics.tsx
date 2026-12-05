import { Check, CircleAlert, CircleCheck, Copy, Save } from 'lucide-react'
import { useEffect, useState } from 'react'

import { HUD_PROBLEMS, RESOURCE_LABELS, type HudState } from '@/coach/hud'
import { diagnosticsText } from '@/coach/hudDiagnostics'
import { coreUrl, request } from '@/lib/core'
import { cn } from '@/lib/utils'

const FIELD_LABELS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(RESOURCE_LABELS).map(([k, v]) => [k, v.toLowerCase()])),
  population: 'población',
  villagers: 'aldeanos',
  idle: 'ociosos',
  clock: 'reloj',
  wood_villagers: 'aldeanos en madera',
  food_villagers: 'aldeanos en comida',
  gold_villagers: 'aldeanos en oro',
  stone_villagers: 'aldeanos en piedra',
}

/** Qué ve la lectura: el caso que la frena, la imagen capturada y los detalles para mandar. */
export function HudDiagnostics({ hud, version }: { hud: HudState | null; version: string | null }) {
  const [tick, setTick] = useState(0)
  const [base, setBase] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [image, setImage] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)

  useEffect(() => {
    void coreUrl().then(setBase)
    const id = window.setInterval(() => setTick((t) => t + 1), 2_000)
    return () => window.clearInterval(id)
  }, [])

  if (!hud) return <p className="text-sm text-muted-foreground">Conectando con el núcleo…</p>
  const d = hud.diagnostics
  const c = d?.capture
  const ok = hud.status === 'reading'

  return (
    <div className="flex flex-col gap-3 text-sm">
      <ul className="flex flex-col gap-1">
        <li className={cn('flex items-start gap-2', ok ? 'font-medium text-emerald-400' : 'text-muted-foreground')}>
          <CircleCheck className={cn('mt-0.5 size-4 shrink-0', !ok && 'opacity-40')} />
          Lee la partida
        </li>
        {HUD_PROBLEMS.map((item) => {
          const active = hud.problem === item.key
          return (
            <li key={item.key} className={cn('flex items-start gap-2', active ? 'font-medium text-destructive' : 'text-muted-foreground')}>
              <CircleAlert className={cn('mt-0.5 size-4 shrink-0', !active && 'opacity-40')} />
              <span>
                {item.title}
                {active ? <span className="block font-normal text-foreground/90">{hud.message ?? item.fix}</span> : null}
              </span>
            </li>
          )
        })}
      </ul>

      {base ? (
        <div className={cn('flex flex-col gap-1', !image && 'hidden')}>
          <span className="text-xs text-muted-foreground">Lo que captura (la barra de arriba del juego):</span>
          <img
            key={tick}
            src={`${base}/hud/strip.png?t=${tick}`}
            alt="Última captura de la barra del juego"
            className="w-full rounded border bg-black object-contain [image-rendering:pixelated]"
            onError={() => setImage(false)}
            onLoad={() => setImage(true)}
          />
        </div>
      ) : null}

      {d ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          <dt className="text-muted-foreground">Ventana del juego</dt>
          <dd>{c?.source === 'window' ? `${c.title ?? ''} (${c.process ?? '¿?'})` : 'no encontrada: mira el monitor principal'}</dd>
          {c?.area ? (
            <>
              <dt className="text-muted-foreground">Tamaño</dt>
              <dd>
                {c.area.width} × {c.area.height}
                {c.area.width !== 1920 || c.area.height !== 1080 ? ' (la lectura está hecha para 1920 × 1080)' : ''}
              </dd>
            </>
          ) : null}
          {c?.method ? (
            <>
              <dt className="text-muted-foreground">Captura</dt>
              <dd>{c.method}</dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">Brillo</dt>
          <dd>
            {d.brightness} {d.brightness < 25 ? '(negra)' : ''}
            {c?.screen_brightness !== undefined ? ` · pantalla ${c.screen_brightness}` : ''}
            {c?.window_brightness !== undefined ? ` · ventana ${c.window_brightness}` : ''}
          </dd>
          {d.white_balance ? (
            <>
              <dt className="text-muted-foreground">Color</dt>
              <dd>La captura sale más oscura o teñida: se corrige ({d.white_balance.join(' / ')})</dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">Leyó</dt>
          <dd>{d.read_fields.length ? d.read_fields.map((f) => FIELD_LABELS[f] ?? f).join(', ') : 'nada'}</dd>
        </dl>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => {
          void request<{ path: string }>('/hud/sample', { method: 'POST' })
            .then((result) => setSaved(result.path))
            .catch((caught: unknown) => setSaved(caught instanceof Error ? caught.message : String(caught)))
        }}
        className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs hover:bg-accent"
      >
        <Save className="size-3.5" />
        Guardar la captura en tamaño real
      </button>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(diagnosticsText(hud, version)).then(() => {
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1500)
          })
        }}
        className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs hover:bg-accent"
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {copied ? 'Copiado' : 'Copiar diagnóstico'}
      </button>
      </div>
      {saved ? <p className="text-xs break-all text-muted-foreground">Guardada en: {saved}</p> : null}
    </div>
  )
}
