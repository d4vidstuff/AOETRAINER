import { Search, Star, X } from 'lucide-react'
import { useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { FILTER_TAGS, filterCivs, TAG_LABELS } from '@/coach/civFilter'
import { civByKey, civs, type Civ, type CivTag } from '@/coach/gameData'
import { cn } from '@/lib/utils'

import { CivIcon } from './GameIcon'

interface Props {
  selected: string | null
  favorites: string[]
  recents: string[]
  onSelect: (key: string) => void
  onToggleFavorite: (key: string) => void
}

function CivButton({
  civ,
  selected,
  favorite,
  onSelect,
  onToggleFavorite,
}: {
  civ: Civ
  selected: boolean
  favorite: boolean
  onSelect: () => void
  onToggleFavorite: () => void
}) {
  return (
    <div
      className={cn(
        'group relative flex items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 transition-colors hover:border-border hover:bg-accent/60',
        selected && 'border-primary/60 bg-primary/10 hover:bg-primary/15',
      )}
    >
      <button type="button" onClick={onSelect} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-pressed={selected}>
        <CivIcon civ={civ} className="size-8" />
        <span className="min-w-0 truncate text-sm leading-tight">{civ.name}</span>
      </button>
      <button
        type="button"
        onClick={onToggleFavorite}
        aria-label={favorite ? `Quitar ${civ.name} de favoritas` : `Marcar ${civ.name} como favorita`}
        className={cn(
          'shrink-0 rounded p-0.5 text-muted-foreground transition-opacity hover:text-primary',
          favorite ? 'text-primary opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
        )}
      >
        <Star className={cn('size-4', favorite && 'fill-current')} />
      </button>
    </div>
  )
}

/** Selector rápido: buscador, filtro por tipo, favoritas y recientes. */
export function CivPicker({ selected, favorites, recents, onSelect, onToggleFavorite }: Props) {
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState<CivTag | null>(null)
  const filtered = useMemo(() => filterCivs(civs, query, tag), [query, tag])
  const searching = query.trim() !== '' || tag !== null

  const quick = useMemo(() => {
    const keys = [...favorites, ...recents.filter((k) => !favorites.includes(k))]
    return keys.map((k) => civByKey(k)).filter((c): c is Civ => c !== null)
  }, [favorites, recents])

  const renderCiv = (civ: Civ) => (
    <CivButton
      key={civ.key}
      civ={civ}
      selected={selected === civ.key}
      favorite={favorites.includes(civ.key)}
      onSelect={() => onSelect(civ.key)}
      onToggleFavorite={() => onToggleFavorite(civ.key)}
    />
  )

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && filtered.length > 0) onSelect(filtered[0].key)
            if (event.key === 'Escape') setQuery('')
          }}
          placeholder="Buscar (Enter elige la primera)"
          aria-label="Buscar civilización"
          className="pl-8"
        />
        {query ? (
          <button
            type="button"
            className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            onClick={() => setQuery('')}
            aria-label="Borrar búsqueda"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1">
        {FILTER_TAGS.map((t) => (
          <Button
            key={t}
            size="xs"
            variant={tag === t ? 'default' : 'outline'}
            className="h-6 rounded-full px-2 text-[11px]"
            onClick={() => setTag(tag === t ? null : t)}
            aria-pressed={tag === t}
          >
            {TAG_LABELS[t]}
          </Button>
        ))}
      </div>

      <ScrollArea className="h-[min(560px,calc(100svh-330px))] pr-2">
        {!searching && quick.length > 0 ? (
          <section className="mb-3">
            <h3 className="mb-1 px-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              Favoritas y recientes
            </h3>
            <div className="grid gap-0.5">{quick.map(renderCiv)}</div>
          </section>
        ) : null}
        <section>
          {!searching ? (
            <h3 className="mb-1 px-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              Todas ({civs.length})
            </h3>
          ) : null}
          {filtered.length > 0 ? (
            <div className="grid gap-0.5">{filtered.map(renderCiv)}</div>
          ) : (
            <p className="px-1 py-6 text-center text-sm text-muted-foreground">Ninguna civilización coincide.</p>
          )}
        </section>
      </ScrollArea>
    </div>
  )
}
