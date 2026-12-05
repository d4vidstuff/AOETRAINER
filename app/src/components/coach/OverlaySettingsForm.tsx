import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { PANEL_LABELS, type OverlaySettings, type PanelKey } from '@/coach/store'
import { GAME_SPEEDS, LEVELS } from '@/coach/timing'

import { NativeSelect } from './NativeSelect'

interface Props {
  settings: OverlaySettings
  onChange: (settings: OverlaySettings) => void
  compact?: boolean
  native?: boolean
}

export function OverlaySettingsForm({ settings, onChange, compact, native }: Props) {
  const set = <K extends keyof OverlaySettings>(key: K, value: OverlaySettings[K]) => onChange({ ...settings, [key]: value })

  return (
    <div className={compact ? 'flex flex-col gap-3 text-xs' : 'grid gap-5 sm:grid-cols-2'}>
      <div className="flex flex-col gap-2.5">
        <span className="font-medium">Paneles</span>
        {(Object.keys(PANEL_LABELS) as PanelKey[]).map((panel) => (
          <div key={panel} className="flex items-center justify-between gap-3">
            <Label htmlFor={`panel-${panel}`} className="font-normal">
              {PANEL_LABELS[panel]}
            </Label>
            <Switch
              id={`panel-${panel}`}
              checked={settings.panels[panel]}
              onCheckedChange={(checked) => set('panels', { ...settings.panels, [panel]: checked })}
            />
          </div>
        ))}
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="panel-next" className="font-normal">
            Mostrar el paso siguiente
          </Label>
          <Switch id="panel-next" checked={settings.showNextStep} onCheckedChange={(checked) => set('showNextStep', checked)} />
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2">
          <div className="flex justify-between">
            <span className="font-medium">Tamaño</span>
            <span className="tabular-nums text-muted-foreground">{Math.round(settings.scale * 100)}%</span>
          </div>
          <Slider
            min={70}
            max={200}
            step={5}
            value={[Math.round(settings.scale * 100)]}
            onValueChange={([value]) => set('scale', value / 100)}
            aria-label="Tamaño del overlay"
          />
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex justify-between">
            <span className="font-medium">Opacidad del fondo</span>
            <span className="tabular-nums text-muted-foreground">{Math.round(settings.opacity * 100)}%</span>
          </div>
          <Slider
            min={20}
            max={100}
            step={5}
            value={[Math.round(settings.opacity * 100)]}
            onValueChange={([value]) => set('opacity', value / 100)}
            aria-label="Opacidad del fondo del overlay"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="font-medium">Velocidad del juego</span>
          {native ? (
            <NativeSelect
              value={String(settings.speed)}
              onChange={(value) => set('speed', Number(value))}
              options={GAME_SPEEDS.map((speed) => ({ value: String(speed.value), label: speed.label }))}
              ariaLabel="Velocidad del juego"
            />
          ) : (
            <Select value={String(settings.speed)} onValueChange={(value) => set('speed', Number(value))}>
              <SelectTrigger className="w-full" size={compact ? 'sm' : 'default'} aria-label="Velocidad del juego">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GAME_SPEEDS.map((speed) => (
                  <SelectItem key={speed.value} value={String(speed.value)}>
                    {speed.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="font-medium">Comparar contra</span>
          {native ? (
            <NativeSelect
              value={String(settings.tolerance)}
              onChange={(value) => set('tolerance', Number(value))}
              options={LEVELS.map((level) => ({ value: String(level.value), label: level.label }))}
              ariaLabel="Comparar contra"
            />
          ) : (
            <Select value={String(settings.tolerance)} onValueChange={(value) => set('tolerance', Number(value))}>
              <SelectTrigger className="w-full" size={compact ? 'sm' : 'default'} aria-label="Comparar contra">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEVELS.map((level) => (
                  <SelectItem key={level.value} value={String(level.value)}>
                    {level.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>
    </div>
  )
}
