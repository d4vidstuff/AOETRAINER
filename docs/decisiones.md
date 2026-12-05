# Decisiones y supuestos

Última actualización: 2026-12-05

## Decididas

| Tema | Decisión | Consecuencia |
| --- | --- | --- |
| Contexto | Uso personal | Sin backend multiusuario, cuentas ni hosting en las fases 1 a 3 |
| Modo de juego | Partidas contra IA y práctica | El overlay no entra en ranked, lo que reduce el riesgo de ventaja injusta |
| Plataforma | Xbox / Microsoft Store en PC | La ruta de replays y el comportamiento del aviso de procesos que interfieren se validan en esa instalación, no en Steam |
| Parser de replays | `aoe2rec` primero y `mgz` de respaldo | `mgz` 1.8.51 no lee la versión 68.9 del juego. `aoe2rec` sí, y además decodifica las colas que `mgz` pierde en 62 a 64. Los dos dan resultados idénticos en la 66.x |
| Fuente de partidas de otros jugadores | API comunitaria (`getRecentMatchHistory`, `getReplayFiles`) | No es oficial: puede cambiar. Está aislada en `community.py` y probada en CI sin bloquear la release |
| Actualizaciones | La app consulta la API de GitHub y verifica el SHA-256 del instalador que publica GitHub, sin el actualizador firmado de Tauri | No hace falta guardar una clave de firma en los secretos del repo. La confianza es la misma que al bajar el `.exe` a mano desde la release (HTTPS y GitHub). Si más adelante se quiere firma propia, se cambia por `tauri-plugin-updater` |
| Lectura de la pantalla | Captura de la barra superior con `mss` (GDI) y reconocimiento por plantillas en Python puro, sin OCR ni numpy | El ejecutable no crece y funciona sin internet. Las plantillas dependen de la resolución y la escala de la interfaz: por ahora solo 1920 × 1080 con la escala con la que se tomaron las capturas. En Pantalla completa exclusiva la captura sale negra |
| Números desconocidos | Se dejan sin leer en vez de adivinar. El reloj aprende sus dígitos solo (con la hora prevista); los de la barra se los enseña el usuario desde la app | Al principio se ven "—" en algunos valores. Con los recortes de prueba, ningún dígito quitado de las plantillas se leyó como otro |
| Coach con IA | Qwen 3 4B local con Ollama (*aoe2-coach*, mismo Modelfile que el del usuario), solo con 8 GB de VRAM o más | Sin costo por pregunta ni datos que salgan de la PC. Un modelo de 4B se equivoca más que uno grande: el contexto le pasa los números ya calculados y veredictos explícitos (mejor o peor que los PRO) para que solo explique |
| Descarga del modelo | Directa del registro de Ollama a su carpeta (`blobs` y `manifests`), en vez de `ollama pull` | Permite pausar, detener, retomar y limitar la velocidad. Si Ollama cambia el formato de la carpeta, hay que actualizar `llm.py` |
| Contexto del coach | Búsqueda por palabras clave en secciones de Markdown, sin embeddings | No hace falta otro modelo ni dependencias. Las secciones llevan sus palabras clave en el título (`## Título [clave, clave]`) |
| Búsqueda de partidas | API pública de aoe2companion para rankings y partidas; la API comunitaria solo para bajar replays | aoe2companion filtra por país y busca perfiles por nombre aproximado. No filtra por civilización: ese filtro se aplica sobre las partidas cargadas |
| Videos de YouTube | No se analizan | Las replays dan datos exactos; bajar videos de terceros va contra las condiciones de YouTube |
| Idioma del coach | Español (voseo), con los nombres oficiales del juego en español | La base de conocimiento usa los textos en español de aoe2techtree |
| Replays del juego para el coach | Se buscan en `%USERPROFILE%\Games\Age of Empires 2 DE\<id>\savegame` | Es la carpeta de la versión de Steam; falta confirmarla en la de Xbox. Si no está, la tarjeta *Replays del coach* lo avisa |

## Abiertas

1. ¿Qué nivel de juego tiene el usuario? Define qué builds se curan primero.
2. ¿El juego escribe la replay mientras la partida está en curso? Spike de 2 días en la fase 0; no está confirmado en las fuentes consultadas.
