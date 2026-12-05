import { ArrowUpCircle, Check, CircleAlert, Download, ExternalLink, LoaderCircle, RefreshCw, X } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { formatDate } from '@/lib/format'
import { formatMegabytes, progressPercent, releaseNotes } from '@/lib/updates'
import type { Updater } from '@/lib/useUpdater'

/** Botón del encabezado: buscar actualizaciones o volver a mostrar el aviso. */
export function UpdateButton({ updater }: { updater: Updater }) {
  if (!updater.supported) return null
  const { phase, status } = updater

  if (status?.available && phase !== 'checking') {
    return (
      <Button variant="secondary" size="sm" onClick={updater.showNotice}>
        <ArrowUpCircle data-icon="inline-start" />
        Actualizar a v{status.latestVersion}
      </Button>
    )
  }
  if (phase === 'current') {
    return (
      <Button variant="ghost" size="sm" disabled>
        <Check data-icon="inline-start" />
        Estás al día
      </Button>
    )
  }
  return (
    <Button variant="ghost" size="sm" disabled={phase === 'checking'} onClick={() => void updater.check(true)}>
      <RefreshCw data-icon="inline-start" className={phase === 'checking' ? 'animate-spin' : undefined} />
      {phase === 'checking' ? 'Buscando…' : 'Buscar actualizaciones'}
    </Button>
  )
}

/** Aviso flotante que aparece al abrir la app cuando hay una versión nueva. */
export function UpdateNotice({ updater }: { updater: Updater }) {
  const { phase, status, progress, error } = updater
  if (!updater.supported || !updater.noticeOpen) return null
  const busy = phase === 'downloading' || phase === 'installing'
  const notes = status ? releaseNotes(status.notes) : []
  const hasBody = busy || (phase === 'available' && (notes.length > 0 || status?.canInstall === false))

  return (
    <Card
      role="status"
      aria-live="polite"
      className="fixed right-4 bottom-4 z-50 w-[22rem] max-w-[calc(100vw-2rem)] shadow-lg"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {phase === 'error' ? <CircleAlert className="size-4 text-destructive" /> : <ArrowUpCircle className="size-4" />}
          {phase === 'error'
            ? status?.available
              ? 'No se pudo actualizar'
              : 'No se pudo buscar actualizaciones'
            : 'Hay una versión nueva'}
          {status?.available && phase !== 'error' ? <Badge variant="secondary">v{status.latestVersion}</Badge> : null}
        </CardTitle>
        <CardDescription>
          {phase === 'error'
            ? error
            : status
              ? `Tenés la v${status.currentVersion}.${status.publishedAt ? ` La nueva salió el ${formatDate(status.publishedAt)}` : ''}`
              : null}
        </CardDescription>
        {!busy ? (
          <CardAction>
            <Button variant="ghost" size="icon" className="-mt-1 -mr-1 size-7" aria-label="Cerrar aviso" onClick={updater.dismiss}>
              <X />
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>

      {hasBody ? (
        <CardContent className="flex flex-col gap-3 text-sm">
          {phase === 'available' && notes.length > 0 ? (
            <div className="max-h-36 overflow-y-auto rounded-md bg-muted/50 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              {notes.map((line, index) => (
                <p key={index} className={line.trim() === '' ? 'h-2' : undefined}>
                  {line}
                </p>
              ))}
            </div>
          ) : null}

          {phase === 'available' && status && !status.canInstall ? (
            <p className="text-xs text-muted-foreground">
              Esta copia es la versión portable: descargá el .zip nuevo desde GitHub y reemplazá la carpeta.
            </p>
          ) : null}

          {phase === 'downloading' ? (
            <div className="flex flex-col gap-1.5">
              <Progress value={progress ? progressPercent(progress) : 0} aria-label="Progreso de la descarga" />
              <p className="text-xs text-muted-foreground">
                Descargando… {progress ? `${progressPercent(progress)} % (${formatMegabytes(progress.downloaded)} de ${formatMegabytes(progress.total)})` : ''}
              </p>
            </div>
          ) : null}

          {phase === 'installing' ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <LoaderCircle className="size-3.5 animate-spin" />
              Instalando. AoE2 Trainer se va a cerrar y volver a abrir solo.
            </p>
          ) : null}
        </CardContent>
      ) : null}

      {!busy ? (
        <CardFooter className="flex flex-wrap gap-2">
          {phase === 'available' && status?.canInstall ? (
            <>
              <Button size="sm" onClick={() => void updater.install()}>
                <Download data-icon="inline-start" />
                Actualizar ahora
                {status.downloadSize ? ` (${formatMegabytes(status.downloadSize)})` : ''}
              </Button>
              <Button size="sm" variant="ghost" onClick={updater.openReleasePage}>
                Ver novedades
              </Button>
            </>
          ) : null}

          {phase === 'available' && status && !status.canInstall ? (
            <Button size="sm" onClick={updater.openReleasePage}>
              <ExternalLink data-icon="inline-start" />
              Abrir la descarga
            </Button>
          ) : null}

          {phase === 'error' ? (
            <>
              <Button
                size="sm"
                onClick={() => void (status?.available && status.canInstall ? updater.install() : updater.check(true))}
              >
                <RefreshCw data-icon="inline-start" />
                Reintentar
              </Button>
              {status?.available ? (
                <Button size="sm" variant="ghost" onClick={updater.openReleasePage}>
                  <ExternalLink data-icon="inline-start" />
                  Descargar desde GitHub
                </Button>
              ) : null}
            </>
          ) : null}

          {phase === 'available' ? (
            <Button size="sm" variant="ghost" onClick={updater.dismiss}>
              Más tarde
            </Button>
          ) : null}
        </CardFooter>
      ) : null}
    </Card>
  )
}
