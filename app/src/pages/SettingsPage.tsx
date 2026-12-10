import { ExternalLink, RefreshCw, RotateCcw, Trash2, UserRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { useState } from 'react'

import { useApp } from '@/app/appState'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { GameSection, ToggleRow } from '@/components/coach/OverlaySettingsForm'
import { AppearanceCard } from '@/components/theme/AppearanceCard'
import { ReadingSettings } from '@/components/coach/ReadingTest'
import { SoundPicker } from '@/components/coach/SoundPicker'
import { VoicePicker } from '@/components/coach/VoicePicker'
import { gameData } from '@/coach/gameData'
import { openExternal } from '@/coach/native'
import { DEFAULT_ACCOUNT, DEFAULT_SETTINGS, useAccount, useOverlaySettings } from '@/coach/store'
import { FilterSelect } from '@/components/search/Filters'
import { ProfileSearch } from '@/components/search/ProfileSearch'
import { clearHistory, useHistory } from '@/lib/history'
import { notifyDesktop, useNotificationSettings } from '@/lib/notify'
import { COUNTRIES, countryName, guessCountry } from '@/lib/search'

const REPO = 'https://github.com/d4vidstuff/AOETRAINER'

function ConfirmButton({
  label,
  confirmLabel,
  icon,
  onConfirm,
}: {
  label: string
  confirmLabel: string
  icon: ReactNode
  onConfirm: () => void
}) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <Button size="sm" variant="outline" onClick={() => setAsking(true)}>
        {icon}
        {label}
      </Button>
    )
  }
  return (
    <span className="flex gap-2">
      <Button
        size="sm"
        variant="destructive"
        onClick={() => {
          onConfirm()
          setAsking(false)
        }}
      >
        {confirmLabel}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
        Cancelar
      </Button>
    </span>
  )
}

