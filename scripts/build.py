#!/usr/bin/env python3
"""Build static research HTML pages from modular Markdown and SVG sources.

Zero external dependencies (Python 3 stdlib only).

Outputs:
  - research/cshine.html  (from content/cshine/{template.html,order.json,sections/*.md,diagrams/*.svg,figures/*.html})
  - research/index.html   (from content/research-index.template.html + content/cshine/diagrams/*.svg)

Usage:
  python3 scripts/build.py
"""

from __future__ import annotations

import html
import json
import pathlib
import re
import sys
from typing import Any

REPO = pathlib.Path(__file__).resolve().parent.parent
CONTENT = REPO / "content"
PARTIALS_DIR = CONTENT / "partials"
CSHINE_DIR = CONTENT / "cshine"
DIAGRAMS_DIR = CSHINE_DIR / "diagrams"
FIGURES_DIR = CSHINE_DIR / "figures"
SECTIONS_DIR = CSHINE_DIR / "sections"

NAV_KEYS = ("home", "research", "notes", "running", "ml", "blog")
ACTIVE_ATTR = ' style="color:rgb(var(--fg));font-weight:700"'


def render_nav(active: str, prefix: str = "") -> str:
    tpl = (PARTIALS_DIR / "nav.html").read_text(encoding="utf-8").strip()
    out = tpl.replace("{{PREFIX}}", prefix)
    for key in NAV_KEYS:
        out = out.replace(f"{{{{ACTIVE_{key.upper()}}}}}", ACTIVE_ATTR if key == active else "")
    return out


def render_footer(margin: str = "mt-auto") -> str:
    tpl = (PARTIALS_DIR / "footer.html").read_text(encoding="utf-8").strip()
    return tpl.replace("{{MARGIN}}", margin)


def apply_partials(text: str) -> str:
    def repl_nav(m: re.Match[str]) -> str:
        active = m.group(1)
        prefix = m.group(2) or ""
        return indent_block(render_nav(active, prefix), 8).lstrip()

    def repl_footer(m: re.Match[str]) -> str:
        margin = m.group(1) or "mt-auto"
        return indent_block(render_footer(margin), 8).lstrip()

    text = re.sub(r"\{\{NAV:([a-z]+)(?::([^}]*))?\}\}", repl_nav, text)
    text = re.sub(r"\{\{FOOTER(?::([^}]*))?\}\}", repl_footer, text)
    return text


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


def indent_block(text: str, spaces: int) -> str:
    pad = " " * spaces
    return "\n".join((pad + line if line.strip() else "") for line in text.strip().splitlines())


def load_diagram(name: str) -> str:
    path = DIAGRAMS_DIR / f"{name}.svg"
    if not path.is_file():
        raise FileNotFoundError(f"Missing diagram SVG: {path}")
    return path.read_text(encoding="utf-8").strip()


def load_figure(name: str) -> str:
    path = FIGURES_DIR / f"{name}.html"
    if not path.is_file():
        raise FileNotFoundError(f"Missing inline figure HTML: {path}")
    return path.read_text(encoding="utf-8").strip()


def parse_frontmatter(raw: str) -> tuple[dict[str, Any], str]:
    raw = raw.replace("\r\n", "\n")
    if not raw.startswith("---\n"):
        return {}, raw
    end = raw.find("\n---", 4)
    if end == -1:
        return {}, raw
    fm_text = raw[4:end]
    body = raw[end + 4 :].lstrip("\n")
    meta: dict[str, Any] = {}
    for line in fm_text.splitlines():
        s = line.strip()
        if not s or s.startswith("#") or ":" not in s:
            continue
        k, v = s.split(":", 1)
        k = k.strip()
        v = v.strip()
        if v.lower() == "true":
            meta[k] = True
        elif v.lower() == "false":
            meta[k] = False
        else:
            if len(v) >= 2 and v[0] == v[-1] and v[0] in ("'", '"'):
                v = v[1:-1]
            meta[k] = v
    return meta, body


