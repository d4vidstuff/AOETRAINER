import { RESOURCE_LABELS, STATUS_LABELS, type HudState, type ResourceKey } from '@/coach/hud'
import { cn } from '@/lib/utils'

const RESOURCE_STYLES: Record<ResourceKey, string> = {
  food: 'bg-red-500/20 text-red-100',
  wood: 'bg-amber-700/30 text-primary',
  gold: 'bg-yellow-500/20 text-yellow-100',
  stone: 'bg-slate-400/20 text-slate-100',
}

export function GamePanel({
  hud,
  idealVillagers,
  tcIdleSeconds,
}: {
  hud: HudState | null
  idealVillagers: number | null
  // Solo en el overlay, que es el que mide el centro urbano.
  tcIdleSeconds?: number | null
}) {
  if (!hud) return <p className="text-xs text-foreground/60">Conectando con el núcleo…</p>
  if (hud.status !== 'reading') {
    return (
      <div className="text-xs">
        <p className="font-medium text-foreground/90">{STATUS_LABELS[hud.status]}</p>
        {hud.message ? <p className="mt-0.5 text-foreground/60">{hud.message}</p> : null}
      </div>
    )
  }
  const missing =
    (Object.keys(RESOURCE_LABELS) as ResourceKey[]).some((key) => hud.resources[key] === null) ||
    hud.population === null ||
    hud.villagers === null
  const diff = hud.villagers !== null && idealVillagers !== null ? hud.villagers - idealVillagers : null
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <div className="grid grid-cols-4 gap-1">
        {(['food', 'wood', 'gold', 'stone'] as ResourceKey[]).map((key) => (
          <div key={key} className={cn('rounded px-1.5 py-1 text-center', RESOURCE_STYLES[key])}>
            <div className="text-[10px] opacity-80">{RESOURCE_LABELS[key]}</div>
            <div className="font-semibold tabular-nums">{hud.resources[key] ?? '—'}</div>
            {hud.gatherers[key] !== null ? <div className="text-[10px] opacity-80 tabular-nums">{hud.gatherers[key]} ald.</div> : null}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
        <span>
          Población <strong className="tabular-nums">{hud.population ? `${hud.population.current}/${hud.population.cap}` : '—'}</strong>
        </span>
        <span>
          Aldeanos <strong className="tabular-nums">{hud.villagers ?? '—'}</strong>
          {diff !== null ? (
            <span className={cn('ml-1 tabular-nums', diff >= 0 ? 'text-emerald-300' : diff >= -2 ? 'text-amber-300' : 'text-red-300')}>
              ({diff >= 0 ? `+${diff}` : diff} vs ideal)
            </span>
          ) : null}
        </span>
        <span className={hud.has_idle ? 'font-semibold text-amber-300' : 'text-foreground/70'}>
          {hud.has_idle === null ? 'Ociosos —' : hud.has_idle ? 'Hay ociosos' : 'Sin ociosos'}
        </span>
        {tcIdleSeconds === undefined ? null : (
          <span className={cn('tabular-nums', tcIdleSeconds !== null && tcIdleSeconds >= 30 ? 'font-semibold text-red-300' : 'text-foreground/70')}>
          {tcIdleSeconds === null
            ? 'Centro urbano —'
            : tcIdleSeconds < 5
              ? 'Centro urbano produciendo'
              : `Último aldeano hace ${Math.floor(tcIdleSeconds)} s`}
          </span>
        )}
      </div>
      {missing ? (
        <p className="text-[11px] text-foreground/50">
          Algunos números todavía no los conoce (—). Enseñáselos en la app: Configuración → Lectura de la partida.
        </p>
      ) : null}
    </div>
  )
}
