import { CircleCheck, Play, Square } from 'lucide-react'
import { useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useApp } from '@/app/appState'
import { GamePanel } from '@/components/coach/GamePanel'
import { HudDiagnostics } from '@/components/coach/HudDiagnostics'
import { HudTeach } from '@/components/coach/HudTeach'
import { STATUS_LABELS, useHud } from '@/coach/hud'
import { useOverlaySettings } from '@/coach/store'
import { formatClock, GAME_SPEEDS } from '@/coach/timing'

const REQUIREMENTS = [
  'El juego a 1920 × 1080 (por ahora es la única resolución con plantillas).',
  'El juego en Pantalla completa en ventana o en Ventana (mejor maximizada). En Pantalla completa la captura puede salir negra.',
  'Cualquier monitor: busca la ventana del juego donde esté.',
  'La misma escala de interfaz con la que se tomaron las capturas (si la cambiás, hay que volver a enseñarle los números).',
]

const SOURCE_LABELS = { read: 'leído', partial: 'leído en parte', predicted: 'calculado' } as const

function LiveTest() {
  const [settings] = useOverlaySettings()
  const [running, setRunning] = useState(false)
  const { version } = useApp()
  const hud = useHud(running, settings.speed)
  const speed = hud?.clock.speed ? GAME_SPEEDS.find((s) => s.value === hud.clock.speed)?.label ?? String(hud.clock.speed) : null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Probar la lectura</CardTitle>
        <CardDescription>Abrí una partida (o una replay) y mirá qué lee en este momento.</CardDescription>
        <CardAction>
          <Button size="sm" variant={running ? 'secondary' : 'default'} onClick={() => setRunning((v) => !v)}>
            {running ? <Square data-icon="inline-start" /> : <Play data-icon="inline-start" />}
            {running ? 'Detener' : 'Empezar'}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!running ? (
          <p className="text-sm text-muted-foreground">
            La lectura arranca sola cuando abrís el overlay. Acá la podés probar sin abrirlo.
          </p>
        ) : (
          <>
            {hud && hud.status === 'reading' ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge variant="secondary" className="font-normal">
                  {STATUS_LABELS[hud.status]}
                </Badge>
                <span>
                  Reloj{' '}
                  <strong className="tabular-nums">{hud.clock.seconds !== null ? formatClock(hud.clock.seconds) : '—'}</strong>
                  {hud.clock.source ? <span className="text-muted-foreground"> ({SOURCE_LABELS[hud.clock.source]})</span> : null}
                </span>
                {speed ? <span className="text-muted-foreground">· {speed}</span> : null}
                {hud.clock.paused ? <Badge variant="outline">En pausa</Badge> : null}
              </div>
            ) : null}
            <div className="rounded-lg bg-black/40 p-3 text-white">
              <GamePanel hud={hud} idealVillagers={null} />
            </div>
            <div className="border-t pt-3">
              <h3 className="mb-2 font-heading text-sm font-semibold">Diagnóstico</h3>
              <HudDiagnostics hud={hud} version={version} />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

/** Prueba en vivo, requisitos y números para enseñarle. Va dentro de Configuración. */
export function ReadingSettings() {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <LiveTest />
        <Card>
          <CardHeader>
            <CardTitle>Qué necesita</CardTitle>
            <CardDescription>
              Lee solo la barra de arriba del juego: reloj, velocidad, recursos, población, aldeanos y ociosos. Lo único que
              guarda son recortes de los números que no reconoce, para que se los enseñes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2 text-sm">
              {REQUIREMENTS.map((item) => (
                <li key={item} className="flex gap-2">
                  <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" />
                  {item}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
      <HudTeach />
    </div>
  )
}