def split_languages(body: str) -> tuple[str, str | None]:
    """Split a Markdown body into (en, zh) using <!-- en --> / <!-- zh --> markers."""
    en_match = re.search(r"^\s*<!--\s*en\s*-->\s*$", body, re.MULTILINE | re.IGNORECASE)
    zh_match = re.search(r"^\s*<!--\s*zh\s*-->\s*$", body, re.MULTILINE | re.IGNORECASE)
    if not en_match and not zh_match:
        return body.strip(), None
    if en_match and zh_match:
        if en_match.start() < zh_match.start():
            en_part = body[en_match.end() : zh_match.start()].strip()
            zh_part = body[zh_match.end() :].strip()
        else:
            zh_part = body[zh_match.end() : en_match.start()].strip()
            en_part = body[en_match.end() :].strip()
        return en_part, (zh_part or None)
    if en_match:
        return body[en_match.end() :].strip(), None
    # Only <!-- zh --> marker present: text before it is EN, after it is ZH
    return body[: zh_match.start()].strip(), (body[zh_match.end() :].strip() or None)


_MATH_AND_CODE_RE = re.compile(
    r"(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^\s$](?:[^$\n]*[^\s$])?\$|`[^`\n]+`)"
)


def format_inline(text: str) -> str:
    """Convert inline Markdown (**bold**, *italic*, `code`, [text](url)) without touching LaTeX."""
    tokens: list[str] = []

    def mask(m: re.Match[str]) -> str:
        s = m.group(0)
        if s.startswith("`") and s.endswith("`"):
            rendered = f"<code>{html.escape(s[1:-1])}</code>"
        else:
            rendered = s
        idx = len(tokens)
        tokens.append(rendered)
        return f"\x00TOK{idx}\x00"

    masked = _MATH_AND_CODE_RE.sub(mask, text)
    # Links: [label](href)
    masked = re.sub(
        r"\[([^\]]+)\]\(([^)\s]+)\)",
        lambda m: f'<a href="{attr_escape(m.group(2))}" class="nb-link">{m.group(1)}</a>',
        masked,
    )
    # Spec highlight: ==text== -> <span class="nb-spec">text</span>
    masked = re.sub(
        r"==([^\s=](?:(?!==).)*?[^\s=]|[^\s=])==",
        r'<span class="nb-spec">\1</span>',
        masked,
    )
    # Bold: **text**
    masked = re.sub(r"\*\*([^\s*](?:[^*]*[^\s*])?)\*\*", r"<strong>\1</strong>", masked)
    # Italic: *text* (non-greedy, avoids stray spaces)
    masked = re.sub(r"(?<!\*)\*([^\s*](?:[^*]*[^\s*])?)\*(?!\*)", r"<em>\1</em>", masked)

    def unmask(m: re.Match[str]) -> str:
        return tokens[int(m.group(1))]

    return re.sub(r"\x00TOK(\d+)\x00", unmask, masked)


