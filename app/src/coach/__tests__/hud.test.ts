import { describe, expect, it } from 'vitest'

import voicePhrases from '@/data/voice-phrases.json'

import { buildById } from '../builds'
import { civByKey } from '../gameData'
import {
  ALERT_CONFIRM_MS,
  ALERT_COOLDOWN_MS,
  AlertScheduler,
  autoStep,
  evaluateAlerts,
  StableValue,
  TcIdleTracker,
  AlertDisplay,
  ALERT_HIDE_MS,
  holdHud,
  HUD_HOLD_MS,
  tcIdleLimit,
  syncClock,
  type AlertContext,
  type HudState,
} from '../hud'
import { DEFAULT_SETTINGS, mergeDefaults } from '../store'
import { gameSeconds, timeline, type ClockState } from '../timing'
import { pickSpanishVoice } from '../voice'

function hudState(overrides: Partial<HudState> = {}): HudState {
  return {
    status: 'reading',
    message: null,
    clock: { seconds: 123.5, text: '00:02:03', speed: 1.5, paused: false, source: 'read' },
    resources: { wood: 200, food: 260, gold: 100, stone: 200 },
    population: { current: 4, cap: 5 },
    villagers: 3,
    gatherers: { wood: 0, food: 3, gold: 0, stone: 0 },
    idle: 0,
    has_idle: false,
    known_digits: { big: '/0124568', clock: '023', small: '03' },
    learned_digits: '',
    frame_age: 0.1,
    ...overrides,
  }
}

const ALL_ALERTS = { house: true, idle: true, tcIdle: true, floating: true, ageUp: true }
const STOPPED: ClockState = { running: false, baseGameSeconds: 0, startedAt: null, speed: 1.7 }

const civ = civByKey('britons')!
const scouts = buildById('scouts')!
const steps = timeline(scouts, civ.start_villagers)

function context(overrides: Partial<AlertContext> = {}): AlertContext {
  return { step: steps[0], age: 'dark', enabled: ALL_ALERTS, ...overrides }
}

describe('reloj del juego', () => {
  it('arranca el reloj del overlay con la hora y la velocidad del juego', () => {
    const synced = syncClock(STOPPED, hudState(), 10_000)!
    expect(synced.running).toBe(true)
    expect(synced.speed).toBe(1.5)
    expect(gameSeconds(synced, 10_000)).toBeCloseTo(123.5)
    expect(gameSeconds(synced, 12_000)).toBeCloseTo(126.5)
  })

  it('no reescribe el estado si ya coincide', () => {
    const synced = syncClock(STOPPED, hudState(), 10_000)!
    const later = hudState({ clock: { ...hudState().clock, seconds: 124.2 } })
    expect(syncClock(synced, later, 10_500)).toBeNull()
  })

  it('pausa cuando el juego está en pausa', () => {
    const running = syncClock(STOPPED, hudState(), 0)!
    const paused = syncClock(running, hudState({ clock: { ...hudState().clock, paused: true } }), 100)!
    expect(paused.running).toBe(false)
    expect(gameSeconds(paused, 60_000)).toBeCloseTo(123.5)
  })

  it('sin lectura del reloj no toca nada', () => {
    expect(syncClock(STOPPED, null, 0)).toBeNull()
    expect(syncClock(STOPPED, hudState({ status: 'no_game' }), 0)).toBeNull()
    expect(syncClock(STOPPED, hudState({ clock: { seconds: null, text: null, speed: null, paused: false, source: null } }), 0)).toBeNull()
  })
})

