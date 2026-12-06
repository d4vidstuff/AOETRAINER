// Modo libre del overlay: cada bloque (el encabezado y cada panel) se arrastra a cualquier
// parte de la pantalla y queda guardado donde se lo suelta.

import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'

export interface Point {
  x: number
  y: number
}

// Ancho de los bloques y separación al acomodarlos solos por primera vez.
export const FREE_BLOCK_WIDTH = 340
const GAP = 8
const MARGIN = 16

/** Mantiene un bloque dentro de la pantalla (al menos 40 px visibles del asa). */
export function clampPoint(point: Point, size: { width: number; height: number }, view: { width: number; height: number }): Point {
  return {
    x: Math.round(Math.max(-size.width + 40, Math.min(view.width - 40, point.x))),
    y: Math.round(Math.max(0, Math.min(view.height - 24, point.y))),
  }
}

/**
 * Lugares para los bloques que todavía no tienen: en columna sobre el borde derecho, uno debajo
 * del otro, y si no entran, en otra columna a la izquierda.
 */
export function stackPositions(
  keys: string[],
  heights: Record<string, number>,
  taken: Record<string, Point>,
  view: { width: number; height: number },
): Record<string, Point> {
  const result: Record<string, Point> = {}
  let x = view.width - FREE_BLOCK_WIDTH - MARGIN
  let y = 96
  for (const key of keys) {
    if (taken[key]) continue
    const height = heights[key] ?? 120
    if (y + height > view.height - MARGIN && y > 96) {
      x -= FREE_BLOCK_WIDTH + GAP
      y = 96
    }
    result[key] = { x: Math.max(MARGIN, x), y }
    y += height + GAP
  }
  return result
}

function screenView(): { width: number; height: number } {
  return { width: window.screen.width || window.innerWidth, height: window.screen.height || window.innerHeight }
}

export function useFreeLayout(
  active: boolean,
  keys: string[],
  saved: Record<string, Point>,
  onCommit: (positions: Record<string, Point>) => void,
  container: RefObject<HTMLElement | null>,
) {
  const [dragging, setDragging] = useState<{ key: string; point: Point } | null>(null)
  const [auto, setAuto] = useState<Record<string, Point>>({})
  const savedRef = useRef(saved)
  useLayoutEffect(() => {
    savedRef.current = saved
  }, [saved])

  // Los bloques nuevos se miden y se acomodan solos una vez.
  const missing = active ? keys.filter((key) => !saved[key] && !auto[key]) : []
  const missingKey = missing.join(',')
  useLayoutEffect(() => {
    if (!active || !missingKey) return
    const root = container.current
    if (!root) return
    const heights: Record<string, number> = {}
    for (const key of missingKey.split(',')) {
      const element = root.querySelector<HTMLElement>(`[data-free="${key}"]`)
      if (element) heights[key] = element.getBoundingClientRect().height
    }
    // Tamaño del monitor: la ventana puede no haber terminado de cubrirlo todavía.
    const view = screenView()
    const placed = stackPositions(missingKey.split(','), heights, { ...savedRef.current }, view)
    setAuto((prev) => ({ ...prev, ...placed }))
    onCommit({ ...savedRef.current, ...placed })
  }, [active, missingKey, container, onCommit])

  const start = useCallback(
    (key: string) => (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return
      const root = container.current
      const block = root?.querySelector<HTMLElement>(`[data-free="${key}"]`)
      if (!block) return
      event.preventDefault()
      const handle = event.currentTarget
      handle.setPointerCapture(event.pointerId)
      const rect = block.getBoundingClientRect()
      const offset = { x: event.clientX - rect.left, y: event.clientY - rect.top }
      const view = screenView()
      let last: Point = { x: rect.left, y: rect.top }
      setDragging({ key, point: last })
      const move = (e: PointerEvent) => {
        last = clampPoint({ x: e.clientX - offset.x, y: e.clientY - offset.y }, rect, view)
        setDragging({ key, point: last })
      }
      const end = () => {
        handle.removeEventListener('pointermove', move)
        handle.removeEventListener('pointerup', end)
        handle.removeEventListener('pointercancel', end)
        setDragging(null)
        onCommit({ ...savedRef.current, [key]: last })
      }
      handle.addEventListener('pointermove', move)
      handle.addEventListener('pointerup', end)
      handle.addEventListener('pointercancel', end)
    },
    [container, onCommit],
  )

  const position = (key: string): Point | null =>
    dragging?.key === key ? dragging.point : (saved[key] ?? auto[key] ?? null)

  return { start, position, dragging: dragging?.key ?? null }
}