def parse_blocks(md: str) -> list[tuple[str, Any]]:
    """Parse lightweight Markdown into structured blocks."""
    lines = md.replace("\r\n", "\n").splitlines()
    blocks: list[tuple[str, Any]] = []
    i = 0
    n = len(lines)

    while i < n:
        line = lines[i]
        stripped = line.strip()
        if not stripped:
            i += 1
            continue

        # Inline figure marker: {{figure:name}}
        fig_m = re.match(r"^\{\{\s*figure\s*:\s*([A-Za-z0-9_-]+)\s*\}\}$", stripped)
        if fig_m:
            blocks.append(("figure", fig_m.group(1)))
            i += 1
            continue

        # Display math block: $$ ... $$
        if stripped.startswith("$$"):
            if stripped.endswith("$$") and len(stripped) > 4:
                blocks.append(("math", stripped))
                i += 1
                continue
            buf = [line]
            i += 1
            while i < n:
                buf.append(lines[i])
                if lines[i].strip().endswith("$$"):
                    i += 1
                    break
                i += 1
            blocks.append(("math", "\n".join(buf).strip()))
            continue

        # Subheading: ### or #### -> <h4> inside section/module
        h_m = re.match(r"^#{3,4}\s+(.+)$", stripped)
        if h_m:
            blocks.append(("h4", h_m.group(1).strip()))
            i += 1
            continue

        # Aside blockquote: > ...
        if stripped.startswith(">"):
            buf = []
            while i < n and lines[i].strip().startswith(">"):
                buf.append(re.sub(r"^>\s?", "", lines[i].strip()))
                i += 1
            blocks.append(("aside", " ".join(buf).strip()))
            continue

        # Ordered list: 1. ...
        if re.match(r"^\d+\.\s+", stripped):
            items: list[str] = []
            while i < n and re.match(r"^\d+\.\s+", lines[i].strip()):
                items.append(re.sub(r"^\d+\.\s+", "", lines[i].strip()))
                i += 1
            blocks.append(("ol", items))
            continue

        # Unordered list: - ... or * ...
        if re.match(r"^[-*]\s+", stripped):
            items = []
            while i < n and re.match(r"^[-*]\s+", lines[i].strip()):
                items.append(re.sub(r"^[-*]\s+", "", lines[i].strip()))
                i += 1
            blocks.append(("ul", items))
            continue

        # Raw HTML passthrough block (starts with <)
        if stripped.startswith("<") and not stripped.startswith("<!--"):
            buf = [line]
            i += 1
            while i < n and lines[i].strip():
                buf.append(lines[i])
                i += 1
            blocks.append(("html", "\n".join(buf)))
            continue

        # Paragraph (collect consecutive non-blank lines that don't start another block)
        buf = [stripped]
        i += 1
        while i < n:
            nxt = lines[i].strip()
            if (
                not nxt
                or nxt.startswith(("$$", ">", "###", "####", "{{"))
                or re.match(r"^\d+\.\s+", nxt)
                or re.match(r"^[-*]\s+", nxt)
            ):
                break
            buf.append(nxt)
            i += 1
        blocks.append(("p", " ".join(buf)))

    return blocks


def render_single_block(kind: str, val: Any, zh_val: Any | None = None) -> str:
    if kind == "figure":
        return load_figure(val)
    if kind == "html":
        return val
    if kind == "math":
        return f'<div class="my-4">{val}</div>'

    if kind == "p":
        en_html = format_inline(val)
        if zh_val is not None:
            zh_html = format_inline(zh_val)
            return f'<p data-en="{html_attr_raw(en_html)}" data-zh="{html_attr_raw(zh_html)}">{en_html}</p>'
        return f"<p>{en_html}</p>"

    if kind == "h4":
        en_html = format_inline(val)
        if zh_val is not None:
            zh_html = format_inline(zh_val)
            return f'<h4 class="font-serif font-semibold text-[1.15rem] mt-6 mb-2" data-en="{html_attr_raw(en_html)}" data-zh="{html_attr_raw(zh_html)}">{en_html}</h4>'
        return f'<h4 class="font-serif font-semibold text-[1.15rem] mt-6 mb-2">{en_html}</h4>'

    if kind == "aside":
        en_html = format_inline(val)
        if zh_val is not None:
            zh_html = format_inline(zh_val)
            return f'<div class="nb-aside"><p data-en="{html_attr_raw(en_html)}" data-zh="{html_attr_raw(zh_html)}">{en_html}</p></div>'
        return f'<div class="nb-aside"><p>{en_html}</p></div>'

    if kind in ("ol", "ul"):
        lines = [f"<{kind}>"]
        for idx, item in enumerate(val):
            en_html = format_inline(item)
            if zh_val is not None:
                zh_html = format_inline(zh_val[idx])
                lines.append(
                    f'    <li data-en="{html_attr_raw(en_html)}" data-zh="{html_attr_raw(zh_html)}">{en_html}</li>'
                )
            else:
                lines.append(f"    <li>{en_html}</li>")
        lines.append(f"</{kind}>")
        return "\n".join(lines)

    raise ValueError(f"Unknown block kind: {kind}")


