"""The picture of a walkthrough: a preview of the build, a browser that walks a scenario, and the tape."""
from __future__ import annotations

import os
import signal
import socket
import subprocess
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

LANGUAGE = "de-DE"
SIZE = {"width": 1280, "height": 720}

# A ring that follows the pointer, so a viewer sees where the walkthrough clicks.
CURSOR_OVERLAY = """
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


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def wait_for_http(url: str, timeout_s: float = 20.0) -> None:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as resp:
                if resp.status < 500:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError(f"Preview server did not answer at {url}")


def start_preview(root: Path) -> tuple[subprocess.Popen, str]:
    """A preview of dist/ on a free local port; it stops with stop_preview()."""
    if not (root / "dist" / "index.html").exists():
        raise RuntimeError("Missing dist/index.html — run `npm run build` first.")
    port = find_free_port()
    npm_bin = "npm.cmd" if os.name == "nt" else "npm"
    base_url = f"http://127.0.0.1:{port}"
    proc = subprocess.Popen(
        [npm_bin, "run", "preview", "--", "--host", "127.0.0.1", "--port", str(port), "--strictPort"],
        cwd=str(root),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    try:
        wait_for_http(base_url)
    except BaseException:
        stop_preview(proc)
        raise
    return proc, base_url


def stop_preview(proc: subprocess.Popen) -> None:
    # npm hands the server to a child of its own: the whole session goes, or the
    # child keeps the port after the take.
    try:
        os.killpg(proc.pid, signal.SIGTERM)
    except (AttributeError, ProcessLookupError):
        proc.terminate()
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proc.kill()


def walk(scenarios, video_id: str, base_url: str, tape_dir: Path | None) -> Path | None:
    """Walks a scenario against a build the way a recording does; with a folder it returns the tape."""
    tape = {"record_video_dir": str(tape_dir), "record_video_size": SIZE} if tape_dir else {}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--mute-audio"])
        context = browser.new_context(
            viewport=SIZE,
            locale=LANGUAGE,
            timezone_id="Europe/Berlin",
            service_workers="block",
            **tape,
        )
        page = context.new_page()
        page.add_init_script(CURSOR_OVERLAY)
        scenarios.run_scenario(video_id, page, base_url)
        vid_tmp = page.video.path() if page.video else None
        context.close()
        browser.close()
    return Path(vid_tmp) if vid_tmp else None
