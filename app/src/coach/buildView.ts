import type { Age } from './lines'
import type { TimedStep } from './timing'

export interface AgeGroup {
  age: Age
  steps: TimedStep[]
}

/** Agrupa pasos consecutivos de la misma edad. */
export function groupByAge(steps: TimedStep[]): AgeGroup[] {
  const groups: AgeGroup[] = []
  for (const step of steps) {
    const last = groups[groups.length - 1]
    if (last && last.age === step.age) last.steps.push(step)
    else groups.push({ age: step.age, steps: [step] })
  }
  return groups
}