describe('avisos', () => {
  it('casa: cerca del tope y sin población', () => {
    expect(evaluateAlerts(hudState({ population: { current: 4, cap: 5 } }), context()).map((a) => a.key)).toContain('house')
    const blocked = evaluateAlerts(hudState({ population: { current: 5, cap: 5 } }), context()).find((a) => a.key === 'house')
    expect(blocked?.level).toBe('danger')
    expect(evaluateAlerts(hudState({ population: { current: 10, cap: 20 } }), context()).map((a) => a.key)).not.toContain('house')
    expect(evaluateAlerts(hudState({ population: { current: 199, cap: 200 } }), context()).map((a) => a.key)).not.toContain('house')
    expect(evaluateAlerts(hudState({ population: null }), context()).map((a) => a.key)).not.toContain('house')
  })

  it('aldeanos ociosos aunque no se sepa cuántos', () => {
    const alerts = evaluateAlerts(hudState({ idle: null, has_idle: true }), context())
    expect(alerts.find((a) => a.key === 'idle')?.text).toBe('Aldeano ocioso')
    expect(evaluateAlerts(hudState({ idle: 3, has_idle: true }), context()).find((a) => a.key === 'idle')?.text).toBe('3 aldeanos ociosos')
  })

  it('subir de edad cuando alcanza la comida del paso actual', () => {
    const feudalStep = steps.find((s) => s.tc === 'feudal_age')!
    const ready = evaluateAlerts(hudState({ resources: { wood: 50, food: 520, gold: 0, stone: 0 } }), context({ step: feudalStep }))
    expect(ready.map((a) => a.key)).toContain('ageUp')
    // Juntar comida para subir no cuenta como recurso acumulado.
    expect(ready.map((a) => a.key)).not.toContain('floating')
    const notYet = evaluateAlerts(hudState({ resources: { wood: 50, food: 480, gold: 0, stone: 0 } }), context({ step: feudalStep }))
    expect(notYet.map((a) => a.key)).not.toContain('ageUp')
  })

  it('castillos necesita también el oro', () => {
    const castleStep = steps.find((s) => s.tc === 'castle_age')!
    const noGold = hudState({ resources: { wood: 0, food: 900, gold: null, stone: 0 } })
    expect(evaluateAlerts(noGold, context({ step: castleStep, age: 'feudal' })).map((a) => a.key)).not.toContain('ageUp')
    const ready = hudState({ resources: { wood: 0, food: 900, gold: 250, stone: 0 } })
    expect(evaluateAlerts(ready, context({ step: castleStep, age: 'feudal' })).map((a) => a.key)).toContain('ageUp')
  })

  it('recursos acumulados según la edad', () => {
    const wood = hudState({ resources: { wood: 450, food: 100, gold: 0, stone: 0 } })
    expect(evaluateAlerts(wood, context({ age: 'dark' })).find((a) => a.key === 'floating')?.text).toBe('Te sobra madera: gastalo')
    expect(evaluateAlerts(wood, context({ age: 'feudal' })).map((a) => a.key)).not.toContain('floating')
  })

  it('respeta los avisos apagados, la pausa y la falta de lectura', () => {
    const blocked = hudState({ population: { current: 5, cap: 5 }, has_idle: true })
    expect(evaluateAlerts(blocked, context({ enabled: { ...ALL_ALERTS, house: false, idle: false } }))).toEqual([])
    expect(evaluateAlerts(hudState({ clock: { ...hudState().clock, paused: true }, has_idle: true }), context())).toEqual([])
    expect(evaluateAlerts(hudState({ status: 'no_game', has_idle: true }), context())).toEqual([])
  })

  it('habla después de confirmar el aviso y no lo repite enseguida', () => {
    const scheduler = new AlertScheduler()
    const idle = evaluateAlerts(hudState({ has_idle: true }), context({ enabled: { ...ALL_ALERTS, house: false } }))
    expect(scheduler.update(idle, 0)).toEqual([])
    expect(scheduler.update(idle, ALERT_CONFIRM_MS).map((a) => a.key)).toEqual(['idle'])
    expect(scheduler.update(idle, ALERT_CONFIRM_MS + 1_000)).toEqual([])
    expect(scheduler.update(idle, ALERT_CONFIRM_MS + ALERT_COOLDOWN_MS.idle).map((a) => a.key)).toEqual(['idle'])
    // Si el aviso desaparece, hay que volver a confirmarlo.
    expect(scheduler.update([], 100_000)).toEqual([])
    expect(scheduler.update(idle, 100_500)).toEqual([])
  })
})

