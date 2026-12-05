# AOETRAINER

Asistente personal para **Age of Empires II: Definitive Edition** (versión Xbox / Microsoft Store en PC), pensado para practicar contra la IA.

Dos productos sobre un mismo núcleo:

1. **Análisis post-partida:** parsea una replay `.aoe2record` y devuelve métricas de economía y feedback contra una build order de referencia.
2. **Overlay en vivo:** ventana transparente sobre el juego que lee el HUD por captura de pantalla y sugiere el siguiente paso.

Más adelante, un **coach conversacional** (Claude con *tool use*) que consulta el núcleo en lugar de calcular por su cuenta.

## Estado

Fase 0 (cimientos). Por ahora el repo solo contiene el plan.

- [Plan de ingeniería](docs/plan-de-ingenieria.md)
- [Decisiones y supuestos](docs/decisiones.md)

## Principios

- Solo se usa información que el jugador ya ve en pantalla.
- Sin inyección de código ni lectura de memoria del juego.
- El cálculo es determinista; el LLM solo explica.
- Uso personal, partidas contra IA y práctica. Ranked queda fuera.
