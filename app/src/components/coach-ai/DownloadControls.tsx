import { Pause, Play, Square } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { formatBytes, formatEta, LIMIT_OPTIONS, type DownloadStatus } from '@/lib/coachApi'

export function LimitSelect({ value, onChange, id }: { value: number | null; onChange: (value: number | null) => void; id: string }) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-xs text-muted-foreground">
      Velocidad máxima
      <select
        id={id}
        value={value === null ? '' : String(value)}
        onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}
        className="h-7 rounded-md border border-input bg-background px-2 text-xs text-foreground"
      >
        {LIMIT_OPTIONS.map((option) => (
          <option key={option.label} value={option.value === null ? '' : String(option.value)}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

const STATE_LABELS: Record<DownloadStatus['state'], string> = {
  downloading: 'Descargando',
  paused: 'En pausa',
  finishing: 'Instalando',
  done: 'Listo',
  error: 'Error',
  cancelled: 'Detenida',
}

/** Progreso de una descarga con pausa, detener y límite de velocidad. */
export function DownloadControls({
  job,
  onPause,
  onResume,
  onCancel,
  onLimit,
}: {
  job: DownloadStatus
  onPause: () => void
  onResume: () => void
  onCancel: () => void
  onLimit: (kbps: number | null) => void
}) {
  const percent = job.total ? Math.min(100, (job.downloaded / job.total) * 100) : 0
  const active = job.state === 'downloading' || job.state === 'paused'
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium">{STATE_LABELS[job.state]}</span>
        <span className="text-muted-foreground tabular-nums">
          {formatBytes(job.downloaded)}
          {job.total ? ` de ${formatBytes(job.total)} · ${percent.toFixed(0)} %` : ''}
        </span>
      </div>
      <Progress value={job.state === 'finishing' ? 100 : percent} aria-label="Progreso de la descarga" />
      {job.state === 'downloading' && job.speed > 0 ? (
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {formatBytes(job.speed)}/s{job.eta !== null ? ` · faltan ${formatEta(job.eta)}` : ''}
        </span>
      ) : null}
      {job.message && (job.state === 'error' || job.state === 'cancelled') ? (
        <span className={job.state === 'error' ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>{job.message}</span>
      ) : null}
      {active ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5">
            {job.state === 'downloading' ? (
              <Button size="sm" variant="outline" onClick={onPause}>
                <Pause data-icon="inline-start" />
                Pausar
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={onResume}>
                <Play data-icon="inline-start" />
                Reanudar
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={onCancel}>
              <Square data-icon="inline-start" />
              Detener
            </Button>
          </div>
          <LimitSelect id={`limit-${job.name}`} value={job.limit_kbps} onChange={onLimit} />
        </div>
      ) : null}
    </div>
  )
}