describe('centro urbano sin producir', () => {
  const at = (seconds: number, villagers: number | null, population: { current: number; cap: number } | null = null) =>
    hudState({ clock: { ...hudState().clock, seconds }, villagers, population })

  it('cuenta el tiempo de juego desde el último aldeano', () => {
    const tracker = new TcIdleTracker()
    expect(tracker.update(at(100, 10))).toBe(0)
    expect(tracker.update(at(120, 10))).toBe(20)
    expect(tracker.update(at(125, 11))).toBe(0)
    expect(tracker.update(at(160, 11))).toBe(35)
    // Si muere un aldeano no se reinicia.
    expect(tracker.update(at(170, 10))).toBe(45)
    // En pausa el reloj del juego no avanza, así que el tiempo tampoco.
    expect(tracker.update(at(170, 10))).toBe(45)
    // Partida nueva: el reloj vuelve atrás.
    expect(tracker.update(at(2, 3))).toBe(0)
  })

  it('usa la población si los aldeanos no se pueden leer', () => {
    const tracker = new TcIdleTracker()
    expect(tracker.update(at(100, null, { current: 11, cap: 15 }))).toBe(0)
    expect(tracker.update(at(130, null, { current: 11, cap: 15 }))).toBe(30)
    expect(tracker.update(at(131, null, { current: 12, cap: 15 }))).toBe(0)
    expect(tracker.update(null)).toBeNull()
  })

  it('sin reconocer los números usa el dibujo del contador (cambia el dibujo = nuevo aldeano)', () => {
    const tracker = new TcIdleTracker()
    const drawn = (seconds: number, signature: string) =>
      hudState({ clock: { ...hudState().clock, seconds }, villagers: null, population: null, signatures: { villagers: signature, population: null } })
    expect(tracker.update(drawn(60, 'a'))).toBe(0)
    expect(tracker.update(drawn(80, 'a'))).toBe(20)
    expect(tracker.update(drawn(85, 'b'))).toBe(0)
    expect(tracker.update(drawn(130, 'b'))).toBe(45)
    const alerts = evaluateAlerts(drawn(130, 'b'), context({ tcIdleSeconds: 45 }))
    expect(alerts.map((a) => a.key)).toContain('tcIdle')
  })

  it('sin lectura no mide ni avisa, y si deja de leer un rato empieza de cero', () => {
    const tracker = new TcIdleTracker()
    // Ni aldeanos ni población: el tiempo no corre (antes avisaba "sin producir hace 170 s").
    expect(tracker.update(at(10, null))).toBeNull()
    expect(tracker.update(at(170, null))).toBeNull()
    expect(tracker.update(at(171, 7))).toBe(0)
    expect(tracker.update(at(180, 7))).toBe(9)
    // Un parpadeo corto de la lectura no corta la cuenta.
    expect(tracker.update(at(182, null))).toBeNull()
    expect(tracker.update(at(183, 7))).toBe(12)
    // Mucho rato sin leer: se descarta lo medido.
    expect(tracker.update(at(185, null))).toBeNull()
    expect(tracker.update(at(195, null))).toBeNull()
    expect(tracker.update(at(196, 7))).toBe(0)
  })

  it('avisa pasado el tiempo de un aldeano, más el de la investigación del paso', () => {
    const normal = steps.find((s) => !s.tc)!
    const loom = steps.find((s) => s.tc === 'loom')!
    const idle = (seconds: number, step = normal, population = { current: 10, cap: 15 }) =>
      evaluateAlerts(hudState({ population }), context({ step, tcIdleSeconds: seconds })).map((a) => a.key)
    expect(tcIdleLimit(normal)).toBe(37)
    expect(idle(30)).not.toContain('tcIdle')
    expect(idle(40)).toContain('tcIdle')
    expect(idle(40, loom)).not.toContain('tcIdle')
    expect(idle(70, loom)).toContain('tcIdle')
    // Trabado de casas: avisa la casa, no el centro urbano.
    expect(idle(60, normal, { current: 15, cap: 15 })).not.toContain('tcIdle')
    expect(idle(60, normal, { current: 15, cap: 15 })).toContain('house')
  })
})

describe('avance automático de la build', () => {
  it('avanza con los aldeanos leídos y frena en los pasos del centro urbano', () => {
    expect(autoStep(steps, 0, null)).toBe(0)
    expect(autoStep(steps, 0, 5)).toBe(0)
    const atSix = autoStep(steps, 0, 6)
    expect(atSix).toBeGreaterThan(0)
    const far = autoStep(steps, 0, 99)
    expect(steps[far].tc).toBeDefined()
    // Nunca retrocede.
    expect(autoStep(steps, far, 3)).toBe(far)
  })

  it('solo da por buena una cantidad de aldeanos leída varias veces seguidas', () => {
    const reading = new StableValue(3)
    expect(reading.update(6)).toBeNull()
    expect(reading.update(60)).toBeNull()
    expect(reading.update(6)).toBeNull()
    expect(reading.update(6)).toBeNull()
    expect(reading.update(6)).toBe(6)
    expect(reading.update(null)).toBeNull()
    expect(reading.update(7)).toBeNull()
  })
})

