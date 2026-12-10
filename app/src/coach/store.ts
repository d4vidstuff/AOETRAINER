import { emit, listen } from '@tauri-apps/api/event'
import { isTauri } from '@tauri-apps/api/core'
import { useCallback, useEffect, useRef, useState } from 'react'

import type { AlertKey } from './hud'
import type { Age } from './lines'
import type { ClockState } from './timing'
import type { VoiceName } from './voice'
import type { WinRect } from './windowLayout'

// Estado compartido entre la ventana principal y el overlay. Se guarda en localStorage
// (las dos ventanas comparten origen) y se avisa del cambio con un evento de Tauri.

export interface CoachSelection {
  civ: string | null
  rival: string | null
  build: string | null
}

export type PanelKey = 'clock' | 'game' | 'build' | 'coach' | 'checklist' | 'attack'

export const PANEL_LABELS: Record<PanelKey, string> = {
  clock: 'Reloj y aldeanos',
  game: 'Partida: recursos y población',
  build: 'Build order',
  coach: 'Coach: próximos pasos',
  checklist: 'Checklist',
  attack: '¿Con qué ataco?',
}

export interface OverlaySettings {
  panels: Record<PanelKey, boolean>
  scale: number
  opacity: number
  speed: number
  tolerance: number
  showNextStep: boolean
  // Lectura de la barra del juego: reloj, recursos y población.
  readGame: boolean
  autoAdvance: boolean
  voice: boolean
  // Daniela (español) o Ryan (inglés) grabadas, o la voz de Windows.
  voiceName: VoiceName
  // Sonidos suaves para aldeano ocioso y centro urbano sin producir (0 a 1 de volumen).
  sounds: boolean
  soundVolume: number
  // Coach con IA en el overlay: ventana abierta y consejos en vivo.
  aiOpen: boolean
  // Ventanas del overlay: lugar, tamaño y tamaño del texto de cada una, en píxeles de pantalla.
  windows: Record<string, WinRect>
  // Monitor que cubre el overlay (el último que se eligió).
  monitor: string | null
  // El overlay no sale en las capturas, así no tapa la barra que lee el núcleo.
  hideFromCapture: boolean
  liveTips: boolean
  liveTipEvery: number
  liveTipVoice: boolean
  alerts: Record<AlertKey, boolean>
  // Ventanas plegadas (solo se ve el título).
  collapsed: Partial<Record<string, boolean>>
}

export interface GameProgress {
  clock: ClockState
  step: number
  checked: string[]
  ageOverride: Age | null
}

export const DEFAULT_SELECTION: CoachSelection = { civ: null, rival: null, build: null }

export const DEFAULT_SETTINGS: OverlaySettings = {
  panels: { clock: true, game: true, build: true, coach: true, checklist: true, attack: true },
  scale: 1,
  opacity: 0.85,
  speed: 1.7,
  tolerance: 60,
  showNextStep: true,
  readGame: true,
  autoAdvance: true,
  voice: true,
  voiceName: 'daniela',
  sounds: true,
  soundVolume: 0.7,
  aiOpen: false,
  windows: {},
  monitor: null,
  hideFromCapture: true,
  liveTips: true,
  liveTipEvery: 60,
  liveTipVoice: false,
  alerts: { house: true, idle: true, tcIdle: true, floating: true, ageUp: true },
  collapsed: {},
}

export const DEFAULT_PROGRESS: GameProgress = {
  clock: { running: false, baseGameSeconds: 0, startedAt: null, speed: 1.7 },
  step: 0,
  checked: [],
  ageOverride: null,
}

