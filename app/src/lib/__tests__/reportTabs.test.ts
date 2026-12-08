import { describe, expect, it } from 'vitest'

import type { ReportTab } from '@/app/appState'
import type { MatchReport } from '../report'
import { closeTabIn, tabTitle, updateTab, upsertTab } from '../reportTabs'

const tab = (id: string, status: ReportTab['status'] = 'ready'): ReportTab => ({ id, label: id, status, report: null, error: null, own: true })
const ids = (tabs: ReportTab[]) => tabs.map((t) => t.id)

describe('pestañas de informes', () => {
  it('agrega al final y reemplaza en su lugar la que ya estaba abierta', () => {
    const tabs = upsertTab(upsertTab([], tab('a', 'loading')), tab('b'))
    expect(ids(tabs)).toEqual(['a', 'b'])
    const updated = upsertTab(tabs, tab('a', 'ready'))
    expect(ids(updated)).toEqual(['a', 'b'])
    expect(updated[0].status).toBe('ready')
  })

  it('cierra la más vieja al pasarse del máximo', () => {
    const tabs = ['a', 'b', 'c'].reduce((acc, id) => upsertTab(acc, tab(id), 2), [] as ReportTab[])
    expect(ids(tabs)).toEqual(['b', 'c'])
  })

  it('no vuelve a abrir una pestaña que se cerró mientras analizaba', () => {
    const tabs = [tab('b')]
    expect(updateTab(tabs, tab('a'))).toBe(tabs)
    expect(updateTab([tab('a', 'loading')], tab('a'))[0].status).toBe('ready')
  })

  it('al cerrar la del frente pasa al frente la de al lado', () => {
    const tabs = [tab('a'), tab('b'), tab('c')]
    expect(closeTabIn(tabs, 'b', 'b')).toEqual({ tabs: [tab('a'), tab('c')], active: 'c' })
    expect(closeTabIn(tabs, 'c', 'c').active).toBe('b')
    expect(closeTabIn(tabs, 'a', 'c').active).toBe('a')
    expect(closeTabIn([tab('a')], 'a', 'a')).toEqual({ tabs: [], active: null })
    expect(closeTabIn(tabs, 'a', 'x').tabs).toBe(tabs)
  })

  it('titula con el mapa y las civilizaciones en español', () => {
    const report = {
      match: { map: 'Arabia' },
      players: [{ civilization: 'Franks' }, { civilization: 'Britons' }],
    } as unknown as MatchReport
    expect(tabTitle({ ...tab('a'), report })).toBe('Arabia · Francos vs Britanos')
    expect(tabTitle(tab('a', 'loading'))).toBe('Analizando…')
    expect(tabTitle(tab('a', 'error'))).toBe('No se pudo analizar')
  })
})