export function SettingsPage() {
  const { version, updater, core, autoReplays } = useApp()
  const [settings, setSettings] = useOverlaySettings()
  const history = useHistory()
  const [account, setAccount] = useAccount()
  const [notifications, setNotifications] = useNotificationSettings()

  return (
    <div className="flex flex-col gap-4">
      <AppearanceCard />
      <div className="columns-1 gap-4 md:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
      <Card>
        <CardHeader>
          <CardTitle>Juego</CardTitle>
          <CardDescription>Velocidad y margen con el que el coach compara tus tiempos.</CardDescription>
        </CardHeader>
        <CardContent>
          <GameSection settings={settings} onChange={setSettings} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Voz y sonidos</CardTitle>
          <CardDescription>
            Daniela y Ryan vienen grabadas con la app. La voz de Windows usa la que tengas instalada en español.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <ToggleRow
            id="settings-voice"
            label="Avisos con voz"
            checked={settings.voice}
            onChange={(voice) => setSettings({ ...settings, voice })}
          />
          <VoicePicker settings={settings} onChange={setSettings} />
          <div className="border-t pt-3">
            <SoundPicker settings={settings} onChange={setSettings} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Avisos de Windows</CardTitle>
          <CardDescription>
            Aparecen cuando la app está minimizada o detrás de otra ventana. Mientras jugás, Windows puede guardarlos
            para después (Asistente de concentración).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <ToggleRow
            id="settings-notify-social"
            label="Mensajes, solicitudes de amistad e invitaciones a salas"
            checked={notifications.social}
            onChange={(social) => setNotifications({ ...notifications, social })}
          />
          <ToggleRow
            id="settings-notify-match"
            label="Al empezar una partida tuya: quién es tu rival"
            checked={notifications.liveMatch}
            onChange={(liveMatch) => setNotifications({ ...notifications, liveMatch })}
          />
          <div>
            <Button size="sm" variant="outline" onClick={() => void notifyDesktop('AoE2 Trainer', 'Así se ven los avisos.')}>
              Probar un aviso
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tu cuenta</CardTitle>
          <CardDescription>Para “Mis partidas” y el top de tu país en Buscar partidas.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          {account.profileId ? (
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <UserRound className="size-4 text-primary" />
                <strong>{account.name}</strong>
                <span className="text-muted-foreground">ID {account.profileId}</span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => setAccount({ ...DEFAULT_ACCOUNT, country: account.country })}>
                Quitar
              </Button>
            </div>
          ) : (
            <ProfileSearch
              disabled={core !== 'ready'}
              actionLabel="Soy yo"
              onPick={(profile) =>
                setAccount({ profileId: profile.profile_id, name: profile.name, country: profile.country ?? account.country })
              }
            />
          )}
          {account.profileId ? (
            <ToggleRow
              id="auto-replays"
              label="Analizar mis partidas solas"
              description="Cada 3 minutos mira si terminaste una partida, baja la replay, la analiza y la guarda en el Historial."
              checked={autoReplays.enabled}
              onChange={autoReplays.setEnabled}
            />
          ) : null}
          <FilterSelect
            id="settings-country"
            label="Tu país"
            className="flex flex-col gap-1"
            value={account.country ?? guessCountry() ?? 'ar'}
            onChange={(country) => setAccount({ ...account, country })}
            options={COUNTRIES.map((code) => ({ value: code, label: countryName(code) })).sort((a, b) => a.label.localeCompare(b.label, 'es'))}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Actualizaciones</CardTitle>
          <CardDescription>Al abrir la app se busca una versión nueva y aparece un aviso si la hay.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span>
              Versión instalada: <strong>{version ? `v${version}` : 'desarrollo'}</strong>
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={!updater.supported || updater.phase === 'checking' || updater.phase === 'downloading'}
              onClick={() => (updater.status?.available ? updater.showNotice() : void updater.check(true))}
            >
              <RefreshCw data-icon="inline-start" className={updater.phase === 'checking' ? 'animate-spin' : undefined} />
              {updater.status?.available
                ? `Actualizar a v${updater.status.latestVersion}`
                : updater.phase === 'current'
                  ? 'Estás al día'
                  : 'Buscar actualizaciones'}
            </Button>
          </div>
          <Button size="sm" variant="ghost" className="self-start" onClick={() => void openExternal(`${REPO}/releases`)}>
            <ExternalLink data-icon="inline-start" />
            Ver todas las versiones
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Datos guardados</CardTitle>
          <CardDescription>Todo queda en esta computadora.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span>Historial: {history.length} {history.length === 1 ? 'partida' : 'partidas'}</span>
            <ConfirmButton
              label="Borrar"
              confirmLabel="Sí, borrar historial"
              icon={<Trash2 data-icon="inline-start" />}
              onConfirm={clearHistory}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>Configuración del overlay</span>
            <ConfirmButton
              label="Restablecer"
              confirmLabel="Sí, restablecer"
              icon={<RotateCcw data-icon="inline-start" />}
              onConfirm={() => setSettings(DEFAULT_SETTINGS)}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Núcleo: {core === 'ready' ? 'funcionando' : core === 'starting' ? 'iniciando' : 'sin conexión'}. Registro en
            %LOCALAPPDATA%\AOETRAINER\logs.
          </p>
        </CardContent>
      </Card>

      </div>

      <section id="lectura" className="flex scroll-mt-4 flex-col gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold tracking-wide text-primary">Lectura de la partida</h2>
          <p className="text-sm text-muted-foreground">
            Cómo lee el overlay el reloj y la barra del juego, el diagnóstico si no la ve y los números que le faltan aprender.
          </p>
        </div>
        <ReadingSettings />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Acerca de</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
          <p>
            AoE2 Trainer es un asistente personal para Age of Empires II: Definitive Edition: coach en vivo con overlay y
            análisis de replays.
          </p>
          <p>
            Age of Empires II © Microsoft Corporation. AoE2 Trainer se creó bajo las{' '}
            <button
              type="button"
              className="text-primary underline-offset-2 hover:underline"
              onClick={() => void openExternal('https://www.xbox.com/en-US/developers/rules')}
            >
              Game Content Usage Rules
            </button>{' '}
            de Microsoft con recursos de Age of Empires II, y no está respaldado por Microsoft ni afiliado a ella. Datos e
            iconos: aoe2techtree ({gameData.source.commit.slice(0, 7)}).
          </p>
          <Button size="sm" variant="ghost" className="self-start" onClick={() => void openExternal(`${REPO}/blob/main/README.md`)}>
            <ExternalLink data-icon="inline-start" />
            Código en GitHub
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
