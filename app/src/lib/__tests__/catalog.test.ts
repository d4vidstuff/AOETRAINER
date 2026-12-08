import { describe, expect, it } from 'vitest'

import { buildingIcon, buildingName, techIcon, techName, unitIcon, unitName } from '../catalog'

describe('catálogo del árbol', () => {
  it('nombra unidades, edificios y tecnologías en español', () => {
    expect(unitName(4)).toBe('Arquero')
    expect(unitName(293)).toBe('Aldeano')
    expect(buildingName(87)).toBe('Galería de tiro con arco')
    expect(techName(22)).toBe('Telar')
  })

  it('las mejoras de unidad usan el nombre y el icono de la unidad', () => {
    expect(techName(254)).toBe('Caballería ligera')
    expect(techIcon(254)).toBe('game/units/546.png')
    expect(techIcon(22)).toBe('game/techs/22.png')
  })

  it('sin icono para lo que no está en el catálogo', () => {
    expect(unitIcon(999999)).toBeNull()
    expect(buildingIcon(999999)).toBeNull()
    expect(unitName(999999)).toBe('Unidad 999999')
  })
})
