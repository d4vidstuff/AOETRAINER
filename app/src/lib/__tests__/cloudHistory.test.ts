import { beforeEach, describe, expect, it } from 'vitest'

import { fromRow, pendingUploads, toRow } from '../cloudHistory'
import { mergeIntoHistory, readHistory, type HistoryEntry } from '../history'
import type { MatchReport } from '../report'

function entry(id: string, analyzedAt: string): HistoryEntry {
  const report = { match: { played_at: '2026-12-01T10:00:00Z', duration_s: 900, map: 'Arabia' }, players: [] } as unknown as MatchReport
  return { id, label: `Partida ${id}`, source: 'file', analyzedAt, report, own: true }
}

// Las pruebas corren sin navegador: un localStorage en memoria alcanza para el historial.
function fakeWindow() {
  const store = new Map<string, string>()
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  }
  Object.assign(globalThis, { window: { localStorage, dispatchEvent: () => true } })
}

describe('historial en la nube', () => {
  beforeEach(fakeWindow)

  it('ida y vuelta de una fila sin perder nada', () => {
    const e = entry('a', '2026-12-02T00:00:00Z')
    const row = toRow(e)
    expect(row.entry_id).toBe('a')
    expect(row.played_at).toBe('2026-12-01T10:00:00Z')
    expect(fromRow(row)).toEqual(e)
  })

  it('sube lo que falta, de la más vieja a la más nueva', () => {
    const list = [entry('c', '2026-12-03T00:00:00Z'), entry('a', '2026-12-01T00:00:00Z'), entry('b', '2026-12-02T00:00:00Z')]
    expect(pendingUploads(list, ['b']).map((e) => e.id)).toEqual(['a', 'c'])
  })

  it('suma lo bajado sin repetir y deja las más nuevas', () => {
    mergeIntoHistory([entry('a', '2026-12-01T00:00:00Z')])
    const added = mergeIntoHistory([entry('a', '2026-12-01T00:00:00Z'), entry('b', '2026-12-05T00:00:00Z')])
    expect(added).toBe(1)
    expect(readHistory().map((e) => e.id)).toEqual(['b', 'a'])
  })
})