def blocks_compatible(en_blocks: list[tuple[str, Any]], zh_blocks: list[tuple[str, Any]]) -> bool:
    if len(en_blocks) != len(zh_blocks):
        return False
    for (ek, ev), (zk, zv) in zip(en_blocks, zh_blocks):
        if ek != zk:
            return False
        if ek in ("ol", "ul") and len(ev) != len(zv):
            return False
        if ek == "figure" and ev != zv:
            return False
    return True


def render_body(meta: dict[str, Any], body: str) -> str:
    en_text, zh_text = split_languages(body)
    if not en_text and not zh_text:
        if meta.get("coming_soon"):
            return '<p class="text-muted italic" data-en="Notes coming soon." data-zh="笔记待补充。">Notes coming soon.</p>'
        return ""

    en_blocks = parse_blocks(en_text)
    if not zh_text:
        return "\n".join(render_single_block(k, v) for k, v in en_blocks)

    zh_blocks = parse_blocks(zh_text)
    if blocks_compatible(en_blocks, zh_blocks):
        return "\n".join(
            render_single_block(ek, ev, zv) for (ek, ev), (_, zv) in zip(en_blocks, zh_blocks)
        )

    # Graceful fallback when EN and ZH have different block structures
    en_rendered = "\n".join(render_single_block(k, v) for k, v in en_blocks)
    zh_rendered = "\n".join(render_single_block(k, v) for k, v in zh_blocks)
    return (
        f'<div data-lang-block="en">\n{indent_block(en_rendered, 4)}\n</div>\n'
        f'<div data-lang-block="zh">\n{indent_block(zh_rendered, 4)}\n</div>'
    )


def render_section(meta: dict[str, Any], body: str, part_accent: str) -> str:
    sec_id = meta["id"]
    kind = meta.get("kind", "sect")
    title_en = meta["title_en"]
    title_zh = meta.get("title_zh", title_en)
    overview = meta.get("overview_diagram")

    parts: list[str] = []
    if kind == "module":
        sub_en = meta.get("subtitle_en", "")
        sub_zh = meta.get("subtitle_zh", sub_en)
        parts.append(f'<div class="nb-module nb-anchor" id="{attr_escape(sec_id)}">')
        parts.append('    <div class="mh">')
        parts.append(f'        <span class="mn">{html.escape(title_en)}</span>')
        if sub_en:
            parts.append(
                f'        <span class="mf" data-en="{attr_escape(sub_en)}" data-zh="{attr_escape(sub_zh)}">{html.escape(sub_en)}</span>'
            )
        parts.append("    </div>")
    else:
        card_id = meta.get("card_id", f"{sec_id}-card")
        num = str(meta.get("num", "")).strip()
        num_html = f'<span class="num">{html.escape(num)}</span>' if num else ""
        parts.append(f'<div class="nb-sect" id="{attr_escape(card_id)}">')
        parts.append(
            f'    <h3 class="nb-anchor" id="{attr_escape(sec_id)}">{num_html}'
            f'<span data-en="{attr_escape(title_en)}" data-zh="{attr_escape(title_zh)}">{html.escape(title_en)}</span></h3>'
        )

    if overview:
        svg = load_diagram(overview)
        box_cls = "nb-diagram-box is-amber" if part_accent == "amber" else "nb-diagram-box"
        parts.append(f'    <div class="{box_cls}" aria-hidden="true">')
        parts.append(indent_block(svg, 8))
        parts.append("    </div>")

    rendered_body = render_body(meta, body)
    if rendered_body:
        parts.append(indent_block(rendered_body, 4))

    parts.append("</div>")
    return "\n".join(parts)


