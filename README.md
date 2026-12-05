# AOETRAINER

Asistente personal para **Age of Empires II: Definitive Edition** (versión Xbox / Microsoft Store en PC), pensado para practicar contra la IA.

Dos productos sobre un mismo núcleo:

1. **Análisis post-partida:** lee una replay `.aoe2record` y muestra tiempos de cada edad, aldeanos encolados, tecnologías de economía y observaciones.
2. **Overlay en vivo** (fase 2, pendiente): ventana transparente sobre el juego que lee el HUD por captura de pantalla.

Más adelante, un **coach conversacional** (Claude con *tool use*) que consulta el núcleo en lugar de calcular por su cuenta.

## Estado

Primer intento de la fase 1: la app de escritorio ya analiza replays. [Última release](https://github.com/d4vidstuff/AOETRAINER/releases/latest).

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
core/   Núcleo en Python: parser de replays (mgz), métricas y API local (FastAPI)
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

## Qué mide y qué no

Una replay guarda los comandos de cada jugador, no el estado del juego:

- **Llegada a cada edad:** exacta; la anuncia el juego.
- **Clic de investigación:** el momento del comando. Si se canceló, la replay no lo distingue.
- **Aldeanos encolados:** cota superior de los producidos; no descuenta cancelaciones ni colas frenadas por falta de casas o recursos.
- **Versiones del juego 37 a 64:** el parser no decodifica parte de los comandos. La app lo avisa y oculta las métricas de aldeanos. Las versiones 66.x funcionan completas.

## Principios

- Solo se usa información que el jugador ya ve o que queda en su replay.
- Sin inyección de código ni lectura de memoria del juego.
- El cálculo es determinista; el LLM solo explica.
- Uso personal, partidas contra IA y práctica. Ranked queda fuera.

## Créditos

- [aoc-mgz](https://github.com/happyleavesaoc/aoc-mgz) (MIT): parser de replays. Las replays de prueba en `core/tests/fixtures` vienen de ese repositorio; ver [NOTICE](core/tests/fixtures/NOTICE.md).
- [shadcn/ui](https://ui.shadcn.com) (MIT): componentes de la interfaz.
