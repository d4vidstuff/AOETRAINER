import { describe, expect, it } from 'vitest'

import { formatMegabytes, progressPercent, releaseNotes } from '@/lib/updates'

describe('notas de la release', () => {
  it('saca las firmas del commit y el enlace automático de GitHub', () => {
    const notes = [
      'Actualizaciones desde la app',
      '',
      '- Aviso al abrir la app',
      '* Botón para buscar actualizaciones',
      '',
      'Co-Authored-By: Claude <noreply@anthropic.com>',
      'Claude-Session: https://claude.ai/code/session_x',
      '',
      '**Full Changelog**: https://github.com/d4vidstuff/AOETRAINER/compare/v0.1.5...v0.1.6',
    ].join('\r\n')
    expect(releaseNotes(notes)).toEqual([
      'Actualizaciones desde la app',
      '',
      '• Aviso al abrir la app',
      '• Botón para buscar actualizaciones',
    ])
  })

  it('las notas automáticas viejas quedan vacías', () => {
    expect(releaseNotes('**Full Changelog**: https://github.com/d4vidstuff/AOETRAINER/compare/v0.1.4...v0.1.5')).toEqual([])
  })

  it('recorta las notas largas y junta líneas vacías seguidas', () => {
    const notes = ['a', '', '', '', 'b', ...Array.from({ length: 10 }, (_, i) => `línea ${i}`)].join('\n')
    const lines = releaseNotes(notes, 4)
    expect(lines).toEqual(['a', '', 'b', 'línea 0', '…'])
  })
})

describe('progreso de la descarga', () => {
  it('calcula el porcentaje sin pasarse de 100', () => {
    expect(progressPercent({ downloaded: 0, total: 0 })).toBe(0)
    expect(progressPercent({ downloaded: 5, total: 10 })).toBe(50)
    expect(progressPercent({ downloaded: 12, total: 10 })).toBe(100)
  })

  it('muestra los megabytes con coma decimal', () => {
    expect(formatMegabytes(19_272_351)).toBe('18,4 MB')
  })
})
