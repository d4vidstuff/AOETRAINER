// Secciones del informe con el análisis profundo (versión 2): ejército, edificios, tecnologías,
// economía y actividad. En informes viejos del historial esos datos no están y no se muestran.

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from 'recharts'
import type { ReactNode } from 'react'

import { GameImage } from '@/components/coach/GameIcon'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { buildingIcon, buildingName, techIcon, techName, unitIcon, unitName } from '@/lib/catalog'
import { formatClock, playerColor } from '@/lib/format'
import {
  AGE_LABELS,
  CATEGORY_COLORS,
  CATEGORY_LABELS,
  RESOURCE_LABELS,
  type MatchReport,
  type PlayerReport,
  type Resource,
  type UnitCategory,
} from '@/lib/report'
import { cn } from '@/lib/utils'

const CATEGORIES: UnitCategory[] = ['infantry', 'archer', 'cavalry', 'siege', 'monk', 'ship', 'other']
const AGE_ROWS = ['dark', 'feudal', 'castle', 'imperial'] as const
const AGE_ROW_LABELS: Record<(typeof AGE_ROWS)[number], string> = { dark: 'Alta Edad Media', ...AGE_LABELS }

// Orden en que se listan los edificios: economía, producción y defensa; el resto al final.
const BUILDING_ORDER = [109, 621, 70, 68, 562, 584, 50, 12, 87, 101, 103, 84, 104, 49, 209, 82, 45, 79, 234, 235, 236, 487, 792]

function Dot({ player }: { player: PlayerReport }) {
  return <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: playerColor(player.color) }} aria-hidden />
}

function PlayerHeading({ player }: { player: PlayerReport }) {
  return (
    <span className="inline-flex items-center gap-2 font-medium">
      <Dot player={player} />
      {player.name}
    </span>
  )
}

function Icon({ src, label, className }: { src: string | null; label: string; className?: string }) {
  return src ? (
    <GameImage src={src} label={label} className={cn('size-7 shrink-0 rounded', className)} />
  ) : (
    <span className={cn('size-7 shrink-0 rounded bg-muted', className)} title={label} />
  )
}

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  )
}

/** Barra apilada de tipos de unidad. */
function CategoryBar({ counts }: { counts: Partial<Record<UnitCategory, number>> }) {
  const total = CATEGORIES.reduce((sum, c) => sum + (counts[c] ?? 0), 0)
  if (total === 0) return <div className="h-3 rounded-full bg-muted" />
  return (
    <div className="flex h-3 overflow-hidden rounded-full bg-muted">
      {CATEGORIES.filter((c) => counts[c]).map((c) => (
        <span
          key={c}
          title={`${CATEGORY_LABELS[c]}: ${counts[c]}`}
          style={{ width: `${((counts[c] ?? 0) / total) * 100}%`, backgroundColor: CATEGORY_COLORS[c] }}
        />
      ))}
    </div>
  )
}

function totals(player: PlayerReport): Partial<Record<UnitCategory, number>> {
  const result: Partial<Record<UnitCategory, number>> = {}
  for (const unit of player.production ?? []) result[unit.category] = (result[unit.category] ?? 0) + unit.count
  return result
}

