"""Local development HTTP server, file watcher, and Tailwind CSS runner."""

from __future__ import annotations

import functools
import http.server
import pathlib
import shutil
import subprocess
import sys
import threading
import time
from typing import Callable

from .config import ASSETS_DIR, CONTENT, CSS_SRC_DIR, FEED_JS_SRC_DIR, IN_PLACE_PAGES, JS_SRC_DIR, REPO


def _find_tailwind_cli() -> str | None:
    for candidate in (
        pathlib.Path.home() / "tools" / "tw",
        pathlib.Path.home() / "archived" / "tools" / "tw",
    ):
        if candidate.is_file():
            return str(candidate)
    return shutil.which("tailwindcss")


def _run_tailwind(tw_bin: str | None) -> None:
    if not tw_bin:
        return
    jobs = [
        [tw_bin, "-c", "tailwind.config.js", "-i", "assets/input.css", "-o", "assets/site.css", "--minify"],
        [tw_bin, "-i", "assets/css/diagrams.css", "-o", "assets/diagrams.css", "--minify"],
    ]
    for cmd in jobs:
        res = subprocess.run(cmd, cwd=REPO, check=False)
        if res.returncode != 0:
            print(f"Tailwind build exited with error: {' '.join(cmd)}", file=sys.stderr)


def _snapshot_sources() -> dict[str, tuple[int, int]]:
    snap: dict[str, tuple[int, int]] = {}
    watch_roots = [
        CONTENT,
        CSS_SRC_DIR,
        JS_SRC_DIR,
        FEED_JS_SRC_DIR,
        ASSETS_DIR / "panel.js",
        ASSETS_DIR / "notes.js",
        ASSETS_DIR / "cshine-3d.js",
        ASSETS_DIR / "cshine-3d",
        ASSETS_DIR / "input.css",
        REPO / "data" / "feed.json",
        REPO / "tailwind.config.js",
        *(REPO / p for p in IN_PLACE_PAGES),
    ]
    for root in watch_roots:
        if root.is_file():
            st = root.stat()
            snap[str(root)] = (st.st_mtime_ns, st.st_size)
        elif root.is_dir():
            for p in root.rglob("*"):
                if p.is_file() and "__pycache__" not in p.parts:
                    st = p.stat()
                    snap[str(p)] = (st.st_mtime_ns, st.st_size)
    return snap


def watch_and_serve(port: int, rebuild_fn: Callable[[], int]) -> int:
    tw_bin = _find_tailwind_cli()
    rebuild_fn()
    _run_tailwind(tw_bin)

    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(REPO))

    class QuietServer(http.server.ThreadingHTTPServer):
        allow_reuse_address = True

    server = QuietServer(("127.0.0.1", port), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    print(f"\nServing http://127.0.0.1:{port}/  (watching sources; Ctrl+C to stop)")
    if not tw_bin:
        print("Note: Tailwind CLI not found (~/tools/tw or tailwindcss); CSS will not auto-rebuild.")

    prev = _snapshot_sources()
    try:
        while True:
            time.sleep(0.6)
            curr = _snapshot_sources()
            if curr != prev:
                changed = sorted(set(curr) ^ set(prev) | {k for k in curr if curr.get(k) != prev.get(k)})
                print(f"\nChange detected ({len(changed)} file(s)), rebuilding...")
                try:
                    rebuild_fn()
                    _run_tailwind(tw_bin)
                except Exception as exc:
                    print(f"Build error: {exc}", file=sys.stderr)
                prev = _snapshot_sources()
    except KeyboardInterrupt:
        print("\nStopping dev server.")
        server.shutdown()
        return 0
