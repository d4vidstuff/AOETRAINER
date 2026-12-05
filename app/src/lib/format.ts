// Formato de tiempos de juego: m:ss o h:mm:ss. Coincide con format_clock del núcleo.
export function formatClock(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '—'
  const total = Math.floor(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const ss = String(secs).padStart(2, '0')
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${ss}`
  return `${minutes}:${ss}`
}

// Colores de jugador del juego, en tonos legibles sobre fondo oscuro.
const PLAYER_COLORS: Record<string, string> = {
  Blue: '#3b82f6',
  Red: '#ef4444',
  Green: '#22c55e',
  Yellow: '#eab308',
  Teal: '#14b8a6',
  Purple: '#a855f7',
  Gray: '#9ca3af',
  Orange: '#f97316',
}

export function playerColor(color: string): string {
  return PLAYER_COLORS[color] ?? '#9ca3af'
}

export function formatDate(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' })
}
