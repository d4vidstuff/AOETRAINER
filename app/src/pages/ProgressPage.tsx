import { Check, Minus, TrendingDown, TrendingUp, Upload } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from 'recharts'

import { useApp } from '@/app/appState'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, type ChartConfig } from '@/components/ui/chart'
import { Input } from '@/components/ui/input'
import { civByName } from '@/coach/gameData'
import { formatClock, formatDate } from '@/lib/format'
import { useHistory } from '@/lib/history'
import {
  meetsGoal,
  METRICS,
  parseClock,
  progressGames,
  PROGRESS_GAMES,
  saveGoal,
  summarize,
  useGoals,
  type MetricInfo,
  type ProgressGame,
} from '@/lib/progress'
import { cn } from '@/lib/utils'

const WIN = 'oklch(0.7 0.15 150)'
const LOSS = 'oklch(0.62 0.18 25)'
const UNKNOWN = 'oklch(0.7 0.02 80)'

function show(metric: MetricInfo, value: number | null): string {
  if (value === null) return '—'
  return metric.kind === 'time' ? formatClock(value) : String(Math.round(value))
}

function GoalEditor({ metric, goal }: { metric: MetricInfo; goal: number }) {
  const [text, setText] = useState(metric.kind === 'time' ? formatClock(goal) : String(goal))
  const parsed = metric.kind === 'time' ? parseClock(text) : /^\d{1,3}$/.test(text.trim()) ? Number(text) : null
  const changed = parsed !== null && parsed !== goal
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (parsed !== null) saveGoal(metric.id, parsed)
      }}
    >
      <label className="text-xs text-muted-foreground" htmlFor={`goal-${metric.id}`}>
        Objetivo {metric.lowerIsBetter ? '(como máximo)' : '(como mínimo)'}
      </label>
      <Input
        id={`goal-${metric.id}`}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={metric.kind === 'time' ? 'm:ss' : 'número'}
        aria-invalid={parsed === null}
        className="h-7 w-20 text-sm"
      />
      {changed ? (
        <Button type="submit" size="sm" variant="outline" className="h-7">
          Guardar
        </Button>
      ) : null}
    </form>
  )
}

function Trend({ trend }: { trend: 'better' | 'worse' | 'same' | null }) {
  if (trend === null) return <span className="text-xs text-muted-foreground">Faltan partidas para ver la tendencia</span>
  const Icon = trend === 'same' ? Minus : trend === 'better' ? TrendingUp : TrendingDown
  const text = trend === 'better' ? 'Mejorando' : trend === 'worse' ? 'Empeorando' : 'Parejo'
  return (
    <Badge
      variant="outline"
      className={cn(
        trend === 'better' && 'border-emerald-500/50 text-emerald-400',
        trend === 'worse' && 'border-red-500/50 text-red-400',
      )}
    >
      <Icon data-icon="inline-start" />
      {text}
    </Badge>
  )
}

/** Escala con marcas redondas: cada 30 s, 1 o 2 minutos en los tiempos; enteros en el resto. */
function axisFor(metric: MetricInfo, low: number, high: number): { domain: [number, number]; ticks?: number[] } {
  if (metric.kind !== 'time') return { domain: [Math.max(0, Math.floor(low)), Math.ceil(high)] }
  const span = high - low
  const step = span <= 180 ? 30 : span <= 480 ? 60 : 120
  const start = Math.max(0, Math.floor(low / step) * step)
  const end = Math.ceil(high / step) * step
  const ticks: number[] = []
  for (let t = start; t <= end; t += step) ticks.push(t)
  return { domain: [start, end], ticks }
}

interface Point {
  index: number
  value: number | null
  game: ProgressGame
}

