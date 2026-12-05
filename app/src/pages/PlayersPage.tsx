import { useApp } from '@/app/appState'
import { MatchSearch } from '@/components/MatchSearch'
import { ReportArea } from '@/components/ReportArea'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function PlayersPage() {
  const { core, analysis } = useApp()
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Partidas de un jugador</CardTitle>
          <CardDescription>
            Buscá por el nombre exacto en el juego (respeta mayúsculas). La replay se descarga de los servidores del juego y
            se analiza acá.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MatchSearch
            disabled={core !== 'ready'}
            analyzingMatchId={analysis.analyzingMatchId}
            onAnalyze={(match, player) => void analysis.analyzeMatch(match, player)}
          />
        </CardContent>
      </Card>
      <ReportArea />
    </div>
  )
}
