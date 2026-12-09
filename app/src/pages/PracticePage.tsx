import { CircleCheck, CircleX, Flag, LoaderCircle, MonitorUp, Play, RefreshCw, Trophy } from 'lucide-react'

import { useApp } from '@/app/appState'
import { CivLabel } from '@/components/ReportView'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { buildById } from '@/coach/builds'
import { civByKey } from '@/coach/gameData'
import { isDesktop, openOverlay } from '@/coach/native'
import { useSelection } from '@/coach/store'
import { buildTitle, isAvailable } from '@/coach/strategies'
import { formatClock, formatDate } from '@/lib/format'
import { DRILLS, DRILL_BY_ID, drillProgress, usePractice, type Drill } from '@/lib/practice'
import { METRIC_BY_ID } from '@/lib/progress'
import { cn } from '@/lib/utils'

function goalText(drill: Drill): string {
  const metric = METRIC_BY_ID[drill.metric]
  const value = metric.kind === 'time' ? formatClock(drill.target) : String(drill.target)
  return `${metric.label}: ${metric.lowerIsBetter ? 'como máximo' : 'como mínimo'} ${value}`
}

function show(drill: Drill, value: number | null): string {
  if (value === null) return '—'
  return METRIC_BY_ID[drill.metric].kind === 'time' ? formatClock(value) : String(value)
}

function ActiveDrill({ drill }: { drill: Drill }) {
  const { practice: runner } = useApp()
  const [practice, setPractice] = usePractice()
  const [selection] = useSelection()
  const attempts = practice.attempts[drill.id] ?? []
  const progress = drillProgress(drill, attempts)
  const civ = civByKey(selection.civ)
  const build = buildById(drill.build)

  return (
    <Card className="border-primary/50 bg-gradient-to-br from-primary/15 via-card to-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Flag className="size-5 text-primary" />
          Practicando: {drill.title}
        </CardTitle>
        <CardDescription>
          {goalText(drill)}
          {build ? ` · ${buildTitle(build, civ)}${civ ? ` con ${civ.name}` : ''}` : ''} · desde el {formatDate(practice.startedAt)}
        </CardDescription>
        <CardAction className="flex flex-wrap gap-1">
          <Button size="sm" onClick={() => void openOverlay()}>
            <MonitorUp data-icon="inline-start" />
            {isDesktop ? 'Abrir overlay' : 'Vista previa'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPractice((prev) => ({ ...prev, active: null, startedAt: null }))}>
            Terminar
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-muted-foreground">Logradas (últimas 5)</dt>
            <dd className="font-heading text-xl font-semibold">
              {progress.recentHits} de {Math.min(5, progress.tries)}
            </dd>
            <dd className="text-xs text-muted-foreground">dominado con {drill.toMaster}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Racha</dt>
            <dd className="font-heading text-xl font-semibold">{progress.streak}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Mejor</dt>
            <dd className="font-heading text-xl font-semibold">{show(drill, progress.best)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Intentos</dt>
            <dd className="font-heading text-xl font-semibold">{progress.tries}</dd>
          </div>
        </dl>
        {progress.mastered ? (
          <Alert>
            <Trophy />
            <AlertTitle>¡Ejercicio dominado!</AlertTitle>
            <AlertDescription>Lograste la meta {progress.recentHits} veces en las últimas 5. Probá uno más difícil.</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-col gap-2 rounded-lg border bg-background/40 p-3 text-sm">
          <p className="font-medium">Cómo seguir</p>
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>Abrí el overlay: muestra la meta y cuánto te falta mientras jugás.</li>
            <li>Jugá una partida contra la IA (Un jugador → Mapa aleatorio), en Arabia si querés comparar con la build.</li>
            <li>
              Al terminar, la app toma la replay de la carpeta del juego, la analiza y anota el intento acá (tarda un par
              de minutos). También cuentan las replays contra la IA que analices a mano.
            </li>
          </ol>
          <Button size="sm" variant="outline" className="self-start" disabled={runner.checking} onClick={() => void runner.check()}>
            {runner.checking ? <LoaderCircle data-icon="inline-start" className="animate-spin" /> : <RefreshCw data-icon="inline-start" />}
            Buscar partidas nuevas ahora
          </Button>
        </div>

        {attempts.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Partida</TableHead>
                <TableHead>Civilización</TableHead>
                <TableHead className="text-right">{METRIC_BY_ID[drill.metric].short}</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Resultado</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...attempts].reverse().map((attempt) => (
                <TableRow key={attempt.entryId}>
                  <TableCell>
                    <div>{attempt.map}</div>
                    <div className="text-xs text-muted-foreground">{formatDate(attempt.at)}</div>
                  </TableCell>
                  <TableCell>
                    <CivLabel name={attempt.civilization} className="text-sm" />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{show(drill, attempt.value)}</TableCell>
                  <TableCell className="text-right">
                    {attempt.ok ? (
                      <Badge variant="outline" className="border-emerald-500/50 text-emerald-400">
                        <CircleCheck data-icon="inline-start" />
                        Logrado
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-red-500/50 text-red-400">
                        <CircleX data-icon="inline-start" />
                        {attempt.value === null ? 'Sin dato' : 'No llegó'}
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">Todavía no hay intentos desde que empezaste.</p>
        )}
      </CardContent>
    </Card>
  )
}

export function PracticePage() {
  const [practice, setPractice] = usePractice()
  const [selection, setSelection] = useSelection()
  const active = practice.active ? DRILL_BY_ID[practice.active] : null
  const civ = civByKey(selection.civ)

  function start(drill: Drill) {
    setPractice((prev) => ({ ...prev, active: drill.id, startedAt: new Date().toISOString() }))
    // La build sugerida queda elegida para el overlay, si tu civilización puede hacerla.
    const build = buildById(drill.build)
    if (build && (!civ || isAvailable(build, civ))) setSelection((prev) => ({ ...prev, build: build.id }))
  }

  return (
    <div className="flex flex-col gap-4">
      {active ? <ActiveDrill drill={active} /> : null}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {DRILLS.map((drill) => {
          const progress = drillProgress(drill, practice.attempts[drill.id] ?? [])
          const build = buildById(drill.build)
          const canBuild = !build || !civ || isAvailable(build, civ)
          const current = active?.id === drill.id
          return (
            <Card key={drill.id} className={cn(current && 'ring-1 ring-primary/60')}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  {drill.title}
                  {progress.mastered ? (
                    <Badge className="bg-primary/80 text-primary-foreground">
                      <Trophy data-icon="inline-start" />
                      Dominado
                    </Badge>
                  ) : null}
                </CardTitle>
                <CardDescription>{drill.description}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 text-sm">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline">{drill.level}</Badge>
                  {build ? <Badge variant="outline">{buildTitle(build, civ)}</Badge> : null}
                </div>
                <p className="text-muted-foreground">{goalText(drill)}</p>
                {!canBuild && civ ? (
                  <p className="text-xs text-muted-foreground">
                    {civ.name} no puede hacer esa build: practicá la meta con la estrategia que tengas elegida.
                  </p>
                ) : null}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    {progress.tries ? `${progress.hits} de ${progress.tries} logrados · mejor ${show(drill, progress.best)}` : 'Sin intentos'}
                  </span>
                  <Button size="sm" variant={current ? 'outline' : 'default'} disabled={current} onClick={() => start(drill)}>
                    <Play data-icon="inline-start" />
                    {current ? 'En curso' : active ? 'Cambiar a este' : 'Empezar'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
