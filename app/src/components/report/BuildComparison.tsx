import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts'

import { GameImage } from '@/components/coach/GameIcon'
import { Badge } from '@/components/ui/badge'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { compareBuild, ON_TIME_S, rankBuilds, type Milestone, type MilestoneStatus } from '@/coach/buildCompare'
import { civByName } from '@/coach/gameData'
import { buildTitle } from '@/coach/strategies'
import { AGE_LABELS as BUILD_AGE_LABELS } from '@/coach/lines'
import { formatClock } from '@/lib/format'
import { mainPlayer } from '@/lib/history'
import type { MatchReport } from '@/lib/report'
import { cn } from '@/lib/utils'

const STATUS: Record<MilestoneStatus, { label: string; className: string }> = {
  on_time: { label: 'A tiempo', className: 'border-emerald-500/50 text-emerald-400' },
  early: { label: 'Antes', className: 'border-sky-500/50 text-sky-300' },
  late: { label: 'Tarde', className: 'border-red-500/50 text-red-400' },
  missing: { label: 'No lo hiciste', className: 'border-red-500/50 text-red-400' },
  not_reached: { label: 'No llegó', className: 'text-muted-foreground' },
}

function signed(seconds: number | null): string {
  if (seconds === null) return '—'
  return `${seconds >= 0 ? '+' : '−'}${formatClock(Math.abs(seconds))}`
}

function MilestoneRow({ milestone }: { milestone: Milestone }) {
  const status = STATUS[milestone.status]
  return (
    <TableRow>
      <TableCell>
        <span className="inline-flex items-center gap-2">
          {milestone.src ? <GameImage src={milestone.src} label={milestone.label} className="size-6" /> : null}
          {milestone.label}
        </span>
      </TableCell>
      <TableCell className="text-right tabular-nums">{formatClock(milestone.ideal)}</TableCell>
      <TableCell className="text-right tabular-nums">{formatClock(milestone.actual)}</TableCell>
      <TableCell className="text-right tabular-nums">{signed(milestone.diff)}</TableCell>
      <TableCell className="text-right tabular-nums text-muted-foreground">
        {milestone.kind === 'age' ? '' : signed(milestone.behindPace)}
      </TableCell>
      <TableCell className="text-right">
        <Badge variant="outline" className={status.className}>
          {status.label}
        </Badge>
      </TableCell>
    </TableRow>
  )
}

/** La replay contra una build: lo que pide cada paso, cuándo lo hiciste y dónde te atrasaste. */
export function BuildComparisonSection({ report }: { report: MatchReport }) {
  const player = mainPlayer(report)
  const civ = player ? civByName(player.civilization) : null
  const ranked = useMemo(
    () => (player ? rankBuilds(player, civ, report.match.duration_s) : []),
    [player, civ, report.match.duration_s],
  )
  const [chosen, setChosen] = useState<string | null>(null)
  const build = ranked.find((b) => b.id === chosen) ?? ranked[0]
  const comparison = useMemo(
    () => (player && build ? compareBuild(build, player, civ, report.match.duration_s) : null),
    [player, build, civ, report.match.duration_s],
  )
  if (!player || !build || !comparison) return null
  if (player.villagers_queued_by_minute === null && player.ages.feudal.clicked_s === null) return null

  const config: ChartConfig = {
    build: { label: 'La build', color: 'var(--muted-foreground)' },
    you: { label: player.name, color: 'var(--primary)' },
  }
  const ages = ['dark', 'feudal', 'castle', 'imperial'] as const
  const shown = comparison.milestones.filter((m) => m.status !== 'not_reached' || m.kind === 'age')

  return (
    <Card>
      <CardHeader>
        <CardTitle>Contra la build</CardTitle>
        <CardDescription>
          La partida de {player.name} paso a paso contra una build. El ideal es produciendo aldeanos sin parar; "a tu
          ritmo" descuenta lo que ya venías atrasado en el último clic de edad.
        </CardDescription>
        <CardAction>
          <Select value={build.id} onValueChange={setChosen}>
            <SelectTrigger size="sm" className="w-72" aria-label="Build para comparar">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ranked.map((b, index) => (
                <SelectItem key={b.id} value={b.id}>
                  {buildTitle(b, civ)}
                  {index === 0 ? ' · la más parecida' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="flex flex-col gap-1.5 text-sm">
          {comparison.summary.map((line) => (
            <li key={line} className="border-l-2 border-primary/60 pl-3">
              {line}
            </li>
          ))}
        </ul>

        {comparison.villagers.some((v) => v.you !== null) ? (
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">Aldeanos: vos contra la build</p>
            <ChartContainer config={config} className="aspect-auto h-52 w-full">
              <LineChart data={comparison.villagers} margin={{ left: 4, right: 12, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="minute" tickLine={false} axisLine={false} tickFormatter={(v: number) => `${v}′`} />
                <YAxis tickLine={false} axisLine={false} width={36} allowDecimals={false} />
                <ChartTooltip
                  content={<ChartTooltipContent labelFormatter={(_, payload) => `Minuto ${payload?.[0]?.payload?.minute ?? ''}`} />}
                />
                <ChartLegend content={<ChartLegendContent />} />
                <Line dataKey="build" type="linear" stroke="var(--color-build)" strokeDasharray="5 4" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line dataKey="you" type="linear" stroke="var(--color-you)" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
              </LineChart>
            </ChartContainer>
          </div>
        ) : null}

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Paso de la build</TableHead>
              <TableHead className="text-right">Ideal</TableHead>
              <TableHead className="text-right">Vos</TableHead>
              <TableHead className="text-right">Diferencia</TableHead>
              <TableHead className="text-right">A tu ritmo</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">Estado</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ages.map((age) => {
              const rows = shown.filter((m) => m.age === age)
              if (rows.length === 0) return null
              return [
                <TableRow key={`${age}-title`} className="hover:bg-transparent">
                  <TableCell colSpan={6} className={cn('pt-4 font-heading text-sm font-semibold text-primary')}>
                    {BUILD_AGE_LABELS[age]}
                  </TableCell>
                </TableRow>,
                ...rows.map((m) => <MilestoneRow key={m.icon} milestone={m} />),
              ]
            })}
          </TableBody>
        </Table>
        <p className="text-xs text-muted-foreground">
          "Tarde" es más de {ON_TIME_S} s detrás de tu ritmo (en los clics de edad, del ideal). Las unidades cuentan con
          cualquiera de su línea (por ejemplo, Explorador o Jinete).
        </p>
      </CardContent>
    </Card>
  )
}
