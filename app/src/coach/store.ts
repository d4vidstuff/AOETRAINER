import { emit, listen } from '@tauri-apps/api/event'
import { isTauri } from '@tauri-apps/api/core'
import { useCallback, useEffect, useRef, useState } from 'react'

import type { Age } from './lines'
import type { ClockState } from './timing'

// Estado compartido entre la ventana principal y el overlay. Se guarda en localStorage
// (las dos ventanas comparten origen) y se avisa del cambio con un evento de Tauri.

export interface CoachSelection {
  civ: string | null
  rival: string | null
  build: string | null
}

export type PanelKey = 'clock' | 'build' | 'coach' | 'checklist' | 'attack'

export const PANEL_LABELS: Record<PanelKey, string> = {
  clock: 'Reloj y aldeanos',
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
}

export interface GameProgress {
  clock: ClockState
  step: number
  checked: string[]
  ageOverride: Age | null
}

export const DEFAULT_SELECTION: CoachSelection = { civ: null, rival: null, build: null }

export const DEFAULT_SETTINGS: OverlaySettings = {
  panels: { clock: true, build: true, coach: true, checklist: true, attack: true },
  scale: 1,
  opacity: 0.85,
  speed: 1.7,
  tolerance: 60,
  showNextStep: true,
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
    if (fallback && typeof fallback === 'object' && !Array.isArray(fallback)) {
      return { ...fallback, ...parsed }
    }
    return parsed
  } catch {
    return fallback
  }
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

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === PREFIX + key) setValue(read(key, fallback))
    }
    window.addEventListener('storage', onStorage)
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
      unlisten?.()
    }
    // fallback es un valor constante de módulo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, eventName])

  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(latest.current) : next
      latest.current = resolved
      setValue(resolved)
      write(key, resolved)
      if (isTauri()) void emit(eventName, resolved)
    },
    [key, eventName],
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
