// Sonidos de aviso, sintetizados con Web Audio (sin archivos): suaves pero fáciles de
// distinguir entre sí y de los sonidos del juego.
//  - Aldeano ocioso: dos notas que bajan, como una campanita ("din-don").
//  - Centro urbano sin producir: dos golpes graves y redondos, como madera.

import type { AlertKey } from './hud'

export type SoundKey = 'idle' | 'tcIdle'

export const SOUND_LABELS: Record<SoundKey, string> = {
  idle: 'Aldeano ocioso',
  tcIdle: 'Centro urbano sin producir',
}

interface Note {
  // Segundos desde el inicio, frecuencia en Hz, duración en segundos.
  at: number
  frequency: number
  duration: number
  type: OscillatorType
  gain: number
  // Baja de tono al final (golpe de madera).
  drop?: number
}

const SOUNDS: Record<SoundKey, Note[]> = {
  idle: [
    { at: 0, frequency: 880, duration: 0.45, type: 'sine', gain: 0.5 },
    { at: 0, frequency: 1760, duration: 0.25, type: 'sine', gain: 0.08 },
    { at: 0.16, frequency: 659.25, duration: 0.6, type: 'sine', gain: 0.5 },
    { at: 0.16, frequency: 1318.5, duration: 0.3, type: 'sine', gain: 0.07 },
  ],
  tcIdle: [
    { at: 0, frequency: 330, duration: 0.22, type: 'triangle', gain: 0.65, drop: 0.85 },
    { at: 0.2, frequency: 247, duration: 0.3, type: 'triangle', gain: 0.65, drop: 0.85 },
  ],
}

/** Sonido de cada aviso (solo los que tienen uno). */
export function soundFor(alert: AlertKey): SoundKey | null {
  if (alert === 'idle') return 'idle'
  if (alert === 'tcIdle') return 'tcIdle'
  return null
}

/** Cuánto dura un sonido, para hablar recién después. */
export function soundLength(key: SoundKey): number {
  return Math.max(...SOUNDS[key].map((n) => n.at + n.duration))
}

let context: AudioContext | null = null

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') return null
  context ??= new window.AudioContext()
  if (context.state === 'suspended') void context.resume()
  return context
}

/** Toca un sonido de aviso. `volume` va de 0 a 1. */
export function playSound(key: SoundKey, volume: number): void {
  const ctx = audio()
  if (!ctx || volume <= 0) return
  const start = ctx.currentTime + 0.02
  const master = ctx.createGain()
  master.gain.value = Math.min(1, volume) * 0.35
  master.connect(ctx.destination)
  for (const note of SOUNDS[key]) {
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    const t = start + note.at
    osc.type = note.type
    osc.frequency.setValueAtTime(note.frequency, t)
    if (note.drop) osc.frequency.exponentialRampToValueAtTime(note.frequency * note.drop, t + note.duration)
    // Ataque corto y caída suave: no golpea el oído.
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(note.gain, t + 0.012)
    env.gain.exponentialRampToValueAtTime(0.0001, t + note.duration)
    osc.connect(env)
    env.connect(master)
    osc.start(t)
    osc.stop(t + note.duration + 0.05)
  }
}
