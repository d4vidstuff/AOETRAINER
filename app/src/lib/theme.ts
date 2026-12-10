import type { Appearance, ThemeId } from '@/coach/store'

const THEMES: ThemeId[] = ['classic', 'shadcn', 'glass']

/** Pone el tema en <html> (data-theme y data-refraction). */
export function applyTheme(appearance: Pick<Appearance, 'theme' | 'refraction'>): void {
  const root = document.documentElement
  root.dataset.theme = THEMES.includes(appearance.theme) ? appearance.theme : 'classic'
  root.dataset.refraction = appearance.refraction ? 'on' : 'off'
}

/** Antes de dibujar: el tema guardado, para que no se vea un instante el anterior. */
export function applySavedTheme(): void {
  try {
    const saved = JSON.parse(localStorage.getItem('aoetrainer.appearance') ?? '{}') as Partial<Appearance>
    applyTheme({ theme: saved.theme ?? 'classic', refraction: saved.refraction ?? true })
  } catch {
    applyTheme({ theme: 'classic', refraction: true })
  }
}

// --- Mapa de desvío de la refracción de Liquid Glass ------------------------------------------
//
// Canto de grosor fijo (como el borde de un vidrio real): en el centro es gris neutro (no mueve
// nada) y en los últimos EDGE px empuja a buscar lo de adentro, más fuerte cuanto más cerca del
// borde. Rojo = desvío horizontal, verde = vertical.

export const EDGE = 30
export const SCALE = 40
// Perfil del canto: [fracción del canto desde el borde, valor del canal].
const PROFILE: [number, number][] = [
  [0, 255],
  [0.2, 214],
  [0.5, 165],
  [1, 128],
]

function stops(channel: 'r' | 'g', size: number): string {
  const edge = Math.min(EDGE, size / 2)
  const near = PROFILE.map(([at, value]) => [at * edge, value] as const)
  const far = [...PROFILE].reverse().map(([at, value]) => [size - at * edge, 256 - value] as const)
  return [...near, ...far]
    .map(([x, raw]) => {
      const value = Math.max(0, Math.min(255, raw))
      const color = channel === 'r' ? `rgb(${value},0,0)` : `rgb(0,${value},0)`
      return `<stop offset='${((x / size) * 100).toFixed(3)}%' stop-color='${color}'/>`
    })
    .join('')
}

export function lensMap(width: number, height: number): string {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}'>` +
    `<defs><linearGradient id='x' x1='0' y1='0' x2='1' y2='0'>${stops('r', width)}</linearGradient>` +
    `<linearGradient id='y' x1='0' y1='0' x2='0' y2='1'>${stops('g', height)}</linearGradient></defs>` +
    `<rect width='${width}' height='${height}' fill='black'/>` +
    `<rect width='${width}' height='${height}' fill='url(#x)'/>` +
    `<rect width='${width}' height='${height}' fill='url(#y)' style='mix-blend-mode:screen'/></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

