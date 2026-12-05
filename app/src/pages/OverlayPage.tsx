import { Info, MonitorUp, Volume2 } from 'lucide-react'

import { useApp } from '@/app/appState'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CivIcon } from '@/components/coach/GameIcon'
import { DisplaySection, GameSection, PanelsSection, ReadingSection } from '@/components/coach/OverlaySettingsForm'
import { civByKey } from '@/coach/gameData'
import { HOTKEYS, isDesktop, openOverlay } from '@/coach/native'
import { useOverlaySettings, useSelection } from '@/coach/store'
import { chosenStrategy } from '@/coach/strategies'
import { speak, voiceSupported } from '@/coach/voice'

export function OverlayPage() {
  const { go } = useApp()
  const [settings, setSettings] = useOverlaySettings()
  const [selection] = useSelection()
  const civ = civByKey(selection.civ)
  const build = chosenStrategy(civ, selection.build)

  return (
    <div className="flex flex-col gap-4">
      <Card className="bg-gradient-to-br from-primary/10 via-card to-card">
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            {civ ? <CivIcon civ={civ} className="size-14 ring-2 ring-primary/50" /> : null}
            <div className="min-w-0">
              <div className="font-heading text-lg font-semibold">
                {civ && build ? `${civ.name} · ${build.name}` : 'Todavía no elegiste civilización y estrategia'}
              </div>
              <p className="text-sm text-muted-foreground">
                {civ && build
                  ? 'El overlay muestra esta build. La podés cambiar desde el overlay en plena partida.'
                  : 'Elegilas antes de jugar para que el overlay sepa qué build seguir.'}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => go('strategies')}>
              {civ ? 'Cambiar' : 'Elegir'}
            </Button>
            <Button onClick={() => void openOverlay()} disabled={!civ}>
              <MonitorUp data-icon="inline-start" />
              {isDesktop ? 'Abrir overlay' : 'Vista previa'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Alert>
        <Info />
        <AlertTitle>Jugá en Ventana sin bordes</AlertTitle>
        <AlertDescription>
          En Opciones → Gráficos del juego elegí <strong>Ventana sin bordes</strong>. Se ve igual que pantalla completa, pero
          deja que el overlay quede encima y que se pueda leer la barra del juego.
        </AlertDescription>
      </Alert>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Paneles</CardTitle>
            <CardDescription>Qué se ve en el overlay. También se cambia desde el overlay.</CardDescription>
          </CardHeader>
          <CardContent>
            <PanelsSection settings={settings} onChange={setSettings} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Lectura y avisos</CardTitle>
            <CardDescription>Lo que el overlay lee del juego y cuándo te avisa.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <ReadingSection settings={settings} onChange={setSettings} detailed />
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              disabled={!voiceSupported()}
              onClick={() => speak('Hacé una casa.')}
            >
              <Volume2 data-icon="inline-start" />
              Probar la voz
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tamaño y reloj</CardTitle>
            <CardDescription>
              La velocidad se detecta sola si el overlay lee el reloj del juego. "Comparar contra" suma margen al tiempo ideal.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <DisplaySection settings={settings} onChange={setSettings} />
            <GameSection settings={settings} onChange={setSettings} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Atajos de teclado</CardTitle>
            <CardDescription>Funcionan con el juego en primer plano.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col divide-y">
              {HOTKEYS.map((hotkey) => (
                <li key={hotkey.keys} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="text-muted-foreground">{hotkey.action}</span>
                  <kbd className="rounded-md border bg-muted px-2 py-0.5 font-mono text-xs whitespace-nowrap">{hotkey.keys}</kbd>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
