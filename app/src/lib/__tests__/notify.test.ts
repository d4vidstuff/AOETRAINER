import { describe, expect, it } from 'vitest'

import { friendChanges, preview, type FriendLike } from '../notify'

const f = (id: string, status: FriendLike['status'], incoming: boolean): FriendLike => ({ id, display_name: id, status, incoming })

describe('avisos de Windows', () => {
  it('detecta solicitudes nuevas para vos y las tuyas que aceptaron', () => {
    const before = [f('ana', 'pending', false), f('beto', 'accepted', false), f('caro', 'pending', true)]
    const after = [f('ana', 'accepted', false), f('beto', 'accepted', false), f('caro', 'pending', true), f('dani', 'pending', true), f('eli', 'pending', false)]
    const { requests, accepted } = friendChanges(before, after)
    expect(requests.map((x) => x.id)).toEqual(['dani'])
    expect(accepted.map((x) => x.id)).toEqual(['ana'])
    // Aceptar vos una solicitud que te mandaron no es un aviso.
    expect(friendChanges([f('caro', 'pending', true)], [f('caro', 'accepted', true)]).accepted).toEqual([])
  })

  it('recorta los mensajes largos', () => {
    expect(preview('hola\n\n  che')).toBe('hola che')
    expect(preview('x'.repeat(200), 10)).toBe(`${'x'.repeat(9)}…`)
  })
})
