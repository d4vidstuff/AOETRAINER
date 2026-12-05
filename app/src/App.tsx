import { getVersion } from '@tauri-apps/api/app'
import { isTauri } from '@tauri-apps/api/core'
import { CircleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'

import { CoachTab } from '@/components/coach/CoachTab'
import { MatchSearch } from '@/components/MatchSearch'
import { ReplayDrop } from '@/components/ReplayDrop'
import { ReportView } from '@/components/ReportView'
import { UpdateButton, UpdateNotice } from '@/components/UpdateNotice'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  analyzeCommunityMatch,
  analyzeReplay,
  CoreError,
  waitForCore,
  type CommunityMatch,
  type CommunityPlayer,
} from '@/lib/core'
import { formatDate } from '@/lib/format'
import type { MatchReport } from '@/lib/report'
import { useUpdater } from '@/lib/useUpdater'

type CoreStatus = 'starting' | 'ready' | 'offline'

const STATUS_LABEL: Record<CoreStatus, string> = {
  starting: 'Iniciando núcleo…',
  ready: 'Núcleo listo',
  offline: 'Núcleo sin conexión',
}

export default function App() {
  const [status, setStatus] = useState<CoreStatus>('starting')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ report: MatchReport; fileName: string } | null>(null)
  const [version, setVersion] = useState<string | null>(null)
  const [analyzingMatchId, setAnalyzingMatchId] = useState<number | null>(null)
  const updater = useUpdater()

  useEffect(() => {
    if (!isTauri()) return
    getVersion()
      .then(setVersion)
      .catch(() => setVersion(null))
  }, [])

  useEffect(() => {
    let active = true
    void waitForCore().then((ok) => {
      if (active) setStatus(ok ? 'ready' : 'offline')
    })
    return () => {
      active = false
    }
  }, [])

  async function retry() {
    setStatus('starting')
    setStatus((await waitForCore()) ? 'ready' : 'offline')
  }

  async function run(label: string, task: () => Promise<MatchReport>) {
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      setResult({ report: await task(), fileName: label })
    } catch (caught) {
      setError(caught instanceof CoreError ? caught.message : 'Ocurrió un error inesperado.')
    } finally {
      setBusy(false)
    }
  }

  function handleFile(file: File) {
    void run(file.name, () => analyzeReplay(file))
  }

  async function handleCommunityMatch(match: CommunityMatch, player: CommunityPlayer) {
    setAnalyzingMatchId(match.match_id)
    const label = `la partida ${match.match_id} de ${player.name} (${formatDate(match.started_at)})`
    await run(label, async () => {
      const report = await analyzeCommunityMatch(match.match_id, player.profile_id)
      // En partidas recientes la replay guarda la ubicación base (por ejemplo "Arena") y el
      // servidor del juego el mapa exacto que se jugó ("Arabian Desert"): se muestra el exacto.
      if (match.map) report.match.map = match.map
      return report
    })
    setAnalyzingMatchId(null)
  }

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">
              AOETRAINER
              {version ? <span className="ml-2 text-xs font-normal text-muted-foreground">v{version}</span> : null}
            </h1>
            <p className="text-sm text-muted-foreground">Coach en vivo y análisis de partidas · Age of Empires II: DE</p>
          </div>
          <div className="flex items-center gap-2">
            <UpdateButton updater={updater} />
            <Badge variant={status === 'ready' ? 'secondary' : status === 'offline' ? 'destructive' : 'outline'}>
              {STATUS_LABEL[status]}
            </Badge>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-6">
        <Tabs defaultValue="coach" className="flex flex-col gap-4">
          <TabsList>
            <TabsTrigger value="coach">Coach en vivo</TabsTrigger>
            <TabsTrigger value="analysis">Analizar partidas</TabsTrigger>
          </TabsList>
          <TabsContent value="coach">
            <CoachTab />
          </TabsContent>
          <TabsContent value="analysis" className="flex flex-col gap-4">
        {status === 'offline' ? (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>No se pudo iniciar el núcleo de análisis</AlertTitle>
            <AlertDescription>
              <p>Cerrá y volvé a abrir la app. Si sigue fallando, revisá el registro en %LOCALAPPDATA%\AOETRAINER\logs.</p>
              <Button variant="outline" size="sm" className="mt-2" onClick={() => void retry()}>
                Reintentar
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Analizar una partida</CardTitle>
            <CardDescription>
              Subí una replay o buscá las partidas recientes de un jugador. El análisis ocurre en tu computadora.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="file">
              <TabsList>
                <TabsTrigger value="file">Subir replay</TabsTrigger>
                <TabsTrigger value="search">Buscar partidas</TabsTrigger>
              </TabsList>
              <TabsContent value="file" className="pt-3">
                <ReplayDrop disabled={status !== 'ready' || busy} busy={busy && analyzingMatchId === null} onFile={handleFile} />
              </TabsContent>
              <TabsContent value="search" className="pt-3">
                <MatchSearch
                  disabled={status !== 'ready'}
                  analyzingMatchId={analyzingMatchId}
                  onAnalyze={(match, player) => void handleCommunityMatch(match, player)}
                />
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        {error ? (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>No se pudo analizar la replay</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {busy ? (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : null}

        {result && !busy ? <ReportView report={result.report} fileName={result.fileName} /> : null}
          </TabsContent>
        </Tabs>
      </main>

      <UpdateNotice updater={updater} />
    </div>
  )
}
