// Tipos del informe que devuelve el núcleo (POST /analyze). La versión 2 agrega producción,
// edificios, tecnologías, mercado, muros y actividad; en informes viejos del historial no están.

export type AgeKey = 'feudal' | 'castle' | 'imperial'

export interface AgeTimes {
  clicked_s: number | null
  reached_s: number | null
}

export interface EcoTech {
  name: string
  time_s: number
}

export interface PlayerReport {
  number: number
  name: string
  civilization: string
  color: string
  team: number[]
  winner: boolean | null
  eapm: number | null
  is_ai: boolean | null
  profile_id: number | null
  is_perspective: boolean
  ages: Record<AgeKey, AgeTimes>
  villagers_queued_total: number | null
  villagers_queued_before_feudal_click: number | null
  villagers_queued_by_minute: number[] | null
  eco_techs: EcoTech[]
  // Desde la versión 2 (null si la replay no tiene todos los comandos).
  production?: ProducedUnit[] | null
  military_by_age?: Record<'dark' | AgeKey, Partial<Record<UnitCategory, number>>> | null
  military_by_minute?: number[] | null
  first_military_s?: number | null
  other_units?: { unit_id: number; count: number }[] | null
  buildings?: BuiltBuilding[]
  town_centers_built?: number[]
  walls?: { palisade_tiles: number; stone_tiles: number; gates: number; first_s: number | null }
  market?: { sold: Record<Resource, number>; bought: Record<Resource, number> }
  research?: { tech_id: number; time_s: number }[]
  actions_by_minute?: number[]
  tc_idle_before_feudal_s?: number | null
  villagers_ideal_before_feudal_click?: number | null
}

export type UnitCategory = 'infantry' | 'archer' | 'cavalry' | 'siege' | 'monk' | 'ship' | 'other'
export type Resource = 'food' | 'wood' | 'stone' | 'gold'

export interface ProducedUnit {
  unit_id: number
  category: UnitCategory
  count: number
  first_s: number
}

export interface BuiltBuilding {
  building_id: number
  count: number
  first_s: number
}

export interface Insight {
  player_number: number
  kind: 'age' | 'villagers' | 'eco' | 'tc' | 'military' | 'upgrade' | 'build' | 'market'
  text: string
}

export interface MatchReport {
  schema_version: 1 | 2
  match: {
    map: string
    duration_s: number
    game_type: string
    difficulty: string | null
    has_ai: boolean
    speed: string
    rated: boolean | null
    completed: boolean
    restored: boolean
    game_version: string
    save_version: number
    build_version: number | null
    played_at: string | null
    perspective_number: number | null
    parser: 'aoe2rec' | 'mgz'
  }
  players: PlayerReport[]
  insights: Insight[]
  data_quality: {
    commands_complete: boolean
    undecoded_commands: number
    warnings: string[]
  }
}

export const AGE_KEYS: AgeKey[] = ['feudal', 'castle', 'imperial']

export const AGE_LABELS: Record<AgeKey, string> = {
  feudal: 'Feudal',
  castle: 'Castillos',
  imperial: 'Imperial',
}

export const CATEGORY_LABELS: Record<UnitCategory, string> = {
  infantry: 'Infantería',
  archer: 'Arquería',
  cavalry: 'Caballería',
  siege: 'Asedio',
  monk: 'Monjes',
  ship: 'Barcos',
  other: 'Otras',
}

export const CATEGORY_COLORS: Record<UnitCategory, string> = {
  infantry: 'oklch(0.62 0.15 25)',
  archer: 'oklch(0.72 0.14 140)',
  cavalry: 'oklch(0.7 0.13 245)',
  siege: 'oklch(0.62 0.05 60)',
  monk: 'oklch(0.82 0.13 85)',
  ship: 'oklch(0.66 0.11 210)',
  other: 'oklch(0.6 0.02 60)',
}

export const RESOURCE_LABELS: Record<Resource, string> = { food: 'Comida', wood: 'Madera', stone: 'Piedra', gold: 'Oro' }
