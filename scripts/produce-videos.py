#!/usr/bin/env python3
"""Produce Studio-Voiced Orus 48kHz .webm + .mp4 walkthrough videos from docs/help-manifest.json."""
from __future__ import annotations

import argparse
import importlib.util
import json
import re
import subprocess
import time
from pathlib import Path

ROOT = Path.cwd()
MANIFEST_PATH = ROOT / "docs" / "help-manifest.json"
TAPE_PATH = ROOT / "scripts" / "video-tape.py"
VOICE_PATH = ROOT / "scripts" / "video-voice.py"
GUARD = ROOT / "scripts" / "docs-video-drift.mjs"
OUT_DIR = ROOT / "public" / "videos"
WORK_DIR = ROOT / ".artifacts" / "video-work"
FRAME_DIR = ROOT / ".artifacts" / "video-frames"
TAG = re.compile(r"[A-Za-z0-9._-]+")


def load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, str(path))
    if not spec or not spec.loader:
        raise RuntimeError(f"Cannot load {path}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def said(exc: BaseException) -> str:
    return f"{type(exc).__name__}: {(str(exc).splitlines() or [''])[0][:200]}".rstrip(": ")


def guard_report() -> dict:
    """What the drift guard says about this tree, with the digest it took of every narration."""
    return json.loads(subprocess.check_output(["node", str(GUARD), "--json", "--warn-only"], text=True))


def select_video_ids(args: argparse.Namespace, report: dict, manifest: dict) -> list[str]:
    all_ids = [v["id"] for v in manifest.get("videos", [])]
    if args.ids:
        wanted = [x.strip() for x in args.ids.split(",") if x.strip()]
        return [vid for vid in all_ids if vid in wanted]
    if args.stale_only:
        stale = set(report.get("staleVideos", []))
        return [vid for vid in all_ids if vid in stale]
    return all_ids


def released_take(video: dict, tag: str, narration_hash: str, manifest: dict) -> str:
    """Where the release keeps the take of a video, when that release spoke the narration of today."""
    shown = subprocess.run(
        ["git", "show", f"{tag}:docs/help-sync-state.json"],
        cwd=str(ROOT),
        text=True,
        capture_output=True,
    )
    if shown.returncode != 0:
        raise RuntimeError(f"{tag} is not a tag of this repository (git fetch --tags brings the tags)")
    stamp = json.loads(shown.stdout).get("videos", {}).get(video["id"])
    if not stamp or stamp.get("narrationHash") != narration_hash:
        print(f"[produce-videos] {video['id']}: {tag} spoke another narration, or none; the studio voice speaks this one")
        return ""
    return f"{manifest['repoUrl']}/releases/download/{tag}/{video['id']}-{video['slug']}.mp4"


def encode(ffmpeg: str, tape: Path, wav: Path, audio_dur: float, vid_dur: float, stem: str) -> tuple[Path, Path, Path]:
    """Muxes tape and track into both containers; the picture holds its last frame while the track speaks on."""
    pad = audio_dur - vid_dur + 0.15
    hold = ["-vf", f"tpad=stop_mode=clone:stop_duration={round(pad, 2)}"] if pad > 0 else []
    webm_out = OUT_DIR / f"{stem}.webm"
    mp4_out = OUT_DIR / f"{stem}.mp4"
    subprocess.run(
        [
            ffmpeg, "-y", "-i", str(tape), "-i", str(wav), *hold,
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
            ffmpeg, "-y", "-i", str(tape), "-i", str(wav), *hold,
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-movflags", "+faststart",
            "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
            "-map", "0:v:0", "-map", "1:a:0", str(mp4_out),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    mid_png = FRAME_DIR / f"{stem}_mid.png"
    subprocess.run(
        [ffmpeg, "-y", "-ss", str(max(1, int(min(audio_dur, vid_dur) * 0.5))), "-i", str(mp4_out), "-frames:v", "1", str(mid_png)],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return webm_out, mp4_out, mid_png


def produce(voice, tape, scenarios, manifest: dict, target_ids: list[str], base_url: str, args: argparse.Namespace, report: dict) -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    FRAME_DIR.mkdir(parents=True, exist_ok=True)
    narration_hashes = {row["id"]: row["narrationHash"] for row in report.get("videos", [])}

    done = 0
    open_videos: list[str] = []
    for video in manifest.get("videos", []):
        vid = video["id"]
        if vid not in target_ids:
            continue
        stem = f"{vid}-{video['slug']}"
        wav_path = WORK_DIR / f"{stem}.norm.wav"
        raw_dir = WORK_DIR / f"raw_{stem}"
        raw_dir.mkdir(parents=True, exist_ok=True)
        for old in raw_dir.glob("*.webm"):
            old.unlink()

        # One video without a track does not keep the others from theirs.
        try:
            take_from = released_take(video, args.voice_from, narration_hashes[vid], manifest) if args.voice_from else ""
            audio_dur = voice.voice_track(video["narrationDe"], WORK_DIR / f"{stem}.pcm", wav_path, take_from=take_from, force=args.force_audio)
            tape_path = tape.walk(scenarios, vid, base_url, raw_dir)
            skipped = list(scenarios.SKIPPED)
            if not tape_path or not tape_path.exists():
                raise RuntimeError("Playwright produced no raw video")
            vid_dur = voice.duration_of(tape_path)
            webm_out, mp4_out, mid_png = encode(voice.FFMPEG, tape_path, wav_path, audio_dur, vid_dur, stem)
        except Exception as exc:
            open_videos.append(vid)
            print(f"[produce-videos] {stem}: not written — {said(exc)}")
            continue

        item = {
            "id": vid,
            "stem": stem,
            "audio_sec": round(audio_dur, 2),
            "vid_sec": round(vid_dur, 2),
            "webm_kb": round(webm_out.stat().st_size / 1024, 1),
            "mp4_kb": round(mp4_out.stat().st_size / 1024, 1),
            "mid_png": str(mid_png),
            "steps_skipped": skipped,
        }
        print(json.dumps(item, ensure_ascii=False))
        if skipped:
            # A walkthrough that leaves a narrated step out is not the counterpart
            # of its narration; the guard stays red for this video until it can.
            open_videos.append(vid)
            print(f"[produce-videos] {stem}: written and not stamped, {len(skipped)} step(s) did not happen: {'; '.join(skipped)}")
            continue
        subprocess.run(["node", str(GUARD), "--stamp-video", vid], cwd=str(ROOT), check=True)
        done += 1

    if open_videos:
        print(f"[produce-videos] {done} of {done + len(open_videos)} video(s) written and stamped; still open: {', '.join(open_videos)}.")
        return 1
    print(f"[produce-videos] Completed {done} video(s).")
    return 0


def rehearse(tape, scenarios, manifest: dict, target_ids: list[str], base_url: str) -> int:
    """Walks the scenarios against the built bundle, without a track and without a tape."""
    not_ready = 0
    for video in manifest.get("videos", []):
        vid = video["id"]
        if vid not in target_ids:
            continue
        started = time.time()
        try:
            tape.walk(scenarios, vid, base_url, None)
            raised = ""
        except Exception as exc:
            raised = said(exc)
        skipped = list(scenarios.SKIPPED)
        seconds = f"{time.time() - started:.1f}s"
        if raised or skipped:
            not_ready += 1
            print(f"[rehearse] {vid} ({video['slug']}): NOT READY ({seconds})")
            for name in skipped:
                print(f"    - step did not happen: {name}")
            if raised:
                print(f"    - raised {raised}")
        else:
            print(f"[rehearse] {vid} ({video['slug']}): every step happened ({seconds})")
    if not_ready:
        print(f"[rehearse] {not_ready} of {len(target_ids)} scenario(s) are not ready for a recording.")
        return 1
    print(f"[rehearse] {len(target_ids)} of {len(target_ids)} scenario(s) are ready for a recording.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--all", action="store_true", help="Produce all manifest videos")
    parser.add_argument("--stale-only", action="store_true", help="Produce only stale videos detected by docs-video-drift")
    parser.add_argument("--ids", default="", help="Comma-separated video IDs, e.g. 01,03")
    parser.add_argument("--rehearse", action="store_true", help="Walk the scenarios against the built bundle without a track or a tape; fail on a step that did not happen")
    parser.add_argument("--voice-from", default="", metavar="TAG", help="Take the voice of a video from the release TAG when its stamp says it spoke the same narration")
    parser.add_argument("--force-audio", action="store_true", help="Regenerate TTS audio even if cached")
    parser.add_argument("--base-url", default="", help="Use a preview server that already runs, instead of starting one")
    args = parser.parse_args()
    if args.voice_from and not TAG.fullmatch(args.voice_from):
        parser.error("--voice-from wants the name of a tag, e.g. v0.21.0")

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    report = guard_report()
    target_ids = select_video_ids(args, report, manifest)
    if not target_ids:
        print("[rehearse] No scenario selected." if args.rehearse else "[produce-videos] All videos are up to date (0 stale).")
        return 0
    tape = load_module("video_tape", TAPE_PATH)
    scenarios = load_module("video_scenarios", ROOT / "scripts" / "video-scenarios.py")
    # The studio voice is the one part that needs the TTS client; a rehearsal does not.
    voice = None if args.rehearse else load_module("video_voice", VOICE_PATH)

    preview_proc = None
    base_url = args.base_url.strip()
    try:
        if not base_url:
            preview_proc, base_url = tape.start_preview(ROOT)
        if args.rehearse:
            return rehearse(tape, scenarios, manifest, target_ids, base_url)
        return produce(voice, tape, scenarios, manifest, target_ids, base_url, args, report)
    finally:
        if preview_proc is not None:
            tape.stop_preview(preview_proc)


if __name__ == "__main__":
    raise SystemExit(main())
