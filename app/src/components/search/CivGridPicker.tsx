import { ChevronDown, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'

import { CivIcon } from '@/components/coach/GameIcon'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { civByKey, civs } from '@/coach/gameData'
import { cn } from '@/lib/utils'

/** Elegir una civilización en una grilla con sus escudos (o ninguna, para no filtrar). */
export function CivGridPicker({
  id,
  label,
  value,
  onChange,
  allLabel = 'Todas',
}: {
  id: string
  label: string
  value: string | null
  onChange: (value: string | null) => void
  allLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const selected = civByKey(value)
  const needle = query
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
  const shown = useMemo(
    () =>
      civs.filter((civ) =>
        `${civ.name} ${civ.name_en}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '')
          .includes(needle),
      ),
    [needle],
  )

  function pick(key: string | null) {
    onChange(key)
    setOpen(false)
    setQuery('')
  }

  return (
    <div className="flex min-w-40 flex-1 flex-col gap-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            className="flex h-7 w-full items-center gap-2 rounded-[min(var(--radius-md),10px)] border border-input bg-input/30 px-2 text-sm hover:bg-input/50"
          >
            {selected ? <CivIcon civ={selected} className="size-5" /> : null}
            <span className="min-w-0 flex-1 truncate text-left">{selected ? selected.name : allLabel}</span>
            <ChevronDown className="size-4 opacity-60" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[min(92vw,560px)] p-0">
          <div className="flex items-center gap-2 border-b p-2">
            <Search className="size-4 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && shown.length > 0) pick(shown[0].key)
              }}
              placeholder="Buscar civilización"
              aria-label="Buscar civilización"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
            {value ? (
              <button
                type="button"
                onClick={() => pick(null)}
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
                {allLabel}
              </button>
            ) : null}
          </div>
          <div className="grid max-h-80 grid-cols-4 gap-1 overflow-y-auto p-2 sm:grid-cols-6" role="listbox" aria-label={label}>
            {shown.map((civ) => (
              <button
                key={civ.key}
                type="button"
                role="option"
                aria-selected={civ.key === value}
                title={civ.name}
                onClick={() => pick(civ.key)}
                className={cn(
                  'flex flex-col items-center gap-1 rounded-lg border border-transparent p-1.5 text-center transition-colors hover:border-primary/40 hover:bg-primary/10',
                  civ.key === value && 'border-primary/70 bg-primary/15',
                )}
              >
                <CivIcon civ={civ} className="size-9" />
                <span className="w-full truncate text-[11px] leading-tight">{civ.name}</span>
              </button>
            ))}
            {shown.length === 0 ? <p className="col-span-full p-2 text-sm text-muted-foreground">Ninguna coincide.</p> : null}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