function MetricCard({ metric, games, goal }: { metric: MetricInfo; games: ProgressGame[]; goal: number }) {
  const summary = summarize(games, metric, goal)
  const data: Point[] = games.map((game, i) => ({ index: i + 1, value: game.values[metric.id], game }))
  const config: ChartConfig = { value: { label: metric.short, color: 'var(--primary)' } }
  const values = data.map((d) => d.value).filter((v): v is number => v !== null)
  const low = Math.min(goal, ...values)
  const high = Math.max(goal, ...values)
  const pad = Math.max(metric.kind === 'time' ? 30 : 2, (high - low) * 0.15)
  const axis = axisFor(metric, low - pad, high + pad)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2">
          {metric.label}
          <Trend trend={summary.trend} />
        </CardTitle>
        <CardDescription>{metric.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Últimas 5</dt>
            <dd className="font-heading text-xl font-semibold">{show(metric, summary.recent)}</dd>
            {summary.previous !== null ? (
              <dd className="text-xs text-muted-foreground">antes {show(metric, summary.previous)}</dd>
            ) : null}
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Mejor</dt>
            <dd className="font-heading text-xl font-semibold">{show(metric, summary.best)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Con el objetivo</dt>
            <dd className="font-heading text-xl font-semibold">
              {summary.goalOf ? `${summary.goalHits} de ${summary.goalOf}` : '—'}
            </dd>
            <dd className="text-xs text-muted-foreground">últimas partidas</dd>
          </div>
        </dl>

        {values.length >= 2 ? (
          <ChartContainer config={config} className="aspect-auto h-48 w-full">
            <LineChart data={data} margin={{ left: 4, right: 12, top: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="index" tickLine={false} axisLine={false} tickFormatter={(v: number) => `#${v}`} />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={44}
                domain={axis.domain}
                ticks={axis.ticks}
                reversed={metric.lowerIsBetter}
                tickFormatter={(v: number) => show(metric, v)}
              />
              <ReferenceLine
                y={goal}
                stroke="var(--primary)"
                strokeDasharray="4 4"
                strokeOpacity={0.7}
                label={{ value: `Objetivo ${show(metric, goal)}`, position: 'insideTopRight', fill: 'var(--muted-foreground)', fontSize: 11 }}
              />
              <ChartTooltip
                content={({ active, payload }) => {
                  const point = active ? (payload?.[0]?.payload as Point | undefined) : undefined
                  if (!point) return null
                  const { game } = point
                  return (
                    <div className="grid gap-1 rounded-lg border bg-background px-3 py-2 text-xs shadow-xl">
                      <p className="font-medium">
                        #{point.index} · {game.map} · {civByName(game.civilization)?.name ?? game.civilization}
                      </p>
                      <p className="text-muted-foreground">{formatDate(game.playedAt)}</p>
                      <p>
                        {metric.short}: <span className="font-semibold">{show(metric, point.value)}</span>
                        {point.value !== null && meetsGoal(metric, point.value, goal) ? ' · cumple el objetivo' : ''}
                      </p>
                      <p className="text-muted-foreground">
                        {game.won === true ? 'Ganada' : game.won === false ? 'Perdida' : 'Sin resultado'}
                      </p>
                    </div>
                  )
                }}
              />
              <Line
                dataKey="value"
                type="linear"
                stroke="var(--color-value)"
                strokeWidth={2}
                connectNulls
                isAnimationActive={false}
                dot={({ cx, cy, payload, index }) => {
                  const point = payload as Point
                  if (point.value === null || cx === undefined || cy === undefined) return <g key={index} />
                  const fill = point.game.won === true ? WIN : point.game.won === false ? LOSS : UNKNOWN
                  return <circle key={index} cx={cx} cy={cy} r={4} fill={fill} stroke="var(--background)" strokeWidth={1.5} />
                }}
              />
            </LineChart>
          </ChartContainer>
        ) : (
          <p className="text-sm text-muted-foreground">Hacen falta al menos 2 partidas con este dato para el gráfico.</p>
        )}

        <GoalEditor key={goal} metric={metric} goal={goal} />
      </CardContent>
    </Card>
  )
}

export function ProgressPage() {
  const { go } = useApp()
  const entries = useHistory()
  const goals = useGoals()
  const games = useMemo(() => progressGames(entries), [entries])
  const lastTen = games.slice(-10).filter((g) => g.won !== null)
  const wins = lastTen.filter((g) => g.won).length

  if (games.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
          <p className="font-heading text-lg font-semibold">Todavía no hay partidas tuyas analizadas</p>
          <p className="max-w-lg text-sm text-muted-foreground">
            El progreso se arma con las partidas de tu historial: analizá tus replays o configurá tu cuenta para que se
            analicen solas al terminar cada partida.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => go('analyze')}>
              <Upload data-icon="inline-start" />
              Analizar una replay
            </Button>
            <Button variant="outline" onClick={() => go('settings')}>
              Configurar tu cuenta
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <span>
          <span className="font-heading text-lg font-semibold">{games.length}</span>{' '}
          <span className="text-muted-foreground">
            partida{games.length === 1 ? '' : 's'} (las últimas {PROGRESS_GAMES} del historial)
          </span>
        </span>
        {lastTen.length ? (
          <span>
            <span className="font-heading text-lg font-semibold">
              {wins} de {lastTen.length}
            </span>{' '}
            <span className="text-muted-foreground">ganadas en las últimas</span>
          </span>
        ) : null}
        <span className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="size-2.5 rounded-full" style={{ background: WIN }} /> ganada
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2.5 rounded-full" style={{ background: LOSS }} /> perdida
          </span>
          <span className="flex items-center gap-1">
            <Check className="size-3" /> la línea punteada es tu objetivo
          </span>
        </span>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {METRICS.map((metric) => (
          <MetricCard key={metric.id} metric={metric} games={games} goal={goals[metric.id]} />
        ))}
      </div>
    </div>
  )
}
