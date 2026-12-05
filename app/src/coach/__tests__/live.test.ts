import { describe, expect, it } from 'vitest'

import { FIRST_TIP_AT, tipDue } from '../liveCoach'

describe('consejos en vivo', () => {
  it('no da consejos al principio ni sin reloj', () => {
    expect(tipDue(null, null, 60)).toBe(false)
    expect(tipDue(FIRST_TIP_AT - 1, null, 60)).toBe(false)
    expect(tipDue(FIRST_TIP_AT, null, 60)).toBe(true)
  })

  it('espera el intervalo de juego entre consejos y vuelve a empezar en una partida nueva', () => {
    expect(tipDue(100, 60, 60)).toBe(false)
    expect(tipDue(120, 60, 60)).toBe(true)
    expect(tipDue(150, 60, 90)).toBe(true)
    // El reloj volvió atrás: otra partida.
    expect(tipDue(50, 600, 60)).toBe(true)
  })
})
