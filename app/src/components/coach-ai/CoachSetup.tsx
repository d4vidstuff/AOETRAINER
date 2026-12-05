import { CircleCheck, CircleX, Download, LoaderCircle, Play, Wand2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  controlDownload,
  createCoachModel,
  startDownload,
  startOllama,
  type CoachStatus,
  type DownloadName,
} from '@/lib/coachApi'

import { DownloadControls, LimitSelect } from './DownloadControls'

function Row({ ok, title, detail, children }: { ok: boolean | null; title: string; detail: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-b pb-3 last:border-b-0 last:pb-0">
      <div className="flex items-start gap-2.5">
        {ok === null ? (
          <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin text-muted-foreground" />
        ) : ok ? (
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-400" />
        ) : (
          <CircleX className="mt-0.5 size-4 shrink-0 text-amber-400" />
        )}
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">{title}</div>
          <div className="text-xs text-muted-foreground">{detail}</div>
        </div>
      </div>
      {children ? <div className="pl-6.5">{children}</div> : null}
    </div>
  )
}

function Confirm({
  label,
  question,
  icon,
  disabled,
  onConfirm,
  limit,
  onLimit,
  id,
}: {
  label: string
  question: string
  icon: ReactNode
  disabled?: boolean
  onConfirm: () => void
  limit: number | null
  onLimit: (v: number | null) => void
  id: string
}) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <Button size="sm" disabled={disabled} onClick={() => setAsking(true)}>
        {icon}
        {label}
      </Button>
    )
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3 text-xs">
      <p>{question}</p>
      <LimitSelect id={id} value={limit} onChange={onLimit} />
      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={() => {
            setAsking(false)
            onConfirm()
          }}
        >
          Sí, descargar
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

/** Lo que hace falta para usar el coach: VRAM, Ollama y el modelo aoe2-coach. */
export function CoachSetup({ status, onChange }: { status: CoachStatus | null; onChange: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [limit, setLimit] = useState<number | null>(null)

  async function run(task: () => Promise<unknown>) {
    setError(null)
    setBusy(true)
    try {
      await task()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(false)
      onChange()
    }
  }

  const control = (name: DownloadName) => ({
    onPause: () => void run(() => controlDownload(name, 'pause')),
    onResume: () => void run(() => controlDownload(name, 'resume')),
    onCancel: () => void run(() => controlDownload(name, 'cancel')),
    onLimit: (kbps: number | null) => void run(() => controlDownload(name, 'limit', kbps)),
  })

  if (!status) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
          Revisando Ollama y tu placa de video…
        </CardContent>
      </Card>
    )
  }

  const { vram, ollama, model, jobs } = status
  const installer = jobs.installer
  const modelJob = jobs.model
  const modelBusy = modelJob && ['downloading', 'paused', 'finishing'].includes(modelJob.state)
  const installerBusy = installer && ['downloading', 'paused', 'finishing'].includes(installer.state)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Coach con IA</CardTitle>
        <CardDescription>
          Usa Qwen 3 4B ({model.base}) en tu PC con Ollama. El modelo se guarda aparte del trainer y no sale nada a internet al
          chatear.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Row
          ok={vram.enough}
          title={vram.best ? `${vram.best.name}: ${vram.best.vram_gb.toString().replace('.', ',')} GB de VRAM` : 'No se detectó una placa de video'}
          detail={
            vram.enough
              ? `Alcanza para el coach (pide ${vram.required_gb} GB o más).`
              : `Para descargar el modelo hacen falta ${vram.required_gb} GB de VRAM o más.${model.coach_ready ? ' Como ya lo tenés instalado, lo podés usar igual, pero va a ir lento.' : ''}`
          }
        />

        <Row
          ok={ollama.running}
          title={ollama.running ? `Ollama ${ollama.version ?? ''} funcionando` : ollama.installed ? 'Ollama instalado pero cerrado' : 'Ollama no está instalado'}
          detail={
            ollama.running
              ? 'Es el programa que corre el modelo en tu PC.'
              : ollama.installed
                ? 'Lo puedo abrir en segundo plano.'
                : 'Es gratuito y oficial (ollama.com). El instalador pesa alrededor de 1 GB.'
          }
        >
          {installer && (installerBusy || installer.state === 'error' || installer.state === 'cancelled') ? (
            <DownloadControls job={installer} {...control('installer')} />
          ) : null}
          {installer?.state === 'done' && !ollama.installed ? (
            <p className="text-xs text-primary">Se abrió el instalador de Ollama: seguí sus pasos y volvé acá.</p>
          ) : null}
          {!ollama.installed && !installerBusy ? (
            <Confirm
              id="limit-installer-new"
              label="Descargar e instalar Ollama"
              question="Se descarga el instalador oficial de Ollama desde GitHub (verificado con SHA-256) y se abre al terminar. ¿Seguimos?"
              icon={<Download data-icon="inline-start" />}
              disabled={busy}
              limit={limit}
              onLimit={setLimit}
              onConfirm={() => void run(() => startDownload('installer', limit))}
            />
          ) : null}
          {ollama.installed && !ollama.running ? (
            <Button size="sm" disabled={busy} onClick={() => void run(startOllama)}>
              <Play data-icon="inline-start" />
              Abrir Ollama
            </Button>
          ) : null}
        </Row>

        <Row
          ok={model.coach_ready}
          title={model.coach_ready ? 'Modelo aoe2-coach listo' : model.base_ready ? 'Falta crear aoe2-coach' : 'Falta descargar el modelo'}
          detail={
            model.coach_ready
              ? 'Qwen 3 4B con el prompt y los parámetros del coach.'
              : model.base_ready
                ? 'Qwen 3 4B ya está descargado: solo falta aplicarle la configuración del coach.'
                : 'Qwen 3 4B ocupa unos 2,5 GB. Después se crea aoe2-coach con la configuración del coach.'
          }
        >
          {modelJob && (modelBusy || modelJob.state === 'error' || modelJob.state === 'cancelled') ? (
            <DownloadControls job={modelJob} {...control('model')} />
          ) : null}
          {!model.coach_ready && model.base_ready && ollama.running ? (
            <Button size="sm" disabled={busy} onClick={() => void run(createCoachModel)}>
              <Wand2 data-icon="inline-start" />
              Crear aoe2-coach
            </Button>
          ) : null}
          {!model.coach_ready && !model.base_ready && !modelBusy ? (
            <Confirm
              id="limit-model-new"
              label="Descargar el modelo (2,5 GB)"
              question="Se descarga Qwen 3 4B del registro oficial de Ollama (cada archivo verificado con SHA-256). Podés pausar, detener o limitar la velocidad."
              icon={<Download data-icon="inline-start" />}
              disabled={busy || !vram.enough || !ollama.running}
              limit={limit}
              onLimit={setLimit}
              onConfirm={() => void run(() => startDownload('model', limit))}
            />
          ) : null}
          {!model.coach_ready && !model.base_ready && !vram.enough ? (
            <p className="text-xs text-amber-300">Tu placa de video no llega a 8 GB de VRAM: la descarga está desactivada.</p>
          ) : null}
          {!model.coach_ready && !ollama.running && vram.enough ? (
            <p className="text-xs text-muted-foreground">Primero instalá o abrí Ollama.</p>
          ) : null}
        </Row>

        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </CardContent>
    </Card>
  )
}
