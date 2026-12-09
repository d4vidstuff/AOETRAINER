import { CircleAlert, Swords } from 'lucide-react'

import { useApp } from '@/app/appState'
import { AppProvider } from '@/app/context'
import { SocialProvider } from '@/app/social'
import { pageInfo, type PageId } from '@/app/navigation'
import { AppSidebar } from '@/components/AppSidebar'
import { UpdateButton, UpdateNotice } from '@/components/UpdateNotice'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { iconUrl } from '@/coach/gameData'
import { cn } from '@/lib/utils'
import { AnalyzePage } from '@/pages/AnalyzePage'
import { CoachAiPage } from '@/pages/CoachAiPage'
import { HistoryPage } from '@/pages/HistoryPage'
import { FriendsPage } from '@/pages/FriendsPage'
import { HomePage } from '@/pages/HomePage'
import { MetaPage } from '@/pages/MetaPage'
import { OverlayPage } from '@/pages/OverlayPage'
import { PlayersPage } from '@/pages/PlayersPage'
import { ProfilePage } from '@/pages/ProfilePage'
import { DesktopNotifications } from '@/components/DesktopNotifications'
import { LiveMatchCard } from '@/components/LiveMatchCard'
import { PracticePage } from '@/pages/PracticePage'
import { ProgressPage } from '@/pages/ProgressPage'
import { ReportsPage } from '@/pages/ReportsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { StrategiesPage } from '@/pages/StrategiesPage'

const PAGE_COMPONENTS: Record<PageId, () => React.JSX.Element> = {
  home: HomePage,
  strategies: StrategiesPage,
  meta: MetaPage,
  overlay: OverlayPage,
  analyze: AnalyzePage,
  'coach-ai': CoachAiPage,
  players: PlayersPage,
  history: HistoryPage,
  reports: ReportsPage,
  progress: ProgressPage,
  practice: PracticePage,
  profile: ProfilePage,
  friends: FriendsPage,
  settings: SettingsPage,
}

function CoreOffline() {
  const { core, retryCore } = useApp()
  if (core !== 'offline') return null
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertTitle>No se pudo iniciar el núcleo de análisis</AlertTitle>
      <AlertDescription>
        <p>
          El análisis de replays, la búsqueda de jugadores y la lectura de la partida no van a funcionar. Cerrá y volvé a
          abrir la app; si sigue fallando, revisá el registro en %LOCALAPPDATA%\AOETRAINER\logs.
        </p>
        <Button variant="outline" size="sm" className="mt-2" onClick={() => void retryCore()}>
          Reintentar
        </Button>
      </AlertDescription>
    </Alert>
  )
}

/** Aviso cuando se analizó sola una partida tuya. */
function AutoReplayNotice() {
  const { autoReplays, analysis } = useApp()
  const notice = autoReplays.notice
  if (!notice) return null
  const { report } = notice.entry
  const result = notice.won === true ? 'ganada' : notice.won === false ? 'perdida' : null
  return (
    <Alert>
      <Swords />
      <AlertTitle>Analicé tu última partida</AlertTitle>
      <AlertDescription>
        <p>
          {report.match.map ?? 'Partida'}
          {result ? `, ${result}` : ''}. Quedó en el Historial.
        </p>
        <div className="mt-2 flex gap-2">
          <Button
            size="sm"
            onClick={() => {
              analysis.open(notice.entry)
              autoReplays.dismiss()
            }}
          >
            Ver informe
          </Button>
          <Button size="sm" variant="ghost" onClick={autoReplays.dismiss}>
            Cerrar
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  )
}

function Shell() {
  const { page, updater } = useApp()
  const info = pageInfo(page)
  const Page = PAGE_COMPONENTS[page]
  // El chat ocupa todo el alto y se desplaza por dentro.
  const fill = page === 'coach-ai'
  return (
    <SidebarProvider className="h-svh overflow-hidden bg-transparent">
      <AppSidebar />
      <SidebarInset className="min-w-0 overflow-hidden bg-transparent">
        <header className="relative flex shrink-0 items-center justify-between gap-4 bg-background/80 px-6 py-3 backdrop-blur">
          <div className="gold-rule absolute inset-x-0 bottom-0" />
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={iconUrl(info.icon)}
              alt=""
              className="size-10 shrink-0 rounded-lg ring-1 ring-primary/50 shadow-[0_4px_12px_-4px_rgb(0_0_0/0.8)]"
              draggable={false}
            />
            <div className="min-w-0">
              <h1 className="truncate font-heading text-lg font-semibold tracking-wide text-primary">{info.title}</h1>
              <p className="truncate text-sm text-muted-foreground">{info.description}</p>
            </div>
          </div>
          <UpdateButton updater={updater} />
        </header>
        <main id="main-content" className={cn('min-h-0 flex-1', fill ? 'overflow-hidden' : 'overflow-y-auto')}>
          <div className={cn('mx-auto flex w-full max-w-6xl flex-col gap-4 px-6', fill ? 'h-full py-4' : 'py-5')}>
            <CoreOffline />
            <AutoReplayNotice />
            {page === 'home' ? null : <LiveMatchCard compact />}
            {fill ? (
              <div className="min-h-0 flex-1">
                <Page />
              </div>
            ) : (
              <Page />
            )}
          </div>
        </main>
      </SidebarInset>
      <UpdateNotice updater={updater} />
      <DesktopNotifications />
    </SidebarProvider>
  )
}

export default function App() {
  return (
    <AppProvider>
      <SocialProvider>
        <TooltipProvider>
          <Shell />
        </TooltipProvider>
      </SocialProvider>
    </AppProvider>
  )
}
