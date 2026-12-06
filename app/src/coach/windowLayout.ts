// Ventanas del overlay: el overlay cubre todo el monitor (transparente) y cada panel es una
// ventanita que se mueve desde su título, se agranda o achica desde los bordes y las esquinas,
// y cambia el tamaño del texto con Ctrl + rueda. Todo queda guardado donde se lo deja.

import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'

export interface WinRect {
  x: number
  y: number
  w: number
  // null: el alto sigue al contenido (hasta el borde de la pantalla).
  h: number | null
  // Tamaño del texto de esa ventana, sobre el tamaño general del overlay.
  zoom: number
}

export interface View {
  width: number
  height: number
}

export type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

export const RESIZE_DIRS: ResizeDir[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']

export const DEFAULT_WIDTH = 320
export const MIN_WIDTH = 180
export const MIN_HEIGHT = 64
export const MIN_ZOOM = 0.6
export const MAX_ZOOM = 2.5
// A esta distancia de un borde de la pantalla, la ventana se pega al borde.
export const SNAP = 12
const GAP = 8
const MARGIN = 16
const TOP = 96
// Lo mínimo de la ventana que queda siempre a la vista para poder agarrarla.
const VISIBLE = 48

/** Mantiene la ventana dentro de la pantalla y con un tamaño razonable. */
export function clampRect(rect: WinRect, view: View): WinRect {
  const w = Math.round(Math.max(MIN_WIDTH, Math.min(view.width, rect.w)))
  const x = Math.round(Math.max(VISIBLE - w, Math.min(view.width - VISIBLE, rect.x)))
  const y = Math.round(Math.max(0, Math.min(view.height - 32, rect.y)))
  const h = rect.h === null ? null : Math.round(Math.max(MIN_HEIGHT, Math.min(view.height - y, rect.h)))
  const zoom = Math.round(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, rect.zoom)) * 100) / 100
  return { x, y, w, h, zoom }
}

/** Pega la ventana a los bordes de la pantalla si quedó a menos de SNAP píxeles. */
export function snapRect(rect: WinRect, height: number, view: View): WinRect {
  let { x, y } = rect
  if (Math.abs(x) <= SNAP) x = 0
  if (Math.abs(view.width - (x + rect.w)) <= SNAP) x = view.width - rect.w
  if (Math.abs(y) <= SNAP) y = 0
  if (Math.abs(view.height - (y + height)) <= SNAP) y = view.height - height
  return { ...rect, x, y }
}

/** Nuevo tamaño al arrastrar un borde o una esquina `dx`, `dy` píxeles. */
export function resizeRect(start: WinRect & { h: number }, dir: ResizeDir, dx: number, dy: number, view: View): WinRect {
  let { x, y, w, h } = start
  if (dir.includes('e')) w = Math.min(view.width - x, start.w + dx)
  if (dir.includes('s')) h = Math.min(view.height - y, start.h + dy)
  if (dir.includes('w')) {
    const right = start.x + start.w
    x = Math.max(0, Math.min(right - MIN_WIDTH, start.x + dx))
    w = right - x
  }
  if (dir.includes('n')) {
    const bottom = start.y + start.h
    y = Math.max(0, Math.min(bottom - MIN_HEIGHT, start.y + dy))
    h = bottom - y
  }
  return { ...start, x: Math.round(x), y: Math.round(y), w: Math.round(Math.max(MIN_WIDTH, w)), h: Math.round(Math.max(MIN_HEIGHT, h)) }
}

