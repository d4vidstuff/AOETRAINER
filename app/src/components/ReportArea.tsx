import { Bot, CircleAlert, X } from 'lucide-react'

import { useApp } from '@/app/appState'
import { ReportView } from '@/components/ReportView'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

/** Estado del análisis en curso y el informe abierto (compartido entre las páginas de Análisis). */
export function ReportArea() {
  const { analysis, askCoach } = useApp()
  return (
    <>
      {analysis.error ? (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertTitle>No se pudo analizar la partida</AlertTitle>
          <AlertDescription>{analysis.error}</AlertDescription>
        </Alert>
      ) : null}

      {analysis.busy ? (
        <div className="flex flex-col gap-4" aria-busy>
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : null}

      {analysis.current && !analysis.busy ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Informe de <span className="font-medium text-foreground">{analysis.current.label}</span> ·{' '}
              {analysis.current.own === false ? 'partida de otro jugador, no se guarda en tu historial' : 'guardado en el historial'}
            </p>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="sm" onClick={() => analysis.current && askCoach(analysis.current)}>
                <Bot data-icon="inline-start" />
                Preguntar al coach
              </Button>
              <Button variant="ghost" size="sm" onClick={analysis.close}>
                <X data-icon="inline-start" />
                Cerrar informe
              </Button>
            </div>
          </div>
          <ReportView report={analysis.current.report} own={analysis.current.own !== false} />
        </div>
      ) : null}
    </>
  )
}
