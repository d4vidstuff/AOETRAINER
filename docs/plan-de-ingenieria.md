# Plan de ingeniería: asistente para Age of Empires II DE

Fecha: 2026-12-04

## Resumen y alcance

El asistente se construye en cuatro fases sobre un núcleo común de conocimiento del juego: primero análisis post-partida a partir de replays, después un overlay en vivo, y al final el coach conversacional que unifica ambos. Se empieza por los replays porque son la fuente de datos más estable y no tocan el proceso del juego.

- **Juego:** Age of Empires II: Definitive Edition, en PC (versión Xbox / Microsoft Store).
- **Producto 1, post-partida:** el jugador sube una replay `.aoe2record` y recibe métricas de economía y macro, y feedback comparado contra una build order de referencia.
- **Producto 2, overlay en vivo:** una ventana transparente sobre el juego que lee lo que ya se ve en pantalla y sugiere el siguiente paso (aldeanos, edad, producción).
- **Principio de diseño:** solo se usa información que el jugador ya tiene a la vista.
- **Contexto:** uso personal, partidas contra IA y práctica. Ver [decisiones](decisiones.md).

## Restricciones y riesgos clave

El mayor riesgo es el overlay en vivo: no hay una API oficial con el estado de una partida en curso, y el juego detecta procesos que interfieren. Por eso el overlay se diseña sin inyectar código ni leer memoria del juego.

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Sin API oficial de estado en vivo | Alto | Leer el HUD por captura de pantalla, no por memoria. Spike de 1 semana para validar precisión |
| El juego bloquea procesos que interfieren: el [soporte oficial](https://support.ageofempires.com/hc/en-us/categories/360002911132-Age-of-Empires-II-Definitive-Edition) lista antivirus, malware y *game overlays* como causa del aviso | Alto | Overlay como ventana separada, transparente y *click-through*, sin hooks ni inyección. Probar en la instalación de Xbox / Microsoft Store |
| Ayuda en vivo en partidas competitivas puede considerarse ventaja injusta | Bajo | Uso solo contra IA y práctica; ranked queda fuera |
| Las APIs de terceros cambian o se detienen: un [hilo del foro oficial](https://forums.ageofempires.com/t/api-for-aoe2/242081) reporta la base de datos de aoe2.net detenida en julio 2023 | Medio | Capa de adaptadores con caché local; ninguna función crítica depende de una API externa |
| Los parches cambian el formato de replay | Medio | Fijar versión del parser, corpus de replays de referencia y test de regresión por parche |
| Costo y latencia del LLM en el coach | Bajo | El LLM solo explica; las reglas y métricas las calcula código determinístico |

## Arquitectura

```mermaid
flowchart LR
    subgraph F1[Fase 1: post-partida]
        R[Replay .aoe2record] --> P[Parser mgz]
        P --> C
        C --> I[Informe]
    end
    subgraph F2[Fase 2: en vivo]
        S[Pantalla del juego] --> H[Lectura del HUD: captura y OCR]
        H --> C
        C --> O[Overlay]
    end
    subgraph F3[Fase 3: conocimiento y coach]
        K[Conocimiento: builds y datos YAML] --> C
        CO[Coach: Claude, tool use] --> C
    end
    C[Núcleo local: FastAPI + SQLite, métricas y reglas, cálculo sin LLM]
```

El parser y la lectura del HUD solo traducen entradas a eventos; el núcleo calcula métricas y reglas, y el coach llama al núcleo en lugar de calcular por su cuenta.

## Fuentes de datos

| Fuente | Qué aporta | Estado y riesgo |
| --- | --- | --- |
| [aoc-mgz (`mgz`)](https://github.com/AoEInsights/aoc-mgz) | Parser en Python de replays DE `.aoe2record`, con modo rápido y modo completo | Elegido para la fase 1. El modo rápido cubre el 80-90% de los datos según su README |
| [aoe2rec](https://lib.rs/crates/aoe2rec) y [aoe2rec-js](https://docs.rs/crate/aoe2rec-js/latest/source/README.md) | Parser en Rust y versión WASM para el navegador | Alternativa |
| [Worlds Edge Link API (docs de LibreMatch)](https://librematch.github.io/wiki/getting-started/example-lobby-browser.html) | Lobbies sin autenticación, polling recomendado de 5 s; historial de partidas por ID | No oficial. Solo perfil e historial, detrás de un adaptador |
| aoe2.net | Estadísticas históricas | Evitar como dependencia |
| Datos del juego (unidades, techs, civilizaciones) | Costos y tiempos para validar builds | A decidir en un spike: extraer de los archivos del juego o usar un dataset comunitario |
| Build orders curadas | Referencias por civilización y estrategia | Se escriben a mano en YAML versionado, con la fuente de cada una |

Punto a validar en la fase 0: si el juego escribe la replay mientras la partida está en curso, se podría leer estado en vivo desde ese archivo en lugar de la pantalla. No está confirmado en las fuentes.

## Stack tecnológico

| Capa | Elección | Por qué | Alternativa |
| --- | --- | --- | --- |
| Núcleo y análisis | Python 3.12 + `aoe2rec-py`, con `mgz` de respaldo | `aoe2rec` lee la versión actual (68.9); `mgz` llega hasta la 66.6 y cubre las anteriores a la 62 | Un solo parser |
| API local | FastAPI, empaquetada con PyInstaller como *sidecar* de Tauri | Contrato único entre overlay, análisis y coach; viaja dentro del instalador | Llamadas directas a librería |
| Almacenamiento | SQLite + archivos Parquet | Cero administración | Postgres si se publica |
| App de escritorio y overlay | Tauri 2 | Genera el `.exe` y el instalador de Windows; ventana transparente y *click-through*, bajo consumo | Electron |
| Interfaz | React + Vite + Tailwind + shadcn/ui | Componentes accesibles copiados al proyecto | Componentes propios |
| Captura de pantalla | Windows Graphics Capture API | No inyecta en el proceso del juego | DXGI Desktop Duplication |
| Lectura del HUD | Template matching + OCR (PaddleOCR o Tesseract) | Los contadores e íconos del HUD son repetibles | Modelo de visión pequeño |
| Coach conversacional | API de Claude con *tool use* sobre el núcleo | Explica y responde; no calcula | Modelo local |
| Base de conocimiento | YAML versionado en Git | Revisable, con fuente y versión de parche | Base de datos |
| Build del `.exe` | GitHub Actions en Windows | El instalador se compila y prueba en cada cambio | Build manual local |

## Roadmap por fases

Duraciones estimadas.

```mermaid
flowchart LR
    F0["Fase 0: Cimientos<br/>1 semana<br/>Repo, corpus de replays, spikes"] -->|"Compuerta: 30 replays parsean sin error"| F1
    F1["Fase 1: Post-partida<br/>3 semanas<br/>Parser, métricas, informe"] -->|"Compuerta: métricas a 1 aldeano en 5 replays"| F2
    F2["Fase 2: Overlay en vivo<br/>4 semanas<br/>HUD y sugerencias"] -->|"Compuerta: HUD 98% de aciertos y menos de 500 ms"| F3
    F3["Fase 3: Coach<br/>2 semanas<br/>Claude con tool use"]
```

La fase 1 es el primer entregable útil: un informe de una partida real.

## Testing, calidad y métricas

Los umbrales son objetivos propuestos, a ajustar con los primeros resultados.

| Área | Cómo se prueba | Objetivo propuesto |
| --- | --- | --- |
| Parser de replays | Corpus de 30 replays reales de distintas civilizaciones y parches, con resultados verificados a mano | 100% parsea sin error; test de regresión en cada parche |
| Métricas de economía | Comparar contra valores observados a mano en 5 replays (aldeanos a los 10 minutos, tiempo de cada edad) | Diferencia de 1 aldeano o menos |
| Lectura del HUD | Capturas etiquetadas por resolución (1080p, 1440p, 4K) y tamaño de interfaz | 98% de aciertos en recursos y población |
| Latencia del overlay | Medir de la captura a la sugerencia en pantalla | Menos de 500 ms |
| Impacto en el juego | Medir cuadros por segundo con y sin el overlay | Caída menor al 3% |
| Coach | 40 preguntas de prueba con respuestas esperadas, revisadas por un jugador | Sin cifras inventadas; cada dato cita su fuente |

## Backlog inicial

- [ ] Juntar 30 replays propias de distintas civilizaciones y parches
- [x] Estructura del repo: núcleo, API local e interfaz de escritorio
- [x] Análisis de una replay con `mgz` a un informe JSON
- [x] Buscador de partidas por jugador con descarga de replays
- [x] Parser compatible con la versión actual del juego (68.9)
- [ ] Volcar eventos a Parquet para comparar varias partidas
- [x] Overlay v1: reloj manual con atajos, build order, coach, checklist y "¿con qué ataco?", con iconos del juego y estrategias por civilización
- [ ] Overlay v2: iniciar el reloj solo al detectar la partida nueva (carpeta de replays) y leer el HUD por captura
- [ ] Curvas de referencia (edades y aldeanos por minuto) a partir de replays de buenos jugadores, para el criterio del overlay
- [x] Primeras métricas: aldeanos encolados por minuto y tiempo de cada edad
- [x] App de escritorio con Tauri + shadcn/ui y build del `.exe` en CI
- [ ] Comparación contra una build order de referencia
- [ ] Formato YAML de build orders y 3 builds de referencia
- [ ] Spike de 1 semana: lectura del HUD por captura de pantalla en 1080p
- [ ] Spike de 2 días: comprobar si el juego escribe la replay durante la partida
- [ ] Localizar dónde guarda las replays la versión Xbox / Microsoft Store
