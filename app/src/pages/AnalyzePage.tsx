import { useApp } from '@/app/appState'
import { ReplayDrop } from '@/components/ReplayDrop'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function AnalyzePage() {
  const { core, analysis } = useApp()
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Subí una replay</CardTitle>
          <CardDescription>
            Las replays del juego están en la carpeta de partidas guardadas (savegame) de tu perfil. El análisis ocurre en tu
            computadora, se abre en Informes y queda en el historial.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ReplayDrop
            disabled={core !== 'ready' || analysis.busy}
            busy={analysis.busy && analysis.analyzingMatchId === null}
            onFile={analysis.analyzeFile}
          />
        </CardContent>
      </Card>
    </div>
  )
}