def build_cshine() -> None:
    order = json.loads((CSHINE_DIR / "order.json").read_text(encoding="utf-8"))
    template = (CSHINE_DIR / "template.html").read_text(encoding="utf-8")

    toc_links: list[str] = []
    sections_html: list[str] = []

    for idx, part in enumerate(order["parts"]):
        pid = part["id"]
        accent = part.get("accent", "blue")
        head_cls = "nb-head-amber" if accent == "amber" else "nb-head-blue"
        sect_cls = (
            "mt-20 pt-8 border-t-2 border-border nb-anchor"
            if idx > 0
            else "mt-10 nb-anchor"
        )

        toc_links.append(
            f'<a href="#{attr_escape(pid)}" class="is-part" '
            f'data-en="{attr_escape(part["toc_en"])}" data-zh="{attr_escape(part["toc_zh"])}">'
            f'{html.escape(part["toc_en"])}</a>'
        )

        part_buf: list[str] = [
            f'<section id="{attr_escape(pid)}" class="{sect_cls}">',
            '    <div class="pb-3 border-b-2 border-border">',
            f'        <div class="nb-eyebrow {head_cls}" data-en="{attr_escape(part["eyebrow_en"])}" data-zh="{attr_escape(part["eyebrow_zh"])}">{html.escape(part["eyebrow_en"])}</div>',
            f'        <h2 class="text-[1.75rem] font-bold font-serif mt-1.5 leading-tight" data-en="{attr_escape(part["title_en"])}" data-zh="{attr_escape(part["title_zh"])}">{html.escape(part["title_en"])}</h2>',
            "    </div>",
        ]

        if part.get("intro_en"):
            intro_en = part["intro_en"]
            intro_zh = part.get("intro_zh", intro_en)
            part_buf.append(
                f'    <p class="text-[1.12rem] text-muted font-serif mt-3" '
                f'data-en="{attr_escape(intro_en)}" data-zh="{attr_escape(intro_zh)}">{html.escape(intro_en)}</p>'
            )

        for filename in part["sections"]:
            md_path = SECTIONS_DIR / filename
            if not md_path.is_file():
                raise FileNotFoundError(f"Section file listed in order.json not found: {md_path}")
            meta, body = parse_frontmatter(md_path.read_text(encoding="utf-8"))
            sec_id = meta["id"]
            title_en = meta["title_en"]
            title_zh = meta.get("title_zh", title_en)
            toc_desc_en = meta.get("toc_desc_en", "")
            toc_desc_zh = meta.get("toc_desc_zh", toc_desc_en)
            if toc_desc_en:
                toc_en_html = f'{html.escape(title_en)} <span class="nb-toc-desc">· {html.escape(toc_desc_en)}</span>'
                toc_zh_html = f'{html.escape(title_zh)} <span class="nb-toc-desc">· {html.escape(toc_desc_zh)}</span>'
                toc_links.append(
                    f'<a href="#{attr_escape(sec_id)}" class="is-sub" '
                    f'data-en="{html_attr_raw(toc_en_html)}" data-zh="{html_attr_raw(toc_zh_html)}">'
                    f"{toc_en_html}</a>"
                )
            else:
                toc_links.append(
                    f'<a href="#{attr_escape(sec_id)}" class="is-sub" '
                    f'data-en="{attr_escape(title_en)}" data-zh="{attr_escape(title_zh)}">'
                    f"{html.escape(title_en)}</a>"
                )
            part_buf.append("")
            part_buf.append(indent_block(render_section(meta, body, accent), 4))

        if part.get("not_yet_written"):
            part_buf.append("")
            part_buf.append('    <div class="mt-8 pt-5 border-t border-dashed border-border">')
            part_buf.append(
                '        <h3 class="text-[12.5px] font-mono uppercase tracking-[0.12em] text-muted mb-2" '
                'data-en="Not yet written" data-zh="尚未撰写">Not yet written</h3>'
            )
            part_buf.append('        <ul class="space-y-1 list-none !pl-0">')
            for item in part["not_yet_written"]:
                part_buf.append(
                    f'            <li class="flex items-baseline gap-2">'
                    f'<span class="mn">{html.escape(item["name"])}</span> '
                    f'<span class="text-[12px] font-mono text-muted/70" '
                    f'data-en="{attr_escape(item["desc_en"])}" data-zh="{attr_escape(item["desc_zh"])}">'
                    f'{html.escape(item["desc_en"])}</span></li>'
                )
            part_buf.append("        </ul>")
            part_buf.append("    </div>")

        part_buf.append("</section>")
        sections_html.append("\n".join(part_buf))

    toc_html = "\n".join(toc_links)
    out = template
    out = out.replace("{{MOBILE_TOC}}", indent_block(toc_html, 16).lstrip())
    out = out.replace("{{SIDEBAR_TOC}}", indent_block(toc_html, 16).lstrip())
    out = out.replace("{{SECTIONS_BODY}}", indent_block("\n\n".join(sections_html), 16).lstrip())

    out = apply_partials(out)
    dest = REPO / "research/cshine.html"
    dest.write_text(out, encoding="utf-8")
    print(f"Built {dest.relative_to(REPO)} ({len(out.splitlines())} lines)")


