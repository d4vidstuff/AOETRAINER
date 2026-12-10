import { Check } from 'lucide-react'

import { ToggleRow } from '@/components/coach/OverlaySettingsForm'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAppearance, type ThemeId } from '@/coach/store'
import { cn } from '@/lib/utils'

interface ThemeOption {
  id: ThemeId
  name: string
  description: string
  // Muestra chica del tema: fondo, tarjeta y botón.
  preview: { background: string; card: string; cardBorder: string; button: string; text: string; heading: string }
}

const OPTIONS: ThemeOption[] = [
  {
    id: 'classic',
    name: 'Clásico',
    description: 'Nogal, dorado y carmesí, con títulos en Cinzel.',
    preview: {
      background: 'radial-gradient(80% 60% at 60% 0%, oklch(0.81 0.125 84 / 0.12), transparent), oklch(0.185 0.02 55)',
      card: 'linear-gradient(180deg, rgb(255 226 170 / 0.06), transparent), oklch(0.225 0.024 57)',
      cardBorder: 'oklch(0.81 0.1 84 / 0.2)',
      button: 'oklch(0.81 0.125 84)',
      text: 'oklch(0.93 0.03 85)',
      heading: "'Cinzel Variable', serif",
    },
  },
  {
    id: 'shadcn',
    name: 'shadcn',
    description: 'El estilo original de shadcn/ui: neutro, limpio y con Geist.',
    preview: {
      background: 'oklch(0.145 0 0)',
      card: 'oklch(0.205 0 0)',
      cardBorder: 'oklch(1 0 0 / 0.1)',
      button: 'oklch(0.922 0 0)',
      text: 'oklch(0.985 0 0)',
      heading: "'Geist Variable', sans-serif",
    },
  },
  {
    id: 'glass',
    name: 'Liquid Glass',
    description: 'Vidrio que refracta el fondo, con bordes de luz y botones en cápsula.',
    preview: {
      background:
        'radial-gradient(60% 60% at 15% 10%, oklch(0.6 0.21 292 / 0.8), transparent), radial-gradient(60% 60% at 90% 20%, oklch(0.72 0.15 212 / 0.7), transparent), radial-gradient(60% 60% at 70% 100%, oklch(0.66 0.21 352 / 0.6), transparent), oklch(0.18 0.05 272)',
      card: 'linear-gradient(160deg, oklch(1 0 0 / 0.22), oklch(1 0 0 / 0.06))',
      cardBorder: 'oklch(1 0 0 / 0.35)',
      button: 'oklch(0.66 0.16 248)',
      text: 'oklch(0.985 0 0)',
      heading: "'Geist Variable', sans-serif",
    },
  },
]

function Preview({ option }: { option: ThemeOption }) {
  const { preview } = option
  const glass = option.id === 'glass'
  return (
    <div aria-hidden className="relative h-24 overflow-hidden rounded-md" style={{ background: preview.background }}>
      <div
        className={cn('absolute inset-x-3 top-3 bottom-3 flex flex-col gap-1.5 p-2.5', glass ? 'rounded-xl' : 'rounded-md')}
        style={{
          background: preview.card,
          border: `1px solid ${preview.cardBorder}`,
          backdropFilter: glass ? 'blur(6px) saturate(1.6)' : undefined,
          boxShadow: glass ? 'inset 0 1px 0 oklch(1 0 0 / 0.5)' : undefined,
        }}
      >
        <span className="text-[11px] font-semibold" style={{ color: preview.text, fontFamily: preview.heading }}>
          Feudal 9:45
        </span>
        <span className="h-1.5 w-3/4 rounded-full" style={{ background: preview.text, opacity: 0.25 }} />
        <span
          className={cn('mt-auto h-4 w-14', glass ? 'rounded-full' : 'rounded')}
          style={{ background: preview.button, boxShadow: glass ? 'inset 0 1px 0 oklch(1 0 0 / 0.5)' : undefined }}
        />
      </div>
    </div>
  )
}

/** Elegir el tema de la app y del overlay. */
export function AppearanceCard() {
  const [appearance, setAppearance] = useAppearance()
  return (
    <Card>
      <CardHeader>
        <CardTitle>Apariencia</CardTitle>
        <CardDescription>El tema de la ventana principal y del overlay. Se cambia al instante.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div role="radiogroup" aria-label="Tema" className="grid gap-3 sm:grid-cols-3">
          {OPTIONS.map((option) => {
            const selected = appearance.theme === option.id
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setAppearance((prev) => ({ ...prev, theme: option.id }))}
                className={cn(
                  'flex flex-col gap-2 rounded-lg border p-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected ? 'border-primary bg-primary/10' : 'border-border hover:bg-accent/50',
                )}
              >
                <Preview option={option} />
                <span className="flex items-center justify-between gap-2 px-1 text-sm font-medium">
                  {option.name}
                  {selected ? <Check className="size-4 text-primary" /> : null}
                </span>
                <span className="px-1 pb-1 text-xs text-muted-foreground">{option.description}</span>
              </button>
            )
          })}
        </div>
        {appearance.theme === 'glass' ? (
          <ToggleRow
            id="appearance-refraction"
            label="Refracción del vidrio (si la app va lenta en tu PC, apagala: queda vidrio esmerilado)"
            checked={appearance.refraction}
            onChange={(refraction) => setAppearance((prev) => ({ ...prev, refraction }))}
          />
        ) : null}
      </CardContent>
    </Card>
  )
}
