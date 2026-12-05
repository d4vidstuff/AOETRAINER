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
| Videos de YouTube | No se analizan | Las replays dan datos exactos; bajar videos de terceros va contra las condiciones de YouTube |

## Abiertas

1. ¿El coach responde en español, inglés o ambos? Afecta los nombres de unidades y tecnologías en la base de conocimiento.
2. ¿Qué nivel de juego tiene el usuario? Define qué builds se curan primero.
3. ¿Dónde guarda la versión de Xbox / Microsoft Store las replays? Se confirma en el primer spike mirando una instalación real.
4. ¿El juego escribe la replay mientras la partida está en curso? Spike de 2 días en la fase 0; no está confirmado en las fuentes consultadas.
