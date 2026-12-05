import { gameData, hasUnit, type Civ } from './gameData'

export type Age = 'dark' | 'feudal' | 'castle' | 'imperial'

export const AGES: Age[] = ['dark', 'feudal', 'castle', 'imperial']

export const AGE_LABELS: Record<Age, string> = {
  dark: 'Alta Edad Media',
  feudal: 'Feudal',
  castle: 'Castillos',
  imperial: 'Imperial',
}

export type LineKey =
  | 'light_cav'
  | 'heavy_cav'
  | 'eagle'
  | 'archer'
  | 'skirm'
  | 'spear'
  | 'militia'
  | 'camel'
  | 'cav_archer'
  | 'elephant'
  | 'monk'
  | 'mangonel'
  | 'hand_cannon'

interface LineDef {
  label: string
  // Variantes: la primera disponible para la civ es la que se usa (p. ej. Jinete o Hei Guang).
  variants: { units: string[]; ages: Age[] }[]
}

// Cada unidad de la línea corresponde a la edad en la que se consigue esa mejora.
export const LINES: Record<LineKey, LineDef> = {
  light_cav: {
    label: 'Caballería ligera',
    variants: [
      { units: ['scout', 'light_cavalry', 'hussar'], ages: ['feudal', 'castle', 'imperial'] },
      { units: ['camel_scout'], ages: ['feudal'] },
    ],
  },
  heavy_cav: {
    label: 'Caballería pesada',
    variants: [
      { units: ['knight', 'cavalier', 'paladin'], ages: ['castle', 'imperial', 'imperial'] },
      { units: ['hei_guang', 'heavy_hei_guang'], ages: ['castle', 'imperial'] },
    ],
  },
  eagle: {
    label: 'Infantería rápida (águilas)',
    variants: [
      { units: ['eagle_scout', 'eagle_warrior', 'elite_eagle'], ages: ['feudal', 'castle', 'imperial'] },
      { units: ['champi_scout', 'champi_warrior', 'elite_champi_warrior'], ages: ['feudal', 'castle', 'imperial'] },
    ],
  },
  archer: {
    label: 'Arqueros',
    variants: [{ units: ['archer', 'crossbowman', 'arbalester'], ages: ['feudal', 'castle', 'imperial'] }],
  },
  skirm: {
    label: 'Hostigadores',
    variants: [{ units: ['skirmisher', 'elite_skirmisher'], ages: ['feudal', 'castle'] }],
  },
  spear: {
    label: 'Lanceros',
    variants: [{ units: ['spearman', 'pikeman', 'halberdier'], ages: ['feudal', 'castle', 'imperial'] }],
  },
  militia: {
    label: 'Infantería con espada',
    variants: [
      {
        units: ['man_at_arms', 'long_swordsman', 'two_handed', 'champion'],
        ages: ['feudal', 'castle', 'imperial', 'imperial'],
      },
    ],
  },
  camel: {
    label: 'Camellos',
    variants: [{ units: ['camel', 'heavy_camel'], ages: ['castle', 'imperial'] }],
  },
  cav_archer: {
    label: 'Arqueros a caballo',
    variants: [{ units: ['cavalry_archer', 'heavy_cavalry_archer'], ages: ['castle', 'imperial'] }],
  },
  elephant: {
    label: 'Elefantes',
    variants: [
      { units: ['battle_elephant'], ages: ['castle'] },
      { units: ['armored_elephant'], ages: ['castle'] },
    ],
  },
  monk: {
    label: 'Monjes',
    variants: [{ units: ['monk'], ages: ['castle'] }],
  },
  mangonel: {
    label: 'Manganas',
    variants: [{ units: ['mangonel', 'onager'], ages: ['castle', 'imperial'] }],
  },
  hand_cannon: {
    label: 'Artilleros manuales',
    variants: [{ units: ['hand_cannoneer'], ages: ['imperial'] }],
  },
}

const AGE_ORDER: Record<Age, number> = { dark: 0, feudal: 1, castle: 2, imperial: 3 }

export interface ResolvedLine {
  key: LineKey
  label: string
  // Unidades que la civ puede tener, con la edad en que aparecen.
  units: { unit: string; age: Age }[]
  // La civ tiene la última mejora genérica de la línea.
  fullyUpgraded: boolean
}

export function resolveLine(civ: Civ, key: LineKey): ResolvedLine | null {
  for (const variant of LINES[key].variants) {
    const units = variant.units
      .map((unit, index) => ({ unit, age: variant.ages[index] }))
      .filter(({ unit }) => hasUnit(civ, unit))
    if (units.length > 0) {
      return {
        key,
        label: LINES[key].label,
        units,
        fullyUpgraded: hasUnit(civ, variant.units[variant.units.length - 1]),
      }
    }
  }
  return null
}

// La mejor unidad de la línea disponible en esa edad (o null si todavía no hay ninguna).
export function unitForAge(line: ResolvedLine, age: Age): string | null {
  const available = line.units.filter((u) => AGE_ORDER[u.age] <= AGE_ORDER[age])
  return available.length > 0 ? available[available.length - 1].unit : null
}

export function ageAtLeast(age: Age, minimum: Age): boolean {
  return AGE_ORDER[age] >= AGE_ORDER[minimum]
}

export function unitName(unit: string): string {
  return gameData.units[unit]?.name ?? unit
}
