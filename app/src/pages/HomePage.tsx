import { ArrowRight, MonitorUp } from 'lucide-react'
import { useEffect, useState } from 'react'

import { useApp } from '@/app/appState'
import { pageInfo, type PageId } from '@/app/navigation'
import { BrandMark } from '@/components/BrandMark'
import { LiveMatchCard } from '@/components/LiveMatchCard'
import { CivLabel } from '@/components/ReportView'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CivIcon } from '@/components/coach/GameIcon'
import { civByKey, iconUrl } from '@/coach/gameData'
import { fetchUnknownDigits, type UnknownDigits } from '@/coach/hud'
import { isDesktop, openOverlay } from '@/coach/native'
import { useOverlaySettings, useSelection } from '@/coach/store'
import { chosenStrategy } from '@/coach/strategies'
import { timeline, formatClock as formatIdeal } from '@/coach/timing'
import { formatClock, formatDate } from '@/lib/format'
import { mainPlayer, useHistory } from '@/lib/history'

function NextGame() {
  const { go } = useApp()
  const [selection] = useSelection()
  const civ = civByKey(selection.civ)
  const rival = civByKey(selection.rival)
  const build = chosenStrategy(civ, selection.build)
  const feudal = civ && build ? timeline(build.build, civ.start_villagers).find((s) => s.tc === 'feudal_age') : undefined

  return (
    <Card className="bg-gradient-to-br from-primary/15 via-card to-card md:col-span-2">
      <CardHeader>
        <CardTitle>Tu próxima partida</CardTitle>
        <CardDescription>Lo que va a seguir el overlay.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-4">
        {civ ? (
          <div className="flex min-w-0 items-center gap-4">
            <CivIcon civ={civ} className="size-16 ring-2 ring-primary/50" />
            <div className="min-w-0">
              <div className="font-heading text-2xl font-semibold tracking-wide">{civ.name}</div>
              <div className="text-sm">{build ? build.name : 'Sin estrategia elegida'}</div>
              <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
                {rival ? <span>Rival: {rival.name}</span> : <span>Sin rival elegido</span>}
                {feudal ? <span>· Clic a Feudal ideal {formatIdeal(feudal.idealSeconds)}</span> : null}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Elegí tu civilización y una estrategia para empezar.</p>
        )}
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => go('strategies')}>
            {civ ? 'Cambiar' : 'Elegir civilización'}
          </Button>
          <Button onClick={() => void openOverlay()} disabled={!civ}>
            <MonitorUp data-icon="inline-start" />
            {isDesktop ? 'Abrir overlay' : 'Vista previa'}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function LastMatch() {
  const { go, analysis } = useApp()
  const entries = useHistory()
  const last = entries[0]
  const me = last ? mainPlayer(last.report) : undefined
  return (
    <Card>
      <CardHeader>
        <CardTitle>Última partida analizada</CardTitle>
        {last ? (
          <CardAction>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                analysis.open(last)
              }}
            >
              Ver informe
              <ArrowRight data-icon="inline-end" />
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {last && me ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{me.name}</span>
              <CivLabel name={me.civilization} className="text-sm text-muted-foreground" />
              {me.winner === null ? null : me.winner ? (
                <Badge className="bg-emerald-600/80 text-white">Ganó</Badge>
              ) : (
                <Badge className="bg-red-700/80 text-white">Perdió</Badge>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                ['Duración', formatClock(last.report.match.duration_s)],
                ['Feudal', formatClock(me.ages.feudal.reached_s)],
                ['Castillos', formatClock(me.ages.castle.reached_s)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-muted/50 p-2">
                  <div className="text-[11px] text-muted-foreground">{label}</div>
                  <div className="font-semibold tabular-nums">{value}</div>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {last.report.match.map} · {formatDate(last.report.match.played_at ?? last.analyzedAt)}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3 text-sm text-muted-foreground">
            <p>Todavía no analizaste ninguna partida.</p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => go('analyze')}>
                Subir replay
              </Button>
              <Button size="sm" variant="outline" onClick={() => go('players')}>
                Buscar jugador
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function ReadingStatus() {
  const { go, core } = useApp()
  const [settings] = useOverlaySettings()
  const [digits, setDigits] = useState<UnknownDigits | null>(null)

  useEffect(() => {
    if (core !== 'ready') return
    let cancelled = false
    fetchUnknownDigits()
      .then((result) => {
        if (!cancelled) setDigits(result)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [core])

  const pending = digits?.groups.length ?? 0
  return (
    <Card>
      <CardHeader>
        <CardTitle>Lectura de la partida</CardTitle>
        <CardAction>
          <Button size="sm" variant="ghost" onClick={() => {
              go('settings')
              window.setTimeout(() => document.getElementById('lectura')?.scrollIntoView({ behavior: 'smooth' }), 50)
            }}>
            Ver
            <ArrowRight data-icon="inline-end" />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        <div className="flex items-center gap-2">
          <span className={settings.readGame ? 'size-2 rounded-full bg-emerald-400' : 'size-2 rounded-full bg-muted-foreground'} />
          {settings.readGame ? 'Activada: el overlay lee el reloj y la barra del juego.' : 'Desactivada en Overlay y avisos.'}
        </div>
        {digits ? (
          pending > 0 ? (
            <p className="text-primary">
              Hay {pending} {pending === 1 ? 'número' : 'números'} para enseñarle.
            </p>
          ) : (
            <p className="text-muted-foreground">No hay números pendientes de aprender.</p>
          )
        ) : null}
      </CardContent>
    </Card>
  )
}

const SHORTCUTS: PageId[] = ['strategies', 'overlay', 'analyze', 'players', 'history', 'settings']

function Shortcuts() {
  const { go } = useApp()
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:col-span-2 lg:grid-cols-6">
      {SHORTCUTS.map((id) => {
        const page = pageInfo(id)
        return (
          <button
            key={id}
            type="button"
            onClick={() => go(id)}
            className="group flex flex-col items-center gap-2 rounded-xl border bg-card bg-gradient-to-b from-primary/[0.06] to-transparent p-3 text-center text-sm shadow-[inset_0_1px_0_rgb(255_226_170/0.06)] transition-all hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-[0_10px_24px_-12px_rgb(0_0_0/0.8)]"
          >
            <img
              src={iconUrl(page.icon)}
              alt=""
              className="size-11 rounded-md ring-1 ring-primary/30 transition-transform group-hover:scale-105"
              draggable={false}
            />
            <span className="leading-tight font-medium">{page.title}</span>
          </button>
        )
      })}
    </div>
  )
}

function Hero() {
  const { version } = useApp()
  return (
    <section className="relative overflow-hidden rounded-2xl border border-primary/30 bg-gradient-to-br from-[#3b2715] via-[#24180e] to-[#170f09] px-6 py-5 shadow-[inset_0_1px_0_rgb(255_226_170/0.1),0_16px_40px_-20px_rgb(0_0_0/0.9)] md:col-span-2">
      <BrandMark className="pointer-events-none absolute -top-6 -right-4 size-48 text-primary/[0.07]" />
      <div className="relative flex items-center gap-4">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl border border-primary/50 bg-gradient-to-b from-[#4a3219] to-[#24180d] shadow-[inset_0_1px_0_rgb(255_220_150/0.2)]">
          <BrandMark className="size-8 text-primary" />
        </span>
        <div className="min-w-0">
          <h2 className="font-heading text-2xl font-semibold tracking-wide text-primary">AoE2 Trainer</h2>
          <p className="text-sm text-muted-foreground">
            Coach en vivo, lectura de la partida y análisis de replays para Age of Empires II.
            {version ? ` Versión ${version}.` : ''}
          </p>
        </div>
      </div>
    </section>
  )
}

export function HomePage() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Hero />
      <LiveMatchCard />
      <NextGame />
      <LastMatch />
      <ReadingStatus />
      <Shortcuts />
    </div>
  )
}
