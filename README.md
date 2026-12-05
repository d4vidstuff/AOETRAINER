# AoE2 Trainer by nachito (AOETRAINER)

Asistente personal para **Age of Empires II: Definitive Edition** (versión Xbox / Microsoft Store en PC), pensado para practicar contra la IA.

Dos partes:

1. **Coach en vivo con overlay:** elegís tu civilización (y la del rival) antes de la partida, la app te propone varias estrategias para esa civ y un overlay sobre el juego te guía paso a paso.
2. **Análisis post-partida:** lee una replay `.aoe2record` (subida o descargada con el buscador de partidas) y muestra tiempos de cada edad, aldeanos encolados, tecnologías de economía y observaciones.

Más adelante, un **coach conversacional** (Claude con *tool use*) que consulta el núcleo en lugar de calcular por su cuenta.

## Estado

Analiza replays y tiene el coach con overlay. El overlay lee la barra superior del juego (reloj, velocidad, recursos, población y aldeanos ociosos), avisa con voz y avanza la build según los aldeanos. [Última release](https://github.com/d4vidstuff/AOETRAINER/releases/latest).

- [Plan de ingeniería](docs/plan-de-ingenieria.md)
- [Decisiones y supuestos](docs/decisiones.md)

## Descargar el `.exe`

Cada push a `main` compila la app en GitHub Actions y publica una [release](https://github.com/d4vidstuff/AOETRAINER/releases/latest) con dos archivos:

- **`AOETRAINER_<versión>_x64-setup.exe`:** instalador para Windows.
- **`AOETRAINER_<versión>_x64-portable.zip`:** versión sin instalar; descomprimí la carpeta completa y abrí `aoetrainer.exe`.

Requiere Windows 10 u 11 con WebView2 (viene con Windows; el instalador lo descarga si falta). La versión instalada se ve junto al nombre de la app.

### Secciones de la app

La ventana principal tiene un menú lateral con iconos del juego:

- **Inicio:** tu próxima partida (civilización, estrategia y rival), la última partida analizada y el estado de la lectura.
- **Coach en vivo:** *Civilizaciones y estrategias* (buscador, filtros por tipo, favoritas y recientes, builds en línea de tiempo por edad), *Overlay y avisos* (paneles, tamaño, voz y atajos) y *Lectura de la partida* (prueba en vivo y números para enseñarle).
- **Análisis:** *Analizar replay*, *Buscar jugadores* e *Historial* (las últimas 30 partidas analizadas quedan guardadas en la computadora).
- **Configuración:** velocidad, voz, actualizaciones, datos guardados y créditos.

En el overlay, cada panel se pliega tocando su título y el alto nunca pasa el de la pantalla.

### Lectura de la partida

El núcleo captura la franja superior de la pantalla (1110 × 50 píxeles) cada medio segundo mientras el overlay está abierto y reconoce los números comparando su forma con plantillas. Requisitos: **1920 × 1080** y el juego en **Ventana sin bordes** (en Pantalla completa la captura sale negra; la app lo avisa).

- **Reloj:** se sincroniza solo, detecta la velocidad y las pausas, y aprende los dígitos que todavía no conoce a partir de la hora que tiene que mostrar.
- **Barra (recursos, población, aldeanos):** un número que no reconoce queda como "—", nunca se adivina. Esos números se guardan y en *Coach en vivo → Lectura de la partida* se le dice cuál es cada uno.
- **Avisos** (cada uno se puede apagar, con o sin voz): casas, aldeanos ociosos, recursos acumulados y subir de edad.

### Actualizaciones

Al abrir la app, se consulta la última release en GitHub. Si hay una versión nueva, aparece un aviso con las novedades (el mensaje del commit). El botón **Buscar actualizaciones** del encabezado hace la misma consulta a mano.

- **Versión instalada:** *Actualizar ahora* descarga el instalador, comprueba que su tamaño y su SHA-256 coincidan con los que publica GitHub, cierra la app y el núcleo, instala en modo pasivo y vuelve a abrir la app.
- **Versión portable:** el aviso abre la página de la release para descargar el `.zip` nuevo.

La versión de cada release es `MAYOR.MENOR` de `app/src-tauri/tauri.conf.json` más el número de ejecución del workflow (por ejemplo `v0.1.7`).

## Estructura

```
core/   Núcleo en Python: parsers de replays, métricas, buscador y API local (FastAPI)
app/    App de escritorio y overlay: Tauri 2 + React + Tailwind + shadcn/ui
        app/src/coach/   builds, estrategias, counters y reloj (con tests)
docs/   Plan y decisiones
```

Al abrir la app, Tauri elige un puerto local libre y lanza el núcleo empaquetado (`aoetrainer-core.exe`) como proceso auxiliar. La interfaz le envía la replay por `http://127.0.0.1:<puerto>/analyze`. El análisis corre en la computadora. Solo salen a internet el buscador de partidas (API comunitaria) y la consulta de actualizaciones (API de GitHub). Si la app se cierra, el núcleo se cierra solo.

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

## Coach en vivo y overlay

En la pestaña **Coach en vivo**:

1. Elegí tu civilización. La app muestra sus bonus oficiales, su unidad única y entre 3 y 9 estrategias ordenadas según el tipo de civilización, sus bonus y lo que tiene en su árbol (por ejemplo, los aztecas no ven "Exploradores" porque no tienen establo, y sí "Exploradores águila").
2. Elegí el rival (opcional) y una estrategia. Cada estrategia trae los pasos con iconos del juego, los tiempos ideales y un botón para buscar videos en YouTube.
3. Abrí el overlay. Para que quede encima del juego, jugá en **Ventana sin bordes** (Opciones → Gráficos).

Paneles del overlay (cada uno se activa o desactiva; el tamaño y la opacidad se ajustan):

- **Reloj de partida:** se inicia al empezar la partida y corre a la velocidad del juego (Normal = 1,7). Muestra los aldeanos que tendrías produciendo sin parar.
- **Build order:** paso actual con iconos, reparto de aldeanos y si vas a tiempo o atrasado contra el objetivo.
- **Coach:** cuánto falta para Telar, el clic a Feudal o a Castillos, y consejos según la edad.
- **Checklist:** tareas de cada edad (generales y de la estrategia) para tildar.
- **¿Con qué ataco?:** las 3 mejores unidades para tu civ contra la del rival en la edad actual, con el motivo, y qué usar contra lo que probablemente saque el rival.

| Atajo | Acción |
| --- | --- |
| Ctrl + Alt + Espacio | Iniciar o pausar el reloj |
| Ctrl + Alt + → / ← | Paso siguiente / anterior |
| Ctrl + Alt + R | Reiniciar la partida |
| Ctrl + Alt + O | Mostrar u ocultar el overlay |
| Ctrl + Alt + F | Modo fantasma: los clics pasan al juego |
| Ctrl + Alt + ↑ / ↓ | Agrandar o achicar |

Los tiempos ideales son el máximo teórico: aldeanos cada 25 s, frenando el centro urbano mientras investiga Telar, las edades o la Carretilla. El overlay compara contra ese ideal más un margen elegible (de 0 a 2 minutos). Las builds se redactaron a partir de las aperturas de referencia de la comunidad ([Joh's Build Order Reference](https://johsaoe2debuildorderreference.site44.com/), guías de Hera).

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
- El overlay no lee el juego: solo muestra lo que vos le indicás con los atajos.

## Créditos

- [aoe2rec](https://github.com/aoe2ct/aoe2rec) (MIT): parser de replays de versiones recientes.
- [aoc-mgz](https://github.com/happyleavesaoc/aoc-mgz) (MIT): parser de replays de versiones anteriores y textos de los avisos de edad en cada idioma.
- [aoc-reference-data](https://github.com/SiegeEngineers/aoc-reference-data): nombres de civilizaciones, tecnologías y mapas para el análisis.
- [aoe2techtree](https://github.com/SiegeEngineers/aoe2techtree) (MIT): árboles, nombres en español e iconos para el coach.
- Age of Empires II © Microsoft Corporation. AOETRAINER se creó bajo las [Game Content Usage Rules](https://www.xbox.com/en-US/developers/rules) de Microsoft con recursos de Age of Empires II, y no está respaldado por Microsoft ni afiliado a ella.
- Replays de prueba: ver [NOTICE](core/tests/fixtures/NOTICE.md).
- [shadcn/ui](https://ui.shadcn.com) (MIT): componentes de la interfaz.
