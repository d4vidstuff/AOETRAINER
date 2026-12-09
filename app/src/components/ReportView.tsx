import { CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts'
import { Castle, Clock, Coins, Crown, Hammer, Hourglass, Swords, TriangleAlert, Users, Wheat } from 'lucide-react'
import { createContext, useContext, type ReactNode } from 'react'

import { BuildComparisonSection } from '@/components/report/BuildComparison'
import { ActivitySection, ArmySection, BuildingsSection, EconomySection, ResearchSection } from '@/components/report/Details'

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
import { CivIcon } from '@/components/coach/GameIcon'
import { civByName, iconUrl } from '@/coach/gameData'
import { formatClock, formatDate, playerColor } from '@/lib/format'
import { mainPlayer } from '@/lib/history'
import { cn } from '@/lib/utils'
import { AGE_KEYS, AGE_LABELS, type Insight, type MatchReport, type PlayerReport } from '@/lib/report'

export function CivLabel({ name, className }: { name: string; className?: string }) {
  const civ = civByName(name)
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      {civ ? <CivIcon civ={civ} className="size-6" /> : null}
      {civ?.name ?? name}
    </span>
  )
}

function ResultBadge({ player }: { player: PlayerReport }) {
  if (player.winner === null) return <Badge variant="outline">Sin resultado</Badge>
  return player.winner ? (
    <Badge className="bg-emerald-600/80 text-white">Ganó</Badge>
  ) : (
    <Badge className="bg-red-700/80 text-white">Perdió</Badge>
  )
}

// false cuando la partida es de otro jugador: no se marca a nadie como "Vos".
const OwnReport = createContext(true)

function PlayerName({ player }: { player: PlayerReport }) {
  const own = useContext(OwnReport)
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className="size-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: playerColor(player.color) }}
        aria-hidden
      />
      <span className="font-medium">{player.name}</span>
      {player.is_perspective ? (
        own ? (
          <Badge variant="secondary">Vos</Badge>
        ) : (
          <Badge variant="outline" title="La replay es la que grabó este jugador">
            Punto de vista
          </Badge>
        )
      ) : null}
      {player.is_ai ? <Badge variant="outline">IA</Badge> : null}
    </span>
  )
}

function Stat({ icon, label, value, hint }: { icon: ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-card/60 p-3">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        {label}
      </span>
      <span className="text-xl font-semibold tabular-nums">{value}</span>
      {hint ? <span className="text-[11px] text-muted-foreground">{hint}</span> : null}
    </div>
  )
}

