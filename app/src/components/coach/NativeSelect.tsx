import { ChevronDown } from 'lucide-react'

import { cn } from '@/lib/utils'

// En el overlay se usan selects nativos: su lista se abre fuera de la ventana, que es chica
// y se ajusta al contenido, así que nunca queda cortada.

interface Props {
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  ariaLabel: string
  className?: string
}

export function NativeSelect({ value, onChange, options, ariaLabel, className }: Props) {
  return (
    <div className={cn('relative', className)}>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={ariaLabel}
        className="h-7 w-full appearance-none rounded-md border border-primary/30 bg-background/60 pr-7 pl-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} className="bg-background">
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-foreground/60" />
    </div>
  )
}
