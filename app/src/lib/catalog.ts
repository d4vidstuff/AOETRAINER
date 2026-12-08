// Nombres en español de todo el árbol del juego, por ID (lo genera
// app/scripts/generate_game_data.py; no se edita a mano). Los iconos están en public/game.

import catalog from '@/data/catalog.json'

type UnitEntry = { name: string; cat: string }

const units = catalog.units as Record<string, UnitEntry>
const buildings = catalog.buildings as Record<string, string>
const techs = catalog.techs as Record<string, string>
// Mejoras de unidad: usan el icono de la unidad a la que mejoran.
const techUnits = catalog.tech_units as Record<string, number>

export function unitName(id: number): string {
  return units[String(id === 293 ? 83 : id)]?.name ?? `Unidad ${id}`
}

export function buildingName(id: number): string {
  return buildings[String(id)] ?? `Edificio ${id}`
}

export function techName(id: number): string {
  return techs[String(id)] ?? `Tecnología ${id}`
}

/** Icono, o null si el catálogo no lo tiene (no se copió). */
export function unitIcon(id: number): string | null {
  const key = String(id === 293 ? 83 : id)
  return units[key] ? `game/units/${key}.png` : null
}

export function buildingIcon(id: number): string | null {
  return buildings[String(id)] ? `game/buildings/${id}.png` : null
}

export function techIcon(id: number): string | null {
  const unit = techUnits[String(id)]
  if (unit !== undefined) return `game/units/${unit}.png`
  return techs[String(id)] ? `game/techs/${id}.png` : null
}
