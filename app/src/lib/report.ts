// Tipos del informe que devuelve el núcleo (POST /analyze, schema_version 1).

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
}

export interface Insight {
  player_number: number
  kind: 'age' | 'villagers' | 'eco'
  text: string
}

export interface MatchReport {
  schema_version: 1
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
