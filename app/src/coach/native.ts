import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

// Puente con la app de escritorio. En el navegador (npm run dev) hay alternativas simples.

export type HotkeyAction = 'toggle-clock' | 'next-step' | 'prev-step' | 'reset' | 'scale-up' | 'scale-down'

export const HOTKEYS: { keys: string; action: string }[] = [
  { keys: 'Ctrl + Alt + Espacio', action: 'Iniciar o pausar el reloj' },
  { keys: 'Ctrl + Alt + →', action: 'Siguiente paso de la build' },
  { keys: 'Ctrl + Alt + ←', action: 'Paso anterior' },
  { keys: 'Ctrl + Alt + R', action: 'Reiniciar la partida' },
  { keys: 'Ctrl + Alt + O', action: 'Mostrar u ocultar el overlay' },
  { keys: 'Ctrl + Alt + F', action: 'Modo fantasma: los clics pasan al juego' },
  { keys: 'Ctrl + Alt + ↑ / ↓', action: 'Agrandar o achicar el texto de todas las ventanas' },
]

export const isDesktop = isTauri()

export async function openOverlay(): Promise<void> {
  if (isTauri()) {
    await invoke('open_overlay')
  } else {
    window.open(`${window.location.pathname}#overlay`, 'aoetrainer-overlay', 'width=1280,height=800')
  }
}

export async function hideOverlay(): Promise<void> {
  if (isTauri()) await invoke('hide_overlay')
}

export async function setClickThrough(enabled: boolean): Promise<void> {
  if (isTauri()) await invoke('set_overlay_click_through', { enabled })
}

/** Que el overlay no aparezca en las capturas (así no tapa la barra que lee el núcleo). */
export async function setCaptureHidden(hidden: boolean): Promise<void> {
  if (isTauri()) await invoke('set_overlay_capture_hidden', { hidden })
}

export async function openExternal(url: string): Promise<void> {
  if (isTauri()) {
    const { openUrl } = await import('@tauri-apps/plugin-opener')
    await openUrl(url)
  } else {
    window.open(url, '_blank', 'noopener')
  }
}

export function youtubeSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
}

export function onHotkey(handler: (action: HotkeyAction) => void): () => void {
  if (!isTauri()) return () => {}
  let unlisten: (() => void) | undefined
  let cancelled = false
  void listen<HotkeyAction>('overlay-hotkey', (event) => handler(event.payload)).then((fn) => {
    if (cancelled) fn()
    else unlisten = fn
  })
  return () => {
    cancelled = true
    unlisten?.()
  }
}

export function onClickThroughChange(handler: (enabled: boolean) => void): () => void {
  if (!isTauri()) return () => {}
  let unlisten: (() => void) | undefined
  let cancelled = false
  void listen<boolean>('overlay-click-through', (event) => handler(event.payload)).then((fn) => {
    if (cancelled) fn()
    else unlisten = fn
  })
  return () => {
    cancelled = true
    unlisten?.()
  }
}

/**
 * El overlay cubre todo un monitor (transparente) y los paneles son ventanitas encima.
 * `name` elige el monitor (el que se usó la última vez); si no está, va al de la ventana o al
 * principal. Devuelve el nombre del monitor que quedó.
 */
export async function coverMonitor(name: string | null): Promise<string | null> {
  if (!isTauri()) return null
  const { availableMonitors, currentMonitor, primaryMonitor, getCurrentWindow, PhysicalPosition, PhysicalSize } = await import(
    '@tauri-apps/api/window'
  )
  const win = getCurrentWindow()
  const monitors = await availableMonitors()
  const monitor =
    monitors.find((m) => name !== null && m.name === name) ?? (await currentMonitor()) ?? (await primaryMonitor()) ?? monitors[0]
  if (!monitor) return null
  await win.setPosition(new PhysicalPosition(monitor.position.x, monitor.position.y))
  // Un píxel menos de alto: una ventana justo del tamaño del monitor Windows la trata como
  // pantalla completa (esconde la barra de tareas y puede cambiar cómo dibuja el juego).
  await win.setSize(new PhysicalSize(monitor.size.width, monitor.size.height - 1))
  return monitor.name
}

/** Nombre del monitor siguiente (para pasar el overlay a otra pantalla), o null si hay uno solo. */
export async function nextMonitor(current: string | null): Promise<string | null> {
  if (!isTauri()) return null
  const { availableMonitors } = await import('@tauri-apps/api/window')
  const monitors = await availableMonitors()
  if (monitors.length < 2) return null
  const index = monitors.findIndex((m) => m.name === current)
  return monitors[(index + 1) % monitors.length].name
}

export async function monitorCount(): Promise<number> {
  if (!isTauri()) return 1
  const { availableMonitors } = await import('@tauri-apps/api/window')
  return (await availableMonitors()).length
}

export interface Region {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Zonas de la pantalla donde hay ventanas del overlay. La app mira el puntero y deja pasar los
 * clics al juego fuera de ellas. Con `hold`, no los deja pasar en ningún lado (mientras se
 * arrastra o se agranda una ventana).
 */
export async function setOverlayRegions(regions: Region[], hold: boolean): Promise<void> {
  if (isTauri()) await invoke('set_overlay_regions', { regions, hold })
}
