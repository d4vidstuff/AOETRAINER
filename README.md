# AoE2 Trainer (AOETRAINER)

Asistente personal para **Age of Empires II: Definitive Edition** (versión Xbox / Microsoft Store en PC), pensado para practicar contra la IA.

Tres partes:

1. **Coach en vivo con overlay:** elegís tu civilización (y la del rival) antes de la partida, la app te propone varias estrategias para esa civ y un overlay sobre el juego te guía paso a paso.
2. **Análisis post-partida:** lee una replay `.aoe2record` (subida o descargada con el buscador de partidas) y muestra tiempos de cada edad, aldeanos encolados, tecnologías de economía y observaciones.

3. **Coach con IA:** un chat con Qwen 3 4B que corre en tu PC con Ollama y responde con los datos del juego, tus replays y las de los PRO.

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

- **Inicio:** tu próxima partida (civilización, estrategia y rival), la última partida analizada y el estado de la lectura. Con tu cuenta vinculada, cuando empezás una partida online aparece **tu rival**: ELO, últimos resultados, cómo le va con la civilización que eligió y en ese mapa, lo que más juega, cuánto duran sus partidas, el win rate de tu civilización contra la suya en tu ELO (del meta) y qué suele hacer en Feudal con cómo responder. Son datos públicos de su perfil (aoe2companion); se revisa cada minuto con la app abierta y, en las otras páginas, sale como aviso arriba.
- **Coach en vivo:** *Civilizaciones y estrategias* (buscador, filtros por tipo, favoritas y recientes, estrategias en tiers que se despliegan con la build en línea de tiempo por edad), *Meta y civs recomendadas*, *Overlay y avisos* (paneles, tamaño, voz y atajos), *Coach IA* (chat, instalación del modelo, replays y referencias PRO) y *Práctica guiada* (ver más abajo).
- **Análisis:** *Analizar replay*, *Buscar partidas*, *Historial* (las últimas 30 partidas analizadas quedan guardadas en la computadora, y con la **copia en la nube** hasta 300 en el servidor), *Informes* y *Tu progreso*. Con tu cuenta vinculada, **tus partidas se analizan solas**: cada 3 minutos se fija si terminaste una, baja la replay, la analiza y te avisa (se apaga en *Configuración → Tu cuenta*).
- **Jugadores:** *Perfiles* (el tuyo o el de cualquiera: ELO por ranking con su gráfico, últimas 10, civilizaciones y mapas con su récord y últimas partidas para analizar; también se abre tocando un nombre en cualquier partida) y *Amigos* (ver más abajo).
- **Configuración:** *Apariencia* (tema), velocidad, voz y sonidos, avisos de Windows, tu cuenta y tu país, actualizaciones, datos guardados, *Lectura de la partida* (prueba en vivo, diagnóstico y números para enseñarle) y créditos.

El overlay **cubre toda la pantalla** (transparente) y **cada panel es una ventanita** encima del juego: se mueve arrastrándola del título, se agranda o se achica desde cualquier borde o esquina (como una ventana de Windows), y con **Ctrl + rueda** encima de ella cambia el tamaño de su texto. Se pega a los bordes de la pantalla al acercarla, la que tocás queda adelante, doble clic en el título la pliega y la X la cierra (se vuelve a abrir desde *Configuración* del overlay o desde *Overlay y avisos*). Lugar, tamaño y texto de cada ventana quedan guardados. Las ventanas nuevas se ubican solas en un hueco libre, y *Reacomodar ventanas* las vuelve a poner en columna a la derecha. Fuera de las ventanas los clics van directo al juego: la app mira el puntero cada 25 ms y solo toma el clic cuando está encima de una ventana (y nunca en modo fantasma, Ctrl+Alt+F). Con dos monitores, *Otro monitor* pasa el overlay al otro. La ventana principal tiene la civilización, la estrategia y los botones (cambiar civ, Coach IA, configuración, fantasma y ocultar); debajo aparecen los avisos, la pausa y el último consejo de la IA. El overlay no sale en las capturas de pantalla (opción *Que el overlay no tape la lectura*, prendida de fábrica): así, aunque quede encima de la barra del juego, la lectura ve los números. Tampoco aparece en tus capturas ni grabaciones; si lo querés ver ahí, apagala y dejá el overlay lejos de la barra. Si la partida deja de verse un momento, sigue mostrando la última lectura 3 segundos, y los avisos aparecen después de 1 segundo activos y se van recién 4 segundos después, para que no parpadeen.