function overlaps(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean {
  return a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP
}

/**
 * Lugar para las ventanas que todavía no tienen: en columnas desde el borde derecho, en el
 * primer hueco donde no tapen a ninguna otra. Si no hay hueco, en cascada cerca del centro.
 * `heights` tiene el alto de cada ventana (también de las que ya tienen lugar).
 */
export function stackLayout(
  keys: string[],
  heights: Record<string, number>,
  taken: Record<string, WinRect>,
  view: View,
  width = DEFAULT_WIDTH,
): Record<string, WinRect> {
  const result: Record<string, WinRect> = {}
  const occupied = Object.entries(taken).map(([key, rect]) => ({
    x: rect.x,
    y: rect.y,
    w: rect.w,
    h: rect.h ?? heights[key] ?? 120,
  }))
  let cascade = 0
  for (const key of keys) {
    if (taken[key]) continue
    const h = heights[key] ?? 120
    let spot: { x: number; y: number } | null = null
    for (let x = view.width - width - MARGIN; x >= MARGIN && !spot; x -= width + GAP) {
      // Arriba de todo o justo debajo de otra ventana de la columna.
      const candidates = [TOP, ...occupied.map((r) => r.y + r.h + GAP)].filter((y) => y >= TOP).sort((a, b) => a - b)
      for (const y of candidates) {
        const box = { x, y, w: width, h }
        if (y + h <= view.height - MARGIN && !occupied.some((r) => overlaps(box, r))) {
          spot = { x, y }
          break
        }
      }
    }
    if (!spot) {
      spot = { x: Math.round(view.width / 2 - width / 2 + cascade), y: TOP + cascade }
      cascade += 32
    }
    const placed = { x: Math.max(MARGIN, Math.round(spot.x)), y: Math.round(spot.y), w: width, h: null, zoom: 1 }
    result[key] = placed
    occupied.push({ x: placed.x, y: placed.y, w: width, h })
  }
  return result
}

/** Lo guardado por versiones anteriores (solo la posición) pasa a ventana. */
export function normalizeWindows(saved: Record<string, Partial<WinRect>> | undefined): Record<string, WinRect> {
  const result: Record<string, WinRect> = {}
  for (const [key, value] of Object.entries(saved ?? {})) {
    if (typeof value?.x !== 'number' || typeof value?.y !== 'number') continue
    result[key] = {
      x: value.x,
      y: value.y,
      w: typeof value.w === 'number' ? value.w : DEFAULT_WIDTH,
      h: typeof value.h === 'number' ? value.h : null,
      zoom: typeof value.zoom === 'number' ? value.zoom : 1,
    }
  }
  return result
}

export const CURSORS: Record<ResizeDir, string> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
}

type Gesture = { key: string; rect: WinRect } | null

/**
 * Posición y tamaño de cada ventana, y los gestos para moverlas y cambiarles el tamaño.
 * `onHold` avisa cuando empieza y termina un gesto: mientras dura, los clics no pasan al juego
 * aunque el puntero se salga un momento de la ventana.
 */
