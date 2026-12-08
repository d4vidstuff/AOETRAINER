import type { ReportTab } from '@/app/appState'
import { civByName } from '@/coach/gameData'

/** Cuántos informes pueden quedar abiertos a la vez; al pasarse se cierra el más viejo. */
export const MAX_TABS = 8

/** Agrega la pestaña al final, o la reemplaza en su lugar si ya estaba abierta. */
export function upsertTab(tabs: ReportTab[], tab: ReportTab, max = MAX_TABS): ReportTab[] {
  const next = tabs.some((t) => t.id === tab.id) ? tabs.map((t) => (t.id === tab.id ? tab : t)) : [...tabs, tab]
  return next.length > max ? next.slice(next.length - max) : next
}

/** Reemplaza la pestaña solo si sigue abierta (si la cerraron mientras analizaba, no vuelve). */
export function updateTab(tabs: ReportTab[], tab: ReportTab): ReportTab[] {
  return tabs.some((t) => t.id === tab.id) ? tabs.map((t) => (t.id === tab.id ? tab : t)) : tabs
}

/** Cierra una pestaña. Si era la del frente, pasa al frente la de al lado. */
export function closeTabIn(tabs: ReportTab[], active: string | null, id: string): { tabs: ReportTab[]; active: string | null } {
  const index = tabs.findIndex((t) => t.id === id)
  if (index === -1) return { tabs, active }
  const next = tabs.filter((t) => t.id !== id)
  if (active !== id) return { tabs: next, active }
  return { tabs: next, active: next[Math.min(index, next.length - 1)]?.id ?? null }
}

/** Nombre corto para la pestaña: mapa y civilizaciones ("Arabia · Francos vs Britanos"). */
export function tabTitle(tab: ReportTab): string {
  if (!tab.report) return tab.status === 'loading' ? 'Analizando…' : 'No se pudo analizar'
  const { players, match } = tab.report
  const civs = players.map((p) => civByName(p.civilization)?.name ?? p.civilization)
  const versus = civs.length === 2 ? `${civs[0]} vs ${civs[1]}` : `${civs.length} jugadores`
  return [match.map, versus].filter(Boolean).join(' · ')
}
