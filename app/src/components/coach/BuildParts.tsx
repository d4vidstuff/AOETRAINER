import type { Split } from '@/coach/builds'
import type { Civ } from '@/coach/gameData'
import { AGE_LABELS } from '@/coach/lines'
import { personalize } from '@/coach/strategies'
import { formatClock, type TimedStep } from '@/coach/timing'
import { cn } from '@/lib/utils'

import { GameIcons } from './GameIcon'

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

export function BuildStepsList({ steps, civ }: { steps: TimedStep[]; civ: Civ }) {
  return (
    <ol className="flex flex-col gap-2">
      {steps.map((step, index) => {
        const header = index === 0 || steps[index - 1].age !== step.age ? AGE_LABELS[step.age] : null
        return (
          <li key={step.index} className="flex flex-col gap-1">
            {header ? <span className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{header}</span> : null}
            <div className="flex items-start gap-3 rounded-lg border p-2">
              <div className="w-14 shrink-0 text-right">
                <div className="text-sm font-semibold tabular-nums">{step.villagers}</div>
                <div className="text-[11px] text-muted-foreground">aldeanos</div>
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <p className="text-sm">{personalize(step.text, civ)}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <GameIcons icons={step.icons} civ={civ} className="size-6" />
                  <ResourceSplit split={step.split} />
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-sm font-medium tabular-nums">{formatClock(step.idealSeconds)}</div>
                <div className="text-[11px] text-muted-foreground">ideal</div>
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
