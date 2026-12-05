// Reordenar paneles arrastrándolos (con el puntero, sin el arrastrar y soltar del navegador,
// que en la ventana de Tauri lo toma el sistema para soltar archivos).

import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

/** Mueve `key` a la posición `index` (contada sobre la lista sin ese elemento). */
export function moveTo<T>(order: T[], key: T, index: number): T[] {
  const rest = order.filter((item) => item !== key)
  const at = Math.max(0, Math.min(rest.length, index))
  return [...rest.slice(0, at), key, ...rest.slice(at)]
}

/** Completa un orden guardado con los elementos que falten y saca los que ya no existen. */
export function normalizeOrder<T>(saved: readonly T[] | undefined, all: readonly T[]): T[] {
  const kept = (saved ?? []).filter((item, index, list) => all.includes(item) && list.indexOf(item) === index)
  return [...kept, ...all.filter((item) => !kept.includes(item))]
}

/**
 * Posición donde cae lo que se arrastra: delante del primer elemento cuyo centro queda
 * después del puntero (en horizontal o en vertical).
 */
export function dropIndex(centers: number[], pointer: number): number {
  const index = centers.findIndex((center) => pointer < center)
  return index === -1 ? centers.length : index
}

export function useReorder<T extends string>(
  order: T[],
  onCommit: (order: T[]) => void,
  axis: 'x' | 'y',
  container: React.RefObject<HTMLElement | null>,
) {
  const [preview, setPreview] = useState<T[] | null>(null)
  const [dragging, setDragging] = useState<T | null>(null)
  const current = useRef<T[] | null>(null)

  const start = useCallback(
    (key: T) => (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      const handle = event.currentTarget
      handle.setPointerCapture(event.pointerId)
      setDragging(key)
      current.current = order
      setPreview(order)

      const move = (e: PointerEvent) => {
        const root = container.current
        const list = current.current
        if (!root || !list) return
        const others = list.filter((item) => item !== key)
        const centers = others.map((item) => {
          const element = root.querySelector<HTMLElement>(`[data-panel="${item}"]`)
          if (!element) return Number.POSITIVE_INFINITY
          const rect = element.getBoundingClientRect()
          return axis === 'x' ? rect.left + rect.width / 2 : rect.top + rect.height / 2
        })
        const next = moveTo(list, key, dropIndex(centers, axis === 'x' ? e.clientX : e.clientY))
        if (next.join() !== list.join()) {
          current.current = next
          setPreview(next)
        }
      }
      const end = () => {
        handle.removeEventListener('pointermove', move)
        handle.removeEventListener('pointerup', end)
        handle.removeEventListener('pointercancel', end)
        if (current.current && current.current.join() !== order.join()) onCommit(current.current)
        current.current = null
        setPreview(null)
        setDragging(null)
      }
      handle.addEventListener('pointermove', move)
      handle.addEventListener('pointerup', end)
      handle.addEventListener('pointercancel', end)
    },
    [order, onCommit, axis, container],
  )

  return { order: preview ?? order, dragging, start }
}
