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
  { keys: 'Ctrl + Alt + ↑ / ↓', action: 'Agrandar o achicar el overlay' },
]

export const isDesktop = isTauri()

export async function openOverlay(): Promise<void> {
  if (isTauri()) {
    await invoke('open_overlay')
  } else {
    window.open(`${window.location.pathname}#overlay`, 'aoetrainer-overlay', 'width=380,height=640')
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

// Ajusta el tamaño de la ventana del overlay a su contenido.
export async function fitOverlayWindow(width: number, height: number): Promise<void> {
  if (!isTauri()) return
  const { currentMonitor, getCurrentWindow, LogicalSize, PhysicalPosition } = await import('@tauri-apps/api/window')
  const win = getCurrentWindow()
  await win.setSize(new LogicalSize(Math.ceil(width), Math.ceil(height)))
  // Si al crecer (por ejemplo, en barra horizontal) se sale de la pantalla, se corre hacia adentro.
  const [monitor, position, size] = await Promise.all([currentMonitor(), win.outerPosition(), win.outerSize()])
  if (!monitor) return
  const right = monitor.position.x + monitor.size.width
  const bottom = monitor.position.y + monitor.size.height
  const x = Math.max(monitor.position.x, Math.min(position.x, right - size.width))
  const y = Math.max(monitor.position.y, Math.min(position.y, bottom - size.height))
  if (x !== position.x || y !== position.y) await win.setPosition(new PhysicalPosition(x, y))
}

/**
 * Modo libre: la ventana del overlay cubre todo el monitor donde está (transparente) y cada
 * panel se ubica donde se lo suelte.
 */
export async function coverMonitor(): Promise<void> {
  if (!isTauri()) return
  const { currentMonitor, getCurrentWindow, PhysicalPosition, PhysicalSize } = await import('@tauri-apps/api/window')
  const win = getCurrentWindow()
  const monitor = await currentMonitor()
  if (!monitor) return
  await win.setPosition(new PhysicalPosition(monitor.position.x, monitor.position.y))
  // Un píxel menos de alto: una ventana justo del tamaño del monitor Windows la trata como
  // pantalla completa (esconde la barra de tareas y puede cambiar cómo dibuja el juego).
  await win.setSize(new PhysicalSize(monitor.size.width, monitor.size.height - 1))
}

/** Al salir del modo libre, la ventana vuelve al costado derecho del monitor. */
export async function placeAtRight(width: number): Promise<void> {
  if (!isTauri()) return
  const { currentMonitor, getCurrentWindow, PhysicalPosition } = await import('@tauri-apps/api/window')
  const win = getCurrentWindow()
  const monitor = await currentMonitor()
  if (!monitor) return
  const x = monitor.position.x + monitor.size.width - Math.round((width + 24) * monitor.scaleFactor)
  await win.setPosition(new PhysicalPosition(x, monitor.position.y + Math.round(96 * monitor.scaleFactor)))
}

/**
 * En modo libre los clics pasan al juego salvo encima de un panel: se mira dónde está el
 * puntero cada 80 ms y se cambia solo cuando entra o sale de un panel. Devuelve cómo pararlo.
 */
export function followPointer(rects: () => DOMRect[], ghost: () => boolean): () => void {
  if (!isTauri()) return () => {}
  let stopped = false
  let ignoring: boolean | null = null
  let timer: number | undefined
  const tick = async () => {
    try {
      const { cursorPosition, getCurrentWindow } = await import('@tauri-apps/api/window')
      const win = getCurrentWindow()
      const [cursor, origin, scale] = await Promise.all([cursorPosition(), win.outerPosition(), win.scaleFactor()])
      const x = (cursor.x - origin.x) / scale
      const y = (cursor.y - origin.y) / scale
      const over = rects().some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
      const ignore = ghost() || !over
      if (ignore !== ignoring) {
        ignoring = ignore
        await win.setIgnoreCursorEvents(ignore)
      }
    } catch {
      // Si falla una vez, se vuelve a probar en el próximo turno.
    }
    if (!stopped) timer = window.setTimeout(() => void tick(), 80)
  }
  void tick()
  return () => {
    stopped = true
    window.clearTimeout(timer)
  }
}
