import { describe, expect, it } from 'vitest'

import { findRoomMatch, isOnline, normalizeCode } from '../social'

const m = (id: number, started: string, finished: string | null, ids: number[]) => ({
  match_id: id,
  started_at: started,
  finished_at: finished,
  players: ids.map((profile_id) => ({ profile_id })),
})

describe('amigos y salas', () => {
  it('normaliza el código de amigo como venga', () => {
    expect(normalizeCode('k7mq 2xpa')).toBe('K7MQ-2XPA')
    expect(normalizeCode('K7MQ-2XPA')).toBe('K7MQ-2XPA')
    expect(normalizeCode('abc')).toBe('ABC')
  })

  it('en línea si se vio hace menos de 2 minutos', () => {
    const now = Date.parse('2026-12-08T12:00:00Z')
    expect(isOnline('2026-12-08T11:59:00Z', now)).toBe(true)
    expect(isOnline('2026-12-08T11:57:00Z', now)).toBe(false)
  })

  it('encuentra la partida de la sala: terminada, después de arrancar y con dos de la sala', () => {
    const start = '2026-12-08T12:00:00Z'
    const list = [
      m(1, '2026-12-08T11:00:00Z', '2026-12-08T11:30:00Z', [10, 20]), // antes de arrancar
      m(2, '2026-12-08T12:05:00Z', null, [10, 20]), // todavía se juega
      m(3, '2026-12-08T12:06:00Z', '2026-12-08T12:40:00Z', [10, 99]), // solo uno de la sala
      m(4, '2026-12-08T11:50:00Z', '2026-12-08T12:30:00Z', [10, 20, 30, 40]), // arrancó 10 min antes del botón
    ]
    expect(findRoomMatch(list, start, [10, 20])?.match_id).toBe(4)
    expect(findRoomMatch(list.slice(0, 3), start, [10, 20])).toBeNull()
    // Si solo uno tiene la cuenta vinculada, alcanza con él.
    expect(findRoomMatch([list[2]], start, [10])?.match_id).toBe(3)
    expect(findRoomMatch(list, start, [])).toBeNull()
  })
})