describe('configuración guardada por versiones anteriores', () => {
  it('completa las opciones nuevas, también dentro de los paneles', () => {
    const old = { panels: { clock: false, build: true, coach: true, checklist: true, attack: true }, scale: 1.2, speed: 1.5 }
    const merged = mergeDefaults(DEFAULT_SETTINGS as unknown as Record<string, unknown>, old) as unknown as typeof DEFAULT_SETTINGS
    expect(merged.panels.clock).toBe(false)
    expect(merged.panels.game).toBe(true)
    expect(merged.readGame).toBe(true)
    expect(merged.alerts.idle).toBe(true)
    expect(merged.scale).toBe(1.2)
  })
})

describe('voz', () => {
  it('prefiere español latinoamericano', () => {
    const voices = [
      { lang: 'en-US', name: 'Zira' },
      { lang: 'es-ES', name: 'Helena' },
      { lang: 'es-MX', name: 'Sabina' },
    ] as SpeechSynthesisVoice[]
    expect(pickSpanishVoice(voices)?.name).toBe('Sabina')
    expect(pickSpanishVoice([{ lang: 'en-US', name: 'Zira' }] as SpeechSynthesisVoice[])).toBeNull()
  })
})

describe('voces grabadas', () => {
  const phrases = voicePhrases as Record<string, unknown>
  const files = Object.keys(import.meta.glob('/public/voices/*/*.ogg'))

  it('cada frase tiene su audio para Daniela y Ryan', () => {
    for (const voice of ['daniela', 'ryan']) {
      for (const clip of Object.keys(phrases)) {
        expect(files, `${voice}/${clip}`).toContain(`/public/voices/${voice}/${clip}.ogg`)
      }
    }
  })

  it('todos los avisos posibles tienen una frase grabada', () => {
    const clips = new Set<string>()
    const resources = [0, 2000]
    for (const food of resources)
      for (const wood of resources)
        for (const gold of resources)
          for (const stone of resources)
            for (const idle of [0, 1, 2, 10, 14])
              for (const population of [{ current: 10, cap: 10 }, { current: 9, cap: 10 }])
                for (const step of steps.filter((s) => s.tc).concat(steps[0]))
                  for (const age of ['dark', 'imperial'] as const)
                    evaluateAlerts(
                      hudState({ resources: { food, wood, gold, stone }, idle, has_idle: idle > 0, population }),
                      context({ step, age, tcIdleSeconds: 999 }),
                    ).forEach((alert) => clips.add(alert.clip))
    expect(clips.size).toBeGreaterThan(15)
    for (const clip of clips) expect(phrases, clip).toHaveProperty([clip])
  })
})

describe('sin parpadeos', () => {
  it('sostiene la última lectura buena unos segundos si la partida deja de verse', () => {
    const good = hudState()
    const lost = hudState({ status: 'no_game', message: 'No se ve una partida en pantalla.' })
    let held = holdHud(null, good, 1_000)
    expect(held.shown).toBe(good)
    held = holdHud(held.last, lost, 2_000)
    expect(held.shown?.status).toBe('reading')
    // Sin reloj: no tiene que corregir el del overlay con un valor viejo.
    expect(held.shown?.clock.source).toBeNull()
    held = holdHud(held.last, lost, 1_000 + HUD_HOLD_MS + 1)
    expect(held.shown?.status).toBe('no_game')
    expect(held.last).toBeNull()
  })

  it('un aviso aparece si se sostiene y no desaparece por una lectura suelta', () => {
    const display = new AlertDisplay()
    const idle = evaluateAlerts(hudState({ idle: 1, has_idle: true }), context()).filter((a) => a.key === 'idle')
    expect(display.update(idle, 0)).toEqual([])
    expect(display.update([], 300)).toEqual([])
    // Una lectura suelta no alcanza para mostrarlo.
    expect(display.update(idle, 600)).toEqual([])
    expect(display.update(idle, 1_700).map((a) => a.key)).toEqual(['idle'])
    // Se va una lectura: sigue en pantalla.
    expect(display.update([], 2_200).map((a) => a.key)).toEqual(['idle'])
    expect(display.update(idle, 2_700).map((a) => a.key)).toEqual(['idle'])
    // Recién después de ALERT_HIDE_MS sin estar activo se va.
    expect(display.update([], 2_700 + ALERT_HIDE_MS + 1)).toEqual([])
  })
})
