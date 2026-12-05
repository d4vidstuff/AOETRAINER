# Reglas del repositorio

## Flujo de trabajo

- Hacer push directo a `main`. No crear ramas ni pull requests salvo que el dueño lo pida.
- Cada push a `main` publica una release en GitHub con el instalador `.exe` y la versión portable. Lo hace el workflow `.github/workflows/build.yml`; no hay que crear tags ni releases a mano.
- Antes de hacer push, correr lo mismo que corre CI:
  - `cd core && python -m pytest`
  - `cd app && npm run lint && npm run build`
- Después del push, revisar que el workflow *Build* termine en verde y que la release tenga los dos archivos adjuntos.

## Versiones

- La versión de cada release es `MAYOR.MENOR` de `app/src-tauri/tauri.conf.json` más el número de ejecución del workflow (por ejemplo `0.1.7`), con tag `v0.1.7`.
- Para pasar a una versión mayor o menor, cambiar `version` en `app/src-tauri/tauri.conf.json` (por ejemplo a `0.2.0`).

## Idioma

- Textos de la interfaz, documentación y mensajes de commit en español.
