import type { Icon } from './builds'
import { gameData, type Civ } from './gameData'
import { resolveLine, type LineKey } from './lines'

const AGE_NAMES = { dark: 'Alta Edad Media', feudal: 'Edad Feudal', castle: 'Edad de los Castillos', imperial: 'Edad Imperial' }

export function resolveIcon(icon: Icon, civ: Civ | null): { src: string; label: string } | null {
  const [kind, key] = icon.split(':')
  if (kind === 'unit') {
    const unit = gameData.units[key]
    return unit ? { src: unit.icon, label: unit.name } : null
  }
  if (kind === 'tech') {
    const tech = gameData.techs[key]
    return tech ? { src: tech.icon, label: tech.name } : null
  }
  if (kind === 'building') {
    const building = gameData.buildings[key]
    return building ? { src: building.icon, label: building.name } : null
  }
  if (kind === 'age') {
    return { src: `game/ages/${key}.png`, label: AGE_NAMES[key as keyof typeof AGE_NAMES] ?? key }
  }
  if (kind === 'line' && civ) {
    const line = resolveLine(civ, key as LineKey)
    const unit = line ? gameData.units[line.units[0].unit] : null
    return unit ? { src: unit.icon, label: unit.name } : null
  }
  if (icon === 'unique' && civ?.unique_units[0]) {
    return { src: civ.unique_units[0].icon, label: civ.unique_units[0].name }
  }
  return null
}

