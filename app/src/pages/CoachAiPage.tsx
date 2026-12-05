import { RefreshCw, Square, Trophy } from 'lucide-react'
import { useEffect, useState } from 'react'

import { useApp } from '@/app/appState'
import { ChatPanel } from '@/components/coach-ai/ChatPanel'
import { CoachSetup } from '@/components/coach-ai/CoachSetup'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { cancelPros, getLibrary, refreshLibrary, updatePros, type CoachStatus, type LibraryItem } from '@/lib/coachApi'
import { useCoachStatus } from '@/lib/useCoachStatus'

function LibraryCard({ status, onRefresh }: { status: CoachStatus | null; onRefresh: () => void }) {
  const library = status?.library
  return (
    <Card>
      <CardHeader>
        <CardTitle>Replays del coach</CardTitle>
        <CardDescription>Se analizan una vez y quedan guardadas. Las más recientes de cada fuente.</CardDescription>
        <CardAction>
          <Button size="sm" variant="ghost" disabled={library?.running} onClick={onRefresh}>
            <RefreshCw data-icon="inline-start" className={library?.running ? 'animate-spin' : undefined} />
            Buscar nuevas
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        {library ? (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              {(
                [
                  ['game', 'Tuyas'],
                  ['trainer', 'Descargadas'],
                  ['pro', 'De los PRO'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="rounded-lg bg-muted/50 p-2">
                  <div className="text-lg font-semibold tabular-nums">{library.counts[key]}</div>
                  <div className="text-[11px] text-muted-foreground">{label}</div>
                </div>
              ))}
            </div>
            {library.running ? (
              <div className="flex flex-col gap-1">
                <Progress value={library.total ? (library.done / library.total) * 100 : 0} aria-label="Análisis de replays" />
                <span className="text-xs text-muted-foreground">
                  Analizando {library.done} de {library.total}…
                </span>
              </div>
            ) : null}
            {library.folders.game?.length === 0 ? (
              <p className="text-xs text-muted-foreground">No encontré la carpeta de partidas del juego (Games\Age of Empires 2 DE).</p>
            ) : null}
            {library.errors > 0 ? <p className="text-xs text-muted-foreground">{library.errors} replays no se pudieron leer.</p> : null}
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Cargando…</p>
        )}
      </CardContent>
    </Card>
  )
}

function ProsCard({ status, onChange }: { status: CoachStatus | null; onChange: () => void }) {
  const pros = status?.pros
  const [error, setError] = useState<string | null>(null)
  const running = pros?.state === 'running'

  async function act(task: () => Promise<unknown>) {
    setError(null)
    try {
      await task()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      onChange()
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Referencias PRO</CardTitle>
        <CardDescription>
          Baja las últimas partidas del top 10 del ranking 1v1, las analiza y actualiza los tiempos de referencia del coach.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        {running && pros ? (
          <>
            <Progress value={pros.players ? (pros.players_done / pros.players) * 100 : 0} aria-label="Actualización de referencias" />
            <span className="text-xs text-muted-foreground">
              Jugador {Math.min(pros.players_done + 1, pros.players)} de {pros.players} · {pros.matches} partidas analizadas
            </span>
            <pre className="max-h-28 overflow-y-auto rounded bg-muted/40 p-2 text-[11px] leading-snug whitespace-pre-wrap text-muted-foreground">
              {pros.log.slice(-6).join('\n')}
            </pre>
            <Button size="sm" variant="ghost" className="self-start" onClick={() => void act(cancelPros)}>
              <Square data-icon="inline-start" />
              Detener
            </Button>
          </>
        ) : (
          <>
            {pros?.message ? (
              <p className={pros.state === 'error' ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>{pros.message}</p>
            ) : null}
            <Button size="sm" variant="outline" className="self-start" onClick={() => void act(() => updatePros(10, 5))}>
              <Trophy data-icon="inline-start" />
              Actualizar referencias PRO
            </Button>
            <p className="text-[11px] text-muted-foreground">Unas 50 partidas: tarda varios minutos y baja unos 250 MB.</p>
          </>
        )}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </CardContent>
    </Card>
  )
}

export function CoachAiPage() {
  const { core } = useApp()
  const { status, error, refresh } = useCoachStatus(core === 'ready')
  const [replays, setReplays] = useState<LibraryItem[]>([])
  const libraryRunning = status?.library.running
  const libraryCount = status ? status.library.counts.game + status.library.counts.trainer + status.library.counts.pro : 0

  useEffect(() => {
    if (core !== 'ready') return
    let cancelled = false
    getLibrary()
      .then((result) => {
        if (!cancelled) setReplays(result.items)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [core, libraryRunning, libraryCount])

  const ready = Boolean(status?.ollama.running && status.model.coach_ready)
  const reason = !status
    ? 'Revisando el coach…'
    : !status.ollama.running
      ? 'Ollama no está funcionando: mirá el panel de la derecha.'
      : !status.model.coach_ready
        ? 'Falta instalar el modelo aoe2-coach: mirá el panel de la derecha.'
        : null

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-4">
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <ChatPanel ready={ready} notReadyReason={reason} replays={replays} />
      </div>
      <div className="flex flex-col gap-4">
        <CoachSetup status={status} onChange={refresh} />
        <LibraryCard status={status} onRefresh={() => void refreshLibrary().finally(refresh)} />
        <ProsCard status={status} onChange={refresh} />
      </div>
    </div>
  )
}
