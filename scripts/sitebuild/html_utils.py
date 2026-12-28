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
    out: list[str] = []
    in_pre = False
    for line in text.strip().splitlines():
        if in_pre:
            out.append(line)
        else:
            out.append(pad + line if line.strip() else "")
        if "<pre" in line and "</pre>" not in line:
            in_pre = True
        elif "</pre>" in line:
            in_pre = False
    return "\n".join(out)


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


def render_toc_tree(groups: list[tuple[str, str, list[str]]]) -> str:
    """Render a shared collapsible tree TOC for both long-form notebooks and blog posts."""
    blocks: list[str] = []
    for gid, part_link, sub_links in groups:
        if sub_links:
            items = "\n".join(f"<li>{link}</li>" for link in sub_links)
            blocks.append(
                "\n".join([
                    f'<div class="nb-toc-group" data-toc-group="{attr_escape(gid)}">',
                    '    <div class="nb-toc-row">',
                    '        <button type="button" class="nb-toc-toggle" aria-expanded="false" aria-label="Toggle chapter">'
                    '<svg viewBox="0 0 10 10" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 2 L6.8 5 L3.2 8"/></svg>'
                    "</button>",
                    f"        {part_link}",
                    "    </div>",
                    '    <div class="nb-toc-panel">',
                    '        <ul class="nb-toc-children">',
                    indent_block(items, 12),
                    "        </ul>",
                    "    </div>",
                    "</div>",
                ])
            )
        else:
            blocks.append(
                "\n".join([
                    f'<div class="nb-toc-group is-leaf" data-toc-group="{attr_escape(gid)}">',
                    '    <div class="nb-toc-row">',
                    '        <span class="nb-toc-dot" aria-hidden="true"></span>',
                    f"        {part_link}",
                    "    </div>",
                    "</div>",
                ])
            )
    return "\n".join([
        '<div class="nb-toc-tree">',
        indent_block("\n".join(blocks), 4),
        "</div>",
    ])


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
