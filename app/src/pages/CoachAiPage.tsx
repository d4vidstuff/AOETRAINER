import { Library, LoaderCircle, RefreshCw, Square, Trophy } from 'lucide-react'
import { useEffect, useState } from 'react'

import { useApp } from '@/app/appState'
import { iconUrl } from '@/coach/gameData'
import { ChatPanel } from '@/components/coach-ai/ChatPanel'
import { CoachSetup } from '@/components/coach-ai/CoachSetup'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { cancelPros, getLibrary, refreshLibrary, updatePros, type CoachStatus, type LibraryItem } from '@/lib/coachApi'
import { useCoachStatus } from '@/lib/useCoachStatus'
import { cn } from '@/lib/utils'

function Section({ title, description, action, children }: { title: string; description: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card/60 p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-heading text-sm font-semibold tracking-wide">{title}</h3>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function LibrarySection({ status, onRefresh }: { status: CoachStatus | null; onRefresh: () => void }) {
  const library = status?.library
  return (
    <Section
      title="Replays del coach"
      description="Se analizan una vez y quedan guardadas."
      action={
        <Button size="sm" variant="ghost" disabled={library?.running} onClick={onRefresh}>
          <RefreshCw data-icon="inline-start" className={library?.running ? 'animate-spin' : undefined} />
          Buscar nuevas
        </Button>
      }
    >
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
    </Section>
  )
}

function ProsSection({ status, onChange }: { status: CoachStatus | null; onChange: () => void }) {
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
    <Section title="Referencias PRO" description="Las últimas partidas del top 10 en 1v1: el coach te compara con estos tiempos.">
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
    </Section>
  )
}

function StatusPill({ status }: { status: CoachStatus | null }) {
  const ready = Boolean(status?.ollama.running && status.model.coach_ready)
  return (
    <div className="flex min-w-0 items-center gap-2 text-xs">
      <span className={cn('size-2 shrink-0 rounded-full', ready ? 'bg-emerald-400' : status ? 'bg-amber-400' : 'bg-muted-foreground')} />
      <span className="truncate">
        <span className="font-medium">aoe2-coach</span>
        <span className="text-muted-foreground"> · Qwen 3 4B en tu PC{status?.vram.best ? ` · ${status.vram.best.name}` : ''}</span>
      </span>
    </div>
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
  const busyJob = status ? Object.values(status.jobs).some((job) => job && ['downloading', 'paused', 'finishing'].includes(job.state)) : false

  // Falta instalar algo: la página es la guía de instalación.
  if (status && (!ready || busyJob)) {
    return (
      <div className="h-full overflow-y-auto">
        <div className="mx-auto flex max-w-2xl flex-col gap-5 py-4">
          <div className="flex flex-col items-center gap-3 text-center">
            <img src={iconUrl('game/units/125.png')} alt="" className="size-16 rounded-full ring-2 ring-primary/50" draggable={false} />
            <div>
              <h2 className="font-heading text-xl font-semibold tracking-wide">Preparemos al coach</h2>
              <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">
                Corre en tu PC con Ollama: no paga nada por pregunta y tus partidas no salen de la computadora. Son dos pasos.
              </p>
            </div>
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <CoachSetup status={status} onChange={refresh} />
          <LibrarySection status={status} onRefresh={() => void refreshLibrary().finally(refresh)} />
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card/40">
      {status ? (
        <ChatPanel
          ready={ready}
          notReadyReason={null}
          replays={replays}
          header={
            <>
              <StatusPill status={status} />
              <Sheet>
                <SheetTrigger asChild>
                  <Button size="sm" variant="ghost" className="ml-auto">
                    <Library data-icon="inline-start" />
                    Replays y PRO
                  </Button>
                </SheetTrigger>
                <SheetContent className="w-full overflow-y-auto sm:max-w-md">
                  <SheetHeader>
                    <SheetTitle>Lo que sabe el coach</SheetTitle>
                    <SheetDescription>Tus replays, las de los PRO y el estado del modelo.</SheetDescription>
                  </SheetHeader>
                  <div className="flex flex-col gap-3 px-4 pb-4">
                    <LibrarySection status={status} onRefresh={() => void refreshLibrary().finally(refresh)} />
                    <ProsSection status={status} onChange={refresh} />
                    <CoachSetup status={status} onChange={refresh} />
                  </div>
                </SheetContent>
              </Sheet>
            </>
          }
        />
      ) : (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
          {error ?? 'Revisando el coach…'}
        </div>
      )}
    </div>
  )
}
