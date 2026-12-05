# AOETRAINER

Asistente personal para **Age of Empires II: Definitive Edition** (versión Xbox / Microsoft Store en PC), pensado para practicar contra la IA.

Dos productos sobre un mismo núcleo:

1. **Análisis post-partida:** lee una replay `.aoe2record` (subida o descargada con el buscador de partidas) y muestra tiempos de cada edad, aldeanos encolados, tecnologías de economía y observaciones.
2. **Overlay en vivo** (fase 2, pendiente): ventana transparente sobre el juego que lee el HUD por captura de pantalla.

Más adelante, un **coach conversacional** (Claude con *tool use*) que consulta el núcleo en lugar de calcular por su cuenta.

## Estado

Fase 1 en curso: la app analiza replays propias o de cualquier jugador con partidas online recientes. [Última release](https://github.com/d4vidstuff/AOETRAINER/releases/latest).

- [Plan de ingeniería](docs/plan-de-ingenieria.md)
- [Decisiones y supuestos](docs/decisiones.md)

## Descargar el `.exe`

Cada push a `main` compila la app en GitHub Actions y publica una [release](https://github.com/d4vidstuff/AOETRAINER/releases/latest) con dos archivos:

- **`AOETRAINER_<versión>_x64-setup.exe`:** instalador para Windows.
- **`AOETRAINER_<versión>_x64-portable.zip`:** versión sin instalar; descomprimí la carpeta completa y abrí `aoetrainer.exe`.

Requiere Windows 10 u 11 con WebView2 (viene con Windows; el instalador lo descarga si falta). La versión instalada se ve junto al nombre de la app.

La versión de cada release es `MAYOR.MENOR` de `app/src-tauri/tauri.conf.json` más el número de ejecución del workflow (por ejemplo `v0.1.7`).

## Estructura

```
core/   Núcleo en Python: parsers de replays, métricas, buscador y API local (FastAPI)
app/    App de escritorio: Tauri 2 + React + Tailwind + shadcn/ui
docs/   Plan y decisiones
```

Al abrir la app, Tauri elige un puerto local libre y lanza el núcleo empaquetado (`aoetrainer-core.exe`) como proceso auxiliar. La interfaz le envía la replay por `http://127.0.0.1:<puerto>/analyze`. Todo corre en la computadora; nada sale a internet. Si la app se cierra, el núcleo se cierra solo.

## Desarrollo

Requisitos: Python 3.12+, Node 22+, Rust estable. En Windows, además, las [dependencias de Tauri](https://v2.tauri.app/start/prerequisites/).

```bash
# Núcleo
cd core
python -m venv .venv
.venv\Scripts\Activate.ps1                         # Windows (PowerShell); en Linux/macOS: source .venv/bin/activate
pip install -e ".[dev]"
python -m pytest

# Interfaz en el navegador (con el núcleo corriendo en el puerto 8765)
python -m aoetrainer_core --port 8765
cd ../app && npm install && npm run dev            # http://localhost:5173

# App de escritorio
cd core && python scripts/build_sidecar.py         # genera app/src-tauri/binaries/aoetrainer-core-<triple>.exe
cd ../app && npx tauri dev                         # o: npx tauri build
```

## Buscador de partidas

En la pestaña **Buscar partidas** se escribe el nombre exacto de un jugador (con mayúsculas) o su ID de perfil. La app lista sus partidas online recientes y, si el servidor del juego guardó la replay, la descarga y la analiza desde el punto de vista de ese jugador.

- Usa la API comunitaria del juego (World's Edge Link), documentada por la comunidad en [LibreMatch](https://librematch.github.io/wiki/). No es una API oficial; todo el acceso está en `core/src/aoetrainer_core/community.py` para poder cambiarla si deja de funcionar.
- Las replays descargadas se guardan en `%LOCALAPPDATA%\AOETRAINER\replays` para no bajarlas dos veces.
- La duración de la lista es tiempo real; la del informe es tiempo de juego (a velocidad normal corre más rápido).

## Qué mide y qué no

Una replay guarda los comandos de cada jugador, no el estado del juego:

- **Llegada a cada edad:** exacta; sale de los avisos del juego. Se reconocen los idiomas principales del juego (español, inglés, portugués, chino, turco, entre otros); si la partida está en otro, la app lo avisa.
- **Clic de investigación:** el momento del comando. Si se canceló, la replay no lo distingue.
- **Aldeanos encolados:** cota superior de los producidos; no descuenta cancelaciones ni colas frenadas por falta de casas o recursos.

### Versiones del juego

| Versión de la replay | Parser | Resultado |
| --- | --- | --- |
| 62 en adelante (incluida la actual, 68.9) | [aoe2rec](https://github.com/aoe2ct/aoe2rec) | Completo |
| 37 a 61 | [mgz](https://github.com/happyleavesaoc/aoc-mgz) | Edades exactas; sin datos de aldeanos (la app lo avisa) |
| 13.34 a 26 | mgz | Completo |

## Principios

- Solo se usa información que el jugador ya ve o que queda en su replay.
- Sin inyección de código ni lectura de memoria del juego.
- El cálculo es determinista; el LLM solo explica.
- Uso personal, partidas contra IA y práctica. Ranked queda fuera.

## Créditos

- [aoe2rec](https://github.com/aoe2ct/aoe2rec) (MIT): parser de replays de versiones recientes.
- [aoc-mgz](https://github.com/happyleavesaoc/aoc-mgz) (MIT): parser de replays de versiones anteriores y textos de los avisos de edad en cada idioma.
- [aoc-reference-data](https://github.com/SiegeEngineers/aoc-reference-data): nombres de civilizaciones, tecnologías y mapas.
- Replays de prueba: ver [NOTICE](core/tests/fixtures/NOTICE.md).
- [shadcn/ui](https://ui.shadcn.com) (MIT): componentes de la interfaz.
