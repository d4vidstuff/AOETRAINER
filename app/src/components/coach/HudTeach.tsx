import { RefreshCw, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  FONT_LABELS,
  fetchUnknownDigits,
  forgetLearnedDigits,
  teachDigit,
  type UnknownDigits,
  type UnknownGroup,
} from '@/coach/hud'

const SCALE = 5

function GlyphImage({ group }: { group: UnknownGroup }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    context.fillStyle = '#111'
    context.fillRect(0, 0, canvas.width, canvas.height)
    group.pixels.forEach((row, y) =>
      row.forEach((value, x) => {
        if (!value) return
        context.fillStyle = `rgb(${value}, ${value}, ${value})`
        context.fillRect((x + 1) * SCALE, (y + 1) * SCALE, SCALE, SCALE)
      }),
    )
  }, [group])
  return (
    <canvas
      ref={ref}
      width={(group.width + 2) * SCALE}
      height={(group.height + 2) * SCALE}
      className="rounded border"
      aria-label="Número sin reconocer"
    />
  )
}

function GroupRow({ group, onTeach }: { group: UnknownGroup; onTeach: (label: string) => Promise<void> }) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const valid = /^[0-9/]$/.test(value)

  async function submit(label: string) {
    setBusy(true)
    try {
      await onTeach(label)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border p-2">
      <GlyphImage group={group} />
      <div className="min-w-0 flex-1 text-xs text-muted-foreground">
        <div className="font-medium text-foreground">{FONT_LABELS[group.font]}</div>
        <div>
          Visto {group.count} {group.count === 1 ? 'vez' : 'veces'}
        </div>
      </div>
      <form
        className="flex w-full items-center gap-1.5"
        onSubmit={(event) => {
          event.preventDefault()
          if (valid) void submit(value)
        }}
      >
        <Input
          autoComplete="off"
          value={value}
          onChange={(event) => setValue(event.target.value.trim().slice(-1))}
          className="h-8 w-11 text-center text-base"
          inputMode="numeric"
          aria-label="¿Qué número es?"
          placeholder="?"
          disabled={busy}
        />
        <Button type="submit" size="sm" disabled={!valid || busy}>
          Guardar
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void submit('')}>
          Descartar
        </Button>
      </form>
    </li>
  )
}

/** Muestra los números que el lector no reconoció y deja decir cuál es cada uno. */
export function HudTeach() {
  const [data, setData] = useState<UnknownDigits | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmForget, setConfirmForget] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    try {
      setData(await fetchUnknownDigits())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    fetchUnknownDigits()
      .then((result) => {
        if (!cancelled) setData(result)
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught))
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function teach(groupId: string, label: string) {
    try {
      setData(await teachDigit(groupId, label))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }

  async function forget() {
    setConfirmForget(false)
    try {
      setData(await forgetLearnedDigits())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }

  const known = data?.known_digits ?? {}

  return (
    <Card>
      <CardHeader>
        <CardTitle>Lectura de la partida</CardTitle>
        <CardDescription>
          El overlay lee el reloj, los recursos, la población y los aldeanos ociosos de la barra de arriba del juego.
          Funciona en 1920 × 1080 con el juego en Ventana sin bordes. El reloj aprende sus números solo; los que no
          conoce de la barra aparecen acá después de jugar.
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" onClick={() => void load()}>
            <RefreshCw data-icon="inline-start" />
            Actualizar
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2 text-xs">
          {(['big', 'clock', 'small'] as const).map((font) => (
            <Badge key={font} variant="outline" className="font-normal">
              {FONT_LABELS[font]}: {known[font] ? known[font].split('').join(' ') : '—'}
            </Badge>
          ))}
        </div>

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        {data && data.groups.length > 0 ? (
          <>
            <p className="text-sm">¿Qué número es cada uno? Escribilo y guardá. Con uno de cada alcanza.</p>
            <ul className="flex flex-col gap-2">
              {data.groups.map((group) => (
                <GroupRow key={group.id} group={group} onTeach={(label) => teach(group.id, label)} />
              ))}
            </ul>
          </>
        ) : data ? (
          <p className="text-sm text-muted-foreground">No hay números pendientes. Jugá una partida con el overlay abierto y volvé acá.</p>
        ) : null}

        {data && data.learned_digits ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Aprendidos: {data.learned_digits.split('').join(' ')}</span>
            {confirmForget ? (
              <>
                <Button size="sm" variant="destructive" onClick={() => void forget()}>
                  Sí, olvidar todo
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmForget(false)}>
                  Cancelar
                </Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setConfirmForget(true)}>
                <Trash2 data-icon="inline-start" />
                Olvidar lo aprendido
              </Button>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
