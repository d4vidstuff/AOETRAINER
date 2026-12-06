import { Bell, Play } from 'lucide-react'

import { playSound, SOUND_LABELS, type SoundKey } from '@/coach/sounds'
import type { OverlaySettings } from '@/coach/store'
import { Slider } from '@/components/ui/slider'

import { ToggleRow } from './OverlaySettingsForm'

/** Sonidos de aviso: prenderlos, volumen y escuchar cada uno. */
export function SoundPicker({ settings, onChange }: { settings: OverlaySettings; onChange: (settings: OverlaySettings) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <ToggleRow
        id="settings-sounds"
        label="Sonidos de aviso"
        description="Un sonido suave distinto para aldeano ocioso y para centro urbano sin producir, antes de la voz."
        checked={settings.sounds}
        onChange={(sounds) => onChange({ ...settings, sounds })}
      />
      <div className="flex items-center gap-3">
        <Bell className="size-4 shrink-0 text-muted-foreground" />
        <Slider
          aria-label="Volumen de los sonidos"
          min={0}
          max={100}
          step={5}
          disabled={!settings.sounds}
          value={[Math.round(settings.soundVolume * 100)]}
          onValueChange={([value]) => onChange({ ...settings, soundVolume: value / 100 })}
        />
        <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">{Math.round(settings.soundVolume * 100)} %</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {(Object.keys(SOUND_LABELS) as SoundKey[]).map((key) => (
          <button
            key={key}
            type="button"
            disabled={!settings.sounds}
            onClick={() => playSound(key, settings.soundVolume)}
            className="flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm transition-colors hover:border-primary/50 hover:bg-primary/10 disabled:opacity-50"
          >
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-primary/40 text-primary">
              <Play className="size-3.5" />
            </span>
            {SOUND_LABELS[key]}
          </button>
        ))}
      </div>
    </div>
  )
}
