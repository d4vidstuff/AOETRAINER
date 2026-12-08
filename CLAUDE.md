# Reglas del repositorio

## Flujo de trabajo

- Hacer push directo a `main`. No crear ramas ni pull requests salvo que el dueño lo pida.
- Cada push a `main` publica una release en GitHub con el instalador `.exe` y la versión portable. Lo hace el workflow `.github/workflows/build.yml`; no hay que crear tags ni releases a mano.
- Antes de hacer push, correr lo mismo que corre CI:
  - `cd core && python -m pytest`
  - `cd app && npm run lint && npm test && npm run build`
- Después del push, revisar que el workflow *Build* termine en verde y que la release tenga los dos archivos adjuntos.

## Versiones

- La versión de cada release es `MAYOR.MENOR` de `app/src-tauri/tauri.conf.json` más el número de ejecución del workflow (por ejemplo `0.1.7`), con tag `v0.1.7`.
- Para pasar a una versión mayor o menor, cambiar `version` en `app/src-tauri/tauri.conf.json` (por ejemplo a `0.2.0`).

## Datos del juego

- `app/src/data/game-data.json`, el catálogo del árbol (`app/src/data/catalog.json` y `core/src/aoetrainer_core/data/catalog.json`) y los iconos de `app/public/game/` se generan con `python app/scripts/generate_game_data.py <clon de SiegeEngineers/aoe2techtree>`. No editarlos a mano; regenerarlos después de cada parche grande del juego.
- Las builds están en `app/src/coach/builds.ts`. Los tiempos no se escriben a mano: se calculan en `timing.ts`.
- La base de conocimiento del coach con IA está en `core/src/aoetrainer_core/coach/`. `knowledge/civilizaciones.md` se genera con `python core/scripts/build_knowledge.py` (desde `game-data.json`); regenerarlo junto con los datos del juego. El `Modelfile`, `fundamentos.md`, `pros.md` y `pros_resumen.json` son los del *aoe2-coach* del dueño: cambiarlos solo si él lo pide.
- Las voces de los avisos (`app/public/voices/`) se graban con `python app/scripts/generate_voice_clips.py <carpeta con los modelos de Piper>` desde `app/src/data/voice-phrases.json`. Si se agrega o cambia un aviso hablado, agregar la frase ahí (español e inglés) y volver a grabar.
- Las plantillas de dígitos del HUD (`core/src/aoetrainer_core/hud_glyphs.py`) se generan con `python core/scripts/build_hud_glyphs.py core/tests/fixtures/hud` a partir de recortes etiquetados en `labels.json` y de los dígitos que la app aprendió en partidas (`learned-glyphs.json`, copiado de `%LOCALAPPDATA%/AOETRAINER/hud/`). Las capturas de la barra con letra serif llevan `"_profile": "serif"` en `labels.json`, y los dígitos serif que faltan se dibujan con Liberation Serif Bold (`SERIF_FONT` si no está en `/usr/share/fonts/truetype/liberation/`). No editarlas a mano.

## Servidor (Supabase)

- El proyecto es `aoetrainer` (`bgmmhhggpdnaormdvbpx`). Cada cambio en la base va como archivo nuevo en `supabase/migrations/` (con fecha y hora delante) y se aplica en el proyecto. Después, revisar los avisos de seguridad.
- Todas las tablas tienen reglas (RLS). Amigos, chat y salas: cada uno ve solo lo suyo y lo de sus amigos. No abrir tablas a `anon` salvo las del meta, que son de solo lectura.
- `supabase/functions/meta-collect` junta las partidas del meta. Si se cambia, volver a desplegarla.

## Marca

- El logo está en `app/branding/` (`logo.svg`, el emblema; `icon.svg`, el ícono de la app). Los íconos de Tauri (`app/src-tauri/icons/`) y `app/public/icon.png` se generan desde `icon-1024.png` (exportado de `icon.svg`) con `cd app && npx tauri icon branding/icon-1024.png -o src-tauri/icons` (borrar las carpetas `android` e `ios` que crea). En la app se usa el componente `BrandMark`.

## Idioma

- Textos de la interfaz, documentación y mensajes de commit en español.
