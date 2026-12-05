import type { Civ, CivTag } from './gameData'
import { ageAtLeast, LINES, resolveLine, unitForAge, unitName, type Age, type LineKey } from './lines'

// "¿Con qué ataco?": recomendaciones a partir de las relaciones de counters del juego,
// lo que tu civilización tiene completo y lo que le falta al rival.

// counteredBy[A] = las respuestas principales contra A (los counters clásicos del juego).
const COUNTERED_BY: Record<LineKey, LineKey[]> = {
  archer: ['skirm', 'mangonel', 'heavy_cav', 'eagle'],
  skirm: ['heavy_cav', 'militia', 'light_cav', 'eagle'],
  spear: ['archer', 'militia', 'hand_cannon'],
  militia: ['archer', 'hand_cannon', 'cav_archer'],
  eagle: ['militia', 'heavy_cav', 'hand_cannon'],
  light_cav: ['spear', 'camel', 'heavy_cav'],
  heavy_cav: ['spear', 'camel', 'monk'],
  camel: ['militia', 'spear', 'archer'],
  cav_archer: ['skirm', 'camel', 'heavy_cav'],
  elephant: ['spear', 'monk'],
  monk: ['light_cav', 'eagle'],
  mangonel: ['heavy_cav', 'light_cav'],
  hand_cannon: ['skirm', 'heavy_cav', 'mangonel'],
}

const ALL_LINES = Object.keys(COUNTERED_BY) as LineKey[]

// beats[A] = líneas contra las que A gana (la inversa de la tabla anterior).
const BEATS: Record<LineKey, LineKey[]> = Object.fromEntries(
  ALL_LINES.map((line) => [line, ALL_LINES.filter((target) => COUNTERED_BY[target].includes(line))]),
) as Record<LineKey, LineKey[]>

// Unidades más probables del rival según el tipo de civilización.
const LIKELY: Partial<Record<CivTag, LineKey[]>> = {
  cavalry: ['light_cav', 'heavy_cav'],
  cavalry_archer: ['cav_archer', 'light_cav'],
  archer: ['archer', 'skirm'],
  infantry: ['militia', 'spear'],
  camel: ['camel'],
  elephant: ['elephant'],
  monk: ['monk'],
  gunpowder: ['hand_cannon'],
  siege: ['mangonel'],
  counter: ['spear', 'skirm', 'camel'],
}

const FEUDAL_LINES: LineKey[] = ['archer', 'skirm', 'spear', 'militia', 'eagle', 'light_cav']

export interface Recommendation {
  line: LineKey
  label: string
  unit: string
  unitLabel: string
  score: number
  reasons: string[]
}

export interface Threat {
  line: LineKey
  label: string
  unit: string
  answers: { line: LineKey; unit: string }[]
}

export interface AttackAdvice {
  recommendations: Recommendation[]
  threats: Threat[]
}

function lineMinAge(key: LineKey): Age {
  return LINES[key].variants[0].ages[0]
}

function linesForAge(age: Age): LineKey[] {
  if (!ageAtLeast(age, 'castle')) return FEUDAL_LINES
  return Object.keys(LINES) as LineKey[]
}

export function likelyLines(civ: Civ, age: Age): LineKey[] {
  const lines = new Set<LineKey>()
  for (const tag of civ.tags) {
    for (const line of LIKELY[tag] ?? []) lines.add(line)
  }
  // Las civilizaciones sin establo abren con su infantería rápida.
  if (resolveLine(civ, 'eagle')) lines.add('eagle')
  if (lines.size === 0) {
    lines.add('archer')
    lines.add('light_cav')
  }
  return [...lines].filter((line) => {
    const resolved = resolveLine(civ, line)
    return resolved !== null && unitForAge(resolved, age) !== null
  })
}

