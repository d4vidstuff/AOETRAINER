import { useCallback, useEffect, useState } from 'react'

// Secciones de la ventana principal. Los iconos son del juego (public/game).

export type PageId =
  | 'home'
  | 'strategies'
  | 'overlay'
  | 'reading'
  | 'coach-ai'
  | 'analyze'
  | 'players'
  | 'history'
  | 'settings'

export interface PageInfo {
  id: PageId
  title: string
  description: string
  icon: string
  group: 'start' | 'coach' | 'analysis' | 'app'
}

export const PAGES: PageInfo[] = [
  {
    id: 'home',
    title: 'Inicio',
    description: 'Tu próxima partida, la última analizada y el estado de la app.',
    icon: 'game/buildings/109.png',
    group: 'start',
  },
  {
    id: 'strategies',
    title: 'Civilizaciones y estrategias',
    description: 'Elegí tu civilización, el rival y la estrategia antes de jugar.',
    icon: 'game/buildings/82.png',
    group: 'coach',
  },
  {
    id: 'overlay',
    title: 'Overlay y avisos',
    description: 'Qué muestra el overlay encima del juego, su tamaño y los avisos con voz.',
    icon: 'game/buildings/79.png',
    group: 'coach',
  },
  {
    id: 'reading',
    title: 'Lectura de la partida',
    description: 'Cómo lee el overlay el reloj y la barra del juego, y los números que le faltan aprender.',
    icon: 'game/techs/8.png',
    group: 'coach',
  },
  {
    id: 'coach-ai',
    title: 'Coach IA',
    description: 'Preguntale al coach (Qwen 3 4B en tu PC) sobre AoE2, tus partidas y las de los PRO.',
    icon: 'game/units/125.png',
    group: 'coach',
  },
  {
    id: 'analyze',
    title: 'Analizar replay',
    description: 'Subí una replay y mirá tiempos, aldeanos y tecnologías de cada jugador.',
    icon: 'game/buildings/209.png',
    group: 'analysis',
  },
  {
    id: 'players',
    title: 'Buscar partidas',
    description: 'Partidas de pros, del top de tu país o con tu civilización, con filtros. Analizalas con un clic.',
    icon: 'game/units/448.png',
    group: 'analysis',
  },
  {
    id: 'history',
    title: 'Historial',
    description: 'Las partidas que ya analizaste, guardadas en esta computadora.',
    icon: 'game/buildings/104.png',
    group: 'analysis',
  },
  {
    id: 'settings',
    title: 'Configuración',
    description: 'Velocidad, voz, atajos, actualizaciones y datos de la app.',
    icon: 'game/buildings/103.png',
    group: 'app',
  },
]

export const PAGE_GROUPS: { id: PageInfo['group']; label: string | null }[] = [
  { id: 'start', label: null },
  { id: 'coach', label: 'Coach en vivo' },
  { id: 'analysis', label: 'Análisis' },
  { id: 'app', label: 'App' },
]

export function pageInfo(id: PageId): PageInfo {
  return PAGES.find((page) => page.id === id) ?? PAGES[0]
}

const STORAGE_KEY = 'aoetrainer.page'

function readPage(): PageId {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved && PAGES.some((page) => page.id === saved)) return saved as PageId
  } catch {
    // Sin almacenamiento: se empieza en Inicio.
  }
  return 'home'
}

/** Sección actual; se recuerda al volver a abrir la app. */
export function usePage(): [PageId, (page: PageId) => void] {
  const [page, setPage] = useState<PageId>(readPage)
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, page)
    } catch {
      // Ignorado: solo se pierde recordar la sección.
    }
  }, [page])
  const go = useCallback((next: PageId) => {
    setPage(next)
    document.getElementById('main-content')?.scrollTo({ top: 0 })
  }, [])
  return [page, go]
}
