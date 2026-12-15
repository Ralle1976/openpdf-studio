#!/usr/bin/env python3
"""Produce Studio-Voiced Orus 48kHz .webm + .mp4 walkthrough videos from docs/help-manifest.json."""
from __future__ import annotations

import argparse
import base64
import hashlib
import importlib.util
import json
import os
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path

import av
import imageio_ffmpeg
from google import genai
from playwright.sync_api import sync_playwright

ROOT = Path.cwd()
MANIFEST_PATH = ROOT / "docs" / "help-manifest.json"
SCENARIOS_PATH = ROOT / "scripts" / "video-scenarios.py"
OUT_DIR = ROOT / "public" / "videos"
WORK_DIR = ROOT / ".artifacts" / "video-work"
FRAME_DIR = ROOT / ".artifacts" / "video-frames"

VOICE_NAME = "Orus"
LANGUAGE = "de-DE"
FFMPEG = shutil.which("ffmpeg") or imageio_ffmpeg.get_ffmpeg_exe()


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


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def wait_for_http(url: str, timeout_s: float = 20.0) -> None:
    import urllib.request

    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as resp:
                if resp.status < 500:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError(f"Preview server did not answer at {url}")


def make_tts(text: str, pcm_path: Path, wav_norm_path: Path, force_audio: bool = False) -> float:
    # A cached track may only speak the text it was made from: a changed
    # narration must not keep the audio of the old one.
    text_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()
    hash_path = wav_norm_path.with_suffix(".sha256")
    cached = hash_path.exists() and hash_path.read_text(encoding="utf-8").strip() == text_hash
    if not force_audio and cached and wav_norm_path.exists() and wav_norm_path.stat().st_size > 10000:
        with av.open(str(wav_norm_path)) as c:
            return float(c.duration / av.time_base)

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
                        str(wav_norm_path),
                    ],
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                with av.open(str(wav_norm_path)) as c:
                    duration = float(c.duration / av.time_base)
                hash_path.write_text(text_hash, encoding="utf-8")
                return duration
            except Exception as exc:
                last_err = exc
                time.sleep(2 + attempt * 2)
    raise RuntimeError(f"Gemini Orus TTS failed: {last_err}")


def install_cursor_overlay(page) -> None:
    page.add_init_script(
        """
        window.addEventListener('DOMContentLoaded', () => {
          const dot = document.createElement('div');
          dot.id = '__guide_cursor';
          dot.style.cssText = 'position:fixed;z-index:999999;width:18px;height:18px;border-radius:50%;border:2px solid #0f766e;background:rgba(20,184,166,0.28);pointer-events:none;transform:translate(-50%,-50%);transition:transform 0.12s ease;left:-100px;top:-100px;';
          document.body.appendChild(dot);
          window.addEventListener('mousemove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; }, true);
          window.addEventListener('mousedown', (e) => {
            dot.style.left = e.clientX + 'px';
            dot.style.top = e.clientY + 'px';
            dot.style.transform = 'translate(-50%,-50%) scale(1.7)';
            setTimeout(() => { dot.style.transform = 'translate(-50%,-50%) scale(1)'; }, 180);
          }, true);
        });
        """
    )