export function attackAdvice(mine: Civ, rival: Civ | null, age: Age): AttackAdvice {
  const effectiveAge: Age = age === 'dark' ? 'feudal' : age
  const rivalLines = rival ? likelyLines(rival, effectiveAge) : []
  const recommendations: Recommendation[] = []

  for (const key of linesForAge(effectiveAge)) {
    const line = resolveLine(mine, key)
    if (!line) continue
    const unit = unitForAge(line, effectiveAge)
    if (!unit) continue
    const reasons: string[] = []
    let score = 0

    // Fuerza propia: la civ la tiene completa y es parte de su identidad.
    if (line.fullyUpgraded) score += 1
    const affinity: Partial<Record<LineKey, CivTag[]>> = {
      light_cav: ['cavalry'],
      heavy_cav: ['cavalry'],
      archer: ['archer'],
      skirm: ['archer', 'counter'],
      militia: ['infantry'],
      spear: ['infantry', 'counter'],
      eagle: ['infantry'],
      camel: ['camel'],
      cav_archer: ['cavalry_archer'],
      elephant: ['elephant'],
      monk: ['monk'],
      hand_cannon: ['gunpowder'],
      mangonel: ['siege'],
    }
    if (mine.tags.some((tag) => affinity[key]?.includes(tag))) {
      score += 2
      reasons.push(`Es el fuerte de tu civilización (${mine.description.toLowerCase()}).`)
    }

    // Contra lo que probablemente use el rival.
    for (const target of rivalLines) {
      if (BEATS[key].includes(target)) {
        score += 2
        const rivalLine = resolveLine(rival!, target)
        const rivalUnit = rivalLine ? unitForAge(rivalLine, effectiveAge) : null
        reasons.push(`Gana contra ${rivalUnit ? unitName(rivalUnit) : LINES[target].label.toLowerCase()}.`)
      }
      if (BEATS[target].includes(key)) {
        score -= 2
      }
    }

    // Lo que le falta al rival para defenderse de esta línea.
    if (rival) {
      // Solo cuentan las respuestas que ya existen en esta edad y que son habituales
      // (que al rival le falten águilas o elefantes no dice nada).
      const counters = COUNTERED_BY[key].filter(
        (c) => c !== 'eagle' && c !== 'elephant' && ageAtLeast(effectiveAge, lineMinAge(c)),
      )
      const missing = counters.filter((c) => resolveLine(rival, c) === null)
      const weak = ageAtLeast(effectiveAge, 'castle')
        ? counters.filter((c) => {
            const resolved = resolveLine(rival, c)
            return resolved !== null && !resolved.fullyUpgraded
          })
        : []
      const names = (lines: LineKey[]) => lines.map((c) => LINES[c].label.toLowerCase()).join(' ni ')
      if (missing.length > 0) {
        score += missing.length
        reasons.push(`El rival no tiene ${names(missing)}, que le ganan a esta unidad.`)
      }
      if (weak.length > 0) {
        score += 1
        reasons.push(
          `Al rival le falta la última mejora de ${weak.map((c) => LINES[c].label.toLowerCase()).join(' y ')}, que le ganan a esta unidad.`,
        )
      }
    }

    recommendations.push({ line: key, label: LINES[key].label, unit, unitLabel: unitName(unit), score, reasons })
  }

  recommendations.sort((a, b) => b.score - a.score)

  const threats: Threat[] = rival
    ? rivalLines.map((target) => {
        const rivalLine = resolveLine(rival, target)!
        const answers = COUNTERED_BY[target]
          .map((c) => {
            const line = resolveLine(mine, c)
            const unit = line ? unitForAge(line, effectiveAge) : null
            return unit ? { line: c, unit } : null
          })
          .filter((x): x is { line: LineKey; unit: string } => x !== null)
          .slice(0, 3)
        return {
          line: target,
          label: LINES[target].label,
          unit: unitForAge(rivalLine, effectiveAge)!,
          answers,
        }
      })
    : []

  return { recommendations: recommendations.slice(0, 3), threats }
}
