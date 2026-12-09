import { useCallback, useEffect, useState } from 'react'

// Secciones de la ventana principal. Los iconos son del juego (public/game).

export type PageId =
  | 'home'
  | 'strategies'
  | 'meta'
  | 'overlay'
  | 'coach-ai'
  | 'practice'
  | 'analyze'
  | 'players'
  | 'history'
  | 'reports'
  | 'progress'
  | 'profile'
  | 'friends'
  | 'settings'

export interface PageInfo {
  id: PageId
  title: string
  description: string
  icon: string
  group: 'start' | 'coach' | 'analysis' | 'social' | 'app'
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
    id: 'meta',
    title: 'Meta y civs recomendadas',
    description: 'Win rate y popularidad de cada civilización por ELO y mapa, y las que más te convienen a vos.',
    icon: 'game/buildings/84.png',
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
    id: 'coach-ai',
    title: 'Coach IA',
    description: 'Preguntale al coach (Qwen 3 4B en tu PC) sobre AoE2, tus partidas y las de los PRO.',
    icon: 'game/units/125.png',
    group: 'coach',
  },
  {
    id: 'practice',
    title: 'Práctica guiada',
    description: 'Ejercicios contra la IA con una meta: el overlay te marca cuánto falta y cada partida cuenta como intento.',
    icon: 'game/buildings/12.png',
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
    id: 'reports',
    title: 'Informes',
    description: 'Los informes de las partidas que analizaste o abriste, cada uno en su pestaña.',
    icon: 'game/techs/230.png',
    group: 'analysis',
  },
  {
    id: 'progress',
    title: 'Tu progreso',
    description: 'Cómo vienen tus tiempos, aldeanos y centro urbano partida a partida, contra el objetivo que elijas.',
    icon: 'game/techs/101.png',
    group: 'analysis',
  },
  {
    id: 'profile',
    title: 'Perfiles',
    description: 'ELO, racha, civilizaciones y partidas de cualquier jugador. Empieza por el tuyo.',
    icon: 'game/techs/8.png',
    group: 'social',
  },
  {
    id: 'friends',
    title: 'Amigos',
    description: 'Tus amigos de AoE2 Trainer: solicitudes, chat y salas para jugar juntos.',
    icon: 'game/buildings/70.png',
    group: 'social',
  },
  {
    id: 'settings',
    title: 'Configuración',
    description: 'Velocidad, voz, lectura de la partida, tu cuenta, actualizaciones y datos de la app.',
    icon: 'game/buildings/103.png',
    group: 'app',
  },
]

export const PAGE_GROUPS: { id: PageInfo['group']; label: string | null }[] = [
  { id: 'start', label: null },
  { id: 'coach', label: 'Coach en vivo' },
  { id: 'analysis', label: 'Análisis' },
  { id: 'social', label: 'Jugadores' },
  { id: 'app', label: 'App' },
]

export function pageInfo(id: PageId): PageInfo {
  return PAGES.find((page) => page.id === id) ?? PAGES[0]
}

const STORAGE_KEY = 'aoetrainer.page'

function readPage(): PageId {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    // La lectura de la partida ahora está dentro de Configuración.
    if (saved === 'reading') return 'settings'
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
