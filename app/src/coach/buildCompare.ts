import type { PlayerReport } from '@/lib/report'

import { BUILDS, type Build, type Icon } from './builds'
import { gameData, type Civ } from './gameData'
import { resolveIcon } from './icons'
import { LINES, type Age, type LineKey } from './lines'
import { isAvailable } from './strategies'
import { idealVillagersAt, timeline } from './timing'

// Compara una replay con una build: cada edificio, unidad, tecnología y clic de edad que pide
// la build, con el momento ideal (produciendo aldeanos sin parar) y el momento en que lo hiciste.

// Diferencias menores a esto (respecto de tu ritmo) se toman como "a tiempo".
export const ON_TIME_S = 60
// Si la partida terminó antes de esto pasado el momento ideal, no se cuenta como "no lo hiciste".
const GRACE_S = 120

const AGE_TECHS: Partial<Record<string, Age>> = { feudal_age: 'feudal', castle_age: 'castle', imperial_age: 'imperial' }
const AGE_ORDER: Record<Age, number> = { dark: 0, feudal: 1, castle: 2, imperial: 3 }
// Cosas de los pasos que no se comparan: las casas y los aldeanos están en casi todos.
const SKIPPED = new Set<Icon>(['building:house', 'unit:villager'])

export type MilestoneStatus = 'on_time' | 'early' | 'late' | 'missing' | 'not_reached'

export interface Milestone {
  icon: Icon
  label: string
  src: string | null
  kind: 'age' | 'tech' | 'building' | 'unit'
  stepIndex: number
  age: Age
  ideal: number
  actual: number | null
  // actual - ideal (positivo: tarde).
  diff: number | null
  // Atraso respecto de tu ritmo: la diferencia menos lo que ya venías atrasado en el último clic
  // de edad (un paso no "llega tarde" solo porque subiste tarde de edad).
  behindPace: number | null
  status: MilestoneStatus
}

export interface BuildComparison {
  build: Build
  milestones: Milestone[]
  // Aldeanos por minuto: los de la build y los tuyos (iniciales + encolados).
  villagers: { minute: number; build: number; you: number | null }[]
  feudalVillagers: { build: number; you: number | null } | null
  // true si la replay trae edificios, producción y tecnologías (informe versión 2 completo).
  detailed: boolean
  // Tramos en que tu centro urbano investigaba una edad (segundos de juego).
  ageResearch: [number, number][]
  summary: string[]
}

function lineOfUnit(unit: string): LineKey | null {
  for (const [key, line] of Object.entries(LINES) as [LineKey, (typeof LINES)[LineKey]][]) {
    if (line.variants.some((v) => v.units.includes(unit))) return key
  }
  return null
}

function unitIds(icon: Icon, civ: Civ | null): number[] {
  const [kind, key] = icon.split(':')
  const ids = (units: string[]) => units.map((u) => gameData.units[u]?.id).filter((id): id is number => id !== undefined)
  if (icon === 'unique') return civ ? civ.unique_units.map((u) => u.id) : []
  if (kind === 'line') return ids(LINES[key as LineKey]?.variants.flatMap((v) => v.units) ?? [])
  if (kind === 'unit') {
    const line = lineOfUnit(key)
    return line ? ids(LINES[line].variants.flatMap((v) => v.units)) : ids([key])
  }
  return []
}

function actualTime(icon: Icon, player: PlayerReport, civ: Civ | null): number | null {
  const [kind, key] = icon.split(':')
  if (kind === 'tech') {
    const age = AGE_TECHS[key]
    if (age && age !== 'dark') return player.ages[age].clicked_s
    const id = gameData.techs[key]?.id
    return player.research?.find((r) => r.tech_id === id)?.time_s ?? null
  }
  if (kind === 'building') {
    const id = gameData.buildings[key]?.id
    return player.buildings?.find((b) => b.building_id === id)?.first_s ?? null
  }
  const ids = new Set(unitIds(icon, civ))
  const times = (player.production ?? []).filter((p) => ids.has(p.unit_id)).map((p) => p.first_s)
  return times.length ? Math.min(...times) : null
}

