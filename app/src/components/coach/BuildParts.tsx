import type { Split } from '@/coach/builds'
import { cn } from '@/lib/utils'

const RESOURCES: { key: keyof Split; label: string; className: string }[] = [
  { key: 'food', label: 'Comida', className: 'bg-red-500/20 text-red-200' },
  { key: 'wood', label: 'Madera', className: 'bg-amber-700/30 text-amber-200' },
  { key: 'gold', label: 'Oro', className: 'bg-yellow-500/20 text-yellow-200' },
  { key: 'stone', label: 'Piedra', className: 'bg-slate-400/20 text-slate-200' },
]

export function ResourceSplit({ split, className }: { split: Split | undefined; className?: string }) {
  if (!split) return null
  const items = RESOURCES.filter((r) => (split[r.key] ?? 0) > 0)
  if (items.length === 0) return null
  return (
    <span className={cn('inline-flex flex-wrap gap-1', className)}>
      {items.map((r) => (
        <span key={r.key} className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums', r.className)}>
          {r.label} {split[r.key]}
        </span>
      ))}
    </span>
  )
}