def load_scenarios_module():
    spec = importlib.util.spec_from_file_location("video_scenarios", str(SCENARIOS_PATH))
    if not spec or not spec.loader:
        raise RuntimeError(f"Cannot load {SCENARIOS_PATH}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def select_video_ids(args: argparse.Namespace, manifest: dict) -> list[str]:
    all_ids = [v["id"] for v in manifest.get("videos", [])]
    if args.ids:
        wanted = [x.strip() for x in args.ids.split(",") if x.strip()]
        return [vid for vid in all_ids if vid in wanted]
    if args.stale_only:
        out = subprocess.check_output(
            ["node", str(ROOT / "scripts" / "docs-video-drift.mjs"), "--json", "--warn-only"],
            text=True,
        )
        data = json.loads(out)
        stale = set(data.get("staleVideos", []))
        return [vid for vid in all_ids if vid in stale]
    return all_ids


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--all", action="store_true", help="Produce all manifest videos")
    parser.add_argument("--stale-only", action="store_true", help="Produce only stale videos detected by docs-video-drift")
    parser.add_argument("--ids", default="", help="Comma-separated video IDs, e.g. 01,03")
    parser.add_argument("--force-audio", action="store_true", help="Regenerate TTS audio even if cached")
    parser.add_argument("--base-url", default="", help="Use an already running preview server URL")
    args = parser.parse_args()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    target_ids = select_video_ids(args, manifest)
    if not target_ids:
        print("[produce-videos] All videos are up to date (0 stale).")
        return 0

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    FRAME_DIR.mkdir(parents=True, exist_ok=True)

    scenarios_mod = load_scenarios_module()
    preview_proc = None
    base_url = args.base_url.strip()

    try:
        if not base_url:
            if not (ROOT / "dist" / "index.html").exists():
                raise RuntimeError("Missing dist/index.html — run `npm run build` first.")
            port = find_free_port()
            npm_bin = "npm.cmd" if os.name == "nt" else "npm"
            preview_proc = subprocess.Popen(
                [npm_bin, "run", "preview", "--", "--host", "127.0.0.1", "--port", str(port), "--strictPort"],
                cwd=str(ROOT),
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            base_url = f"http://127.0.0.1:{port}"
            wait_for_http(base_url)

        results = []
        for video in manifest.get("videos", []):
            vid = video["id"]
            if vid not in target_ids:
                continue
            stem = f"{vid}-{video['slug']}"
            pcm_path = WORK_DIR / f"{stem}.pcm"
            wav_path = WORK_DIR / f"{stem}.norm.wav"
            raw_dir = WORK_DIR / f"raw_{stem}"
            raw_dir.mkdir(parents=True, exist_ok=True)
            for old in raw_dir.glob("*.webm"):
                old.unlink()

            audio_dur = make_tts(video["narrationDe"], pcm_path, wav_path, force_audio=args.force_audio)

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True, args=["--mute-audio"])
                context = browser.new_context(
                    viewport={"width": 1280, "height": 720},
                    record_video_dir=str(raw_dir),
                    record_video_size={"width": 1280, "height": 720},
                    locale=LANGUAGE,
                    timezone_id="Europe/Berlin",
                    service_workers="block",
                )
                page = context.new_page()
                install_cursor_overlay(page)
                scenarios_mod.run_scenario(vid, page, base_url)
                vid_tmp = page.video.path() if page.video else None
                context.close()
                browser.close()

            if not vid_tmp or not Path(vid_tmp).exists():
                raise RuntimeError(f"Playwright produced no raw video for {stem}")

            with av.open(str(vid_tmp)) as c:
                vid_dur = float(c.duration / av.time_base)

            vf = []
            if audio_dur > vid_dur + 0.15:
                pad = round(audio_dur - vid_dur + 0.5, 2)
                vf = ["-vf", f"tpad=stop_mode=clone:stop_duration={pad}"]

            webm_out = OUT_DIR / f"{stem}.webm"
            mp4_out = OUT_DIR / f"{stem}.mp4"

            subprocess.run(
                [
                    FFMPEG, "-y", "-i", str(vid_tmp), "-i", str(wav_path), *vf,
                    "-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-cpu-used", "4", "-row-mt", "1",
                    "-c:a", "libopus", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    "-map", "0:v:0", "-map", "1:a:0", str(webm_out),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            subprocess.run(
                [
                    FFMPEG, "-y", "-i", str(vid_tmp), "-i", str(wav_path), *vf,
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-movflags", "+faststart",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                    "-map", "0:v:0", "-map", "1:a:0", str(mp4_out),
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )

            mid_sec = str(max(1, int(min(audio_dur, vid_dur) * 0.5)))
            mid_png = FRAME_DIR / f"{stem}_mid.png"
            subprocess.run(
                [FFMPEG, "-y", "-ss", mid_sec, "-i", str(mp4_out), "-frames:v", "1", str(mid_png)],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            subprocess.run(
                ["node", str(ROOT / "scripts" / "docs-video-drift.mjs"), "--stamp-video", vid],
                cwd=str(ROOT),
                check=True,
            )
            item = {
                "id": vid,
                "stem": stem,
                "audio_sec": round(audio_dur, 2),
                "vid_sec": round(vid_dur, 2),
                "webm_kb": round(webm_out.stat().st_size / 1024, 1),
                "mp4_kb": round(mp4_out.stat().st_size / 1024, 1),
                "mid_png": str(mid_png),
            }
            results.append(item)
            print(json.dumps(item))

        print(f"[produce-videos] Completed {len(results)} video(s).")
        return 0
    finally:
        if preview_proc is not None:
            preview_proc.terminate()
            try:
                preview_proc.wait(timeout=5)
            except Exception:
                preview_proc.kill()


if __name__ == "__main__":
    raise SystemExit(main())
