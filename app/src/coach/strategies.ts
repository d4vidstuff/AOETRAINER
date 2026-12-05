import { BUILDS, type Build } from './builds'
import { gameData, type Civ, type CivTag } from './gameData'
import { resolveLine, unitName, type LineKey } from './lines'

// Qué tan bien encaja cada build con el tipo de civilización (según su descripción oficial).
const AFFINITY: Record<string, Partial<Record<CivTag, number>>> = {
  scouts: { cavalry: 3, cavalry_archer: 2, counter: 1 },
  archers: { archer: 3, gunpowder: 1 },
  maa_archers: { infantry: 3, archer: 2 },
  drush_fc: { infantry: 2, archer: 1, siege: 1 },
  fc_knights: { cavalry: 3, monk: 1, defensive: 1 },
  fc_boom: { defensive: 2, siege: 2, gunpowder: 2, monk: 2, naval: 1, elephant: 1, camel: 1 },
  fc_unique: { elephant: 3, camel: 2, gunpowder: 2, monk: 1, siege: 1, defensive: 1 },
  fc_cav_archers: { cavalry_archer: 3, cavalry: 1 },
  eagles: { infantry: 3, archer: 1, monk: 1, counter: 1 },
}

// Palabras de los bonus oficiales (en inglés) que respaldan cada build, y las que no cuentan.
const BONUS_KEYWORDS: Record<string, { match: RegExp; exclude?: RegExp }> = {
  scouts: { match: /scout cavalry|scout|light cavalry|hussar|mounted units?|stables?/i, exclude: /cavalry archer|mounted archer/i },
  archers: { match: /foot archers?|archery ranges?|crossbow|arbalest|fletching/i, exclude: /cavalry archer|mounted/i },
  maa_archers: { match: /infantry|militia|men-at-arms|barracks|foot archers?/i },
  drush_fc: { match: /infantry|militia|barracks/i },
  fc_knights: { match: /knight|cavalier|paladin|hei guang|mounted units?|stables?/i, exclude: /cavalry archer|mounted archer|scout/i },
  fc_boom: { match: /town centers?|villagers?|farms?|economic|gatherers?|lumberjacks?|foragers?|shepherds?|miners?/i },
  fc_unique: { match: /castles?\b|unique unit/i },
  fc_cav_archers: { match: /cavalry archers?|mounted archers?/i },
  eagles: { match: /eagle|champi|infantry|barracks/i },
}

export interface Strategy {
  build: Build
  name: string
  summary: string
  score: number
  reasons: string[]
}

export function personalize(text: string, civ: Civ): string {
  const unique = civ.unique_units[0]?.name ?? 'la unidad única'
  const lineName = (key: LineKey, fallback: string) => {
    const line = resolveLine(civ, key)
    if (!line) return fallback
    // En los textos se usa la unidad con la que se empieza (p. ej. "Jinetes" en Castillos).
    return unitName(line.units[0].unit)
  }
  return text
    .replaceAll('{light_cav}', lineName('light_cav', 'caballería ligera'))
    .replaceAll('{heavy_cav}', lineName('heavy_cav', 'caballería pesada'))
    .replaceAll('{eagle}', lineName('eagle', 'exploradores águila'))
    .replaceAll('{archer}', lineName('archer', 'arqueros'))
    .replaceAll('{unique}', unique)
}

export function isAvailable(build: Build, civ: Civ): boolean {
  if (build.needsUnique && civ.unique_units.length === 0) return false
  return build.requires.every((line) => resolveLine(civ, line) !== null)
}

export function strategiesFor(civ: Civ): Strategy[] {
  const strategies: Strategy[] = []
  for (const build of BUILDS) {
    if (!isAvailable(build, civ)) continue
    const reasons: string[] = []
    let score = 0
    const affinity = AFFINITY[build.id] ?? {}
    for (const tag of civ.tags) {
      score += affinity[tag] ?? 0
    }
    if (civ.tags.some((tag) => (affinity[tag] ?? 0) >= 2)) {
      reasons.push(`Encaja con una ${civ.description.charAt(0).toLowerCase()}${civ.description.slice(1)}.`)
    }
    // Bonus oficiales que la respaldan (texto del juego en español).
    const keyword = BONUS_KEYWORDS[build.id]
    civ.bonuses_en.forEach((bonus, index) => {
      const relevant = keyword && keyword.match.test(bonus) && !(keyword.exclude?.test(bonus) ?? false)
      if (relevant && civ.bonuses[index]) {
        score += 1
        if (reasons.length < 3) reasons.push(civ.bonuses[index])
      }
    })
    // Líneas sin la última mejora: se avisa y se resta.
    for (const lineKey of build.requires) {
      const line = resolveLine(civ, lineKey)
      if (line && !line.fullyUpgraded) {
        score -= 1
        reasons.push(`Ojo: le falta la última mejora de ${line.label.toLowerCase()}.`)
      }
    }
    if (build.id === 'fc_unique' && civ.unique_units[0]) {
      reasons.unshift(`Unidad única: ${civ.unique_units[0].name}.`)
    }
    if (build.id === 'fc_boom' && reasons.length === 0) {
      reasons.push('Apertura segura para cualquier civilización, sobre todo contra la IA.')
    }
    strategies.push({
      build,
      name: personalize(build.name, civ),
      summary: personalize(build.summary, civ),
      score,
      reasons,
    })
  }
  // Más afinidad primero; a igualdad, el orden del catálogo.
  return strategies.sort((a, b) => b.score - a.score)
}

export function iconForLine(civ: Civ, key: LineKey): string | null {
  const line = resolveLine(civ, key)
  if (!line) return null
  return gameData.units[line.units[0].unit]?.icon ?? null
}

/** Estrategia elegida con el nombre ya adaptado a la civilización (por ejemplo, Jinete en vez de {heavy_cav}). */
export function chosenStrategy(civ: Civ | null, buildId: string | null): Strategy | null {
  if (!civ || !buildId) return null
  return strategiesFor(civ).find((s) => s.build.id === buildId) ?? null
}