### Apariencia

Tres temas, para la ventana principal y el overlay (*Configuración → Apariencia*, se cambia al instante):

- **Clásico:** nogal, dorado y carmesí, con títulos en Cinzel.
- **shadcn:** la paleta neutra original de shadcn/ui, con Geist y sin degradados; los paneles del overlay son tarjetas neutras.
- **Liquid Glass:** un fondo de colores detrás y superficies de vidrio que lo **refractan**: cada tarjeta, la barra lateral y la bienvenida llevan una copia del fondo alineada al píxel a la que se le aplica una lente (filtro SVG con un mapa de desvío hecho a la medida de cada superficie). El canto de 30 px curva lo de atrás como el borde de un vidrio, con un leve filo de color (cada canal se desvía un poco distinto). Además: borde especular, brillo que sigue al puntero y botones en cápsula. Los menús flotantes son vidrio esmerilado. Si la app va lenta, *Refracción del vidrio* se apaga y queda vidrio esmerilado. En el overlay los paneles son de vidrio teñido sin refracción: la ventana del overlay es transparente sobre el juego y la página no puede ver ni desenfocar el juego que tiene atrás.

### Lectura de la partida

El núcleo captura la franja superior de la pantalla (1110 × 50 píxeles) cada medio segundo mientras el overlay está abierto y reconoce los números comparando su forma con plantillas. En Windows busca la **ventana del juego** (en cualquier monitor y posición) y captura su barra: primero copiando la pantalla y, si sale negra (pasa en algunas PC con Pantalla completa en ventana), pidiéndole la imagen a la ventana (PrintWindow), que funciona aunque algo la tape. Requisitos: el juego a **1920 × 1080**, en **Pantalla completa en ventana** o en **Ventana** (mejor maximizada; con otro tamaño intenta leer igual y avisa si no puede). En Pantalla completa exclusiva la captura puede salir negra; la app lo avisa. Si no lee, *Configuración → Lectura de la partida → Empezar* muestra un **diagnóstico**: cuál de los casos la frena (no encuentra el juego, está minimizado, la imagen sale negra, otra resolución, no reconoce la barra o un error), la imagen exacta que capturó, el tamaño de la ventana, el método de captura, el brillo y qué números leyó, con un botón para copiarlo y mandarlo, y otro para guardar la captura en tamaño real. Lee dos formas de barra: la normal y la de **letra serif** (Times, con los números chicos de color y la campana roja de ociosos) que tienen algunos jugadores; prueba las dos y se queda con la que lee más números. De la serif solo hay una captura real: los dígitos que no aparecen en ella están dibujados con una Times y se reconocen con menos seguridad, así que algunos pueden quedar para enseñar. Si la captura sale más oscura o teñida que lo normal (brillo o gamma del juego, perfil de color del monitor, filtros de la placa de video, HDR), corrige el balance de blancos antes de leer, tomando como blanco los píxeles más brillantes de los números.

