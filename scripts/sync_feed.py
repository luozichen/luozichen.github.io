#!/usr/bin/env python3
"""Sync live posts from PythonAnywhere into data/feed.json as a build-time cache.

Default mode merges live posts into data/feed.json by ID (live wins on conflicts),
so it is safe both before and after migrating static posts to PythonAnywhere.
Pass --authoritative once all posts live in PythonAnywhere to mirror PA exactly.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
import urllib.error
import urllib.request

REPO = Path(__file__).resolve().parent.parent
FEED_PATH = REPO / "data" / "feed.json"
DEFAULT_API = "https://luozichen.pythonanywhere.com/api/posts"
DEFAULT_ORIGIN = "https://luozichen.github.io"


def fetch_live_posts(api_url: str, timeout: float = 12.0) -> list[dict]:
    req = urllib.request.Request(
        api_url,
        headers={
            "Origin": DEFAULT_ORIGIN,
            "Accept": "application/json",
            "User-Agent": "luozichen-site-build/1.0",
        },
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    posts = data.get("posts") if isinstance(data, dict) else None
    if not isinstance(posts, list):
        raise ValueError("Unexpected response shape from /api/posts")
    return [p for p in posts if isinstance(p, dict) and p.get("id") and p.get("date")]


def merge_posts(static_posts: list[dict], live_posts: list[dict], *, authoritative: bool) -> list[dict]:
    if authoritative and live_posts:
        merged = list(live_posts)
    else:
        by_id: dict[str, dict] = {}
        for p in static_posts:
            pid = str(p.get("id") or "")
            if pid:
                by_id[pid] = p
        for p in live_posts:
            pid = str(p.get("id") or "")
            if pid:
                by_id[pid] = p
        merged = list(by_id.values())
    merged.sort(key=lambda p: str(p.get("date") or ""), reverse=True)
    return merged


def main() -> int:
    parser = argparse.ArgumentParser(description="Refresh data/feed.json cache from PythonAnywhere")
    parser.add_argument("--api", default=DEFAULT_API, help="Live posts endpoint URL")
    parser.add_argument("--authoritative", action="store_true", help="Replace static feed with PA posts verbatim")
    parser.add_argument("--timeout", type=float, default=12.0)
    args = parser.parse_args()

    static_posts: list[dict] = []
    if FEED_PATH.exists():
        static_posts = json.loads(FEED_PATH.read_text(encoding="utf-8"))

    try:
        live_posts = fetch_live_posts(args.api, timeout=args.timeout)
    except (urllib.error.URLError, TimeoutError, ValueError, OSError) as exc:
        print(f"Warning: could not fetch live posts ({exc}); keeping cached data/feed.json.", file=sys.stderr)
        return 0

    if not live_posts:
        print("Live feed returned 0 posts; keeping cached data/feed.json.")
        return 0

    merged = merge_posts(static_posts, live_posts, authoritative=args.authoritative)
    FEED_PATH.write_text(json.dumps(merged, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Synced data/feed.json ({len(live_posts)} live -> {len(merged)} cached posts)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
