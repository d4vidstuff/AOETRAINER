// Avisos hablados. Daniela (español de Argentina) y Ryan (inglés) son frases grabadas con Piper
// (ver scripts/generate_voice_clips.py): suenan al instante y sin internet. "Windows" usa las
// voces del sistema (Configuración → Hora e idioma → Voz) y lee el texto del aviso.

import phrases from '@/data/voice-phrases.json'

export type VoiceName = 'daniela' | 'ryan' | 'system'

export const VOICE_OPTIONS: { value: VoiceName; label: string; description: string }[] = [
  { value: 'daniela', label: 'Daniela', description: 'Español de Argentina' },
  { value: 'ryan', label: 'Ryan', description: 'Inglés de Estados Unidos' },
  { value: 'system', label: 'Voz de Windows', description: 'La que tengas instalada, en español' },
]

const PHRASES = phrases as Record<string, { es: string; en: string }>

export function hasClip(clip: string): boolean {
  return clip in PHRASES
}

/** Ruta del audio grabado de una frase para una voz. */
export function clipUrl(voice: Exclude<VoiceName, 'system'>, clip: string): string {
  return `${import.meta.env.BASE_URL}voices/${voice}/${clip}.ogg`
}

let cachedVoice: SpeechSynthesisVoice | null | undefined

export function voiceSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'
}

export function pickSpanishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const spanish = voices.filter((voice) => voice.lang.toLowerCase().startsWith('es'))
  const preferred = ['es-ar', 'es-419', 'es-mx', 'es-us', 'es-es']
  for (const lang of preferred) {
    const match = spanish.find((voice) => voice.lang.toLowerCase() === lang)
    if (match) return match
  }
  return spanish[0] ?? null
}

function systemVoice(): SpeechSynthesisVoice | null {
  if (cachedVoice !== undefined && cachedVoice !== null) return cachedVoice
  const voices = window.speechSynthesis.getVoices()
  // La lista llega vacía hasta que el sistema la carga: se vuelve a intentar en el próximo aviso.
  cachedVoice = voices.length > 0 ? pickSpanishVoice(voices) : undefined
  return cachedVoice ?? null
}

/** Lee un texto con la voz de Windows. */
export function speak(text: string): void {
  if (!voiceSupported()) return
  const utterance = new SpeechSynthesisUtterance(text)
  const chosen = systemVoice()
  if (chosen) utterance.voice = chosen
  utterance.lang = chosen?.lang ?? 'es-AR'
  utterance.rate = 1.1
  window.speechSynthesis.speak(utterance)
}

// Las frases grabadas se reproducen en fila, sin pisarse.
let playing = false

const queue: { url: string; speech: string }[] = []

function playNext(): void {
  const item = queue.shift()
  if (!item) {
    playing = false
    return
  }
  playing = true
  const audio = new Audio(item.url)
  audio.onended = playNext
  audio.onerror = playNext
  audio.play().catch(() => {
    // Si el sistema no deja reproducir el audio, se lee con la voz de Windows.
    speak(item.speech)
    playNext()
  })
}

function playClip(url: string, speech: string): void {
  // Si se acumulan (varios avisos juntos), se descartan los más viejos.
  if (queue.length >= 3) queue.shift()
  queue.push({ url, speech })
  if (!playing) playNext()
}

/** Dice un aviso con la voz elegida. `speech` se usa con la voz de Windows o si falta el audio. */
export function say(voice: VoiceName, clip: string, speech: string): void {
  if (voice !== 'system' && hasClip(clip) && typeof Audio !== 'undefined') {
    playClip(clipUrl(voice, clip), speech)
    return
  }
  speak(speech)
}

/** Prueba de la voz desde la configuración. */
export function testVoice(voice: VoiceName): void {
  say(voice, 'test', PHRASES.test.es)
}
