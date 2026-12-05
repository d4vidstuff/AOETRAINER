import type { Civ, CivTag } from './gameData'

export const TAG_LABELS: Record<CivTag, string> = {
  cavalry: 'Caballería',
  cavalry_archer: 'Arqueros a caballo',
  archer: 'Arqueros',
  infantry: 'Infantería',
  camel: 'Camellos',
  elephant: 'Elefantes',
  gunpowder: 'Pólvora',
  monk: 'Monjes',
  siege: 'Asedio',
  defensive: 'Defensiva',
  naval: 'Naval',
  counter: 'Contraunidades',
}

export const FILTER_TAGS: CivTag[] = ['cavalry', 'archer', 'infantry', 'cavalry_archer', 'camel', 'elephant', 'gunpowder', 'monk', 'siege', 'defensive']

/** Normaliza para buscar sin tildes ni mayúsculas. */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

export function filterCivs(list: Civ[], query: string, tag: CivTag | null): Civ[] {
  const q = normalize(query.trim())
  return list.filter(
    (civ) =>
      (!tag || civ.tags.includes(tag)) &&
      (!q || normalize(civ.name).includes(q) || normalize(civ.name_en).includes(q)),
  )
}
