import { getVersion } from '@tauri-apps/api/app'
import { isTauri } from '@tauri-apps/api/core'
import { CircleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'

import { ReplayDrop } from '@/components/ReplayDrop'
import { ReportView } from '@/components/ReportView'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { analyzeReplay, CoreError, waitForCore } from '@/lib/core'
import type { MatchReport } from '@/lib/report'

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

  async function handleFile(file: File) {
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const report = await analyzeReplay(file)
      setResult({ report, fileName: file.name })
    } catch (caught) {
      setError(caught instanceof CoreError ? caught.message : 'Ocurrió un error inesperado.')
    } finally {
      setBusy(false)
    }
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
            <p className="text-sm text-muted-foreground">Análisis post-partida · Age of Empires II: DE</p>
          </div>
          <Badge variant={status === 'ready' ? 'secondary' : status === 'offline' ? 'destructive' : 'outline'}>
            {STATUS_LABEL[status]}
          </Badge>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-6">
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
              Las replays se guardan al terminar cada partida. Todo el análisis ocurre en tu computadora.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ReplayDrop disabled={status !== 'ready' || busy} busy={busy} onFile={(file) => void handleFile(file)} />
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
      </main>
    </div>
  )
}
