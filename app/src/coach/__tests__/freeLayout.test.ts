import { describe, expect, it } from 'vitest'

import { clampPoint, FREE_BLOCK_WIDTH, stackPositions } from '../freeLayout'

const view = { width: 1920, height: 1080 }

describe('paneles libres', () => {
  it('acomoda los bloques nuevos en columna a la derecha y pasa a otra columna si no entran', () => {
    const placed = stackPositions(['header', 'clock', 'build'], { header: 200, clock: 500, build: 400 }, {}, view)
    const x = view.width - FREE_BLOCK_WIDTH - 16
    expect(placed.header).toEqual({ x, y: 96 })
    expect(placed.clock).toEqual({ x, y: 96 + 200 + 8 })
    // 96 + 208 + 508 + 400 no entra en 1080: va a la columna de la izquierda.
    expect(placed.build).toEqual({ x: x - FREE_BLOCK_WIDTH - 8, y: 96 })
  })

  it('respeta los que ya tienen lugar', () => {
    const placed = stackPositions(['header', 'clock'], { clock: 100 }, { header: { x: 10, y: 10 } }, view)
    expect(placed.header).toBeUndefined()
    expect(placed.clock?.y).toBe(96)
  })

  it('no deja que un bloque se vaya de la pantalla', () => {
    const size = { width: 340, height: 300 }
    expect(clampPoint({ x: -1000, y: -50 }, size, view)).toEqual({ x: -300, y: 0 })
    expect(clampPoint({ x: 5000, y: 5000 }, size, view)).toEqual({ x: 1880, y: 1056 })
    expect(clampPoint({ x: 100.4, y: 200.6 }, size, view)).toEqual({ x: 100, y: 201 })
  })
})
