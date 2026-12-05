import type { Icon } from '@/coach/builds'
import { gameData, iconUrl, type Civ } from '@/coach/gameData'
import { resolveIcon } from '@/coach/icons'
import { cn } from '@/lib/utils'

interface GameIconProps {
  src: string
  label: string
  className?: string
}

export function GameImage({ src, label, className }: GameIconProps) {
  return (
    <img
      src={iconUrl(src)}
      alt={label}
      title={label}
      draggable={false}
      className={cn('size-7 shrink-0 rounded-sm object-cover', className)}
    />
  )
}

export function GameIcons({ icons, civ, className }: { icons: Icon[]; civ: Civ | null; className?: string }) {
  const resolved = icons.map((icon) => resolveIcon(icon, civ)).filter((x): x is { src: string; label: string } => x !== null)
  if (resolved.length === 0) return null
  return (
    <span className="inline-flex flex-wrap gap-1">
      {resolved.map((icon, index) => (
        <GameImage key={`${icon.src}-${index}`} src={icon.src} label={icon.label} className={className} />
      ))}
    </span>
  )
}

export function UnitIcon({ unit, className }: { unit: string; className?: string }) {
  const info = gameData.units[unit]
  if (!info) return null
  return <GameImage src={info.icon} label={info.name} className={className} />
}

export function CivIcon({ civ, className }: { civ: Civ; className?: string }) {
  return <GameImage src={civ.icon} label={civ.name} className={cn('rounded-full', className)} />
}