function kindOf(icon: Icon): Milestone['kind'] {
  const [kind, key] = icon.split(':')
  if (kind === 'tech') return AGE_TECHS[key] ? 'age' : 'tech'
  if (kind === 'building') return 'building'
  return 'unit'
}

function hasDetail(player: PlayerReport): boolean {
  return player.research !== undefined && player.buildings !== undefined && Array.isArray(player.production)
}

/** Edad más alta a la que llegó el jugador (o la de su último clic). */
function highestAge(player: PlayerReport): Age {
  if (player.ages.imperial.clicked_s !== null) return 'imperial'
  if (player.ages.castle.clicked_s !== null) return 'castle'
  if (player.ages.feudal.clicked_s !== null) return 'feudal'
  return 'dark'
}

export function compareBuild(build: Build, player: PlayerReport, civ: Civ | null, durationS: number): BuildComparison {
  const start = civ?.start_villagers ?? 3
  const steps = timeline(build, start)
  const detailed = hasDetail(player)
  const seen = new Set<string>()
  const milestones: Milestone[] = []

  for (const step of steps) {
    for (const icon of step.icons) {
      if (SKIPPED.has(icon) || icon.startsWith('age:') || seen.has(icon)) continue
      seen.add(icon)
      const kind = kindOf(icon)
      // Sin el detalle de la replay solo se pueden comparar los clics de edad.
      if (!detailed && kind !== 'age') continue
      const shown = resolveIcon(icon, civ)
      const actual = actualTime(icon, player, civ)
      const diff = actual === null ? null : actual - step.idealSeconds
      milestones.push({
        icon,
        label: shown?.label ?? icon,
        src: shown?.src ?? null,
        kind,
        stepIndex: step.index,
        age: step.age,
        ideal: step.idealSeconds,
        actual,
        diff,
        behindPace: null,
        status: diff === null ? (durationS < step.idealSeconds + GRACE_S ? 'not_reached' : 'missing') : 'on_time',
      })
    }
  }

  // Ritmo: lo atrasado (o adelantado) que estabas en el último clic de edad antes de cada paso.
  let pace = 0
  for (const milestone of milestones) {
    if (milestone.diff === null) continue
    milestone.behindPace = milestone.diff - pace
    if (milestone.kind === 'age') pace = milestone.diff
    const relative = milestone.kind === 'age' ? milestone.diff : milestone.behindPace
    milestone.status = relative > ON_TIME_S ? 'late' : relative < -ON_TIME_S ? 'early' : 'on_time'
  }

  const byMinute = player.villagers_queued_by_minute
  const lastIdeal = steps.length ? steps[steps.length - 1].idealSeconds : 0
  const minutes = Math.max(1, Math.min(Math.ceil(durationS / 60), Math.ceil(lastIdeal / 60) + 2))
  const villagers = Array.from({ length: minutes }, (_, i) => {
    const minute = i + 1
    return {
      minute,
      build: idealVillagersAt(steps, start, minute * 60),
      you: byMinute && byMinute[i] !== undefined ? start + byMinute[i] : null,
    }
  })

  const feudalStep = steps.find((s) => s.tc === 'feudal_age')
  const feudalVillagers = feudalStep
    ? {
        build: feudalStep.villagers,
        you: player.villagers_queued_before_feudal_click === null ? null : start + player.villagers_queued_before_feudal_click,
      }
    : null

  const ageResearch = (['feudal', 'castle', 'imperial'] as const)
    .map((age) => player.ages[age])
    .filter((t) => t.clicked_s !== null && t.reached_s !== null)
    .map((t) => [t.clicked_s, t.reached_s] as [number, number])
  const comparison: BuildComparison = { build, milestones, villagers, feudalVillagers, detailed, ageResearch, summary: [] }
  comparison.summary = summarize(comparison)
  return comparison
}

