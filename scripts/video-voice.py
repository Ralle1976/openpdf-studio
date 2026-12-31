"""The voice track of a walkthrough: the take a release already spoke, or a new one by the studio voice."""
from __future__ import annotations

import base64
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

import av
import imageio_ffmpeg

VOICE_NAME = "Orus"
LANGUAGE = "de-DE"
FFMPEG = shutil.which("ffmpeg") or imageio_ffmpeg.get_ffmpeg_exe()


def duration_of(path: Path) -> float:
    with av.open(str(path)) as container:
        return float(container.duration / av.time_base)


def narration_digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def load_gemini_api_key() -> str:
    env_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if env_key:
        return env_key.strip()
    fleet_dir = Path.home() / ".fleet"
    loader = fleet_dir / "load_gemini_key.py"
    if loader.exists():
        sys.path.insert(0, str(fleet_dir))
        import load_gemini_key  # type: ignore

        return str(load_gemini_key.get_gemini_api_key()).strip()
    raise RuntimeError("Missing GEMINI_API_KEY env var and ~/.fleet/load_gemini_key.py")


def speak(text: str, pcm_path: Path, wav_path: Path) -> float:
    """Has the studio voice speak the text; returns the length of the normalized track."""
    # Imported here and not at the top of the file: a desk that takes its
    # tracks from the cache or from a release has no use for the client.
    from google import genai

    client = genai.Client(api_key=load_gemini_api_key(), http_options={"api_version": "v1beta"})
    last_err: Exception | None = None
    for model in ("gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"):
        for attempt in range(3):
            try:
                inter = client.interactions.create(
                    model=model,
                    input=text,
                    response_modalities=["audio"],
                    generation_config={"speech_config": [{"voice": VOICE_NAME, "language": LANGUAGE}]},
                )
                oa = getattr(inter, "output_audio", None)
                if not oa or not getattr(oa, "data", None):
                    raise RuntimeError(f"Empty output_audio from {model}")
                raw = base64.b64decode(oa.data) if isinstance(oa.data, str) else oa.data
                pcm_path.write_bytes(raw)
                is_wav = raw[:4] == b"RIFF"
                input_args = (
                    ["-i", str(pcm_path)]
                    if is_wav
                    else ["-f", "s16le", "-ar", "24000", "-ac", "1", "-i", str(pcm_path)]
                )
                subprocess.run(
                    [
                        FFMPEG,
                        "-y",
                        *input_args,
                        "-af",
                        "highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=11",
                        "-ar",
                        "48000",
                        "-ac",
                        "2",
                        str(wav_path),
                    ],
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                duration = duration_of(wav_path)
                wav_path.with_suffix(".sha256").write_text(narration_digest(text), encoding="utf-8")
                return duration
            except Exception as exc:
                last_err = exc
                time.sleep(2 + attempt * 2)
    raise RuntimeError(f"Gemini Orus TTS failed: {last_err}")


def _keep_released_audio(url: str, digest: str, wav_path: Path) -> None:
    """Makes the audio of a released video the cached track of the narration it was made for."""
    with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as tmp:
        released = Path(tmp.name)
        try:
            with urllib.request.urlopen(url, timeout=120) as response:
                shutil.copyfileobj(response, tmp)
        except (urllib.error.URLError, OSError) as exc:
            raise RuntimeError(f"The released video could not be fetched: {url} ({exc})") from exc
    try:
        subprocess.run(
            [FFMPEG, "-y", "-i", str(released), "-vn", "-ar", "48000", "-ac", "2", str(wav_path)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    finally:
        released.unlink(missing_ok=True)
    wav_path.with_suffix(".sha256").write_text(digest, encoding="utf-8")


def voice_track(text: str, pcm_path: Path, wav_path: Path, take_from: str = "", force: bool = False) -> float:
    """The length of the normalized track that speaks the text.

    A cached track may only speak the text it was made from: a changed
    narration must not keep the audio of the old one. `take_from` names a
    video a release put out for the narration of today — the producer hands
    it over only when the stamp of that release says so — and its audio
    becomes the cached track. What neither gives, the studio voice speaks.
    """
    digest = narration_digest(text)
    hash_path = wav_path.with_suffix(".sha256")
    cached = hash_path.exists() and hash_path.read_text(encoding="utf-8").strip() == digest
    if not force and cached and wav_path.exists() and wav_path.stat().st_size > 10000:
        return duration_of(wav_path)
    if not force and take_from:
        _keep_released_audio(take_from, digest, wav_path)
        return duration_of(wav_path)
    return speak(text, pcm_path, wav_path)
