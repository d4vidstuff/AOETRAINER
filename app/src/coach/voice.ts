// Avisos hablados con las voces del sistema (en Windows, las de Configuración → Hora e
// idioma → Voz). Se prefiere una voz en español; si no hay, se usa la predeterminada.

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

function voice(): SpeechSynthesisVoice | null {
  if (cachedVoice !== undefined && cachedVoice !== null) return cachedVoice
  const voices = window.speechSynthesis.getVoices()
  // La lista llega vacía hasta que el sistema la carga: se vuelve a intentar en el próximo aviso.
  cachedVoice = voices.length > 0 ? pickSpanishVoice(voices) : undefined
  return cachedVoice ?? null
}

export function speak(text: string): void {
  if (!voiceSupported()) return
  const utterance = new SpeechSynthesisUtterance(text)
  const chosen = voice()
  if (chosen) utterance.voice = chosen
  utterance.lang = chosen?.lang ?? 'es-AR'
  utterance.rate = 1.1
  window.speechSynthesis.speak(utterance)
}