def build_research_index() -> None:
    tpl_path = CONTENT / "research-index.template.html"
    tpl = tpl_path.read_text(encoding="utf-8")

    def repl(m: re.Match[str]) -> str:
        name = m.group(1)
        return indent_block(load_diagram(name), 24).lstrip()

    out = re.sub(r"\{\{\s*diagram\s*:\s*([A-Za-z0-9_-]+)\s*\}\}", repl, tpl)
    out = apply_partials(out)
    dest = REPO / "research/index.html"
    dest.write_text(out, encoding="utf-8")
    print(f"Built {dest.relative_to(REPO)} ({len(out.splitlines())} lines)")


def js_str_escape(s: str) -> str:
    return s.replace("\\", "\\\\").replace("'", "\\'")


def build_notes() -> None:
    data = json.loads((CONTENT / "notes.json").read_text(encoding="utf-8"))
    tpl = (CONTENT / "notes.template.html").read_text(encoding="utf-8")

    what_is_blocks: list[str] = []
    for item in data.get("what_is_series", []):
        file_links: list[str] = []
        for idx, f in enumerate(item["files"]):
            if idx > 0:
                file_links.append('        <span class="text-muted/40" aria-hidden="true">/</span>')
            fn = js_str_escape(f["file"])
            file_links.append(
                f'        <a href="#" onclick="viewPaper(\'{fn}\', this); return false;" class="nb-link" '
                f'data-en="{attr_escape(f["label_en"])}" data-zh="{attr_escape(f["label_zh"])}">'
                f'{html.escape(f["label_en"])}</a>'
            )
        card = "\n".join([
            '<div class="nb-card is-blue flex flex-col justify-between gap-3">',
            "    <div>",
            '        <div class="flex items-baseline justify-between gap-3">',
            f'            <h3 class="text-[1.16rem] font-bold" data-en="{attr_escape(item["title_en"])}" data-zh="{attr_escape(item["title_zh"])}">{html.escape(item["title_en"])}</h3>',
            f'            <span class="nb-meta" data-en="{attr_escape(item["date_en"])}" data-zh="{attr_escape(item["date_zh"])}">{html.escape(item["date_en"])}</span>',
            "        </div>",
            f'        <p class="mt-1.5 text-[1.04rem] leading-[1.6] text-muted" data-en="{attr_escape(item["desc_en"])}" data-zh="{attr_escape(item["desc_zh"])}">{html.escape(item["desc_en"])}</p>',
            "    </div>",
            '    <div class="pt-2.5 flex flex-wrap items-center gap-3 text-[12.5px] font-mono border-t border-border">',
            *file_links,
            "    </div>",
            "</div>",
        ])
        what_is_blocks.append(card)

    writeup_blocks: list[str] = []
    for item in data.get("writeups", []):
        fn = js_str_escape(item["file"])
        card = "\n".join([
            f'<a href="#" onclick="viewPaper(\'{fn}\', this); return false;" class="nb-card flex flex-col justify-between gap-2">',
            "    <div>",
            '        <div class="flex items-baseline justify-between gap-3">',
            f'            <h3 class="text-[1.16rem] font-bold" data-en="{attr_escape(item["title_en"])}" data-zh="{attr_escape(item["title_zh"])}">{html.escape(item["title_en"])}</h3>',
            f'            <span class="nb-meta" data-en="{attr_escape(item["date_en"])}" data-zh="{attr_escape(item["date_zh"])}">{html.escape(item["date_en"])}</span>',
            "        </div>",
            f'        <p class="mt-1.5 text-[1.04rem] leading-[1.6] text-muted" data-en="{attr_escape(item["desc_en"])}" data-zh="{attr_escape(item["desc_zh"])}">{html.escape(item["desc_en"])}</p>',
            "    </div>",
            '    <div class="flex items-baseline justify-between gap-3 pt-1 font-mono text-[12.5px]">',
            f'        <span class="nb-meta" data-en="{attr_escape(item["meta_en"])}" data-zh="{attr_escape(item["meta_zh"])}">{html.escape(item["meta_en"])}</span>',
            '        <span class="text-primary/80" data-cue data-en="Open →" data-zh="打开 →">Open →</span>',
            "    </div>",
            "</a>",
        ])
        writeup_blocks.append(card)

    out = tpl
    out = out.replace("{{WHAT_IS_CARDS}}", indent_block("\n\n".join(what_is_blocks), 20).lstrip())
    out = out.replace("{{WRITEUP_CARDS}}", indent_block("\n\n".join(writeup_blocks), 20).lstrip())
    out = apply_partials(out)
    dest = REPO / "notes.html"
    dest.write_text(out, encoding="utf-8")
    print(f"Built {dest.relative_to(REPO)} ({len(out.splitlines())} lines)")


