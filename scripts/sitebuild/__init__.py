"""Top-level build pipeline and CLI entrypoint for luozichen.github.io."""

from __future__ import annotations

import argparse
import sys

from .assets import refresh_asset_versions, sync_in_place_partials
from .blog import blog_page_rels, build_blog, build_blog_rss
from .config import NOTEBOOKS, SITE_HTML_PAGES
from .devserver import watch_and_serve
from .feed import build_feed, build_feed_page
from .i18n_mirrors import build_zh_mirrors
from .notebooks import build_notebook, build_research_index
from .pages import (
    build_ml,
    build_notes,
    build_running,
    build_sitemap,
    build_static_page,
)
from .search_index import build_search_index
from .validate import validate_site


def build_all() -> int:
    refresh_asset_versions()

    for notebook_dir, output_rel in NOTEBOOKS:
        build_notebook(notebook_dir, output_rel)
    build_static_page("study.template.html", "study/index.html")
    build_research_index()
    build_static_page("playground.template.html", "study/research/playground.html")
    build_notes()
    build_ml()
    build_running()
    build_static_page("journal.template.html", "journal/index.html")
    build_feed_page()
    build_blog()
    build_static_page("404.template.html", "404.html")
    sync_in_place_partials()
    build_zh_mirrors()
    build_sitemap()
    build_feed()
    build_blog_rss()
    build_search_index()

    errors = validate_site()
    if errors:
        print("\nValidation FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    total_pages = len(SITE_HTML_PAGES) + len(blog_page_rels())
    print(f"Validation OK ({total_pages} pages + {total_pages} Chinese mirrors checked)")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build and validate luozichen.github.io")
    parser.add_argument("--check", action="store_true", help="Validate built pages and data without rewriting")
    parser.add_argument("--watch", action="store_true", help="Watch sources, rebuild on save, and serve locally")
    parser.add_argument("--port", type=int, default=8000, help="Port for --watch local preview server (default: 8000)")
    args = parser.parse_args(argv)

    if args.check:
        errors = validate_site()
        if errors:
            print("Validation FAILED:", file=sys.stderr)
            for err in errors:
                print(f"  - {err}", file=sys.stderr)
            return 1
        total_pages = len(SITE_HTML_PAGES) + len(blog_page_rels())
        print(f"Validation OK ({total_pages} pages + {total_pages} Chinese mirrors checked)")
        return 0

    if args.watch:
        return watch_and_serve(args.port, build_all)

    return build_all()
