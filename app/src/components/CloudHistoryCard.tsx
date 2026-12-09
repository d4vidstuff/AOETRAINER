import { Cloud, CloudOff, Copy, Download, KeyRound, LoaderCircle, RotateCcw } from 'lucide-react'
import { useState } from 'react'

import { useApp } from '@/app/appState'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { CLOUD_LIMIT } from '@/lib/cloudHistory'

function RestoreForm() {
  const { cloud } = useApp()
  const [code, setCode] = useState('')
  const [working, setWorking] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const valid = code.replace(/[^0-9a-z]/gi, '').length === 16

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (!valid) return
        setWorking(true)
        setError(null)
        setResult(null)
        cloud
          .restore(code)
          .then(({ copied, added }) => {
            setResult(
              copied === 0 && added === 0
                ? 'Ese código es de esta misma cuenta, o ya tenías todas esas partidas.'
                : `Recuperé ${copied} partida${copied === 1 ? '' : 's'}; ${added} quedaron en el historial de esta computadora.`,
            )
            setCode('')
          })
          .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : String(caught)))
          .finally(() => setWorking(false))
      }}
    >
      <label htmlFor="restore-code" className="text-sm font-medium">
        ¿Tenés un código de recuperación de otra PC?
      </label>
      <div className="flex flex-wrap gap-2">
        <Input
          id="restore-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          autoComplete="off"
          spellCheck={false}
          className="w-56 font-mono uppercase"
        />
        <Button type="submit" variant="outline" disabled={!valid || working}>
          {working ? <LoaderCircle data-icon="inline-start" className="animate-spin" /> : <RotateCcw data-icon="inline-start" />}
          Recuperar
        </Button>
      </div>
      {result ? <p className="text-sm text-emerald-400">{result}</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </form>
  )
}

function BackupCode() {
  const { cloud } = useApp()
  const [code, setCode] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  if (code) {
    return (
      <Alert>
        <KeyRound />
        <AlertTitle>Tu código de recuperación</AlertTitle>
        <AlertDescription className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded bg-muted px-3 py-1.5 font-mono text-lg tracking-widest text-foreground">{code}</code>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(code).then(() => setCopied(true))
              }}
            >
              <Copy data-icon="inline-start" />
              {copied ? 'Copiado' : 'Copiar'}
            </Button>
          </div>
          <p>
            Guardalo en un lugar seguro: no se vuelve a mostrar. Con él, cualquiera puede copiar tu historial a su
            cuenta. Si lo perdés, generá otro (el anterior deja de servir).
          </p>
          <Button size="sm" variant="ghost" className="self-start" onClick={() => setCode(null)}>
            Listo, lo guardé
          </Button>
        </AlertDescription>
      </Alert>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      {asking ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Si ya tenías un código, deja de servir.</span>
          <Button
            size="sm"
            disabled={working}
            onClick={() => {
              setWorking(true)
              setError(null)
              cloud
                .backupCode()
                .then((value) => {
                  setCode(value)
                  setCopied(false)
                  setAsking(false)
                })
                .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : String(caught)))
                .finally(() => setWorking(false))
            }}
          >
            {working ? <LoaderCircle data-icon="inline-start" className="animate-spin" /> : null}
            Generar código
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
            Cancelar
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="outline" className="self-start" onClick={() => setAsking(true)}>
          <KeyRound data-icon="inline-start" />
          Código de recuperación
        </Button>
      )}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  )
}

/** Copia del historial en la nube: activar, código para otra PC y recuperar. */
export function CloudHistoryCard() {
  const { cloud } = useApp()
  const [downloading, setDownloading] = useState(false)
  const [downloaded, setDownloaded] = useState<number | null>(null)
  const on = cloud.settings.enabled

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {on ? <Cloud className="size-5 text-primary" /> : <CloudOff className="size-5 text-muted-foreground" />}
          Copia en la nube
        </CardTitle>
        <CardDescription>
          {on
            ? `Cada partida que analizás se guarda también en el servidor de AoE2 Trainer (hasta ${CLOUD_LIMIT}). Solo vos la ves.`
            : `Guardá tu historial en el servidor de AoE2 Trainer (hasta ${CLOUD_LIMIT} partidas) para no perderlo y llevarlo a otra PC con un código.`}
        </CardDescription>
        <CardAction>
          {on ? (
            <Button size="sm" variant="ghost" onClick={cloud.disable}>
              Desactivar
            </Button>
          ) : (
            <Button size="sm" onClick={cloud.enable}>
              <Cloud data-icon="inline-start" />
              Activar
            </Button>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {on ? (
          <>
            <p className="flex items-center gap-2 text-sm">
              {cloud.status === 'connecting' || cloud.status === 'syncing' ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" />
                  {cloud.status === 'connecting' ? 'Conectando…' : 'Subiendo partidas…'}
                </>
              ) : cloud.status === 'ready' ? (
                <>
                  {cloud.count ?? 0} partida{cloud.count === 1 ? '' : 's'} en la nube.
                  {cloud.count === 0 ? ' Se suben solas al analizar.' : ''}
                </>
              ) : null}
            </p>
            {cloud.status === 'error' && cloud.error ? (
              <Alert variant="destructive">
                <AlertTitle>No se pudo sincronizar</AlertTitle>
                <AlertDescription>{cloud.error} Se reintenta con la próxima partida.</AlertDescription>
              </Alert>
            ) : null}
            <div className="flex flex-wrap items-start gap-2">
              <BackupCode />
              <Button
                size="sm"
                variant="outline"
                disabled={downloading}
                onClick={() => {
                  setDownloading(true)
                  cloud
                    .download()
                    .then(setDownloaded)
                    .catch(() => setDownloaded(null))
                    .finally(() => setDownloading(false))
                }}
              >
                {downloading ? <LoaderCircle data-icon="inline-start" className="animate-spin" /> : <Download data-icon="inline-start" />}
                Traer de la nube
              </Button>
              {downloaded !== null ? (
                <span className="self-center text-sm text-muted-foreground">
                  {downloaded ? `${downloaded} partida${downloaded === 1 ? '' : 's'} nuevas en el historial.` : 'No faltaba ninguna.'}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              Borrar una partida del historial (o todo) la borra también de la nube.
            </p>
          </>
        ) : null}
        <RestoreForm />
      </CardContent>
    </Card>
  )
}