function seriesChart(players: PlayerReport[], pick: (p: PlayerReport) => number[] | null | undefined, height = 'h-60') {
  const shown = players.filter((p) => (pick(p)?.length ?? 0) > 0)
  if (shown.length === 0) return null
  const config: ChartConfig = {}
  for (const player of shown) config[`p${player.number}`] = { label: player.name, color: playerColor(player.color) }
  const minutes = Math.max(...shown.map((p) => pick(p)?.length ?? 0))
  const data = Array.from({ length: minutes }, (_, index) => {
    const row: Record<string, number> = { minute: index + 1 }
    for (const player of shown) {
      const series = pick(player) ?? []
      if (index < series.length) row[`p${player.number}`] = series[index]
    }
    return row
  })
  return (
    <ChartContainer config={config} className={cn('aspect-auto w-full', height)}>
      <LineChart data={data} margin={{ left: 4, right: 12, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="minute" tickLine={false} axisLine={false} tickFormatter={(value: number) => `${value}′`} />
        <YAxis tickLine={false} axisLine={false} width={36} allowDecimals={false} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, payload) => `Minuto ${payload?.[0]?.payload?.minute ?? ''}`} />} />
        <ChartLegend content={<ChartLegendContent />} />
        {shown.map((player) => (
          <Line
            key={player.number}
            dataKey={`p${player.number}`}
            type="monotone"
            stroke={`var(--color-p${player.number})`}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ChartContainer>
  )
}

export function ArmySection({ report }: { report: MatchReport }) {
  const players = report.players.filter((p) => p.production)
  if (players.length === 0) return null
  return (
    <Section
      title="Ejército"
      description="Unidades militares encoladas (sin aldeanos, pesqueros ni comercio). Es una cota superior: no descuenta cancelaciones."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        {players.map((player) => {
          const counts = totals(player)
          const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0)
          return (
            <div key={player.number} className="flex flex-col gap-3 rounded-lg border bg-card/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <PlayerHeading player={player} />
                <span className="text-sm text-muted-foreground tabular-nums">
                  {total} unidades{player.first_military_s != null ? ` · primera a las ${formatClock(player.first_military_s)}` : ''}
                </span>
              </div>
              <CategoryBar counts={counts} />
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {CATEGORIES.filter((c) => counts[c]).map((c) => (
                  <span key={c} className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-sm" style={{ backgroundColor: CATEGORY_COLORS[c] }} />
                    {CATEGORY_LABELS[c]} {counts[c]}
                  </span>
                ))}
              </div>
              {player.production && player.production.length > 0 ? (
                <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {player.production.slice(0, 12).map((unit) => (
                    <li key={unit.unit_id} className="flex items-center gap-2 rounded-md bg-muted/40 px-1.5 py-1 text-sm">
                      <Icon src={unitIcon(unit.unit_id)} label={unitName(unit.unit_id)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs">{unitName(unit.unit_id)}</span>
                        <span className="block text-[11px] text-muted-foreground tabular-nums">desde {formatClock(unit.first_s)}</span>
                      </span>
                      <span className="font-semibold tabular-nums">{unit.count}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No hizo unidades militares.</p>
              )}
            </div>
          )
        })}
      </div>

      {players.some((p) => p.military_by_age) ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Edad</TableHead>
              {players.map((player) => (
                <TableHead key={player.number}>
                  <PlayerHeading player={player} />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {AGE_ROWS.map((age) => (
              <TableRow key={age}>
                <TableCell className="text-muted-foreground">{AGE_ROW_LABELS[age]}</TableCell>
                {players.map((player) => {
                  const counts = player.military_by_age?.[age] ?? {}
                  const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0)
                  return (
                    <TableCell key={player.number}>
                      {total === 0 ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <div className="flex min-w-40 flex-col gap-1">
                          <span className="text-sm tabular-nums">{total}</span>
                          <CategoryBar counts={counts} />
                        </div>
                      )}
                    </TableCell>
                  )
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}

      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">Unidades militares encoladas por minuto (acumulado)</span>
        {seriesChart(players, (p) => p.military_by_minute)}
      </div>
    </Section>
  )
}

export function BuildingsSection({ report }: { report: MatchReport }) {
  const players = report.players.filter((p) => p.buildings)
  const ids = new Set(players.flatMap((p) => (p.buildings ?? []).map((b) => b.building_id)))
  if (ids.size === 0) return null
  const order = [...ids].sort((a, b) => {
    const ia = BUILDING_ORDER.indexOf(a)
    const ib = BUILDING_ORDER.indexOf(b)
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || buildingName(a).localeCompare(buildingName(b), 'es')
  })
  return (
    <Section title="Edificios" description="Cuántos ordenó construir cada uno y cuándo el primero. Los muros van aparte.">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Edificio</TableHead>
            {players.map((player) => (
              <TableHead key={player.number} className="text-right">
                <PlayerHeading player={player} />
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {order.map((id) => (
            <TableRow key={id}>
              <TableCell>
                <span className="flex items-center gap-2">
                  <Icon src={buildingIcon(id)} label={buildingName(id)} className="size-6" />
                  {buildingName(id)}
                </span>
              </TableCell>
              {players.map((player) => {
                const built = player.buildings?.find((b) => b.building_id === id)
                return (
                  <TableCell key={player.number} className="text-right tabular-nums">
                    {built ? (
                      <>
                        <span className="font-medium">{built.count}</span>
                        <span className="ml-2 text-xs text-muted-foreground">{formatClock(built.first_s)}</span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                )
              })}
            </TableRow>
          ))}
          {players.some((p) => p.walls && (p.walls.palisade_tiles || p.walls.stone_tiles)) ? (
            <TableRow>
              <TableCell>
                <span className="flex items-center gap-2">
                  <Icon src={buildingIcon(72)} label="Muros" className="size-6" />
                  Muros (casillas)
                </span>
              </TableCell>
              {players.map((player) => (
                <TableCell key={player.number} className="text-right text-sm tabular-nums">
                  {player.walls && (player.walls.palisade_tiles || player.walls.stone_tiles) ? (
                    <>
                      {player.walls.palisade_tiles ? `${player.walls.palisade_tiles} empalizada` : ''}
                      {player.walls.palisade_tiles && player.walls.stone_tiles ? ' · ' : ''}
                      {player.walls.stone_tiles ? `${player.walls.stone_tiles} piedra` : ''}
                    </>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
              ))}
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
    </Section>
  )
}

export function ResearchSection({ report }: { report: MatchReport }) {
  const players = report.players.filter((p) => (p.research?.length ?? 0) > 0)
  if (players.length === 0) return null
  return (
    <Section
      title="Tecnologías"
      description="Todo lo que investigó cada uno, en orden, separado por la edad en la que lo hizo (momento del clic)."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        {players.map((player) => {
          const reached = { feudal: player.ages.feudal.reached_s, castle: player.ages.castle.reached_s, imperial: player.ages.imperial.reached_s }
          const ageOf = (t: number) =>
            reached.imperial !== null && t >= reached.imperial
              ? 'imperial'
              : reached.castle !== null && t >= reached.castle
                ? 'castle'
                : reached.feudal !== null && t >= reached.feudal
                  ? 'feudal'
                  : 'dark'
          return (
            <div key={player.number} className="flex flex-col gap-2 rounded-lg border bg-card/40 p-3">
              <PlayerHeading player={player} />
              {AGE_ROWS.map((age) => {
                const items = (player.research ?? []).filter((r) => ageOf(r.time_s) === age)
                if (items.length === 0) return null
                return (
                  <div key={age} className="flex flex-col gap-1">
                    <span className="text-xs text-muted-foreground">{AGE_ROW_LABELS[age]}</span>
                    <ul className="flex flex-wrap gap-1.5">
                      {items.map((r, index) => (
                        <li
                          key={`${r.tech_id}-${index}`}
                          className="flex items-center gap-1.5 rounded-md bg-muted/40 py-0.5 pr-2 pl-0.5 text-xs"
                          title={techName(r.tech_id)}
                        >
                          <Icon src={techIcon(r.tech_id)} label={techName(r.tech_id)} className="size-6" />
                          <span className="max-w-36 truncate">{techName(r.tech_id)}</span>
                          <span className="text-muted-foreground tabular-nums">{formatClock(r.time_s)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </Section>
  )
}

const RESOURCES: Resource[] = ['food', 'wood', 'stone', 'gold']

export function EconomySection({ report }: { report: MatchReport }) {
  const players = report.players.filter((p) => p.research !== undefined)
  if (players.length === 0) return null
  const anyMarket = players.some((p) => p.market && RESOURCES.some((r) => p.market!.sold[r] || p.market!.bought[r]))
  const anyOther = players.some((p) => (p.other_units?.length ?? 0) > 0)
  return (
    <Section
      title="Economía"
      description="Centro urbano en Alta Edad Media, expansión, comercio y mercado. El tiempo sin producir es un mínimo: la replay no dice si faltaron recursos o casas."
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead />
            {players.map((player) => (
              <TableHead key={player.number} className="text-right">
                <PlayerHeading player={player} />
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell className="text-muted-foreground">Centro urbano sin producir antes del clic a Feudal</TableCell>
            {players.map((player) => (
              <TableCell key={player.number} className="text-right tabular-nums">
                {player.tc_idle_before_feudal_s != null ? (
                  <span className={cn(player.tc_idle_before_feudal_s >= 20 ? 'text-[var(--crimson)]' : 'text-emerald-400')}>
                    {formatClock(player.tc_idle_before_feudal_s)}
                  </span>
                ) : (
                  '—'
                )}
              </TableCell>
            ))}
          </TableRow>
          <TableRow>
            <TableCell className="text-muted-foreground">Aldeanos antes del clic a Feudal (encolados / sin parar)</TableCell>
            {players.map((player) => (
              <TableCell key={player.number} className="text-right tabular-nums">
                {player.villagers_queued_before_feudal_click ?? '—'} / {player.villagers_ideal_before_feudal_click ?? '—'}
              </TableCell>
            ))}
          </TableRow>
          <TableRow>
            <TableCell className="text-muted-foreground">Centros urbanos extra</TableCell>
            {players.map((player) => (
              <TableCell key={player.number} className="text-right tabular-nums">
                {player.town_centers_built?.length ? (
                  <>
                    {player.town_centers_built.length}
                    <span className="ml-2 text-xs text-muted-foreground">{player.town_centers_built.map((t) => formatClock(t)).join(', ')}</span>
                  </>
                ) : (
                  '—'
                )}
              </TableCell>
            ))}
          </TableRow>
          {anyOther ? (
            <TableRow>
              <TableCell className="text-muted-foreground">Pesqueros, comercio y transporte</TableCell>
              {players.map((player) => (
                <TableCell key={player.number} className="text-right text-sm">
                  {player.other_units?.length
                    ? player.other_units.map((u) => `${u.count} ${unitName(u.unit_id).toLowerCase()}`).join(' · ')
                    : '—'}
                </TableCell>
              ))}
            </TableRow>
          ) : null}
          {anyMarket
            ? (['sold', 'bought'] as const).map((kind) => (
                <TableRow key={kind}>
                  <TableCell className="text-muted-foreground">{kind === 'sold' ? 'Vendido en el mercado' : 'Comprado en el mercado'}</TableCell>
                  {players.map((player) => {
                    const values = RESOURCES.filter((r) => player.market?.[kind][r])
                    return (
                      <TableCell key={player.number} className="text-right text-sm tabular-nums">
                        {values.length ? values.map((r) => `${player.market![kind][r]} ${RESOURCE_LABELS[r].toLowerCase()}`).join(' · ') : '—'}
                      </TableCell>
                    )
                  })}
                </TableRow>
              ))
            : null}
        </TableBody>
      </Table>
    </Section>
  )
}

export function ActivitySection({ report }: { report: MatchReport }) {
  const chart = seriesChart(report.players, (p) => p.actions_by_minute, 'h-52')
  if (!chart) return null
  return (
    <Section
      title="Actividad"
      description="Comandos por minuto (órdenes, construcciones, colas, investigaciones). Los picos suelen ser peleas; los pozos, momentos sin manejar la economía."
    >
      {chart}
    </Section>
  )
}