const PREFIX = 'aoetrainer.'

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as T
    if (isPlainObject(fallback) && isPlainObject(parsed)) return mergeDefaults(fallback, parsed) as T
    return parsed
  } catch {
    return fallback
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Lo guardado por una versión anterior no tiene las opciones nuevas: se completan con los
// valores por defecto, también dentro de los objetos (por ejemplo, un panel nuevo).
export function mergeDefaults(fallback: Record<string, unknown>, saved: Record<string, unknown>): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...fallback, ...saved }
  for (const [key, value] of Object.entries(fallback)) {
    const stored = saved[key]
    if (isPlainObject(value) && isPlainObject(stored)) merged[key] = { ...value, ...stored }
  }
  return merged
}

function write<T>(key: string, value: T): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // Sin almacenamiento: el estado vive solo en memoria.
  }
}

// Estado persistente que se sincroniza entre ventanas.
export function useSharedState<T>(key: string, fallback: T): [T, (value: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => read(key, fallback))
  const latest = useRef(value)
  useEffect(() => {
    latest.current = value
  }, [value])
  const eventName = `shared-state:${key}`
  const localEvent = `shared-state-local:${key}`

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === PREFIX + key) setValue(read(key, fallback))
    }
    window.addEventListener('storage', onStorage)
    // Otras partes de esta misma ventana que usan la misma clave.
    const onLocal = (event: Event) => setValue((event as CustomEvent<T>).detail)
    window.addEventListener(localEvent, onLocal)
    let unlisten: (() => void) | undefined
    let cancelled = false
    if (isTauri()) {
      void listen<T>(eventName, (event) => setValue(event.payload)).then((fn) => {
        if (cancelled) fn()
        else unlisten = fn
      })
    }
    return () => {
      cancelled = true
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(localEvent, onLocal)
      unlisten?.()
    }
    // fallback es un valor constante de módulo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, eventName, localEvent])

  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(latest.current) : next
      latest.current = resolved
      setValue(resolved)
      write(key, resolved)
      window.dispatchEvent(new CustomEvent(localEvent, { detail: resolved }))
      if (isTauri()) void emit(eventName, resolved)
    },
    [key, eventName, localEvent],
  )

  return [value, update]
}

export function useSelection() {
  return useSharedState<CoachSelection>('selection', DEFAULT_SELECTION)
}

export function useOverlaySettings() {
  return useSharedState<OverlaySettings>('overlay-settings', DEFAULT_SETTINGS)
}

export function useProgress() {
  return useSharedState<GameProgress>('progress', DEFAULT_PROGRESS)
}

const NO_CIVS: string[] = []
export const RECENT_LIMIT = 6

export function useFavoriteCivs() {
  return useSharedState<string[]>('favorite-civs', NO_CIVS)
}

export function useRecentCivs() {
  return useSharedState<string[]>('recent-civs', NO_CIVS)
}

/** Pone la civilización primera entre las recientes, sin repetir. */
export function pushRecent(list: string[], key: string, limit = RECENT_LIMIT): string[] {
  return [key, ...list.filter((k) => k !== key)].slice(0, limit)
}

/** Agrega o saca una civilización de las favoritas. */
export function toggleFavorite(list: string[], key: string): string[] {
  return list.includes(key) ? list.filter((k) => k !== key) : [...list, key]
}

/** Tu cuenta del juego: se usa para "Top de tu país" y "Mis partidas" en la búsqueda. */
export interface Account {
  profileId: number | null
  name: string | null
  country: string | null
}

export const DEFAULT_ACCOUNT: Account = { profileId: null, name: null, country: null }

export function useAccount() {
  return useSharedState<Account>('account', DEFAULT_ACCOUNT)
}

// --- Apariencia: tema de la ventana principal y del overlay ---

export type ThemeId = 'classic' | 'shadcn' | 'glass'

export interface Appearance {
  theme: ThemeId
  // Liquid Glass: refracción de lo que está detrás (filtro SVG). Apagada queda el vidrio esmerilado.
  refraction: boolean
}

export const DEFAULT_APPEARANCE: Appearance = { theme: 'classic', refraction: true }

export function useAppearance() {
  return useSharedState<Appearance>('appearance', DEFAULT_APPEARANCE)
}
