import type { Age, LineKey } from './lines'

// Builds estándar para mapas abiertos (Arabia y similares) contra IA o jugadores.
// Redactadas a partir de las aperturas de referencia de la comunidad (Joh's / Cicero's
// Build Order Reference y guías de Hera). Los tiempos no se escriben a mano: se calculan
// con producción continua de aldeanos (ver timing.ts).
//
// Cada paso dice cuántos aldeanos hay en total al cumplirlo (contando los 3 iniciales).
// En el texto, {light_cav}, {heavy_cav}, {eagle}, {unique} y {archer} se reemplazan por el
// nombre de la unidad que tiene la civilización elegida.

export type TcEvent = 'loom' | 'feudal_age' | 'castle_age' | 'imperial_age' | 'wheelbarrow' | 'hand_cart'

export type Icon =
  | `unit:${string}`
  | `building:${string}`
  | `tech:${string}`
  | `line:${LineKey}`
  | 'unique'
  | `age:${Age}`

export interface Split {
  food?: number
  wood?: number
  gold?: number
  stone?: number
}

export interface BuildStep {
  age: Age
  villagers: number
  text: string
  icons: Icon[]
  tc?: TcEvent
  split?: Split
}

export interface Build {
  id: string
  name: string
  summary: string
  // Requisitos: líneas de unidades que la civ necesita (al menos una variante).
  requires: LineKey[]
  needsUnique?: boolean
  difficulty: 'Fácil' | 'Intermedia' | 'Avanzada'
  // Referencia de la comunidad para un jugador de nivel medio (tiempo de juego).
  reference: string
  youtube: string
  steps: BuildStep[]
  checklist: { age: Age; text: string; icons: Icon[] }[]
}

const DARK_AGE_START: BuildStep[] = [
  {
    age: 'dark',
    villagers: 6,
    text: 'Los 3 aldeanos iniciales construyen 2 casas. Los primeros 6 aldeanos van a ovejas bajo el centro urbano.',
    icons: ['building:house', 'unit:villager'],
    split: { food: 6 },
  },
]

