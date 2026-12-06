import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { ALERT_LABELS, type AlertKey } from '@/coach/hud'
import { PANEL_LABELS, type OverlaySettings, type PanelKey } from '@/coach/store'
import { GAME_SPEEDS, LEVELS } from '@/coach/timing'
import { VOICE_OPTIONS, type VoiceName } from '@/coach/voice'

import { NativeSelect } from './NativeSelect'

export interface SectionProps {
  settings: OverlaySettings
  onChange: (settings: OverlaySettings) => void
  compact?: boolean
  // Selects nativos: en la ventana del overlay los menús de Radix quedarían cortados.
  native?: boolean
}

function useSetter({ settings, onChange }: SectionProps) {
  return <K extends keyof OverlaySettings>(key: K, value: OverlaySettings[K]) => onChange({ ...settings, [key]: value })
}

export function ToggleRow({
  id,
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  id: string
  label: string
  description?: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id} className="flex flex-col items-start gap-0.5 font-normal">
        <span>{label}</span>
        {description ? <span className="text-xs text-muted-foreground">{description}</span> : null}
      </Label>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  )
}

export function PanelsSection(props: SectionProps) {
  const { settings } = props
  const set = useSetter(props)
  return (
    <div className="flex flex-col gap-2.5">
      {(Object.keys(PANEL_LABELS) as PanelKey[]).map((panel) => (
        <ToggleRow
          key={panel}
          id={`panel-${panel}`}
          label={PANEL_LABELS[panel]}
          checked={settings.panels[panel]}
          onChange={(checked) => set('panels', { ...settings.panels, [panel]: checked })}
        />
      ))}
      <ToggleRow
        id="panel-next"
        label="Mostrar el paso siguiente"
        checked={settings.showNextStep}
        onChange={(checked) => set('showNextStep', checked)}
      />
    </div>
  )
}

export function ReadingSection(props: SectionProps & { detailed?: boolean }) {
  const { settings, detailed } = props
  const set = useSetter(props)
  return (
    <div className="flex flex-col gap-2.5">
      <ToggleRow
        id="read-game"
        label="Leer reloj, recursos y población del juego"
        description={detailed ? 'Necesita el juego a 1920 × 1080, en Pantalla completa en ventana o en Ventana maximizada.' : undefined}
        checked={settings.readGame}
        onChange={(checked) => set('readGame', checked)}
      />
      <ToggleRow
        id="hide-capture"
        label="Que el overlay no tape la lectura"
        description={detailed ? 'El overlay no sale en las capturas de pantalla, así se lee la barra aunque esté encima. Tampoco aparece en tus capturas ni grabaciones.' : undefined}
        checked={settings.hideFromCapture}
        disabled={!settings.readGame}
        onChange={(checked) => set('hideFromCapture', checked)}
      />
      <ToggleRow
        id="auto-advance"
        label="Avanzar la build según los aldeanos"
        description={detailed ? 'Se detiene en telar y subidas de edad para que las confirmes.' : undefined}
        checked={settings.autoAdvance}
        disabled={!settings.readGame}
        onChange={(checked) => set('autoAdvance', checked)}
      />
      <ToggleRow
        id="voice"
        label="Avisos con voz"
        checked={settings.voice}
        disabled={!settings.readGame}
        onChange={(checked) => set('voice', checked)}
      />
      <ToggleRow
        id="sounds"
        label="Sonidos de aviso"
        description={detailed ? 'Un sonido suave para aldeano ocioso y otro para centro urbano sin producir.' : undefined}
        checked={settings.sounds}
        disabled={!settings.readGame}
        onChange={(checked) => set('sounds', checked)}
      />
      {props.native && settings.voice ? (
        <NativeSelect
          value={settings.voiceName}
          onChange={(value) => set('voiceName', value as VoiceName)}
          options={VOICE_OPTIONS.map((o) => ({ value: o.value, label: `${o.label} · ${o.description}` }))}
          ariaLabel="Voz de los avisos"
        />
      ) : null}
      {(Object.keys(ALERT_LABELS) as AlertKey[]).map((key) => (
        <ToggleRow
          key={key}
          id={`alert-${key}`}
          label={`Aviso: ${ALERT_LABELS[key]}`}
          checked={settings.alerts[key]}
          disabled={!settings.readGame}
          onChange={(checked) => set('alerts', { ...settings.alerts, [key]: checked })}
        />
      ))}
    </div>
  )
}

function SliderRow({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-between">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground tabular-nums">{value}%</span>
      </div>
      <Slider min={min} max={max} step={5} value={[value]} onValueChange={([next]) => onChange(next)} aria-label={label} />
    </div>
  )
}

export function DisplaySection(props: SectionProps) {
  const { settings } = props
  const set = useSetter(props)
  return (
    <div className="flex flex-col gap-4">
      <SliderRow label="Tamaño del texto" value={Math.round(settings.scale * 100)} min={70} max={200} onChange={(v) => set('scale', v / 100)} />
      <SliderRow
        label="Opacidad del fondo"
        value={Math.round(settings.opacity * 100)}
        min={20}
        max={100}
        onChange={(v) => set('opacity', v / 100)}
      />
    </div>
  )
}

function Choice({
  label,
  value,
  options,
  onChange,
  compact,
  native,
}: {
  label: string
  value: number
  options: readonly { value: number; label: string }[]
  onChange: (value: number) => void
  compact?: boolean
  native?: boolean
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-medium">{label}</span>
      {native ? (
        <NativeSelect
          value={String(value)}
          onChange={(next) => onChange(Number(next))}
          options={options.map((o) => ({ value: String(o.value), label: o.label }))}
          ariaLabel={label}
        />
      ) : (
        <Select value={String(value)} onValueChange={(next) => onChange(Number(next))}>
          <SelectTrigger className="w-full" size={compact ? 'sm' : 'default'} aria-label={label}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.value} value={String(o.value)}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  )
}

export function GameSection(props: SectionProps) {
  const { settings, compact, native } = props
  const set = useSetter(props)
  return (
    <div className="flex flex-col gap-3">
      <Choice
        label="Velocidad del juego"
        value={settings.speed}
        options={GAME_SPEEDS}
        onChange={(v) => set('speed', v)}
        compact={compact}
        native={native}
      />
      <Choice
        label="Comparar contra"
        value={settings.tolerance}
        options={LEVELS}
        onChange={(v) => set('tolerance', v)}
        compact={compact}
        native={native}
      />
    </div>
  )
}

/** Todo junto: lo usa la configuración rápida dentro del overlay. */
export function OverlaySettingsForm(props: SectionProps) {
  return (
    <div className={props.compact ? 'flex flex-col gap-3 text-xs' : 'grid gap-5 sm:grid-cols-2'}>
      <div className="flex flex-col gap-2.5">
        <span className="font-medium">Paneles</span>
        <PanelsSection {...props} />
        <span className="mt-2 font-medium">Lectura de la partida</span>
        <ReadingSection {...props} />
      </div>
      <div className="flex flex-col gap-3">
        <DisplaySection {...props} />
        <GameSection {...props} />
      </div>
    </div>
  )
}
