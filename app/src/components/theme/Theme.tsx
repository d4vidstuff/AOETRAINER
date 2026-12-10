import { useEffect, useLayoutEffect, useState } from 'react'

import { useAppearance } from '@/coach/store'
import { applyTheme, lensMap, SCALE } from '@/lib/theme'

// --- Refracción: un filtro SVG por tamaño de superficie ---------------------------------------
//
// El mapa de desvío tiene un canto de grosor fijo (como el borde de un vidrio real): en el centro
// es gris neutro (no mueve nada) y en los últimos EDGE px empuja a buscar lo de adentro, más fuerte
// cuanto más cerca del borde. Rojo = desvío horizontal, verde = vertical. Cada canal de color se
// desvía un poco distinto (dispersión), por eso los bordes tienen un leve filo de color.

const lensId = (width: number, height: number) => `liquid-glass-${width}x${height}`

// La lente va como `filter` sobre una capa propia de cada superficie que repite el fondo de la
// ventana alineado al píxel (no como backdrop-filter: con url() Chromium lo pierde o lo deforma con
// escalas de Windows distintas de 100 %). En unidades de la caja (objectBoundingBox) Chromium
// multiplica el desvío por el ancho en los dos ejes: la intensidad es SCALE / ancho.
function Lens({ width, height }: { width: number; height: number }) {
  const scale = SCALE / width
  const channel = (result: string, factor: number, keep: string) => (
    <>
      <feDisplacementMap in="SourceGraphic" in2="map" scale={scale * factor} xChannelSelector="R" yChannelSelector="G" result={`${result}d`} />
      <feColorMatrix in={`${result}d`} type="matrix" values={keep} result={result} />
    </>
  )
  return (
    <filter
      id={lensId(width, height)}
      x="0"
      y="0"
      width="1"
      height="1"
      filterUnits="objectBoundingBox"
      primitiveUnits="objectBoundingBox"
      colorInterpolationFilters="sRGB"
    >
      <feImage href={lensMap(width, height)} x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map" />
      {channel('red', 1, '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0')}
      {channel('green', 1.06, '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0')}
      {channel('blue', 1.12, '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0')}
      <feBlend in="red" in2="green" mode="screen" result="rg" />
      <feBlend in="rg" in2="blue" mode="screen" />
    </filter>
  )
}

// Superficies con lente: las que están directo sobre el fondo de la ventana.
const LENS_SURFACES = '[data-slot="card"], .app-sidebar, .hero-banner, .quick-tile'
// Como mucho tantos tamaños distintos a la vez (las que sobran quedan con vidrio esmerilado).
const MAX_LENSES = 80

function clearLens(element: HTMLElement) {
  for (const name of ['--glass-lens', '--glass-left', '--glass-top']) element.style.removeProperty(name)
  delete element.dataset.glassLens
}

/** Crea un filtro por tamaño de superficie, se lo asigna y mantiene alineada su copia del fondo. */
function GlassLenses() {
  const [sizes, setSizes] = useState<string[]>([])

  useEffect(() => {
    const known = new Set<string>()
    const surfaces = new Set<HTMLElement>()
    let sizesPending = false
    let placePending = 0

    // Alinea la copia del fondo de cada superficie con la ventana (borde de 1 px incluido).
    const place = () => {
      placePending = 0
      for (const element of surfaces) {
        if (!element.isConnected) {
          surfaces.delete(element)
          continue
        }
        const box = element.getBoundingClientRect()
        element.style.setProperty('--glass-left', `${box.left + element.clientLeft}px`)
        element.style.setProperty('--glass-top', `${box.top + element.clientTop}px`)
      }
    }
    const schedulePlace = () => {
      if (!placePending) placePending = requestAnimationFrame(place)
    }

    const resize = new ResizeObserver((records) => {
      for (const record of records) {
        const element = record.target as HTMLElement
        // Una superficie dentro de otra de vidrio no tiene el fondo de la ventana atrás.
        if (element.parentElement?.closest(LENS_SURFACES)) {
          clearLens(element)
          continue
        }
        const width = element.clientWidth
        const height = element.clientHeight
        if (width < 8 || height < 8) {
          clearLens(element)
          continue
        }
        known.add(`${width}x${height}`)
        element.style.setProperty('--glass-lens', `url(#${lensId(width, height)})`)
        element.dataset.glassLens = ''
        surfaces.add(element)
      }
      schedulePlace()
      if (!sizesPending) {
        sizesPending = true
        requestAnimationFrame(() => {
          sizesPending = false
          setSizes([...known].slice(-MAX_LENSES))
        })
      }
    })
    const observed = new WeakSet<Element>()
    const scan = () => {
      for (const element of document.querySelectorAll(LENS_SURFACES)) {
        if (observed.has(element)) continue
        observed.add(element)
        resize.observe(element)
      }
      schedulePlace()
    }
    scan()
    let scanPending = 0
    const mutations = new MutationObserver(() => {
      if (!scanPending)
        scanPending = requestAnimationFrame(() => {
          scanPending = 0
          scan()
        })
    })
    mutations.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('scroll', schedulePlace, { capture: true, passive: true })
    window.addEventListener('resize', schedulePlace)
    return () => {
      mutations.disconnect()
      resize.disconnect()
      cancelAnimationFrame(placePending)
      cancelAnimationFrame(scanPending)
      window.removeEventListener('scroll', schedulePlace, { capture: true })
      window.removeEventListener('resize', schedulePlace)
      for (const element of document.querySelectorAll<HTMLElement>(LENS_SURFACES)) clearLens(element)
    }
  }, [])

  return (
    <svg aria-hidden width="0" height="0" style={{ position: 'absolute', width: 0, height: 0, pointerEvents: 'none' }}>
      <defs>
        {sizes.map((key) => {
          const [width, height] = key.split('x').map(Number)
          return <Lens key={key} width={width} height={height} />
        })}
      </defs>
    </svg>
  )
}

// Reflejo que sigue al puntero sobre el vidrio: la posición va en --glass-x / --glass-y de la
// superficie que está debajo.
const GLASS_SURFACES = '[data-slot="card"], [data-slot="button"], .app-sidebar, .hero-banner, .quick-tile, .overlay-panel'

function useGlassLight(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    let last: HTMLElement | null = null
    const onMove = (event: PointerEvent) => {
      const surface = (event.target as Element | null)?.closest?.(GLASS_SURFACES) as HTMLElement | null
      if (last && last !== surface) last.style.removeProperty('--glass-light')
      last = surface
      if (!surface) return
      const box = surface.getBoundingClientRect()
      surface.style.setProperty('--glass-x', `${((event.clientX - box.left) / box.width) * 100}%`)
      surface.style.setProperty('--glass-y', `${((event.clientY - box.top) / box.height) * 100}%`)
      surface.style.setProperty('--glass-light', '1')
    }
    const onLeave = () => last?.style.removeProperty('--glass-light')
    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerleave', onLeave)
    return () => {
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerleave', onLeave)
    }
  }, [enabled])
}

/** Aplica el tema elegido (y lo cambia en vivo en las dos ventanas). */
export function ThemeSync() {
  const [appearance] = useAppearance()
  useLayoutEffect(() => applyTheme(appearance), [appearance])
  const glass = appearance.theme === 'glass'
  useGlassLight(glass)
  // En el overlay no hay nada atrás que refractar (el juego no se ve desde la página).
  const overlay = document.documentElement.classList.contains('overlay-window') || window.location.hash === '#overlay'
  return glass && appearance.refraction && !overlay ? <GlassLenses /> : null
}
