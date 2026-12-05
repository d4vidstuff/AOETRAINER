"""Consejos en vivo durante la partida: el estado que lee el overlay se le pasa al coach con IA.

El modelo es chico, así que se le da todo ya calculado (aldeanos ideales, tiempo del centro
urbano sin producir, paso de la build, avisos) y se le pide una sola oración.
"""

from __future__ import annotations

from typing import Any

from .knowledge import Section, normalize

# Respuestas cortas: un consejo es una oración; una pregunta, dos o tres.
TIP_OPTIONS = {"num_predict": 70, "temperature": 0.4}
QUESTION_OPTIONS = {"num_predict": 220, "temperature": 0.3}
CIV_CHARS = 1200

AGE_NAMES = {
    "dark": "Alta Edad Media",
    "feudal": "Edad Feudal",
    "castle": "Edad de los Castillos",
    "imperial": "Edad Imperial",
}
RESOURCE_NAMES = {"food": "comida", "wood": "madera", "gold": "oro", "stone": "piedra"}

TIP_INSTRUCTION = (
    "Dame UN consejo para los próximos 30 segundos de esta partida. Una sola oración de hasta 20 "
    "palabras, en voseo, sin saludo ni explicación. Usá los números de arriba. Prioridad: que el "
    "centro urbano no pare, casas, aldeanos ociosos, recursos que sobran y el paso de la build."
)
QUESTION_INSTRUCTION = "Respondé en 2 o 3 oraciones cortas, en voseo, pensando en lo que conviene hacer ahora en esta partida."


def clock(seconds: float | None) -> str:
    if seconds is None:
        return "desconocido"
    total = int(seconds)
    return f"{total // 60}:{total % 60:02d}"


def civ_section(civ: str | None, sections: list[Section]) -> Section | None:
    """La sección de la base de conocimiento de esa civilización (por su nombre)."""
    if not civ:
        return None
    name = normalize(civ)
    for section in sections:
        if section.source.startswith("civilizaciones") and normalize(section.title).startswith(name):
            return section
    return None


def describe_state(state: dict[str, Any]) -> str:
    """El estado de la partida en líneas cortas; lo que no se lee no se menciona."""
    lines = [f"Minuto de juego: {clock(state.get('seconds'))}"]
    if state.get("civ"):
        lines.append(f"Mi civilización: {state['civ']}" + (f" contra {state['rival']}" if state.get("rival") else ""))
    if state.get("strategy"):
        lines.append(f"Estrategia: {state['strategy']}")
    if state.get("age") in AGE_NAMES:
        lines.append(f"Edad: {AGE_NAMES[state['age']]}")
    step = state.get("step")
    if step:
        lines.append(f"Paso actual de la build: {step}")
    villagers = state.get("villagers")
    ideal = state.get("ideal_villagers")
    if villagers is not None:
        text = f"Aldeanos: {villagers}"
        if ideal is not None:
            text += f" (lo ideal ahora es {ideal}, {'te faltan ' + str(ideal - villagers) if ideal > villagers else 'vas bien'})"
        lines.append(text)
    elif ideal is not None:
        lines.append(f"Aldeanos ideales ahora: {ideal}")
    population = state.get("population")
    if population:
        lines.append(f"Población: {population['current']}/{population['cap']}")
    resources = {k: v for k, v in (state.get("resources") or {}).items() if v is not None and k in RESOURCE_NAMES}
    if resources:
        lines.append("Recursos: " + ", ".join(f"{RESOURCE_NAMES[k]} {v}" for k, v in resources.items()))
    if state.get("idle"):
        lines.append(f"Aldeanos ociosos: {state['idle']}")
    tc_idle = state.get("tc_idle_seconds")
    if tc_idle is not None:
        lines.append(
            "Centro urbano produciendo aldeanos" if tc_idle < 30 else f"Centro urbano sin hacer aldeanos hace {int(tc_idle)} segundos"
        )
    alerts = state.get("alerts") or []
    if alerts:
        lines.append("Avisos del overlay: " + "; ".join(alerts))
    return "\n".join(lines)


def build_live_messages(
    state: dict[str, Any],
    question: str | None,
    sections: list[Section],
    history: list[dict[str, str]] | None = None,
) -> list[dict[str, str]]:
    parts = ["PARTIDA EN CURSO:", describe_state(state)]
    civ = civ_section(state.get("civ"), sections)
    if civ:
        parts += ["", f"DATOS DE MI CIVILIZACIÓN ({civ.title}):", civ.text[:CIV_CHARS]]
    parts.append("")
    if question:
        parts += [f"PREGUNTA: {question.strip()}", QUESTION_INSTRUCTION]
    else:
        parts.append(TIP_INSTRUCTION)
    messages = [dict(m) for m in (history or [])][-4:]
    messages.append({"role": "user", "content": "\n".join(parts)})
    return messages
