import { CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts'
import { TriangleAlert } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatClock, formatDate, playerColor } from '@/lib/format'
import { AGE_KEYS, AGE_LABELS, type MatchReport, type PlayerReport } from '@/lib/report'

function PlayerName({ player }: { player: PlayerReport }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className="size-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: playerColor(player.color) }}
        aria-hidden
      />
      <span className="font-medium">{player.name}</span>
      {player.is_perspective ? <Badge variant="secondary">Vos</Badge> : null}
      {player.is_ai ? <Badge variant="outline">IA</Badge> : null}
    </span>
  )
}

function resultLabel(player: PlayerReport): string {
  if (player.winner === null) return 'Sin resultado'
  return player.winner ? 'Ganó' : 'Perdió'
}

function MatchSummary({ report }: { report: MatchReport }) {
  const { match } = report
  const items: [string, string][] = [
    ['Mapa', match.map],
    ['Duración', formatClock(match.duration_s)],
    ['Tipo', match.game_type],
    ...(match.has_ai ? ([['Dificultad de la IA', match.difficulty ?? '—']] as [string, string][]) : []),
    ['Fecha', formatDate(match.played_at)],
    ['Versión del juego', String(match.save_version)],
  ]
  return (
    <Card>
      <CardHeader>
        <CardTitle>Partida</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
          {items.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}

function Insights({ report }: { report: MatchReport }) {
  if (report.insights.length === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Observaciones</CardTitle>
        <CardDescription>Hechos de la replay, sin juicios ni objetivos inventados.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="list-disc space-y-1.5 pl-5">
          {report.insights.map((insight, index) => (
            <li key={index}>{insight.text}</li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

function AgeCell({ clicked, reached }: { clicked: number | null; reached: number | null }) {
  if (reached === null && clicked === null) return <span className="text-muted-foreground">—</span>
  return (
    <div className="leading-tight">
      <div className="font-medium tabular-nums">{formatClock(reached)}</div>
      <div className="text-xs text-muted-foreground tabular-nums">clic {formatClock(clicked)}</div>
    </div>
  )
}

function PlayersTable({ report }: { report: MatchReport }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Jugadores</CardTitle>
        <CardDescription>
          Llegada a cada edad (exacta) y primer clic de investigación.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Jugador</TableHead>
              <TableHead>Civilización</TableHead>
              <TableHead>Resultado</TableHead>
              {AGE_KEYS.map((key) => (
                <TableHead key={key}>{AGE_LABELS[key]}</TableHead>
              ))}
              <TableHead className="text-right">Aldeanos antes de Feudal</TableHead>
              <TableHead className="text-right">eAPM</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.players.map((player) => (
              <TableRow key={player.number}>
                <TableCell>
                  <PlayerName player={player} />
                </TableCell>
                <TableCell>{player.civilization}</TableCell>
                <TableCell>{resultLabel(player)}</TableCell>
                {AGE_KEYS.map((key) => (
                  <TableCell key={key}>
                    <AgeCell clicked={player.ages[key].clicked_s} reached={player.ages[key].reached_s} />
                  </TableCell>
                ))}
                <TableCell className="text-right tabular-nums">
                  {player.villagers_queued_before_feudal_click ?? '—'}
                </TableCell>
                <TableCell className="text-right tabular-nums">{player.eapm ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}

function VillagerChart({ report }: { report: MatchReport }) {
  const players = report.players.filter((p) => p.villagers_queued_by_minute !== null)
  if (players.length === 0) return null

  const config: ChartConfig = {}
  for (const player of players) {
    config[`p${player.number}`] = { label: player.name, color: playerColor(player.color) }
  }
  const minutes = Math.max(...players.map((p) => p.villagers_queued_by_minute?.length ?? 0))
  const data = Array.from({ length: minutes }, (_, index) => {
    const row: Record<string, number> = { minute: index + 1 }
    for (const player of players) {
      const series = player.villagers_queued_by_minute ?? []
      if (index < series.length) row[`p${player.number}`] = series[index]
    }
    return row
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Aldeanos encolados por minuto</CardTitle>
        <CardDescription>
          Acumulado. Es una cota superior de los producidos: no descuenta cancelaciones ni colas
          frenadas por falta de casas o recursos.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={config} className="aspect-auto h-72 w-full">
          <LineChart data={data} margin={{ left: 4, right: 12, top: 8 }}>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="minute"
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: number) => `${value}′`}
            />
            <YAxis tickLine={false} axisLine={false} width={36} allowDecimals={false} />
            <ChartTooltip
              content={
                <ChartTooltipContent labelFormatter={(_, payload) => `Minuto ${payload?.[0]?.payload?.minute ?? ''}`} />
              }
            />
            <ChartLegend content={<ChartLegendContent />} />
            {players.map((player) => (
              <Line
                key={player.number}
                dataKey={`p${player.number}`}
                type="stepAfter"
                stroke={`var(--color-p${player.number})`}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ChartContainer>
      </CardContent>
    </Card>
  )
}

function EcoTechs({ report }: { report: MatchReport }) {
  const names = Array.from(
    new Set(report.players.flatMap((p) => p.eco_techs.map((t) => t.name))),
  )
  if (names.length === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tecnologías de economía</CardTitle>
        <CardDescription>Primer clic de investigación de cada una.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tecnología</TableHead>
              {report.players.map((player) => (
                <TableHead key={player.number} className="text-right">
                  <PlayerName player={player} />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {names.map((name) => (
              <TableRow key={name}>
                <TableCell>{name}</TableCell>
                {report.players.map((player) => (
                  <TableCell key={player.number} className="text-right tabular-nums">
                    {formatClock(player.eco_techs.find((t) => t.name === name)?.time_s)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}

export function ReportView({ report, fileName }: { report: MatchReport; fileName: string }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Informe de <span className="font-medium text-foreground">{fileName}</span>
      </p>
      {report.data_quality.warnings.map((warning) => (
        <Alert key={warning}>
          <TriangleAlert />
          <AlertTitle>Datos incompletos</AlertTitle>
          <AlertDescription>{warning}</AlertDescription>
        </Alert>
      ))}
      <MatchSummary report={report} />
      <Insights report={report} />
      <PlayersTable report={report} />
      <VillagerChart report={report} />
      <EcoTechs report={report} />
    </div>
  )
}
