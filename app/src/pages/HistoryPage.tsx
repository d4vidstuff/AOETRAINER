import { FileSearch, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { useApp } from '@/app/appState'
import { CloudHistoryCard } from '@/components/CloudHistoryCard'
import { CivLabel } from '@/components/ReportView'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatClock, formatDate } from '@/lib/format'
import { clearHistory, HISTORY_LIMIT, mainPlayer, removeFromHistory, useHistory, type HistoryEntry } from '@/lib/history'

function Result({ entry }: { entry: HistoryEntry }) {
  const me = mainPlayer(entry.report)
  if (!me || me.winner === null) return <span className="text-muted-foreground">—</span>
  return me.winner ? (
    <Badge className="bg-emerald-600/80 text-white">Ganó</Badge>
  ) : (
    <Badge className="bg-red-700/80 text-white">Perdió</Badge>
  )
}

export function HistoryPage() {
  const { analysis, go } = useApp()
  const entries = useHistory()
  const [confirm, setConfirm] = useState(false)

  function open(entry: HistoryEntry) {
    analysis.open(entry)
  }

  return (
    <div className="flex flex-col gap-4">
    <Card>
      <CardHeader>
        <CardTitle>Partidas analizadas</CardTitle>
        <CardDescription>
          Se guardan las últimas {HISTORY_LIMIT} en esta computadora. Abrí una para ver el informe completo.
        </CardDescription>
        {entries.length > 0 ? (
          <CardAction className="flex gap-2">
            {confirm ? (
              <>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => {
                    clearHistory()
                    setConfirm(false)
                  }}
                >
                  Sí, borrar todo
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                  Cancelar
                </Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setConfirm(true)}>
                <Trash2 data-icon="inline-start" />
                Borrar historial
              </Button>
            )}
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {entries.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <p className="text-sm text-muted-foreground">Todavía no analizaste ninguna partida.</p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => go('analyze')}>
                Subir una replay
              </Button>
              <Button variant="outline" onClick={() => go('players')}>
                Buscar un jugador
              </Button>
            </div>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Partida</TableHead>
                <TableHead>Jugador</TableHead>
                <TableHead>Resultado</TableHead>
                <TableHead>Mapa</TableHead>
                <TableHead className="text-right">Duración</TableHead>
                <TableHead className="text-right">Feudal</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => {
                const me = mainPlayer(entry.report)
                return (
                  <TableRow key={entry.id} className="cursor-pointer" onClick={() => open(entry)}>
                    <TableCell className="max-w-64">
                      <div className="truncate font-medium">{entry.label}</div>
                      <div className="text-xs text-muted-foreground">
                        {formatDate(entry.report.match.played_at ?? entry.analyzedAt)}
                      </div>
                    </TableCell>
                    <TableCell>
                      {me ? (
                        <div className="flex flex-col gap-0.5">
                          <span>{me.name}</span>
                          <CivLabel name={me.civilization} className="text-xs text-muted-foreground" />
                        </div>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell>
                      <Result entry={entry} />
                    </TableCell>
                    <TableCell>{entry.report.match.map}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatClock(entry.report.match.duration_s)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatClock(me?.ages.feudal.reached_s)}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1" onClick={(event) => event.stopPropagation()}>
                        <Button size="icon-sm" variant="ghost" aria-label="Abrir informe" onClick={() => open(entry)}>
                          <FileSearch />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label="Borrar del historial"
                          onClick={() => removeFromHistory(entry.id)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
    <CloudHistoryCard />
    </div>
  )
}
