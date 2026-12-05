import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { civs } from '@/coach/gameData'

import { CivIcon } from './GameIcon'

const NONE = '__none__'

interface Props {
  value: string | null
  onChange: (key: string | null) => void
  placeholder: string
  allowNone?: string
  size?: 'sm' | 'default'
  className?: string
  ariaLabel: string
}

export function CivSelect({ value, onChange, placeholder, allowNone, size = 'default', className, ariaLabel }: Props) {
  return (
    <Select value={value ?? (allowNone ? NONE : undefined)} onValueChange={(v) => onChange(v === NONE ? null : v)}>
      <SelectTrigger size={size} className={className} aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-80">
        {allowNone ? <SelectItem value={NONE}>{allowNone}</SelectItem> : null}
        {civs.map((civ) => (
          <SelectItem key={civ.key} value={civ.key}>
            <CivIcon civ={civ} className="size-5" />
            {civ.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
