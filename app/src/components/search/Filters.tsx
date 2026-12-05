import type { ReactNode } from 'react'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const ALL = '__all__'

/** Selector con opción "Todos"; `null` significa sin filtro. */
export function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
  allLabel,
  className,
}: {
  id: string
  label: string
  value: string | null
  onChange: (value: string | null) => void
  options: { value: string; label: string; icon?: ReactNode }[]
  allLabel?: string
  className?: string
}) {
  return (
    <div className={className ?? 'flex min-w-36 flex-1 flex-col gap-1'}>
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Select value={value ?? ALL} onValueChange={(next) => onChange(next === ALL ? null : next)}>
        <SelectTrigger id={id} size="sm" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {allLabel ? <SelectItem value={ALL}>{allLabel}</SelectItem> : null}
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.icon}
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export function EloInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: number | null
  onChange: (value: number | null) => void
}) {
  return (
    <div className="flex w-24 flex-col gap-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={4000}
        step={50}
        className="h-7"
        value={value ?? ''}
        placeholder="—"
        onChange={(event) => {
          const parsed = Number.parseInt(event.target.value, 10)
          onChange(Number.isFinite(parsed) && parsed > 0 ? parsed : null)
        }}
      />
    </div>
  )
}

/** Fila de chips (por ejemplo, las regiones con su bandera). */
export function ChipFilter<T extends string>({
  label,
  value,
  onChange,
  options,
  allLabel,
}: {
  label: string
  value: T | null
  onChange: (value: T | null) => void
  options: { value: T; label: string; icon?: ReactNode }[]
  allLabel: string
}) {
  const chip = (active: boolean) =>
    `inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors ${
      active ? 'border-primary/70 bg-primary/15 text-primary' : 'text-muted-foreground hover:border-primary/40 hover:text-foreground'
    }`
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={label}>
      <span className="mr-1 text-xs text-muted-foreground">{label}</span>
      <button type="button" role="radio" aria-checked={value === null} className={chip(value === null)} onClick={() => onChange(null)}>
        {allLabel}
      </button>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className={chip(value === option.value)}
          onClick={() => onChange(value === option.value ? null : option.value)}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  )
}
