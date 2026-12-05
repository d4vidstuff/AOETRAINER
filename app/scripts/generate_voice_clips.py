"""Graba las frases de los avisos con las voces de Piper que trae la app.

Uso (con piper-tts y ffmpeg instalados):

    pip install piper-tts
    python app/scripts/generate_voice_clips.py <carpeta con los modelos .onnx>

La carpeta tiene que tener es_AR-daniela-high.onnx y en_US-ryan-high.onnx (con sus .onnx.json),
de https://huggingface.co/rhasspy/piper-voices. Lee app/src/data/voice-phrases.json y escribe
un .ogg (Opus) por frase en app/public/voices/<voz>/. Volver a correrlo después de cambiar las
frases; no editar los audios a mano.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
PHRASES = APP / "src" / "data" / "voice-phrases.json"
OUTPUT = APP / "public" / "voices"

# Voz de la app -> (modelo de Piper, idioma de la frase).
VOICES = {
    "daniela": ("es_AR-daniela-high", "es"),
    "ryan": ("en_US-ryan-high", "en"),
}


def main(models: Path) -> None:
    if not shutil.which("ffmpeg"):
        raise SystemExit("Falta ffmpeg")
    phrases: dict[str, dict[str, str]] = json.loads(PHRASES.read_text(encoding="utf-8"))
    for voice, (model, language) in VOICES.items():
        onnx = models / f"{model}.onnx"
        if not onnx.is_file():
            raise SystemExit(f"Falta el modelo {onnx}")
        folder = OUTPUT / voice
        if folder.exists():
            shutil.rmtree(folder)
        folder.mkdir(parents=True)
        with tempfile.TemporaryDirectory() as tmp:
            for key, texts in phrases.items():
                wav = Path(tmp) / f"{key}.wav"
                subprocess.run(
                    [sys.executable, "-m", "piper", "-m", str(onnx), "-f", str(wav)],
                    input=texts[language].encode("utf-8"),
                    check=True,
                    capture_output=True,
                )
                subprocess.run(
                    # Mono a 24 kHz y 32 kb/s: suena igual que el original y pesa unos 10 KB.
                    ["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-ar", "24000",
                     "-c:a", "libopus", "-b:a", "32k", str(folder / f"{key}.ogg")],
                    check=True,
                )
        print(f"{voice}: {len(phrases)} frases en {folder}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(Path(sys.argv[1]))