export function useWindowLayout({
  active,
  keys,
  saved,
  view,
  scale,
  container,
  onCommit,
  onHold,
}: {
  active: boolean
  keys: string[]
  saved: Record<string, WinRect>
  view: View
  scale: number
  container: RefObject<HTMLElement | null>
  onCommit: (windows: Record<string, WinRect>) => void
  onHold: (hold: boolean) => void
}) {
  const [gesture, setGesture] = useState<Gesture>(null)
  const [auto, setAuto] = useState<Record<string, WinRect>>({})
  const [order, setOrder] = useState<string[]>([])
  const savedRef = useRef(saved)
  useLayoutEffect(() => {
    savedRef.current = saved
  }, [saved])

  // Las ventanas nuevas se miden y se acomodan solas una vez.
  const missing = active ? keys.filter((key) => !saved[key] && !auto[key]) : []
  const missingKey = missing.join(',')
  const openKeys = keys.join(',')
  useLayoutEffect(() => {
    if (!active || !missingKey) return
    const root = container.current
    if (!root) return
    const heights: Record<string, number> = {}
    for (const element of root.querySelectorAll<HTMLElement>('[data-win]')) {
      if (element.dataset.win) heights[element.dataset.win] = element.getBoundingClientRect().height
    }
    // Solo cuentan las ventanas abiertas: las cerradas guardan su lugar, pero no ocupan.
    const openList = openKeys.split(',')
    const open = Object.fromEntries(Object.entries(savedRef.current).filter(([key]) => openList.includes(key)))
    const placed = stackLayout(missingKey.split(','), heights, open, view, Math.round(DEFAULT_WIDTH * scale))
    setAuto((prev) => ({ ...prev, ...placed }))
    onCommit({ ...savedRef.current, ...placed })
  }, [active, missingKey, openKeys, container, onCommit, view, scale])

  const rect = useCallback(
    (key: string): WinRect | null => {
      if (gesture?.key === key) return gesture.rect
      const stored = saved[key] ?? auto[key]
      return stored ? clampRect(stored, view) : null
    },
    [gesture, saved, auto, view],
  )

  const front = useCallback((key: string) => {
    setOrder((prev) => (prev[prev.length - 1] === key ? prev : [...prev.filter((k) => k !== key), key]))
  }, [])

  const z = (key: string) => 10 + Math.max(0, order.indexOf(key))

  const commit = useCallback(
    (key: string, next: WinRect) => {
      onCommit({ ...savedRef.current, [key]: next })
    },
    [onCommit],
  )

  // Gesto común: captura el puntero en el elemento que lo empezó y sigue el movimiento.
  const track = useCallback(
    (
      event: ReactPointerEvent<HTMLElement>,
      key: string,
      update: (dx: number, dy: number, start: WinRect, height: number) => WinRect,
    ) => {
      if (event.button !== 0) return
      const element = container.current?.querySelector<HTMLElement>(`[data-win="${key}"]`)
      const start = rect(key)
      if (!element || !start) return
      event.preventDefault()
      event.stopPropagation()
      const handle = event.currentTarget
      handle.setPointerCapture(event.pointerId)
      const height = element.getBoundingClientRect().height
      const origin = { x: event.clientX, y: event.clientY }
      let last = start
      front(key)
      onHold(true)
      setGesture({ key, rect: start })
      const move = (e: PointerEvent) => {
        last = update(e.clientX - origin.x, e.clientY - origin.y, start, height)
        setGesture({ key, rect: last })
      }
      const end = () => {
        handle.removeEventListener('pointermove', move)
        handle.removeEventListener('pointerup', end)
        handle.removeEventListener('pointercancel', end)
        setGesture(null)
        onHold(false)
        commit(key, last)
      }
      handle.addEventListener('pointermove', move)
      handle.addEventListener('pointerup', end)
      handle.addEventListener('pointercancel', end)
    },
    [container, rect, front, onHold, commit],
  )

  const startMove = useCallback(
    (key: string) => (event: ReactPointerEvent<HTMLElement>) =>
      track(event, key, (dx, dy, start, height) =>
        snapRect(clampRect({ ...start, x: start.x + dx, y: start.y + dy }, view), Math.min(height, view.height), view),
      ),
    [track, view],
  )

  const startResize = useCallback(
    (key: string, dir: ResizeDir) => (event: ReactPointerEvent<HTMLElement>) =>
      track(event, key, (dx, dy, start, height) =>
        // Al cambiarle el alto por primera vez, deja de seguir al contenido.
        resizeRect({ ...start, h: start.h ?? Math.round(height) }, dir, dx, dy, view),
      ),
    [track, view],
  )

  const zoomBy = useCallback(
    (key: string, delta: number) => {
      const current = rect(key)
      if (!current) return
      commit(key, clampRect({ ...current, zoom: current.zoom + delta }, view))
    },
    [rect, commit, view],
  )

  /** Vuelve a acomodar todas las ventanas en columna a la derecha. */
  const reset = useCallback(() => {
    setAuto({})
    onCommit({})
  }, [onCommit])

  return { rect, z, front, startMove, startResize, zoomBy, reset, busy: gesture?.key ?? null }
}