- **Reloj:** se sincroniza solo, detecta la velocidad y las pausas, y aprende los dígitos que todavía no conoce a partir de la hora que tiene que mostrar.
- **Barra (recursos, población, aldeanos):** un número que no reconoce queda como "—", nunca se adivina. Esos números se guardan y en *Configuración → Lectura de la partida* se le dice cuál es cada uno.
- **Avisos** (cada uno se puede apagar, con o sin voz): casas, aldeanos ociosos, centro urbano sin producir, recursos acumulados y subir de edad. El del centro urbano mira si sube el contador de aldeanos (o la población); si todavía no reconoce esos números, compara el dibujo del contador: si no cambia en unos 37 segundos de juego (más lo que tarde la investigación del paso), avisa. Sin nada que mirar no avisa. El panel *Partida* muestra hace cuánto salió el último aldeano.
- **Sonidos de aviso:** antes de la voz suena un sonido suave, distinto para aldeano ocioso (dos notas de campanita que bajan) y para centro urbano sin producir (dos golpes graves de madera). Se hacen con Web Audio, sin archivos; se prenden y se ajusta el volumen en *Configuración → Voz y sonidos*.
- **Voces:** *Daniela* (español de Argentina) y *Ryan* (inglés) son frases grabadas con [Piper](https://github.com/rhasspy/piper) que vienen con la app, así suenan al instante y sin internet. También se puede usar la voz de Windows. Se elige en *Configuración → Voz*.
- **Avance de la build:** con cada lectura recalcula qué pasos ya están hechos según lo que ve: los aldeanos (leídos, o la población menos el explorador si todavía no conoce esos números) y la edad, que saca del escudo contando los trazos del número romano (I, II, III o IV; cambia recién al llegar a la edad), así no depende del brillo ni del tinte de la captura. El telar se da por hecho cuando sale otro aldeano; la subida de edad, al ver la edad nueva. Pide tres lecturas iguales seguidas antes de creerlas (la edad, seis: 3 segundos); un escudo que no reconoce no cambia nada, no acepta Feudal antes de los 5 minutos de partida ni dos avances con menos de un minuto entre medio, y solo vuelve a una edad anterior si la ve 15 segundos seguidos (para corregir una lectura mala). Si movés el paso a mano, lo respeta hasta que vea algo nuevo. La primera vez que ve cada número, y algunos escudos que no reconoce, guarda el recorte en la carpeta de la lectura (`escudo-*.png`) para revisarlo. Abajo del paso muestra lo que está viendo.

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

`supabase/` tiene el servidor de AoE2 Trainer (meta, amigos, chat y salas): migraciones y la función que junta partidas. Ver `supabase/README.md`.

Al abrir la app, Tauri elige un puerto local libre y lanza el núcleo empaquetado (`aoetrainer-core.exe`) como proceso auxiliar. La interfaz le envía la replay por `http://127.0.0.1:<puerto>/analyze`. El análisis corre en la computadora. Solo salen a internet el buscador de partidas (aoe2companion y la API comunitaria), la consulta de actualizaciones (API de GitHub), las descargas que pedís del coach con IA (Ollama y el modelo) y el servidor de AoE2 Trainer (estadísticas del meta y, si creás tu perfil, amigos, chat y salas). El chat con el coach corre en tu PC. Si la app se cierra, el núcleo se cierra solo.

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

1. Elegí tu civilización. La app muestra sus bonus oficiales, su unidad única y sus estrategias en una lista por tiers (S, A, B, C, D) según el tipo de civilización, sus bonus y lo que tiene en su árbol (por ejemplo, los aztecas no ven "Exploradores" porque no tienen establo, y sí "Exploradores águila"). La mejor para esa civ es S; las que le encajan menos bajan de tier, y las que no encajan o a las que les falta la última mejora de su unidad quedan en D. Hay 16 builds: exploradores, arqueros, exploradores → arqueros, hombres de armas → arqueros, Feudal defensivo (hostigadores y lanceros), atalayas (tower rush), drush → Castillos, águilas, y Castillos rápidos a caballería pesada, boom, unidad única, arqueros a caballo, monjes y reliquias, camellos y elefantes, más Imperial rápido.
2. Elegí el rival (opcional) y tocá una estrategia: queda elegida y se despliega su build con los pasos, los iconos del juego, los tiempos ideales y botones para abrir el overlay o buscar videos en YouTube.
3. Abrí el overlay. Para que quede encima del juego, jugá en **Pantalla completa en ventana** o en **Ventana** (Opciones → Gráficos → Modo de pantalla).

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
| Ctrl + Alt + ↑ / ↓ | Agrandar o achicar el texto de todas las ventanas |

Los tiempos ideales son el máximo teórico: aldeanos cada 25 s, frenando el centro urbano mientras investiga Telar, las edades o la Carretilla. El overlay compara contra ese ideal más un margen elegible (de 0 a 2 minutos). Las builds se redactaron a partir de las aperturas de referencia de la comunidad ([Joh's Build Order Reference](https://johsaoe2debuildorderreference.site44.com/), guías de Hera).

## Buscador de partidas

Arriba hay un buscador de jugadores por nombre (no hace falta que sea exacto) y a la derecha una lista de **jugadores recomendados** con su bandera y ELO: los mejores del ranking elegido y el top de tu país. Tocar uno muestra sus partidas.

La pestaña **Buscar partidas** carga sola partidas online recientes, en cuatro vistas:

- **Pros recomendados:** los 8 mejores del ranking elegido, con la bandera de su país. Tocar un nombre muestra solo sus partidas.
- **Top de tu país:** los 10 mejores de tu país (Argentina por defecto; se cambia en *Configuración → Tu cuenta*) dentro del rango de ELO elegido.
- **Con tu civ:** partidas de los 40 mejores del ranking (dentro del ELO elegido) donde alguien jugó con la civilización elegida; se cargan páginas solas hasta juntar al menos 10.
- **Buscar jugador:** cualquier perfil por nombre (no hace falta que sea exacto). *Este soy yo* lo guarda como tu cuenta para ver *Mis partidas*.

Filtros: clasificación (mapa aleatorio o guerras imperiales, 1v1 o por equipos), país, civilización (grilla con los escudos), mapa, ELO mínimo y máximo, y región del servidor. Cada partida muestra la bandera y el país del servidor donde se jugó. *Cargar más* trae partidas más viejas. Cada jugador de cada partida tiene su botón **Analizar**: la app baja la replay de los servidores del juego y la analiza desde su punto de vista. Las partidas de otros jugadores no se marcan como tuyas ("Punto de vista" en vez de "Vos") ni se guardan en el historial; solo las de tu cuenta (*Configuración → Tu cuenta*).

- Los rankings y las partidas vienen de la API pública de [aoe2companion](https://www.aoe2companion.com) (`companion.py`); la descarga de replays, de la API comunitaria del juego (`community.py`, documentada por la comunidad en [LibreMatch](https://librematch.github.io/wiki/)). Ninguna es oficial.
- La API no filtra por civilización, mapa ni región: esos filtros se aplican sobre las partidas cargadas.
- Las replays descargadas se guardan en `%LOCALAPPDATA%\AOETRAINER\replays` para no bajarlas dos veces.
- La duración de la lista es tiempo real; la del informe es tiempo de juego (a velocidad normal corre más rápido).

## Meta y civs recomendadas

Win rate, partidas y popularidad de cada civilización en partidas ranked recientes, por ranking (1v1 o equipos), ELO (rangos fijos o *Tu ELO*, ±150 del tuyo), mapa y período (7, 14 o 28 días). En 1v1 no cuentan los espejos; cada win rate trae su margen y las civs con menos de 60 partidas se ven más claras. Tocar una civ abre sus estrategias.

**Recomendadas para vos** parte del meta con esos filtros (con cautela si hay pocas partidas) y lo corrige con tu récord con cada civ en tus últimas ~60 partidas. En 1v1 se puede elegir **contra** qué civ jugás: entonces ordena por cómo le va a cada una contra esa.

Los datos los junta el servidor de AoE2 Trainer: cada 30 minutos toma una página al azar del ranking de 1v1 y otra del de equipos en aoe2companion y guarda las últimas partidas de esos jugadores (unas 3.700 por día, 28 días). No se leen de aoe2insights: no tiene una API pública y sus reglas piden no leer sus estadísticas de forma automática.

## Práctica guiada

Ejercicios contra la IA con una meta: Feudal antes de 10:00 o de 9:00, centro urbano parado como mucho 20 s hasta Feudal, 28 aldeanos a los 10 minutos, Castillos antes de 17:00 o de 15:30. Al empezar uno, la build sugerida queda elegida (si tu civilización puede hacerla) y el reloj del overlay muestra la meta y cuánto falta. Cada partida contra la IA que termina mientras el ejercicio está activo cuenta como intento: la app toma la replay de la carpeta del juego (la biblioteca la analiza sola), la suma al historial y la compara con la meta. También cuentan las replays contra la IA que analices a mano. Con la meta lograda 3 veces en los últimos 5 intentos, el ejercicio queda dominado.

## Amigos

Chat y salas solo entre amigos de AoE2 Trainer:

- **Tu perfil:** se crea una vez con un nombre; la cuenta queda guardada en la PC (sin mail ni contraseña) y recibe un **código de amigo** (como `K7MQ-2XPA`). Si tenés la cuenta del juego vinculada, tus amigos ven tu perfil.
- **Solicitudes:** solo te agrega quien tiene tu código, y vos aceptás o rechazás. Podés quitar o **bloquear** a cualquiera (no te vuelve a escribir ni a pedir).
- **Chat** en tiempo real con cada amigo, con mensajes sin leer en el menú.
- **Salas:** el dueño invita amigos y pone mapa y contraseña del lobby; cada uno elige equipo, civilización y *listo*, y hay chat de sala. Cuando arranca la partida, el dueño toca *Arrancamos*; al terminar, la app la encuentra entre las partidas de los integrantes y cada uno puede analizar su replay. El lobby se crea en el juego: la app no puede crearlo.

Los mensajes se guardan en el servidor de AoE2 Trainer (Supabase). Si borrás los datos de la app, se pierden el código y la lista de amigos.

**Avisos de Windows:** con la app minimizada o detrás de otra ventana, avisa de mensajes nuevos, solicitudes de amistad (y las tuyas aceptadas) e invitaciones a salas. Opcional: quién es tu rival al empezar una partida. Se eligen en *Configuración → Avisos de Windows*; mientras jugás, el Asistente de concentración de Windows puede guardarlos para después. En la versión portable Windows puede no mostrarlos (necesita la app instalada).

**Copia en la nube del historial:** se activa en *Historial*. Cada partida analizada se sube sola (hasta 300; solo vos la ves). Con el **código de recuperación** (16 letras y números, se muestra una sola vez) la recuperás en otra PC o después de reinstalar. Borrar del historial borra también de la nube.

## Coach con IA

La pestaña **Coach IA** es un chat con *aoe2-coach*: Qwen 3 4B (`qwen3:4b-instruct-2507-q4_K_M`) con el prompt y los parámetros del Modelfile en `core/src/aoetrainer_core/coach/Modelfile`. Corre en tu PC con [Ollama](https://ollama.com); el modelo queda en la carpeta de Ollama, aparte de la app.

Instalación desde la misma pestaña:

1. **Ollama:** si no está, la app baja el instalador oficial de la última release de GitHub (comprueba el SHA-256) y lo abre. Si está instalado pero apagado, *Abrir Ollama* lo inicia.
2. **Modelo (2,5 GB):** solo con una placa de video de **8 GB de VRAM o más** (se lee del registro de Windows, o de `nvidia-smi`). Se baja directo del registro de Ollama a su carpeta de modelos y después se crea *aoe2-coach*. Si ya tenés el modelo base, solo se crea *aoe2-coach*.

Las dos descargas muestran progreso, velocidad y tiempo restante, y se pueden **pausar**, **detener** y **limitar** en KB/s (se retoman donde quedaron).

Qué sabe el coach en cada pregunta (se arma un contexto con lo relevante y se le manda junto con la pregunta):

- **Datos del juego:** bonus, unidades y tecnologías únicas de las 56 civilizaciones, en `coach/knowledge/civilizaciones.md` (generado con `core/scripts/build_knowledge.py`), y fundamentos en `fundamentos.md`.
- **Tus replays:** las de la carpeta del juego (`Games\Age of Empires 2 DE\<id>\savegame`), las bajadas con el buscador y las de los PRO. Se analizan una vez y quedan guardadas en `%LOCALAPPDATA%\AOETRAINER\library`.
- **Una partida en particular:** *Preguntar al coach* desde un informe, o elegirla en el chat. Se compara con los PRO métrica por métrica (mejor o peor).
- **Referencias PRO:** *Actualizar referencias PRO* baja las últimas 5 partidas de cada uno del top 10 en 1v1, las analiza y reescribe `pros.md` y `pros_resumen.json` en `%LOCALAPPDATA%\AOETRAINER` (los que trae la app quedan de respaldo).

**En el overlay**, la ventana *Coach IA en vivo* (botón del robot en la ventana principal) le pasa al modelo lo que lee en ese momento (minuto, edad, aldeanos contra los ideales, población, recursos, ociosos, centro urbano, paso de la build y avisos) y le pide un consejo de una oración. Los consejos automáticos salen cada 60 segundos de juego (se puede cambiar a 30, 90 o 120) y, con esa ventana cerrada, el último aparece unos segundos en la ventana principal. También se le pueden hacer preguntas cortas, y leer los consejos en voz alta con la voz de Windows. Mientras dura la partida, Ollama deja el modelo cargado para que cada consejo tarde un par de segundos con placa de video.

Un modelo de 4B se equivoca: los números de los informes y del juego son la fuente; el coach los explica. En una PC sin placa de video las respuestas tardan un par de minutos.

## Qué mide y qué no

Una replay guarda los comandos de cada jugador, no el estado del juego:

- **Llegada a cada edad:** exacta; sale de los avisos del juego. Se reconocen los idiomas principales del juego (español, inglés, portugués, chino, turco, entre otros); si la partida está en otro, la app lo avisa.
- **Clic de investigación:** el momento del comando. Si se canceló, la replay no lo distingue.
- **Aldeanos encolados:** cota superior de los producidos; no descuenta cancelaciones ni colas frenadas por falta de casas o recursos.
- **Centro urbano parado antes del clic a Feudal:** simula la cola del centro urbano con los aldeanos encolados (25 s cada uno) y el Telar; es un mínimo, porque la replay no dice si faltaron recursos o casas. Se compara con los aldeanos que salen produciendo sin parar desde el minuto 0.
- **Ejército:** todas las unidades militares encoladas (cota superior, igual que los aldeanos), por tipo (infantería, arquería, caballería, asedio, monjes, barcos) y por edad, con la primera de cada una y un gráfico por minuto.
- **Edificios:** cuántos ordenó construir cada jugador y cuándo el primero (centros urbanos extra, casas, granjas, producción, castillos, torres), y las casillas de empalizada y muro de piedra.
- **Tecnologías:** todo lo investigado, separado por la edad en la que se hizo el clic.
- **Mercado:** lo comprado y vendido por recurso. **Actividad:** comandos por minuto.

Con todo eso el informe arma **observaciones** comparadas con el rival: edades, aldeanos y centro urbano en Alta Edad Media, primera unidad militar, ejército de cada edad, mejoras de herrería que faltaron para lo que más hiciste (Emplumado, Armadura acolchada, Forja, armaduras de caballería e infantería), economía al llegar a Castillos (Hacha de doble filo, Carretilla, Collera), centros urbanos extra, muros y mercado. Los nombres y los iconos salen del catálogo completo del árbol del juego (`catalog.json`, generado con `generate_game_data.py`). Los informes viejos del historial se siguen viendo, sin las secciones nuevas.

**Contra la build:** el informe compara tu partida con una build (elige la que más se parece a lo que jugaste; podés cambiarla). Muestra cada paso que pide (edificios, unidades, tecnologías y clics de edad) con el momento ideal, produciendo aldeanos sin parar, y el tuyo. "A tu ritmo" descuenta lo que ya venías atrasado en el último clic de edad, así un paso no queda "tarde" solo porque subiste tarde. También grafica tus aldeanos contra los de la build y marca el tramo de 2 minutos en el que más te atrasaste.

**Tu progreso:** gráficos de tus últimas 20 partidas del historial (llegada a Feudal y Castillos, aldeanos a los 10 minutos, centro urbano parado antes de Feudal y eAPM), con el promedio de las últimas 5 contra las 5 anteriores y un objetivo que elegís para cada uno.

Cada informe se abre en la página **Informes**, en su propia pestaña: la que se está analizando muestra una rueda, y se pueden tener hasta 8 abiertas (al abrir otra se cierra la más vieja). Las que se abren desde el historial, Inicio o el aviso de replay automática van ahí también.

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
- El overlay solo mira la barra superior de la pantalla (lo mismo que ves vos); no lee la memoria del juego.

## Créditos

- [aoe2rec](https://github.com/aoe2ct/aoe2rec) (MIT): parser de replays de versiones recientes.
- [aoc-mgz](https://github.com/happyleavesaoc/aoc-mgz) (MIT): parser de replays de versiones anteriores y textos de los avisos de edad en cada idioma.
- [aoc-reference-data](https://github.com/SiegeEngineers/aoc-reference-data): nombres de civilizaciones, tecnologías y mapas para el análisis.
- [aoe2techtree](https://github.com/SiegeEngineers/aoe2techtree) (MIT): árboles, nombres en español e iconos para el coach.
- Age of Empires II © Microsoft Corporation. AOETRAINER se creó bajo las [Game Content Usage Rules](https://www.xbox.com/en-US/developers/rules) de Microsoft con recursos de Age of Empires II, y no está respaldado por Microsoft ni afiliado a ella.
- Replays de prueba: ver [NOTICE](core/tests/fixtures/NOTICE.md).
- [shadcn/ui](https://ui.shadcn.com) (MIT): componentes de la interfaz.
- [aoe2companion](https://www.aoe2companion.com): rankings y partidas del buscador.
- [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons) (MIT): banderas.
- Voces de los avisos con [Piper](https://github.com/rhasspy/piper): Daniela (OpenSLR 61, CC BY-SA 4.0) y Ryan (RyanSpeech, CC BY-NC-SA 4.0). Ver [NOTICE](app/public/voices/NOTICE.md).
- [Qwen 3](https://github.com/QwenLM/Qwen3) (Apache 2.0) y [Ollama](https://ollama.com) (MIT): el coach con IA.
