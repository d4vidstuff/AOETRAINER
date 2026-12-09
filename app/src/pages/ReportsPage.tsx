import { Bot, CircleAlert, FileSearch, History, LoaderCircle, Search, Upload, X } from 'lucide-react'

import { useApp, type ReportTab } from '@/app/appState'
import { ReportView } from '@/components/ReportView'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { tabTitle } from '@/lib/reportTabs'
import { cn } from '@/lib/utils'

function TabButton({ tab, active, onSelect, onClose }: { tab: ReportTab; active: boolean; onSelect: () => void; onClose: () => void }) {
  return (
    <div
      role="tab"
      aria-selected={active}
      className={cn(
        'group flex max-w-64 shrink-0 items-center gap-1 rounded-t-lg border border-b-0 pr-1 text-sm',
        active ? 'border-primary/50 bg-card text-foreground' : 'border-transparent bg-muted/40 text-muted-foreground hover:text-foreground',
      )}
    >
      <button type="button" onClick={onSelect} title={tab.label} className="flex min-w-0 items-center gap-1.5 py-1.5 pl-3 text-left">
        {tab.status === 'loading' ? <LoaderCircle className="size-3.5 shrink-0 animate-spin text-primary" /> : null}
        {tab.status === 'error' ? <CircleAlert className="size-3.5 shrink-0 text-destructive" /> : null}
        <span className="truncate">{tabTitle(tab)}</span>
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label={`Cerrar ${tabTitle(tab)}`}
        className="inline-flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}

function Empty() {
  const { go } = useApp()
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
        <FileSearch className="size-10 text-primary" />
        <div className="flex flex-col gap-1">
          <p className="font-heading text-lg font-semibold">No hay informes abiertos</p>
          <p className="text-sm text-muted-foreground">
            Cada partida que analices o abras del historial aparece acá, en su propia pestaña.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => go('analyze')}>
            <Upload data-icon="inline-start" />
            Analizar una replay
          </Button>
          <Button variant="outline" onClick={() => go('players')}>
            <Search data-icon="inline-start" />
            Buscar partidas
          </Button>
          <Button variant="outline" onClick={() => go('history')}>
            <History data-icon="inline-start" />
            Historial
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

export function ReportsPage() {
  const { analysis, askCoach } = useApp()
  const { tabs, activeTab, selectTab, closeTab } = analysis
  if (tabs.length === 0) return <Empty />
  const tab = tabs.find((t) => t.id === activeTab) ?? tabs[tabs.length - 1]

  return (
    <div className="flex flex-col">
      <div role="tablist" aria-label="Informes abiertos" className="flex gap-1 overflow-x-auto border-b border-primary/30">
        {tabs.map((t) => (
          <TabButton key={t.id} tab={t} active={t.id === tab.id} onSelect={() => selectTab(t.id)} onClose={() => closeTab(t.id)} />
        ))}
      </div>
      <div role="tabpanel" className="flex flex-col gap-3 pt-4">
        {tab.status === 'loading' ? (
          <div className="flex flex-col gap-4" aria-busy>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" /> Analizando {tab.label}… (bajar la replay puede tardar unos segundos)
            </p>
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : null}

        {tab.status === 'error' ? (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>No se pudo analizar la partida</AlertTitle>
            <AlertDescription>
              <p>{tab.error}</p>
              <p className="text-xs">{tab.label}</p>
            </AlertDescription>
          </Alert>
        ) : null}

        {tab.status === 'ready' && tab.report ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">{tab.label}</span> ·{' '}
                {tab.own ? 'guardado en el historial' : 'partida de otro jugador, no se guarda en tu historial'}
              </p>
              <div className="flex items-center gap-1">
                <Button variant="outline" size="sm" onClick={() => askCoach({ report: tab.report!, label: tab.label, own: tab.own })}>
                  <Bot data-icon="inline-start" />
                  Preguntar al coach
                </Button>
                <Button variant="ghost" size="sm" onClick={() => closeTab(tab.id)}>
                  <X data-icon="inline-start" />
                  Cerrar
                </Button>
              </div>
            </div>
            <ReportView key={tab.id} report={tab.report} own={tab.own} />
          </>
        ) : null}
      </div>
    </div>
  )
}