export const BUILDS: Build[] = [
  {
    id: 'scouts',
    name: 'Exploradores (21 de población)',
    summary: 'Feudal rápido con caballería ligera para controlar el mapa y molestar la economía rival.',
    requires: ['light_cav'],
    difficulty: 'Fácil',
    reference: 'Clic a Feudal ≈ 7:55 y 6 exploradores ≈ 13:35 (nivel medio).',
    youtube: 'aoe2 21 pop scouts build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 9, text: '+3 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 3 } },
      { age: 'dark', villagers: 10, text: '+1 atrae el primer jabalí al centro urbano y después sigue con las ovejas.', icons: ['unit:villager'], split: { food: 7, wood: 3 } },
      { age: 'dark', villagers: 14, text: '+4 a bayas. El primero construye una casa y el molino.', icons: ['building:mill', 'building:house'], split: { food: 11, wood: 3 } },
      { age: 'dark', villagers: 16, text: '+2 traen el segundo jabalí. Cuando se terminen las ovejas, empezá a hacer granjas.', icons: ['building:farm'], split: { food: 13, wood: 3 } },
      { age: 'dark', villagers: 20, text: '+4 a madera en un segundo campamento maderero.', icons: ['building:lumber_camp'], split: { food: 13, wood: 7 } },
      { age: 'dark', villagers: 20, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 20, text: 'Clic a Feudal. Mientras sube: 3 aldeanos de comida a madera (≈10) y uno construye Cuarteles.', icons: ['tech:feudal_age', 'building:barracks'], tc: 'feudal_age', split: { food: 10, wood: 10 } },
      { age: 'feudal', villagers: 20, text: 'Construí el Establo y producí {light_cav} sin parar.', icons: ['building:stable', 'line:light_cav'] },
      { age: 'feudal', villagers: 20, text: 'Investigá Hacha de doble filo y Collera.', icons: ['tech:double_bit_axe', 'tech:horse_collar'] },
      { age: 'feudal', villagers: 24, text: 'Los aldeanos nuevos van a granjas. Pasá los de bayas a granjas cuando se terminen.', icons: ['building:farm'], split: { food: 14, wood: 10 } },
      { age: 'feudal', villagers: 29, text: '+5 a oro (campamento minero).', icons: ['building:mining_camp'], split: { food: 14, wood: 10, gold: 5 } },
      { age: 'feudal', villagers: 29, text: 'Carretilla en el centro urbano y construí la Herrería.', icons: ['tech:wheelbarrow', 'building:blacksmith'], tc: 'wheelbarrow' },
      { age: 'feudal', villagers: 32, text: 'Clic a Castillos. Seguí molestando con {light_cav} mientras sube.', icons: ['tech:castle_age'], tc: 'castle_age', split: { food: 16, wood: 10, gold: 6 } },
      { age: 'castle', villagers: 32, text: 'En Castillos: {heavy_cav} si los tenés, 1 o 2 centros urbanos más y aldeanos sin parar.', icons: ['line:heavy_cav', 'building:town_center'] },
    ],
    checklist: [
      { age: 'feudal', text: 'Armadura de caballería (Herrería)', icons: ['tech:scale_barding'] },
      { age: 'castle', text: 'Línea de sangre', icons: ['tech:bloodlines'] },
    ],
  },
  {
    id: 'archers',
    name: 'Arqueros (22 de población)',
    summary: 'Dos galerías de tiro en Feudal para presionar con arqueros y llegar a Castillos con ballesteros.',
    requires: ['archer'],
    difficulty: 'Fácil',
    reference: 'Clic a Feudal ≈ 8:20 y 6 arqueros con Emplumado ≈ 13:50 (nivel medio).',
    youtube: 'aoe2 22 pop archers build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 10, text: '+4 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 4 } },
      { age: 'dark', villagers: 11, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 4 } },
      { age: 'dark', villagers: 15, text: '+4 a bayas. El primero construye una casa y el molino.', icons: ['building:mill'], split: { food: 11, wood: 4 } },
      { age: 'dark', villagers: 17, text: '+2 traen el segundo jabalí.', icons: ['unit:villager'], split: { food: 13, wood: 4 } },
      { age: 'dark', villagers: 21, text: '+4 a madera (≈8 leñadores). Si se acaban las ovejas, granjas.', icons: ['building:lumber_camp', 'building:farm'], split: { food: 13, wood: 8 } },
      { age: 'dark', villagers: 21, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 21, text: 'Clic a Feudal. Mientras sube: 3 aldeanos de ovejas a oro y uno construye Cuarteles.', icons: ['tech:feudal_age', 'building:mining_camp', 'building:barracks'], tc: 'feudal_age', split: { food: 10, wood: 8, gold: 3 } },
      { age: 'feudal', villagers: 21, text: 'Construí 2 Galerías de tiro con arco y producí arqueros sin parar.', icons: ['building:archery_range', 'unit:archer'] },
      { age: 'feudal', villagers: 21, text: 'Investigá Hacha de doble filo.', icons: ['tech:double_bit_axe'] },
      { age: 'feudal', villagers: 25, text: 'Aldeanos nuevos: 2 a madera y el resto a oro (≈6 en oro).', icons: ['building:mining_camp'], split: { food: 10, wood: 10, gold: 5 } },
      { age: 'feudal', villagers: 28, text: 'Construí la Herrería e investigá Emplumado. Ovejas → granjas.', icons: ['building:blacksmith', 'tech:fletching', 'building:farm'], split: { food: 13, wood: 10, gold: 5 } },
      { age: 'feudal', villagers: 31, text: 'Carretilla y Collera.', icons: ['tech:wheelbarrow', 'tech:horse_collar'], tc: 'wheelbarrow', split: { food: 15, wood: 10, gold: 6 } },
      { age: 'feudal', villagers: 34, text: 'Clic a Castillos con 10 o más arqueros.', icons: ['tech:castle_age'], tc: 'castle_age', split: { food: 17, wood: 10, gold: 7 } },
      { age: 'castle', villagers: 34, text: 'En Castillos: Ballestero y Flecha perforante, 1 centro urbano más y más oro.', icons: ['unit:crossbowman', 'tech:bodkin_arrow', 'building:town_center'] },
    ],
    checklist: [
      { age: 'feudal', text: 'Armadura acolchada de arquero si el rival tiene arqueros', icons: ['tech:padded_archer_armor'] },
      { age: 'castle', text: 'Anillo de pulgar', icons: ['tech:thumb_ring'] },
    ],
  },
  {
    id: 'maa_archers',
    name: 'Hombres de armas → Arqueros',
    summary: 'Tres milicias mientras subís a Feudal, mejora a Hombres de armas para molestar temprano y después arqueros.',
    requires: ['militia', 'archer'],
    difficulty: 'Intermedia',
    reference: 'Clic a Feudal ≈ 8:20 y 3 hombres de armas ≈ 11:25 (nivel medio).',
    youtube: 'aoe2 men at arms into archers build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 10, text: '+4 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 4 } },
      { age: 'dark', villagers: 11, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 4 } },
      { age: 'dark', villagers: 15, text: '+4 a bayas. El primero construye una casa y el molino.', icons: ['building:mill'], split: { food: 11, wood: 4 } },
      { age: 'dark', villagers: 17, text: '+2 traen el segundo jabalí.', icons: ['unit:villager'], split: { food: 13, wood: 4 } },
      { age: 'dark', villagers: 18, text: '+1 construye los Cuarteles y después va a oro.', icons: ['building:barracks', 'building:mining_camp'], split: { food: 13, wood: 4, gold: 1 } },
      { age: 'dark', villagers: 21, text: '+3 a madera. Empezá 3 milicias en los Cuarteles.', icons: ['building:lumber_camp', 'unit:militia'], split: { food: 13, wood: 7, gold: 1 } },
      { age: 'dark', villagers: 21, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 21, text: 'Clic a Feudal. Mientras sube: 2 de ovejas a oro y 2 hacen granjas.', icons: ['tech:feudal_age', 'building:farm'], tc: 'feudal_age', split: { food: 11, wood: 7, gold: 3 } },
      { age: 'feudal', villagers: 21, text: 'Mejora a Hombres de armas y Hacha de doble filo. Atacá con las milicias mejoradas.', icons: ['unit:man_at_arms', 'tech:double_bit_axe'] },
      { age: 'feudal', villagers: 21, text: 'Construí la Galería de tiro con arco y producí arqueros.', icons: ['building:archery_range', 'unit:archer'] },
      { age: 'feudal', villagers: 26, text: 'Aldeanos nuevos: 2 a madera (≈10) y 3 a oro (≈5). Ovejas → granjas.', icons: ['building:mining_camp', 'building:farm'], split: { food: 11, wood: 10, gold: 5 } },
      { age: 'feudal', villagers: 29, text: 'Herrería y Emplumado.', icons: ['building:blacksmith', 'tech:fletching'], split: { food: 14, wood: 10, gold: 5 } },
      { age: 'feudal', villagers: 29, text: 'Carretilla y segunda galería; +3 a oro.', icons: ['tech:wheelbarrow', 'building:archery_range'], tc: 'wheelbarrow' },
      { age: 'feudal', villagers: 33, text: 'Clic a Castillos con unos 10 arqueros.', icons: ['tech:castle_age'], tc: 'castle_age', split: { food: 15, wood: 10, gold: 8 } },
      { age: 'castle', villagers: 33, text: 'En Castillos: Ballestero, Flecha perforante y más centros urbanos.', icons: ['unit:crossbowman', 'tech:bodkin_arrow', 'building:town_center'] },
    ],
    checklist: [
      { age: 'feudal', text: 'Armadura de infantería para los Hombres de armas', icons: ['tech:scale_mail'] },
      { age: 'feudal', text: 'Forja (más ataque cuerpo a cuerpo)', icons: ['tech:forging'] },
    ],
  },
  {
    id: 'drush_fc',
    name: 'Drush → Castillos rápidos',
    summary: 'Tres milicias en Alta Edad Media para retrasar al rival y subir rápido a Castillos.',
    requires: ['militia'],
    difficulty: 'Avanzada',
    reference: '3 milicias ≈ 9:00, clic a Feudal ≈ 11:15 y clic a Castillos ≈ 14:25 (nivel medio).',
    youtube: 'aoe2 drush fast castle build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 10, text: '+4 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 4 } },
      { age: 'dark', villagers: 11, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 4 } },
      { age: 'dark', villagers: 15, text: '+4 a bayas. El primero construye una casa y el molino.', icons: ['building:mill'], split: { food: 11, wood: 4 } },
      { age: 'dark', villagers: 16, text: '+1 junta 10 de oro para las milicias y vuelve a comida.', icons: ['building:mining_camp'], split: { food: 12, wood: 4 } },
      { age: 'dark', villagers: 17, text: '+1 construye los Cuarteles. Producí 3 milicias y mandalas a la base rival.', icons: ['building:barracks', 'unit:militia'], split: { food: 13, wood: 4 } },
      { age: 'dark', villagers: 21, text: '+4 a madera (≈8).', icons: ['building:lumber_camp'], split: { food: 13, wood: 8 } },
      { age: 'dark', villagers: 28, text: 'El resto a ovejas, jabalí y ciervos. Empezá granjas (≈8).', icons: ['building:farm'], split: { food: 20, wood: 8 } },
      { age: 'dark', villagers: 28, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 28, text: 'Clic a Feudal. Mientras sube: 4 a oro, +2 madera y +2 bayas.', icons: ['tech:feudal_age', 'building:mining_camp'], tc: 'feudal_age', split: { food: 14, wood: 10, gold: 4 } },
      { age: 'feudal', villagers: 28, text: 'Construí la Herrería y la Galería de tiro con arco (requisitos de Castillos).', icons: ['building:blacksmith', 'building:archery_range'] },
      { age: 'feudal', villagers: 30, text: '+2 a oro.', icons: ['building:mining_camp'], split: { food: 14, wood: 10, gold: 6 } },
      { age: 'feudal', villagers: 30, text: 'Clic a Castillos. Mientras sube: Hacha de doble filo, más a oro y algunos arqueros.', icons: ['tech:castle_age', 'tech:double_bit_axe', 'unit:archer'], tc: 'castle_age' },
      { age: 'castle', villagers: 30, text: 'En Castillos: Ballestero, Flecha perforante y segunda galería. Después, más centros urbanos.', icons: ['unit:crossbowman', 'tech:bodkin_arrow', 'building:town_center'] },
    ],
    checklist: [
      { age: 'dark', text: 'Mandá las 3 milicias juntas a las madereras o el oro rival', icons: ['unit:militia'] },
      { age: 'castle', text: 'Anillo de pulgar', icons: ['tech:thumb_ring'] },
    ],
  },
  {
    id: 'fc_knights',
    name: 'Castillos rápidos → {heavy_cav}',
    summary: 'Economía sólida en Feudal sin ejército y {heavy_cav} desde dos establos al llegar a Castillos.',
    requires: ['heavy_cav'],
    difficulty: 'Fácil',
    reference: 'Clic a Feudal ≈ 10:55, clic a Castillos ≈ 14:05 y 6 jinetes ≈ 18:30 (nivel medio).',
    youtube: 'aoe2 fast castle knights build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 10, text: '+4 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 4 } },
      { age: 'dark', villagers: 11, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 4 } },
      { age: 'dark', villagers: 16, text: '+5 a bayas. El primero construye una casa y el molino.', icons: ['building:mill'], split: { food: 12, wood: 4 } },
      { age: 'dark', villagers: 18, text: '+2 traen el segundo jabalí. Ovejas que terminan → granjas.', icons: ['building:farm'], split: { food: 14, wood: 4 } },
      { age: 'dark', villagers: 24, text: '+6 a madera en un segundo campamento (≈10).', icons: ['building:lumber_camp'], split: { food: 14, wood: 10 } },
      { age: 'dark', villagers: 27, text: '+3 a oro (campamento minero).', icons: ['building:mining_camp'], split: { food: 14, wood: 10, gold: 3 } },
      { age: 'dark', villagers: 27, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 27, text: 'Clic a Feudal. Mientras sube: ovejas → granjas (≈8) y construí Cuarteles.', icons: ['tech:feudal_age', 'building:farm', 'building:barracks'], tc: 'feudal_age' },
      { age: 'feudal', villagers: 27, text: 'Construí el Establo y la Herrería.', icons: ['building:stable', 'building:blacksmith'] },
      { age: 'feudal', villagers: 29, text: '+2 a oro (≈5).', icons: ['building:mining_camp'], split: { food: 14, wood: 10, gold: 5 } },
      { age: 'feudal', villagers: 29, text: 'Clic a Castillos. Mientras sube: Hacha de doble filo, Collera y +2 granjas.', icons: ['tech:castle_age', 'tech:double_bit_axe', 'tech:horse_collar'], tc: 'castle_age' },
      { age: 'castle', villagers: 29, text: 'Segundo establo y {heavy_cav} sin parar. Más aldeanos a oro.', icons: ['building:stable', 'line:heavy_cav'] },
      { age: 'castle', villagers: 34, text: 'Línea de sangre, armadura de caballería y 1 o 2 centros urbanos más.', icons: ['tech:bloodlines', 'tech:scale_barding', 'building:town_center'] },
    ],
    checklist: [
      { age: 'castle', text: 'Cría de animales (Husbandry)', icons: ['tech:husbandry'] },
      { age: 'castle', text: 'Forja para la caballería', icons: ['tech:forging'] },
    ],
  },
  {
    id: 'fc_boom',
    name: 'Castillos rápidos → Boom',
    summary: 'Feudal sin ejército, Castillos rápido y 2 o 3 centros urbanos nuevos. Ideal en mapas cerrados y contra la IA.',
    requires: [],
    difficulty: 'Fácil',
    reference: 'Clic a Feudal ≈ 10:30, clic a Castillos ≈ 13:40 y 60 aldeanos ≈ 22:30 (nivel medio).',
    youtube: 'aoe2 fast castle boom build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 10, text: '+4 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 4 } },
      { age: 'dark', villagers: 11, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 4 } },
      { age: 'dark', villagers: 16, text: '+5 a bayas. El primero construye una casa y el molino.', icons: ['building:mill'], split: { food: 12, wood: 4 } },
      { age: 'dark', villagers: 18, text: '+2 traen el segundo jabalí. Ovejas que terminan → granjas.', icons: ['building:farm'], split: { food: 14, wood: 4 } },
      { age: 'dark', villagers: 23, text: '+5 a madera en un segundo campamento (≈9).', icons: ['building:lumber_camp'], split: { food: 14, wood: 9 } },
      { age: 'dark', villagers: 26, text: '+3 a oro (campamento minero).', icons: ['building:mining_camp'], split: { food: 14, wood: 9, gold: 3 } },
      { age: 'dark', villagers: 26, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 26, text: 'Clic a Feudal. Mientras sube: ovejas → granjas (≈8).', icons: ['tech:feudal_age', 'building:farm'], tc: 'feudal_age' },
      { age: 'feudal', villagers: 26, text: 'Construí el Mercado y la Herrería (requisitos de Castillos).', icons: ['building:market', 'building:blacksmith'] },
      { age: 'feudal', villagers: 28, text: '+2 a madera.', icons: ['building:lumber_camp'], split: { food: 14, wood: 11, gold: 3 } },
      { age: 'feudal', villagers: 28, text: 'Clic a Castillos. Mientras sube: Hacha de doble filo, Collera y llevá ≈14 a madera.', icons: ['tech:castle_age', 'tech:double_bit_axe', 'tech:horse_collar'], tc: 'castle_age', split: { food: 11, wood: 14, gold: 3 } },
      { age: 'castle', villagers: 28, text: 'Construí 2 centros urbanos nuevos y producí aldeanos desde los 3.', icons: ['building:town_center', 'unit:villager'] },
      { age: 'castle', villagers: 40, text: 'Sierra de arco y ≈18 granjas. Después Carretilla.', icons: ['tech:bow_saw', 'building:farm', 'tech:wheelbarrow'] },
    ],
    checklist: [
      { age: 'castle', text: 'Arado pesado', icons: ['tech:heavy_plow'] },
      { age: 'castle', text: 'Minería de oro y un castillo o ejército para defender', icons: ['tech:gold_mining', 'building:castle'] },
    ],
  },
  {
    id: 'fc_unique',
    name: 'Castillos rápidos → {unique}',
    summary: 'Subí con piedra minada para construir un castillo al llegar y producir la unidad única de tu civilización.',
    requires: [],
    needsUnique: true,
    difficulty: 'Intermedia',
    reference: 'Como el boom: clic a Castillos ≈ 13:40 (nivel medio), con 650 de piedra para el castillo.',
    youtube: 'aoe2 fast castle unique unit build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 10, text: '+4 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 4 } },
      { age: 'dark', villagers: 11, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 4 } },
      { age: 'dark', villagers: 16, text: '+5 a bayas. El primero construye una casa y el molino.', icons: ['building:mill'], split: { food: 12, wood: 4 } },
      { age: 'dark', villagers: 18, text: '+2 traen el segundo jabalí. Ovejas que terminan → granjas.', icons: ['building:farm'], split: { food: 14, wood: 4 } },
      { age: 'dark', villagers: 23, text: '+5 a madera en un segundo campamento (≈9).', icons: ['building:lumber_camp'], split: { food: 14, wood: 9 } },
      { age: 'dark', villagers: 26, text: '+3 a oro (campamento minero).', icons: ['building:mining_camp'], split: { food: 14, wood: 9, gold: 3 } },
      { age: 'dark', villagers: 26, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 26, text: 'Clic a Feudal. Mientras sube: ovejas → granjas.', icons: ['tech:feudal_age', 'building:farm'], tc: 'feudal_age' },
      { age: 'feudal', villagers: 26, text: '4 aldeanos de comida a piedra (campamento minero). Construí Mercado y Herrería.', icons: ['building:mining_camp', 'building:market', 'building:blacksmith'], split: { food: 10, wood: 9, gold: 3, stone: 4 } },
      { age: 'feudal', villagers: 28, text: '+2 a piedra.', icons: ['building:mining_camp'], split: { food: 10, wood: 9, gold: 3, stone: 6 } },
      { age: 'feudal', villagers: 28, text: 'Clic a Castillos. Mientras sube: Hacha de doble filo y Collera.', icons: ['tech:castle_age', 'tech:double_bit_axe', 'tech:horse_collar'], tc: 'castle_age' },
      { age: 'castle', villagers: 28, text: 'Los de piedra construyen el castillo apenas llegás. Producí {unique} sin parar.', icons: ['building:castle', 'unique'] },
      { age: 'castle', villagers: 34, text: 'Piedra → oro. Investigá la tecnología única del castillo y mejoras de herrería.', icons: ['building:mining_camp', 'tech:gold_mining'] },
    ],
    checklist: [
      { age: 'castle', text: 'Mejora de élite de la unidad única cuando tengas economía', icons: ['unique'] },
      { age: 'castle', text: 'Centro urbano extra detrás del castillo', icons: ['building:town_center'] },
    ],
  },
  {
    id: 'fc_cav_archers',
    name: 'Castillos rápidos → Arqueros a caballo',
    summary: 'Economía de Castillos rápida y arqueros a caballo desde dos galerías, con Anillo de pulgar.',
    requires: ['cav_archer'],
    difficulty: 'Intermedia',
    reference: 'Como el FC a caballería: clic a Castillos ≈ 14:05 (nivel medio).',
    youtube: 'aoe2 fast castle cavalry archers build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 10, text: '+4 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 4 } },
      { age: 'dark', villagers: 11, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 4 } },
      { age: 'dark', villagers: 16, text: '+5 a bayas. El primero construye una casa y el molino.', icons: ['building:mill'], split: { food: 12, wood: 4 } },
      { age: 'dark', villagers: 18, text: '+2 traen el segundo jabalí. Ovejas que terminan → granjas.', icons: ['building:farm'], split: { food: 14, wood: 4 } },
      { age: 'dark', villagers: 24, text: '+6 a madera en un segundo campamento (≈10).', icons: ['building:lumber_camp'], split: { food: 14, wood: 10 } },
      { age: 'dark', villagers: 27, text: '+3 a oro (campamento minero).', icons: ['building:mining_camp'], split: { food: 14, wood: 10, gold: 3 } },
      { age: 'dark', villagers: 27, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 27, text: 'Clic a Feudal. Mientras sube: ovejas → granjas y construí Cuarteles.', icons: ['tech:feudal_age', 'building:barracks'], tc: 'feudal_age' },
      { age: 'feudal', villagers: 27, text: 'Construí la Galería de tiro con arco y la Herrería.', icons: ['building:archery_range', 'building:blacksmith'] },
      { age: 'feudal', villagers: 29, text: '+2 a oro (≈5).', icons: ['building:mining_camp'], split: { food: 14, wood: 10, gold: 5 } },
      { age: 'feudal', villagers: 29, text: 'Clic a Castillos. Mientras sube: Hacha de doble filo, Collera y más aldeanos a oro.', icons: ['tech:castle_age', 'tech:double_bit_axe', 'tech:horse_collar'], tc: 'castle_age' },
      { age: 'castle', villagers: 29, text: 'Segunda galería y arqueros a caballo sin parar.', icons: ['building:archery_range', 'unit:cavalry_archer'] },
      { age: 'castle', villagers: 34, text: 'Anillo de pulgar, Emplumado y Línea de sangre. Después, más centros urbanos.', icons: ['tech:thumb_ring', 'tech:fletching', 'tech:bloodlines'] },
    ],
    checklist: [
      { age: 'castle', text: 'Cría de animales (velocidad)', icons: ['tech:husbandry'] },
      { age: 'imperial', text: 'Tácticas partas', icons: ['tech:parthian_tactics'] },
    ],
  },
  {
    id: 'eagles',
    name: '{eagle} en Feudal',
    summary: 'Feudal rápido y {eagle} desde dos cuarteles para molestar y controlar el mapa (civilizaciones sin establo).',
    requires: ['eagle'],
    difficulty: 'Intermedia',
    reference: 'Clic a Feudal ≈ 8:50 con 18 aldeanos (referencia de Hera).',
    youtube: 'aoe2 eagle scout rush build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 8, text: '+2 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 2 } },
      { age: 'dark', villagers: 9, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 2 } },
      { age: 'dark', villagers: 10, text: '+1 a la caza bajo el centro urbano.', icons: ['unit:villager'], split: { food: 8, wood: 2 } },
      { age: 'dark', villagers: 11, text: '+1 construye una casa y el molino en las bayas.', icons: ['building:house', 'building:mill'], split: { food: 9, wood: 2 } },
      { age: 'dark', villagers: 12, text: '+1 atrae el segundo jabalí.', icons: ['unit:villager'], split: { food: 10, wood: 2 } },
      { age: 'dark', villagers: 16, text: '+4 a la caza bajo el centro urbano.', icons: ['unit:villager'], split: { food: 14, wood: 2 } },
      { age: 'dark', villagers: 18, text: '+2 a madera.', icons: ['building:lumber_camp'], split: { food: 14, wood: 4 } },
      { age: 'dark', villagers: 18, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 18, text: 'Clic a Feudal. Mientras sube: 3 de comida a madera y construí los Cuarteles.', icons: ['tech:feudal_age', 'building:barracks'], tc: 'feudal_age', split: { food: 11, wood: 7 } },
      { age: 'feudal', villagers: 18, text: '2 a oro y segundo cuartel. Producí {eagle} sin parar.', icons: ['building:mining_camp', 'building:barracks', 'line:eagle'], split: { food: 9, wood: 7, gold: 2 } },
      { age: 'feudal', villagers: 18, text: 'Hacha de doble filo.', icons: ['tech:double_bit_axe'] },
      { age: 'feudal', villagers: 24, text: 'Aldeanos nuevos a oro (≈6) y granjas. Construí la Herrería.', icons: ['building:mining_camp', 'building:farm', 'building:blacksmith'], split: { food: 11, wood: 7, gold: 6 } },
      { age: 'feudal', villagers: 30, text: 'Clic a Castillos. Investigá las mejoras de los cuarteles y armadura de infantería.', icons: ['tech:castle_age', 'tech:scale_mail'], tc: 'castle_age' },
      { age: 'castle', villagers: 30, text: 'En Castillos: mejora la línea, más centros urbanos y más oro.', icons: ['line:eagle', 'building:town_center'] },
    ],
    checklist: [
      { age: 'feudal', text: 'Armadura de infantería', icons: ['tech:scale_mail'] },
      { age: 'castle', text: 'Incendio provocado y Gambesones si aparecen', icons: ['tech:arson'] },
    ],
  },
  {
    id: 'scouts_archers',
    name: 'Exploradores → Arqueros',
    summary: 'Abrís con {light_cav} para molestar y explorar, y en Feudal pasás a arqueros desde dos galerías.',
    requires: ['light_cav', 'archer'],
    difficulty: 'Intermedia',
    reference: 'Igual que la de exploradores hasta Feudal: clic ≈ 7:55 (nivel medio).',
    youtube: 'aoe2 scouts into archers build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 9, text: '+3 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 3 } },
      { age: 'dark', villagers: 10, text: '+1 atrae el primer jabalí al centro urbano y después sigue con las ovejas.', icons: ['unit:villager'], split: { food: 7, wood: 3 } },
      { age: 'dark', villagers: 14, text: '+4 a bayas. El primero construye una casa y el molino.', icons: ['building:mill', 'building:house'], split: { food: 11, wood: 3 } },
      { age: 'dark', villagers: 16, text: '+2 traen el segundo jabalí. Cuando se terminen las ovejas, empezá a hacer granjas.', icons: ['building:farm'], split: { food: 13, wood: 3 } },
      { age: 'dark', villagers: 20, text: '+4 a madera en un segundo campamento maderero.', icons: ['building:lumber_camp'], split: { food: 13, wood: 7 } },
      { age: 'dark', villagers: 20, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 20, text: 'Clic a Feudal. Mientras sube: 3 aldeanos de comida a madera (≈10) y uno construye Cuarteles.', icons: ['tech:feudal_age', 'building:barracks'], tc: 'feudal_age', split: { food: 10, wood: 10 } },
      { age: 'feudal', villagers: 20, text: 'Construí el Establo y hacé 3 o 4 {light_cav} para molestar y ver qué hace el rival.', icons: ['building:stable', 'line:light_cav'] },
      { age: 'feudal', villagers: 20, text: 'Investigá Hacha de doble filo.', icons: ['tech:double_bit_axe'] },
      { age: 'feudal', villagers: 24, text: '+4 a oro (campamento minero) y construí 2 Galerías de tiro con arco.', icons: ['building:mining_camp', 'building:archery_range'], split: { food: 10, wood: 10, gold: 4 } },
      { age: 'feudal', villagers: 28, text: 'Arqueros sin parar. Herrería y Emplumado. Los aldeanos nuevos van a granjas.', icons: ['unit:archer', 'building:blacksmith', 'tech:fletching'], split: { food: 14, wood: 10, gold: 4 } },
      { age: 'feudal', villagers: 31, text: '+3 a oro. Carretilla y Collera.', icons: ['tech:wheelbarrow', 'tech:horse_collar'], tc: 'wheelbarrow', split: { food: 14, wood: 10, gold: 7 } },
      { age: 'feudal', villagers: 33, text: 'Clic a Castillos. Seguí presionando con arqueros y {light_cav}.', icons: ['tech:castle_age'], tc: 'castle_age', split: { food: 16, wood: 10, gold: 7 } },
      { age: 'castle', villagers: 33, text: 'En Castillos: Ballestero, Flecha perforante y 1 o 2 centros urbanos más.', icons: ['unit:crossbowman', 'tech:bodkin_arrow', 'building:town_center'] },
    ],
    checklist: [
      { age: 'feudal', text: 'No pierdas los exploradores: retiralos cuando aparezcan lanceros', icons: ['line:light_cav'] },
      { age: 'castle', text: 'Anillo de pulgar', icons: ['tech:thumb_ring'] },
    ],
  },
  {
    id: 'skirm_spear',
    name: 'Feudal defensivo: hostigadores y lanceros',
    summary: 'Respondés a la apertura rival con unidades sin oro (hostigadores contra arqueros, lanceros contra exploradores) y subís a Castillos.',
    requires: ['skirm', 'spear'],
    difficulty: 'Fácil',
    reference: 'Dark Age como la de arqueros: clic a Feudal ≈ 8:20 (nivel medio).',
    youtube: 'aoe2 skirmishers spearmen feudal defense',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 10, text: '+4 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 4 } },
      { age: 'dark', villagers: 11, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 4 } },
      { age: 'dark', villagers: 15, text: '+4 a bayas. El primero construye una casa y el molino.', icons: ['building:mill'], split: { food: 11, wood: 4 } },
      { age: 'dark', villagers: 17, text: '+2 traen el segundo jabalí.', icons: ['unit:villager'], split: { food: 13, wood: 4 } },
      { age: 'dark', villagers: 21, text: '+4 a madera (≈8). Si se acaban las ovejas, granjas.', icons: ['building:lumber_camp', 'building:farm'], split: { food: 13, wood: 8 } },
      { age: 'dark', villagers: 21, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 21, text: 'Clic a Feudal. Mientras sube, uno construye Cuarteles.', icons: ['tech:feudal_age', 'building:barracks'], tc: 'feudal_age' },
      { age: 'feudal', villagers: 21, text: 'Galería de tiro: hostigadores si el rival abre con arqueros. Lanceros desde los cuarteles si abre con exploradores.', icons: ['building:archery_range', 'line:skirm', 'line:spear'] },
      { age: 'feudal', villagers: 21, text: 'Investigá Hacha de doble filo.', icons: ['tech:double_bit_axe'] },
      { age: 'feudal', villagers: 25, text: 'Aldeanos nuevos a madera y granjas: estas unidades no gastan oro.', icons: ['building:lumber_camp', 'building:farm'], split: { food: 15, wood: 10 } },
      { age: 'feudal', villagers: 28, text: 'Herrería, Collera y Carretilla.', icons: ['building:blacksmith', 'tech:horse_collar', 'tech:wheelbarrow'], tc: 'wheelbarrow', split: { food: 17, wood: 11 } },
      { age: 'feudal', villagers: 31, text: '+3 a oro para subir a Castillos.', icons: ['building:mining_camp'], split: { food: 17, wood: 11, gold: 3 } },
      { age: 'feudal', villagers: 32, text: 'Clic a Castillos con el ejército cuidando tu base.', icons: ['tech:castle_age'], tc: 'castle_age', split: { food: 17, wood: 11, gold: 4 } },
      { age: 'castle', villagers: 32, text: 'En Castillos: pasá a tu ejército principal y 1 o 2 centros urbanos más.', icons: ['building:town_center'] },
    ],
    checklist: [
      { age: 'feudal', text: 'Armadura acolchada de arquero si el rival tiene arqueros', icons: ['tech:padded_archer_armor'] },
      { age: 'castle', text: 'Hostigador de élite y Piquero si siguen viniendo', icons: ['unit:elite_skirmisher', 'unit:pikeman'] },
    ],
  },
  {
    id: 'trush',
    name: 'Atalayas en Feudal (tower rush)',
    summary: 'Juntás piedra en Alta Edad Media y en Feudal levantás atalayas sobre los recursos del rival para quitárselos.',
    requires: [],
    difficulty: 'Avanzada',
    reference: 'Clic a Feudal con ≈150 de piedra para la primera atalaya (cuesta 125 de piedra y 25 de madera).',
    youtube: 'aoe2 tower rush build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 9, text: '+3 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 3 } },
      { age: 'dark', villagers: 10, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 3 } },
      { age: 'dark', villagers: 13, text: '+3 a bayas. El primero construye una casa y el molino.', icons: ['building:mill', 'building:house'], split: { food: 10, wood: 3 } },
      { age: 'dark', villagers: 15, text: '+2 traen el segundo jabalí.', icons: ['unit:villager'], split: { food: 12, wood: 3 } },
      { age: 'dark', villagers: 17, text: '+2 a madera.', icons: ['building:lumber_camp'], split: { food: 12, wood: 5 } },
      { age: 'dark', villagers: 20, text: '+3 a piedra (campamento minero).', icons: ['building:mining_camp'], split: { food: 12, wood: 5, stone: 3 } },
      { age: 'dark', villagers: 20, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 20, text: 'Clic a Feudal. Mientras sube, 3 aldeanos con Telar van a la base rival con madera para casas o empalizada.', icons: ['tech:feudal_age', 'building:house', 'building:palisade_wall'], tc: 'feudal_age' },
      { age: 'feudal', villagers: 20, text: 'Atalayas sobre el oro, la madera o las bayas del rival. Los aldeanos nuevos van a piedra.', icons: ['building:watch_tower', 'building:mining_camp'] },
      { age: 'feudal', villagers: 23, text: 'Galería de tiro y arqueros u hostigadores para cuidar a los que construyen.', icons: ['building:archery_range', 'unit:archer'] },
      { age: 'feudal', villagers: 26, text: 'Cuando el rival cede recursos, pasá los de piedra a oro y madera. Carretilla.', icons: ['building:mining_camp', 'tech:wheelbarrow'], tc: 'wheelbarrow' },
      { age: 'feudal', villagers: 30, text: 'Herrería y clic a Castillos.', icons: ['building:blacksmith', 'tech:castle_age'], tc: 'castle_age' },
      { age: 'castle', villagers: 30, text: 'En Castillos: un castillo adelantado o centros urbanos, según cómo haya salido.', icons: ['building:castle', 'building:town_center'] },
    ],
    checklist: [
      { age: 'feudal', text: 'Atalayas pegadas a los recursos, no en el medio de la nada', icons: ['building:watch_tower'] },
      { age: 'feudal', text: 'Mandá los aldeanos con Telar', icons: ['tech:loom'] },
    ],
  },
  {
    id: 'fc_monks',
    name: 'Castillos rápidos → Monjes y reliquias',
    summary: 'Castillos rápido para juntar las reliquias (oro sin minar) y defender o atacar con monjes.',
    requires: ['monk'],
    difficulty: 'Intermedia',
    reference: 'Como el FC a caballería: clic a Castillos ≈ 14:05 (nivel medio).',
    youtube: 'aoe2 fast castle monks relics build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 10, text: '+4 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 4 } },
      { age: 'dark', villagers: 11, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 4 } },
      { age: 'dark', villagers: 16, text: '+5 a bayas. El primero construye una casa y el molino.', icons: ['building:mill'], split: { food: 12, wood: 4 } },
      { age: 'dark', villagers: 18, text: '+2 traen el segundo jabalí. Ovejas que terminan → granjas.', icons: ['building:farm'], split: { food: 14, wood: 4 } },
      { age: 'dark', villagers: 24, text: '+6 a madera en un segundo campamento (≈10).', icons: ['building:lumber_camp'], split: { food: 14, wood: 10 } },
      { age: 'dark', villagers: 27, text: '+3 a oro (campamento minero).', icons: ['building:mining_camp'], split: { food: 14, wood: 10, gold: 3 } },
      { age: 'dark', villagers: 27, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 27, text: 'Clic a Feudal. Mientras sube: ovejas → granjas (≈8).', icons: ['tech:feudal_age', 'building:farm'], tc: 'feudal_age' },
      { age: 'feudal', villagers: 27, text: 'Construí el Mercado y la Herrería (requisitos de Castillos).', icons: ['building:market', 'building:blacksmith'] },
      { age: 'feudal', villagers: 29, text: '+2 a oro (≈5).', icons: ['building:mining_camp'], split: { food: 14, wood: 10, gold: 5 } },
      { age: 'feudal', villagers: 29, text: 'Clic a Castillos. Mientras sube: Hacha de doble filo y Collera.', icons: ['tech:castle_age', 'tech:double_bit_axe', 'tech:horse_collar'], tc: 'castle_age' },
      { age: 'castle', villagers: 29, text: 'Monasterio apenas llegás y un monje por reliquia. Más aldeanos a oro.', icons: ['building:monastery', 'unit:monk'] },
      { age: 'castle', villagers: 34, text: 'Segundo monasterio, Fervor y Redención. Después, 1 o 2 centros urbanos más.', icons: ['tech:fervor', 'tech:redemption', 'building:town_center'] },
    ],
    checklist: [
      { age: 'castle', text: 'Llevá las reliquias al monasterio: dan oro sin parar', icons: ['unit:monk'] },
      { age: 'castle', text: 'Santidad y Expiación', icons: ['tech:sanctity', 'tech:atonement'] },
    ],
  },
  {
    id: 'fc_camels',
    name: 'Castillos rápidos → Camellos',
    summary: 'Castillos rápido y camellos desde dos establos: le ganan a la caballería pesada del rival.',
    requires: ['camel'],
    difficulty: 'Fácil',
    reference: 'Como el FC a caballería: clic a Castillos ≈ 14:05 (nivel medio).',
    youtube: 'aoe2 fast castle camels build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 10, text: '+4 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 4 } },
      { age: 'dark', villagers: 11, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 4 } },
      { age: 'dark', villagers: 16, text: '+5 a bayas. El primero construye una casa y el molino.', icons: ['building:mill'], split: { food: 12, wood: 4 } },
      { age: 'dark', villagers: 18, text: '+2 traen el segundo jabalí. Ovejas que terminan → granjas.', icons: ['building:farm'], split: { food: 14, wood: 4 } },
      { age: 'dark', villagers: 24, text: '+6 a madera en un segundo campamento (≈10).', icons: ['building:lumber_camp'], split: { food: 14, wood: 10 } },
      { age: 'dark', villagers: 27, text: '+3 a oro (campamento minero).', icons: ['building:mining_camp'], split: { food: 14, wood: 10, gold: 3 } },
      { age: 'dark', villagers: 27, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 27, text: 'Clic a Feudal. Mientras sube: ovejas → granjas (≈8) y construí Cuarteles.', icons: ['tech:feudal_age', 'building:farm', 'building:barracks'], tc: 'feudal_age' },
      { age: 'feudal', villagers: 27, text: 'Construí el Establo y la Herrería.', icons: ['building:stable', 'building:blacksmith'] },
      { age: 'feudal', villagers: 29, text: '+2 a oro (≈5).', icons: ['building:mining_camp'], split: { food: 14, wood: 10, gold: 5 } },
      { age: 'feudal', villagers: 29, text: 'Clic a Castillos. Mientras sube: Hacha de doble filo, Collera y +2 granjas.', icons: ['tech:castle_age', 'tech:double_bit_axe', 'tech:horse_collar'], tc: 'castle_age' },
      { age: 'castle', villagers: 29, text: 'Segundo establo y camellos sin parar. Más aldeanos a oro.', icons: ['building:stable', 'line:camel'] },
      { age: 'castle', villagers: 34, text: 'Línea de sangre, armadura de caballería y 1 o 2 centros urbanos más.', icons: ['tech:bloodlines', 'tech:scale_barding', 'building:town_center'] },
    ],
    checklist: [
      { age: 'castle', text: 'Ganadería (velocidad)', icons: ['tech:husbandry'] },
      { age: 'imperial', text: 'Camello con armadura', icons: ['unit:heavy_camel'] },
    ],
  },
  {
    id: 'fc_elephants',
    name: 'Castillos rápidos → Elefantes',
    summary: 'Castillos rápido con mucha comida y oro para sacar elefantes, lentos pero muy resistentes.',
    requires: ['elephant'],
    difficulty: 'Intermedia',
    reference: 'Como el FC a caballería: clic a Castillos ≈ 14:05 (nivel medio).',
    youtube: 'aoe2 fast castle battle elephants build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 10, text: '+4 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 4 } },
      { age: 'dark', villagers: 11, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 4 } },
      { age: 'dark', villagers: 16, text: '+5 a bayas. El primero construye una casa y el molino.', icons: ['building:mill'], split: { food: 12, wood: 4 } },
      { age: 'dark', villagers: 18, text: '+2 traen el segundo jabalí. Ovejas que terminan → granjas.', icons: ['building:farm'], split: { food: 14, wood: 4 } },
      { age: 'dark', villagers: 24, text: '+6 a madera en un segundo campamento (≈10).', icons: ['building:lumber_camp'], split: { food: 14, wood: 10 } },
      { age: 'dark', villagers: 27, text: '+3 a oro (campamento minero).', icons: ['building:mining_camp'], split: { food: 14, wood: 10, gold: 3 } },
      { age: 'dark', villagers: 27, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 27, text: 'Clic a Feudal. Mientras sube: ovejas → granjas (≈8) y construí Cuarteles.', icons: ['tech:feudal_age', 'building:farm', 'building:barracks'], tc: 'feudal_age' },
      { age: 'feudal', villagers: 27, text: 'Construí el Establo y la Herrería.', icons: ['building:stable', 'building:blacksmith'] },
      { age: 'feudal', villagers: 30, text: '+3 a oro (≈6). Los elefantes piden mucho oro.', icons: ['building:mining_camp'], split: { food: 14, wood: 10, gold: 6 } },
      { age: 'feudal', villagers: 30, text: 'Clic a Castillos. Mientras sube: Hacha de doble filo, Collera y +3 granjas.', icons: ['tech:castle_age', 'tech:double_bit_axe', 'tech:horse_collar'], tc: 'castle_age' },
      { age: 'castle', villagers: 30, text: 'Elefantes sin parar desde el establo. Más aldeanos a oro y granjas.', icons: ['building:stable', 'line:elephant'] },
      { age: 'castle', villagers: 36, text: 'Línea de sangre, armadura de caballería y un centro urbano más.', icons: ['tech:bloodlines', 'tech:scale_barding', 'building:town_center'] },
    ],
    checklist: [
      { age: 'castle', text: 'Cuidalos de los monjes y los lanceros del rival', icons: ['unit:monk', 'unit:spearman'] },
      { age: 'castle', text: 'Forja', icons: ['tech:forging'] },
    ],
  },
  {
    id: 'fast_imperial',
    name: 'Imperial rápido',
    summary: 'Castillos sin ejército y directo a Imperial para sacar las mejores unidades y la pólvora antes que el rival. Arriesgada en mapas abiertos.',
    requires: [],
    difficulty: 'Avanzada',
    reference: 'Como el boom hasta Castillos (clic ≈ 13:40, nivel medio); después casi todo a oro.',
    youtube: 'aoe2 fast imperial build order',
    steps: [
      ...DARK_AGE_START,
      { age: 'dark', villagers: 10, text: '+4 a madera. El primero construye el campamento maderero.', icons: ['building:lumber_camp'], split: { food: 6, wood: 4 } },
      { age: 'dark', villagers: 11, text: '+1 atrae el primer jabalí.', icons: ['unit:villager'], split: { food: 7, wood: 4 } },
      { age: 'dark', villagers: 16, text: '+5 a bayas. El primero construye una casa y el molino.', icons: ['building:mill'], split: { food: 12, wood: 4 } },
      { age: 'dark', villagers: 18, text: '+2 traen el segundo jabalí. Ovejas que terminan → granjas.', icons: ['building:farm'], split: { food: 14, wood: 4 } },
      { age: 'dark', villagers: 23, text: '+5 a madera en un segundo campamento (≈9).', icons: ['building:lumber_camp'], split: { food: 14, wood: 9 } },
      { age: 'dark', villagers: 26, text: '+3 a oro (campamento minero).', icons: ['building:mining_camp'], split: { food: 14, wood: 9, gold: 3 } },
      { age: 'dark', villagers: 26, text: 'Investigá Telar.', icons: ['tech:loom'], tc: 'loom' },
      { age: 'dark', villagers: 26, text: 'Clic a Feudal. Mientras sube: ovejas → granjas (≈8).', icons: ['tech:feudal_age', 'building:farm'], tc: 'feudal_age' },
      { age: 'feudal', villagers: 26, text: 'Construí el Mercado y la Herrería (requisitos de Castillos).', icons: ['building:market', 'building:blacksmith'] },
      { age: 'feudal', villagers: 28, text: '+2 a oro.', icons: ['building:mining_camp'], split: { food: 14, wood: 9, gold: 5 } },
      { age: 'feudal', villagers: 28, text: 'Clic a Castillos. Mientras sube: Hacha de doble filo y Collera.', icons: ['tech:castle_age', 'tech:double_bit_axe', 'tech:horse_collar'], tc: 'castle_age' },
      { age: 'castle', villagers: 28, text: 'Construí la Universidad y el Monasterio (requisitos de Imperial). Aldeanos nuevos a oro.', icons: ['building:university', 'building:monastery', 'building:mining_camp'] },
      { age: 'castle', villagers: 33, text: '+5 a oro (≈10) y un centro urbano más. Vendé madera o comida en el mercado si falta oro.', icons: ['building:mining_camp', 'building:town_center', 'building:market'], split: { food: 14, wood: 9, gold: 10 } },
      { age: 'castle', villagers: 33, text: 'Clic a Imperial.', icons: ['tech:imperial_age'], tc: 'imperial_age' },
      { age: 'imperial', villagers: 33, text: 'En Imperial: tus mejores unidades o la pólvora, trabuquetes y más centros urbanos.', icons: ['unit:trebuchet', 'building:town_center'] },
    ],
    checklist: [
      { age: 'castle', text: 'Un castillo o torres si el rival ataca mientras subís', icons: ['building:castle'] },
      { age: 'imperial', text: 'Rotación de cultivos y las mejoras de la Universidad', icons: ['tech:crop_rotation'] },
    ],
  },
]

