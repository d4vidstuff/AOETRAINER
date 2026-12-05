import { describe, expect, it } from 'vitest'

import { dropIndex, moveTo, normalizeOrder } from '../reorder'

describe('reordenar paneles', () => {
  it('mueve un panel a otra posición', () => {
    expect(moveTo(['a', 'b', 'c', 'd'], 'a', 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveTo(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b'])
    expect(moveTo(['a', 'b', 'c'], 'b', 99)).toEqual(['a', 'c', 'b'])
  })

  it('cae delante del primer panel cuyo centro queda después del puntero', () => {
    expect(dropIndex([100, 300, 500], 50)).toBe(0)
    expect(dropIndex([100, 300, 500], 350)).toBe(2)
    expect(dropIndex([100, 300, 500], 900)).toBe(3)
  })

  it('completa un orden guardado viejo con los paneles nuevos', () => {
    expect(normalizeOrder(['game', 'clock', 'viejo', 'game'], ['clock', 'game', 'build'])).toEqual(['game', 'clock', 'build'])
    expect(normalizeOrder(undefined, ['clock', 'game'])).toEqual(['clock', 'game'])
  })
})