function MatchSummary({ report }: { report: MatchReport }) {
  const { match } = report
  const me = mainPlayer(report)
  const rivals = report.players.filter((p) => p !== me)
  return (
    <Card className="bg-gradient-to-br from-primary/10 via-card to-card">
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {me ? (
              <>
                <span className="font-heading text-xl font-semibold">{me.name}</span>
                <CivLabel name={me.civilization} className="text-sm text-muted-foreground" />
                <ResultBadge player={me} />
              </>
            ) : null}
            {rivals.length > 0 ? (
              <span className="text-sm text-muted-foreground">
                vs {rivals.map((p) => `${p.name}${p.is_ai ? ' (IA)' : ''}`).join(', ')}
              </span>
            ) : null}
          </div>
          <div className="text-right text-xs text-muted-foreground">
            <div>
              {match.map} · {match.game_type}
              {match.has_ai && match.difficulty ? ` · IA ${match.difficulty}` : ''}
            </div>
            <div>{formatDate(match.played_at)} · versión {match.save_version}</div>
          </div>
        </div>
        {me ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
            <Stat icon={<Clock className="size-3.5" />} label="Duración" value={formatClock(match.duration_s)} />
            <Stat
              icon={<img src={iconUrl('game/ages/feudal.png')} alt="" className="size-3.5" />}
              label="Llegada a Feudal"
              value={formatClock(me.ages.feudal.reached_s)}
              hint={me.ages.feudal.clicked_s !== null ? `clic ${formatClock(me.ages.feudal.clicked_s)}` : undefined}
            />
            <Stat
              icon={<img src={iconUrl('game/ages/castle.png')} alt="" className="size-3.5" />}
              label="Llegada a Castillos"
              value={formatClock(me.ages.castle.reached_s)}
              hint={me.ages.castle.clicked_s !== null ? `clic ${formatClock(me.ages.castle.clicked_s)}` : undefined}
            />
            <Stat
              icon={<Wheat className="size-3.5" />}
              label="Aldeanos antes de Feudal"
              value={me.villagers_queued_before_feudal_click !== null ? String(me.villagers_queued_before_feudal_click) : '—'}
              hint="encolados antes del clic"
            />
            <Stat
              icon={<Users className="size-3.5" />}
              label="Aldeanos en total"
              value={me.villagers_queued_total !== null ? String(me.villagers_queued_total) : '—'}
              hint="encolados en la partida"
            />
            {me.tc_idle_before_feudal_s != null ? (
              <Stat
                icon={<Hourglass className="size-3.5" />}
                label="Centro urbano parado"
                value={formatClock(me.tc_idle_before_feudal_s)}
                hint="antes del clic a Feudal (mínimo)"
              />
            ) : null}
            {me.production ? (
              <Stat
                icon={<Swords className="size-3.5" />}
                label="Unidades militares"
                value={String(me.production.reduce((sum, u) => sum + u.count, 0))}
                hint={me.first_military_s != null ? `la primera a las ${formatClock(me.first_military_s)}` : 'encoladas'}
              />
            ) : null}
            <Stat icon={<Swords className="size-3.5" />} label="eAPM" value={me.eapm !== null ? String(me.eapm) : '—'} />
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

const INSIGHT_GROUPS: { title: string; kinds: Insight['kind'][]; icon: ReactNode }[] = [
  { title: 'Edades', kinds: ['age'], icon: <Crown className="mt-0.5 size-4 shrink-0 text-primary" /> },
  { title: 'Economía', kinds: ['villagers', 'tc', 'eco', 'market'], icon: <Wheat className="mt-0.5 size-4 shrink-0 text-primary" /> },
  { title: 'Ejército', kinds: ['military'], icon: <Swords className="mt-0.5 size-4 shrink-0 text-primary" /> },
  { title: 'Mejoras', kinds: ['upgrade'], icon: <Hammer className="mt-0.5 size-4 shrink-0 text-primary" /> },
  { title: 'Expansión y muros', kinds: ['build'], icon: <Castle className="mt-0.5 size-4 shrink-0 text-primary" /> },
]

function insightIcon(kind: Insight['kind']): ReactNode {
  if (kind === 'tc') return <Hourglass className="mt-0.5 size-4 shrink-0 text-primary" />
  if (kind === 'villagers') return <Users className="mt-0.5 size-4 shrink-0 text-primary" />
  if (kind === 'market') return <Coins className="mt-0.5 size-4 shrink-0 text-primary" />
  return INSIGHT_GROUPS.find((g) => g.kinds.includes(kind))?.icon ?? <Wheat className="mt-0.5 size-4 shrink-0 text-primary" />
}

function Insights({ report }: { report: MatchReport }) {
  if (report.insights.length === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Observaciones</CardTitle>
        <CardDescription>Hechos de la replay comparados con el rival, sin objetivos inventados.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-2">
        {INSIGHT_GROUPS.map((group) => {
          const items = report.insights.filter((i) => group.kinds.includes(i.kind))
          if (items.length === 0) return null
          return (
            <section key={group.title} className="flex flex-col gap-2">
              <h3 className="font-heading text-sm font-semibold tracking-wide text-primary">{group.title}</h3>
              <ul className="flex flex-col gap-2">
                {items.map((insight, index) => (
                  <li key={index} className="flex gap-2.5 rounded-lg border-l-2 border-primary/70 bg-muted/40 px-3 py-2 text-sm">
                    {insightIcon(insight.kind)}
                    <span>{insight.text}</span>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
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
                <TableCell>
                  <CivLabel name={player.civilization} />
                </TableCell>
                <TableCell>
                  <ResultBadge player={player} />
                </TableCell>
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

export function ReportView({ report, own = true }: { report: MatchReport; own?: boolean }) {
  return (
    <OwnReport.Provider value={own}>
    <div className="flex flex-col gap-4">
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
      <BuildComparisonSection report={report} />
      <ArmySection report={report} />
      <EconomySection report={report} />
      <VillagerChart report={report} />
      <BuildingsSection report={report} />
      <ResearchSection report={report} />
      <ActivitySection report={report} />
      {report.players.some((p) => p.research !== undefined) ? null : <EcoTechs report={report} />}
    </div>
    </OwnReport.Provider>
  )
}
