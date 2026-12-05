import raw from '@/data/game-data.json'

// Datos generados por app/scripts/generate_game_data.py desde SiegeEngineers/aoe2techtree.

export interface Named {
  id: number
  name: string
  name_en: string
  icon: string
}

export interface UnitInfo extends Named {
  cost: Record<string, number>
  train_time: number | null
}

export interface TechInfo extends Named {
  cost: Record<string, number>
  research_time: number | null
}

export type CivTag =
  | 'cavalry'
  | 'cavalry_archer'
  | 'archer'
  | 'infantry'
  | 'camel'
  | 'elephant'
  | 'gunpowder'
  | 'monk'
  | 'siege'
  | 'defensive'
  | 'naval'
  | 'counter'

export interface Civ {
  key: string
  name: string
  name_en: string
  icon: string
  tags: CivTag[]
  description: string
  help: string
  bonuses_en: string[]
  bonuses: string[]
  start_villagers: number
  unique_units: Named[]
  units: string[]
  techs: string[]
}

interface GameData {
  source: { repository: string; commit: string }
  civs: Civ[]
  units: Record<string, UnitInfo>
  techs: Record<string, TechInfo>
  buildings: Record<string, Named>
}

export const gameData = raw as unknown as GameData

export const civs: Civ[] = [...gameData.civs].sort((a, b) => a.name.localeCompare(b.name, 'es'))

const civIndex = new Map(civs.map((civ) => [civ.key, civ]))

export function civByKey(key: string | null | undefined): Civ | null {
  return key ? (civIndex.get(key) ?? null) : null
}

/** Busca por nombre en inglés (como viene en las replays) o en español. */
export function civByName(name: string): Civ | null {
  const lower = name.trim().toLowerCase()
  return civs.find((c) => c.name_en.toLowerCase() === lower || c.name.toLowerCase() === lower) ?? null
}

export function hasUnit(civ: Civ, unit: string): boolean {
  return civ.units.includes(unit)
}

export function hasTech(civ: Civ, tech: string): boolean {
  return civ.techs.includes(tech)
}

// Ruta pública de un icono (la carpeta public/ se sirve en la raíz).
export function iconUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path}`
}

export function researchTime(tech: string): number {
  return gameData.techs[tech]?.research_time ?? 0
}

export const VILLAGER_TRAIN_SECONDS = gameData.units.villager.train_time ?? 25