function clock(seconds: number): string {
  const total = Math.round(Math.abs(seconds))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

function signed(seconds: number): string {
  return `${seconds >= 0 ? '+' : '−'}${clock(seconds)}`
}

/** Tramo de 2 minutos en el que más te atrasaste en aldeanos respecto de la build (2 o más). */
export function worstVillagerStretch(villagers: BuildComparison['villagers']): { from: number; to: number; lost: number } | null {
  // Diferencia al final de cada minuto (minuto 0: ninguna).
  const gaps = [0, ...villagers.map((row) => (row.you === null ? null : row.build - row.you))]
  let worst: { from: number; to: number; lost: number } | null = null
  for (let from = 0; from + 2 < gaps.length; from++) {
    const before = gaps[from]
    const after = gaps[from + 2]
    if (before === null || after === null) continue
    const lost = after - before
    // Solo cuenta si al final del tramo quedaste atrás de la build (no si se achicó una ventaja).
    if (lost >= 2 && after > 0 && (!worst || lost > worst.lost)) worst = { from, to: from + 2, lost }
  }
  return worst
}

function summarize(comparison: BuildComparison): string[] {
  const lines: string[] = []
  const ages = comparison.milestones.filter((m) => m.kind === 'age' && m.diff !== null)
  if (ages.length) {
    lines.push(
      ages.map((m) => `${m.label}: clic ${clock(m.actual!)}, la build ${clock(m.ideal)} (${signed(m.diff!)})`).join(' · ') + '.',
    )
  }
  const feudal = comparison.feudalVillagers
  if (feudal && feudal.you !== null && feudal.you !== feudal.build) {
    lines.push(
      `Hiciste clic a Feudal con ${feudal.you} aldeanos; la build pide ${feudal.build}` +
        (feudal.you < feudal.build ? ' (subiste con menos economía).' : ' (seguiste haciendo aldeanos antes de subir).'),
    )
  }
  const stretch = worstVillagerStretch(comparison.villagers)
  if (stretch) {
    const researching = comparison.ageResearch.some(([from, to]) => from < stretch.to * 60 && to > stretch.from * 60)
    lines.push(
      `Entre el minuto ${stretch.from} y el ${stretch.to} quedaste ${stretch.lost} aldeanos más atrás de la build ` +
        (researching
          ? '(en parte porque investigabas la edad en otro momento que la build).'
          : '(centro urbano parado o sin comida para seguir).'),
    )
  }
  const late = comparison.milestones
    .filter((m) => m.kind !== 'age' && m.status === 'late')
    .sort((a, b) => (b.behindPace ?? 0) - (a.behindPace ?? 0))
    .slice(0, 3)
  if (late.length) {
    lines.push(`Lo que más se atrasó, aun contando tu ritmo: ${late.map((m) => `${m.label} (${signed(m.behindPace!)})`).join(', ')}.`)
  }
  const missing = comparison.milestones.filter((m) => m.status === 'missing')
  if (missing.length) lines.push(`No hiciste: ${missing.map((m) => m.label).join(', ')}.`)
  if (!late.length && !missing.length && comparison.detailed && ages.length) {
    lines.push('El resto de la build lo hiciste a tu ritmo, sin pasos atrasados.')
  }
  if (!comparison.detailed) {
    lines.push('Esta replay no trae edificios, unidades ni tecnologías completos: solo se comparan los clics de edad y los aldeanos.')
  }
  return lines
}

/** Builds que la civilización puede hacer, con la que más se parece a lo que jugaste primero. */
export function rankBuilds(player: PlayerReport, civ: Civ | null, durationS: number): Build[] {
  const candidates = civ ? BUILDS.filter((b) => isAvailable(b, civ)) : BUILDS
  const top = highestAge(player)
  const scored = candidates.map((build) => {
    const { milestones } = compareBuild(build, player, civ, durationS)
    // Solo cuenta lo de las edades a las que llegaste: una build de Imperial no pierde por eso.
    const relevant = milestones.filter((m) => AGE_ORDER[m.age] <= AGE_ORDER[top] && m.status !== 'not_reached')
    const done = relevant.filter((m) => m.actual !== null)
    // Lo militar y los edificios de producción dicen más de la estrategia que los campamentos.
    const weight = (m: Milestone) => (m.kind === 'unit' ? 3 : m.kind === 'building' ? 1 : 0.5)
    const score =
      done.reduce((sum, m) => sum + weight(m), 0) - (relevant.length - done.length) * 1.5 -
      done.reduce((sum, m) => sum + Math.min(Math.abs(m.diff ?? 0), 600), 0) / 600
    return { build, score }
  })
  return scored.sort((a, b) => b.score - a.score).map((s) => s.build)
}