def build_running() -> None:
    data = json.loads((CONTENT / "running.json").read_text(encoding="utf-8"))
    tpl = (CONTENT / "running.template.html").read_text(encoding="utf-8")

    photo_blocks: list[str] = []
    for p in data.get("photos", []):
        photo_blocks.append("\n".join([
            '<figure class="m-0 group">',
            '    <div class="aspect-[3/2] overflow-hidden rounded-lg border border-border bg-surface">',
            f'        <img src="{attr_escape(p["src"])}"',
            f'             alt="{attr_escape(p["alt"])}"',
            '             class="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]">',
            "    </div>",
            f'    <figcaption class="mt-2.5 text-[0.92rem] leading-[1.55] text-muted" data-en="{attr_escape(p["caption_en"])}" data-zh="{attr_escape(p["caption_zh"])}">{html.escape(p["caption_en"])}</figcaption>',
            "</figure>",
        ]))

    pb_rows: list[str] = []
    for r in data.get("personal_bests", []):
        if r.get("distance_zh"):
            dist_td = f'<td class="font-medium" data-en="{attr_escape(r["distance_en"])}" data-zh="{attr_escape(r["distance_zh"])}">{html.escape(r["distance_en"])}</td>'
        else:
            dist_td = f'<td class="font-medium">{html.escape(r["distance_en"])}</td>'
        pb_rows.append("\n".join([
            "<tr>",
            f"    {dist_td}",
            f'    <td class="num text-primary font-bold">{html.escape(r["time"])}</td>',
            f'    <td class="num text-[0.94rem] text-muted" data-en="{attr_escape(r["date_en"])}" data-zh="{attr_escape(r["date_zh"])}">{html.escape(r["date_en"])}</td>',
            f'    <td class="text-muted text-[0.94rem]" data-en="{attr_escape(r["notes_en"])}" data-zh="{attr_escape(r["notes_zh"])}">{html.escape(r["notes_en"])}</td>',
            "</tr>",
        ]))

    goal_items: list[str] = []
    for g in data.get("goals", []):
        goal_items.append(
            f'<li data-en="{html_attr_raw(g["en"])}" data-zh="{html_attr_raw(g["zh"])}">{g["en"]}</li>'
        )

    result_rows: list[str] = []
    for r in data.get("race_results", []):
        hi = r.get("highlight", False)
        ev_cls = ' class="font-medium"' if hi else ""
        pl_cls = "text-right num text-primary font-bold" if hi else "text-right num text-muted"
        result_rows.append("\n".join([
            "<tr>",
            f'    <td{ev_cls} data-en="{attr_escape(r["event_en"])}" data-zh="{attr_escape(r["event_zh"])}">{html.escape(r["event_en"])}</td>',
            f'    <td class="{pl_cls}" data-en="{attr_escape(r["place_en"])}" data-zh="{attr_escape(r["place_zh"])}">{html.escape(r["place_en"])}</td>',
            "</tr>",
        ]))

    out = tpl
    out = out.replace("{{RUNNING_PHOTOS}}", indent_block("\n".join(photo_blocks), 16).lstrip())
    out = out.replace("{{RUNNING_PBS}}", indent_block("\n".join(pb_rows), 28).lstrip())
    out = out.replace("{{RUNNING_GOALS}}", indent_block("\n".join(goal_items), 24).lstrip())
    out = out.replace("{{RUNNING_RESULTS}}", indent_block("\n".join(result_rows), 28).lstrip())
    out = apply_partials(out)
    dest = REPO / "running.html"
    dest.write_text(out, encoding="utf-8")
    print(f"Built {dest.relative_to(REPO)} ({len(out.splitlines())} lines)")


