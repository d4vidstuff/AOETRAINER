import { describe, expect, it } from 'vitest'

import {
  clampRect,
  DEFAULT_WIDTH,
  MIN_HEIGHT,
  MIN_WIDTH,
  normalizeWindows,
  resizeRect,
  snapRect,
  stackLayout,
  type WinRect,
} from '../windowLayout'

const view = { width: 1920, height: 1080 }
const base: WinRect = { x: 100, y: 100, w: 320, h: null, zoom: 1 }

describe('ventanas del overlay', () => {
  it('acomoda las ventanas nuevas en columna a la derecha y pasa a otra columna si no entran', () => {
    const placed = stackLayout(['main', 'clock', 'build'], { main: 200, clock: 500, build: 400 }, {}, view)
    const x = view.width - DEFAULT_WIDTH - 16
    expect(placed.main).toEqual({ x, y: 96, w: DEFAULT_WIDTH, h: null, zoom: 1 })
    expect(placed.clock.y).toBe(96 + 200 + 8)
    // 96 + 208 + 508 + 400 no entra en 1080: va a la columna de la izquierda.
    expect(placed.build).toMatchObject({ x: x - DEFAULT_WIDTH - 8, y: 96 })
  })

  it('respeta las que ya tienen lugar', () => {
    const placed = stackLayout(['main', 'clock'], { clock: 100 }, { main: base }, view)
    expect(placed.main).toBeUndefined()
    expect(placed.clock.y).toBe(96)
  })

  it('una ventana nueva busca un hueco y no tapa a las abiertas', () => {
    const x = view.width - DEFAULT_WIDTH - 16
    const taken = { main: { x, y: 96, w: DEFAULT_WIDTH, h: null, zoom: 1 }, clock: { x, y: 200, w: DEFAULT_WIDTH, h: 800, zoom: 1 } }
    const placed = stackLayout(['main', 'clock', 'settings'], { main: 96, clock: 800, settings: 300 }, taken, view)
    expect(placed.settings).toMatchObject({ x: x - DEFAULT_WIDTH - 8, y: 96 })
  })

  it('no deja que una ventana se pierda fuera de la pantalla', () => {
    expect(clampRect({ ...base, x: -1000, y: -50 }, view)).toMatchObject({ x: 48 - 320, y: 0 })
    expect(clampRect({ ...base, x: 5000, y: 5000 }, view)).toMatchObject({ x: 1920 - 48, y: 1080 - 32 })
    expect(clampRect({ ...base, w: 10, h: 10 }, view)).toMatchObject({ w: MIN_WIDTH, h: MIN_HEIGHT })
    expect(clampRect({ ...base, w: 5000 }, view).w).toBe(1920)
    expect(clampRect({ ...base, y: 900, h: 600 }, view).h).toBe(180)
    expect(clampRect({ ...base, zoom: 9 }, view).zoom).toBe(2.5)
  })

  it('se pega a los bordes de la pantalla', () => {
    expect(snapRect({ ...base, x: 7, y: 9 }, 200, view)).toMatchObject({ x: 0, y: 0 })
    expect(snapRect({ ...base, x: 1920 - 320 - 5 }, 200, view).x).toBe(1600)
    expect(snapRect({ ...base, y: 1080 - 200 - 10 }, 200, view).y).toBe(880)
    expect(snapRect({ ...base, x: 500, y: 500 }, 200, view)).toMatchObject({ x: 500, y: 500 })
  })

  it('cambia el tamaño desde cualquier borde o esquina', () => {
    const start = { ...base, h: 300 }
    expect(resizeRect(start, 'se', 80, 40, view)).toMatchObject({ x: 100, y: 100, w: 400, h: 340 })
    // Desde la izquierda y arriba, el lado opuesto queda quieto.
    expect(resizeRect(start, 'nw', -50, -30, view)).toMatchObject({ x: 50, y: 70, w: 370, h: 330 })
    expect(resizeRect(start, 'w', 1000, 0, view)).toMatchObject({ x: 420 - MIN_WIDTH, w: MIN_WIDTH })
    expect(resizeRect(start, 'n', 0, 1000, view)).toMatchObject({ y: 400 - MIN_HEIGHT, h: MIN_HEIGHT })
    // No se sale de la pantalla.
    expect(resizeRect(start, 'e', 5000, 0, view).w).toBe(1920 - 100)
    expect(resizeRect(start, 's', 0, 5000, view).h).toBe(1080 - 100)
  })

  it('completa lo guardado a medias y descarta lo roto', () => {
    expect(normalizeWindows({ main: { x: 5, y: 6 }, bad: { y: 1 } as Partial<WinRect> })).toEqual({
      main: { x: 5, y: 6, w: DEFAULT_WIDTH, h: null, zoom: 1 },
    })
  })
})
