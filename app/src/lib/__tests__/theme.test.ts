import { describe, expect, it } from 'vitest'

import { EDGE, lensMap } from '../theme'

function decode(uri: string): string {
  return decodeURIComponent(uri.slice(uri.indexOf(',') + 1))
}

function stops(svg: string, id: 'x' | 'y'): [number, number][] {
  const gradient = svg.slice(svg.indexOf(`id='${id}'`), svg.indexOf('</linearGradient>', svg.indexOf(`id='${id}'`)))
  return [...gradient.matchAll(/offset='([\d.]+)%' stop-color='rgb\((\d+),(\d+),0\)'/g)].map((m) => [
    Number(m[1]),
    id === 'x' ? Number(m[2]) : Number(m[3]),
  ])
}

describe('lente de Liquid Glass', () => {
  it('desvía solo en el canto: neutro (128) en el centro y hacia adentro en los bordes', () => {
    const svg = decode(lensMap(600, 200))
    const x = stops(svg, 'x')
    expect(x[0]).toEqual([0, 255])
    expect(x.at(-1)).toEqual([100, 1])
    // El canto mide EDGE px de cada lado, sea cual sea el ancho.
    const neutral = x.filter(([, value]) => value === 128).map(([offset]) => offset)
    expect(neutral[0]).toBeCloseTo((EDGE / 600) * 100, 2)
    expect(neutral.at(-1)).toBeCloseTo(100 - (EDGE / 600) * 100, 2)
    const y = stops(svg, 'y')
    expect(y.filter(([, value]) => value === 128).map(([offset]) => offset)[0]).toBeCloseTo((EDGE / 200) * 100, 2)
  })

  it('en superficies chicas el canto no pasa de la mitad', () => {
    const x = stops(decode(lensMap(40, 40)), 'x')
    expect(x.filter(([, value]) => value === 128).map(([offset]) => offset)).toEqual([50, 50])
  })
})
