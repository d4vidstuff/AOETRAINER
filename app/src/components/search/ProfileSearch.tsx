import { BadgeCheck, LoaderCircle, Search } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { countryName, searchProfiles, type Profile } from '@/lib/search'

import { Flag } from './Flag'

/** Busca perfiles por nombre (no hace falta que sea exacto) y devuelve el elegido. */
export function ProfileSearch({
  disabled,
  actionLabel,
  placeholder = 'Nombre en el juego',
  onPick,
}: {
  disabled: boolean
  actionLabel: string
  placeholder?: string
  onPick: (profile: Profile) => void
}) {
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [results, setResults] = useState<Profile[] | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const name = query.trim()
    if (name.length < 3) {
      setError('Escribí al menos 3 letras.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      setResults(await searchProfiles(name))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <form className="flex gap-2" onSubmit={(event) => void submit(event)}>
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={placeholder}
          aria-label="Nombre del jugador"
          disabled={disabled}
          className="h-8"
        />
        <Button type="submit" size="sm" disabled={disabled || busy || !query.trim()}>
          {busy ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <Search data-icon="inline-start" />}
          Buscar
        </Button>
      </form>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      {results !== null && results.length === 0 ? <p className="text-xs text-muted-foreground">No encontré jugadores con ese nombre.</p> : null}
      {results && results.length > 0 ? (
        <ul className="flex max-h-64 flex-col overflow-y-auto rounded-lg border">
          {results.map((profile) => (
            <li key={profile.profile_id} className="flex items-center gap-2 border-b px-2.5 py-1.5 last:border-b-0">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 truncate text-sm">
                  <Flag code={profile.country} title={countryName(profile.country)} />
                  {profile.clan ? <span className="text-muted-foreground">[{profile.clan}]</span> : null}
                  <span className="truncate">{profile.name}</span>
                  {profile.verified ? <BadgeCheck className="size-3.5 text-primary" aria-label="Verificado" /> : null}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {countryName(profile.country)}
                  {profile.games ? ` · ${profile.games} partidas` : ''}
                  {profile.platform ? ` · ${profile.platform}` : ''}
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => {
                  onPick(profile)
                  setResults(null)
                }}
              >
                {actionLabel}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
