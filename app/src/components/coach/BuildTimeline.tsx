import { gameData, iconUrl, type Civ } from '@/coach/gameData'
import { AGE_LABELS, type Age } from '@/coach/lines'
import { personalize } from '@/coach/strategies'
import { groupByAge } from '@/coach/buildView'
import { formatClock, type TimedStep } from '@/coach/timing'
import { cn } from '@/lib/utils'

import { ResourceSplit } from './BuildParts'
import { GameIcons } from './GameIcon'

const AGE_ICONS: Record<Age, string> = {
  dark: 'game/ages/dark.png',
  feudal: 'game/ages/feudal.png',
  castle: 'game/ages/castle.png',
  imperial: 'game/ages/imperial.png',
}

/** Build completa en línea de tiempo, agrupada por edad. */
export function BuildTimeline({ steps, civ, current }: { steps: TimedStep[]; civ: Civ; current?: number }) {
  const villager = gameData.units.villager
  return (
    <div className="flex flex-col gap-5">
      {groupByAge(steps).map((group) => (
        <section key={`${group.age}-${group.steps[0].index}`} className="flex flex-col gap-2">
          <header className="flex items-center gap-2">
            <img src={iconUrl(AGE_ICONS[group.age])} alt="" className="size-6" draggable={false} />
            <h4 className="font-heading text-sm font-semibold tracking-wide text-primary">{AGE_LABELS[group.age]}</h4>
            <span className="text-xs text-muted-foreground">
              desde {formatClock(group.steps[0].idealSeconds)} · {group.steps.length} {group.steps.length === 1 ? 'paso' : 'pasos'}
            </span>
          </header>
          <ol className="relative ml-3 flex flex-col gap-2 border-l border-primary/25 pl-5">
            {group.steps.map((step) => {
              const tcStep = Boolean(step.tc)
              const active = current === step.index
              return (
                <li key={step.index} className="relative">
                  <span
                    aria-hidden
                    className={cn(
                      'absolute top-4 -left-[26px] size-2.5 rounded-full border-2 border-background',
                      tcStep ? 'bg-primary' : 'bg-muted-foreground/60',
                      active && 'size-3 bg-emerald-400 ring-2 ring-emerald-400/40',
                    )}
                  />
                  <div
                    className={cn(
                      'flex items-start gap-3 rounded-lg border bg-card/60 p-2.5',
                      tcStep && 'border-primary/40 bg-primary/5',
                      active && 'border-emerald-400/60',
                    )}
                  >
                    <div className="flex w-12 shrink-0 flex-col items-center">
                      <div className="flex items-center gap-1">
                        <img src={iconUrl(villager.icon)} alt="" className="size-4 rounded-sm" draggable={false} />
                        <span className="text-base font-semibold tabular-nums">{step.villagers}</span>
                      </div>
                      <span className="text-[10px] text-muted-foreground">aldeanos</span>
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <p className="text-sm leading-snug">{personalize(step.text, civ)}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <GameIcons icons={step.icons} civ={civ} className="size-8" />
                        <ResourceSplit split={step.split} />
                      </div>
                    </div>
                    <div className="shrink-0 rounded-md bg-muted/60 px-2 py-1 text-center">
                      <div className="text-sm font-semibold tabular-nums">{formatClock(step.idealSeconds)}</div>
                      <div className="text-[10px] text-muted-foreground">ideal</div>
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
    </div>
  )
}