export function buildById(id: string | null | undefined): Build | null {
  return BUILDS.find((build) => build.id === id) ?? null
}

// Checklist general por edad. Las builds agregan sus propios puntos.
export const GENERAL_CHECKLIST: { age: Age; text: string; icons: Icon[] }[] = [
  { age: 'dark', text: 'Explorá con el explorador: 8 ovejas, 2 jabalíes, bayas, oro y piedra', icons: ['line:light_cav'] },
  { age: 'dark', text: 'Centro urbano produciendo aldeanos sin parar', icons: ['building:town_center', 'unit:villager'] },
  { age: 'dark', text: 'Casas a tiempo: una cada 5 aldeanos', icons: ['building:house'] },
  { age: 'dark', text: 'Telar antes de subir a Feudal', icons: ['tech:loom'] },
  { age: 'feudal', text: 'Hacha de doble filo', icons: ['tech:double_bit_axe'] },
  { age: 'feudal', text: 'Collera', icons: ['tech:horse_collar'] },
  { age: 'feudal', text: 'Carretilla', icons: ['tech:wheelbarrow'] },
  { age: 'feudal', text: 'Explorá la base rival: ¿qué edificios militares tiene?', icons: ['line:light_cav'] },
  { age: 'castle', text: 'Sierra de arco y Arado pesado', icons: ['tech:bow_saw', 'tech:heavy_plow'] },
  { age: 'castle', text: 'Minería de oro', icons: ['tech:gold_mining'] },
  { age: 'castle', text: '1 a 3 centros urbanos más', icons: ['building:town_center'] },
  { age: 'castle', text: 'Universidad y Monasterio para reliquias', icons: ['building:university', 'building:monastery'] },
  { age: 'imperial', text: 'Mejoras finales de herrería de tu ejército principal', icons: ['building:blacksmith'] },
  { age: 'imperial', text: 'Trabuquetes para castillos y defensas', icons: ['unit:trebuchet'] },
]
