import { Play } from 'lucide-react'

import type { OverlaySettings } from '@/coach/store'
import { testVoice, VOICE_OPTIONS, voiceSupported } from '@/coach/voice'
import { cn } from '@/lib/utils'

/** Elegir la voz de los avisos y escucharla. */
export function VoicePicker({ settings, onChange }: { settings: OverlaySettings; onChange: (settings: OverlaySettings) => void }) {
  return (
    <div role="radiogroup" aria-label="Voz de los avisos" className="grid gap-2">
      {VOICE_OPTIONS.map((option) => {
        const selected = settings.voiceName === option.value
        const unavailable = option.value === 'system' && !voiceSupported()
        return (
          <div
            key={option.value}
            className={cn(
              'flex items-center gap-2 rounded-lg border p-2.5 transition-colors',
              selected ? 'border-primary/70 bg-primary/10' : 'hover:border-primary/40 hover:bg-accent/40',
              unavailable && 'opacity-50',
            )}
          >
            <button
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={unavailable}
              onClick={() => onChange({ ...settings, voiceName: option.value, voice: true })}
              className="min-w-0 flex-1 text-left"
            >
              <div className={cn('text-sm font-medium', selected && 'text-primary')}>{option.label}</div>
              <div className="truncate text-xs text-muted-foreground">{option.description}</div>
            </button>
            <button
              type="button"
              aria-label={`Escuchar a ${option.label}`}
              title="Escuchar"
              disabled={unavailable}
              onClick={() => testVoice(option.value)}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-primary/40 text-primary hover:bg-primary/15"
            >
              <Play className="size-3.5" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