def sync_in_place_partials() -> None:
    """Sync shared nav & footer into root hand-edited HTML pages using comment markers."""
    for rel in ("index.html", "ml.html", "blog.html"):
        path = REPO / rel
        raw = path.read_text(encoding="utf-8")

        def repl_nav(m: re.Match[str]) -> str:
            indent = m.group(1)
            active = m.group(2)
            prefix = m.group(3) or ""
            rendered = indent_block(render_nav(active, prefix), len(indent))
            tag = f"<!-- @nav:{active}" + (f":{prefix}" if prefix else "") + " -->"
            return f"{indent}{tag}\n{rendered}\n{indent}<!-- /@nav -->"

        def repl_footer(m: re.Match[str]) -> str:
            indent = m.group(1)
            margin = m.group(2) or "mt-auto"
            rendered = indent_block(render_footer(margin), len(indent))
            tag = f"<!-- @footer:{margin} -->"
            return f"{indent}{tag}\n{rendered}\n{indent}<!-- /@footer -->"

        updated = re.sub(
            r"(^[ \t]*)<!-- @nav:([a-z]+)(?::([^ ]*))? -->[\s\S]*?<!-- /@nav -->",
            repl_nav,
            raw,
            flags=re.MULTILINE,
        )
        updated = re.sub(
            r"(^[ \t]*)<!-- @footer(?::([^ ]*))? -->[\s\S]*?<!-- /@footer -->",
            repl_footer,
            updated,
            flags=re.MULTILINE,
        )
        if updated != raw:
            path.write_text(updated, encoding="utf-8")
            print(f"Synced partials in {rel}")
        else:
            print(f"Partials already up to date in {rel}")


def main() -> int:
    build_cshine()
    build_research_index()
    build_notes()
    build_running()
    sync_in_place_partials()
    return 0


if __name__ == "__main__":
    sys.exit(main())
