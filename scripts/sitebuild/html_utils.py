"""HTML escaping, indentation, URL helpers, and diagram/figure loaders."""

from __future__ import annotations

import pathlib

from .config import SITE_ORIGIN


def attr_escape(text: str) -> str:
    """Escape text for safe inclusion inside a double-quoted HTML attribute."""
    return (
        text.replace("&", "&amp;")
        .replace('"', "&quot;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def html_attr_raw(inner_html: str) -> str:
    """Escape an HTML snippet for data-en / data-zh (used by site.js sanitizer)."""
    return inner_html.replace('"', "&quot;")


def js_str_escape(s: str) -> str:
    return s.replace("\\", "\\\\").replace("'", "\\'")


def indent_block(text: str, spaces: int) -> str:
    pad = " " * spaces
    return "\n".join((pad + line if line.strip() else "") for line in text.strip().splitlines())


def load_diagram(name: str, diagrams_dir: pathlib.Path) -> str:
    path = diagrams_dir / f"{name}.svg"
    if not path.is_file():
        raise FileNotFoundError(f"Missing diagram SVG: {path}")
    return path.read_text(encoding="utf-8").strip()


def load_figure(name: str, figures_dir: pathlib.Path) -> str:
    path = figures_dir / f"{name}.html"
    if not path.is_file():
        raise FileNotFoundError(f"Missing inline figure HTML: {path}")
    return path.read_text(encoding="utf-8").strip()


def zh_rel(rel: str) -> str:
    """`research/index.html` -> `research/index.zh.html`."""
    return rel[: -len(".html")] + ".zh.html"


def page_url(rel: str) -> str:
    """Public URL for a page file, using directory URLs for English index pages."""
    if rel == "index.html":
        return f"{SITE_ORIGIN}/"
    if rel.endswith("/index.html"):
        return f"{SITE_ORIGIN}/{rel[: -len('index.html')]}"
    return f"{SITE_ORIGIN}/{rel}"
