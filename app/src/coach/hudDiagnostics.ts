import type { HudState } from './hud'

/** Texto para copiar y mandar cuando la lectura no anda. */
export function diagnosticsText(hud: HudState, version: string | null): string {
  const d = hud.diagnostics
  const c = d?.capture ?? {}
  const lines = [
    `AoE2 Trainer ${version ?? ''}`.trim(),
    `Estado: ${hud.status}${hud.problem ? ` (${hud.problem})` : ''}`,
    hud.message ? `Mensaje: ${hud.message}` : null,
    `Ventana del juego: ${c.source === 'window' ? `sí, "${c.title ?? ''}" (${c.process ?? 'proceso desconocido'})` : 'no encontrada'}`,
    c.area ? `Área del juego: ${c.area.width} × ${c.area.height} en (${c.area.left}, ${c.area.top})` : null,
    d ? `Tamaño usado: ${d.size[0]} × ${d.size[1]}` : null,
    c.method ? `Captura: ${c.method}` : null,
    c.screen_brightness !== undefined ? `Brillo copiando la pantalla: ${c.screen_brightness}` : null,
    c.window_brightness !== undefined ? `Brillo pidiéndole la imagen a la ventana: ${c.window_brightness}` : null,
    c.window_error ? `Error de PrintWindow: ${c.window_error}` : null,
    d ? `Brillo de la imagen: ${d.brightness} (negra si es menor a 25)` : null,
    d?.white_balance ? `Corrección de color: ${d.white_balance.join(' / ')} (rojo / verde / azul)` : null,
    d ? `Leyó: ${d.read_fields.length ? d.read_fields.join(', ') : 'nada'}` : null,
    `Números conocidos: ${Object.entries(hud.known_digits)
      .map(([k, v]) => `${k} ${v}`)
      .join(' · ')}`,
  ]
  return lines.filter(Boolean).join('\n')
}
