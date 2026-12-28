"""Frontmatter, bilingual splitting, and lightweight Markdown-to-HTML rendering."""

from __future__ import annotations

import html
import pathlib
import re
from typing import Any

from .html_utils import attr_escape, html_attr_raw, indent_block, load_figure

_MATH_AND_CODE_RE = re.compile(
    r"(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^\s$](?:[^$\n]*[^\s$])?\$|`[^`\n]+`)"
)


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


def format_inline(
    text: str, fig_refs: dict[str, tuple[str, str]] | None = None, lang: str = "en"
) -> str:
    """Convert inline Markdown (**bold**, *italic*, `code`, [text](url), {{ref:name}}) without touching LaTeX."""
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
    # Cross-references: {{ref:name}} -> clickable Fig. X.Y.Z / 图 X.Y.Z
    if fig_refs:
        def repl_ref(m: re.Match[str]) -> str:
            key = m.group(1)
            if key not in fig_refs:
                raise KeyError(f"Unknown figure reference: {{{{ref:{key}}}}}")
            anchor_id, num = fig_refs[key]
            label = f"图 {num}" if lang == "zh" else f"Fig. {num}"
            return f'<a href="#{attr_escape(anchor_id)}" class="nb-link">{html.escape(label)}</a>'
        masked = re.sub(r"\{\{\s*ref\s*:\s*([A-Za-z0-9_-]+)\s*\}\}", repl_ref, masked)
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

        # Fenced code / textbox block: ```[label] ... ```
        if stripped.startswith("```"):
            lang = stripped[3:].strip()
            buf = []
            i += 1
            while i < n and not lines[i].strip().startswith("```"):
                buf.append(lines[i])
                i += 1
            if i < n:
                i += 1
            blocks.append(("code", (lang, "\n".join(buf))))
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
                or nxt.startswith(("$$", ">", "###", "####", "{{", "```"))
                or re.match(r"^\d+\.\s+", nxt)
                or re.match(r"^[-*]\s+", nxt)
            ):
                break
            buf.append(nxt)
            i += 1
        blocks.append(("p", " ".join(buf)))

    return blocks


def _stamp_figure_number(fig_html: str, anchor_id: str, num: str) -> str:
    """Attach anchor id and Fig. X.Y.Z / 图 X.Y.Z numbering to a .nb-fig block."""
    fig_html = re.sub(
        r'^<div class="nb-fig"',
        f'<div class="nb-fig nb-anchor" id="{attr_escape(anchor_id)}"',
        fig_html,
        count=1,
    )
    fig_html = re.sub(r'data-en="Figure\s*·\s*', f'data-en="Fig. {num} · ', fig_html, count=1)
    fig_html = re.sub(r'data-zh="图示\s*·\s*', f'data-zh="图 {num} · ', fig_html, count=1)
    fig_html = re.sub(r'>Figure\s*·\s*', f'>Fig. {num} · ', fig_html, count=1)
    return fig_html


def render_single_block(
    kind: str,
    val: Any,
    figures_dir: pathlib.Path,
    zh_val: Any | None = None,
    fig_refs: dict[str, tuple[str, str]] | None = None,
) -> str:
    if kind == "figure":
        fig_html = load_figure(val, figures_dir)
        if fig_refs and val in fig_refs:
            anchor_id, num = fig_refs[val]
            fig_html = _stamp_figure_number(fig_html, anchor_id, num)
        return fig_html
    if kind == "html":
        return val
    if kind == "math":
        return f'<div class="my-4">{val}</div>'

    if kind == "code":
        lang, code_text = val
        lang_html = f'<span class="nb-codebox-lang">{html.escape(lang)}</span>' if lang else "<span></span>"
        return "\n".join([
            '<div class="nb-codebox">',
            '    <div class="nb-codebox-bar">',
            f"        {lang_html}",
            '        <button type="button" class="nb-codebox-copy" data-copy-code aria-label="Copy text" data-en="Copy" data-zh="复制">Copy</button>',
            "    </div>",
            f"    <pre><code>{html.escape(code_text)}</code></pre>",
            "</div>",
        ])

    if kind == "p":
        en_html = format_inline(val, fig_refs, "en")
        if zh_val is not None:
            zh_html = format_inline(zh_val, fig_refs, "zh")
            return f'<p data-en="{html_attr_raw(en_html)}" data-zh="{html_attr_raw(zh_html)}">{en_html}</p>'
        return f"<p>{en_html}</p>"

    if kind == "h4":
        en_html = format_inline(val, fig_refs, "en")
        if zh_val is not None:
            zh_html = format_inline(zh_val, fig_refs, "zh")
            return f'<h4 class="font-serif font-semibold text-[1.15rem] mt-6 mb-2" data-en="{html_attr_raw(en_html)}" data-zh="{html_attr_raw(zh_html)}">{en_html}</h4>'
        return f'<h4 class="font-serif font-semibold text-[1.15rem] mt-6 mb-2">{en_html}</h4>'

    if kind == "aside":
        en_html = format_inline(val, fig_refs, "en")
        if zh_val is not None:
            zh_html = format_inline(zh_val, fig_refs, "zh")
            return f'<div class="nb-aside"><p data-en="{html_attr_raw(en_html)}" data-zh="{html_attr_raw(zh_html)}">{en_html}</p></div>'
        return f'<div class="nb-aside"><p>{en_html}</p></div>'

    if kind in ("ol", "ul"):
        lines = [f"<{kind}>"]
        for idx, item in enumerate(val):
            en_html = format_inline(item, fig_refs, "en")
            if zh_val is not None:
                zh_html = format_inline(zh_val[idx], fig_refs, "zh")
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


def render_body(
    meta: dict[str, Any],
    body: str,
    figures_dir: pathlib.Path,
    fig_refs: dict[str, tuple[str, str]] | None = None,
) -> str:
    en_text, zh_text = split_languages(body)
    if not en_text and not zh_text:
        if meta.get("coming_soon"):
            return '<p class="text-muted italic" data-en="Notes coming soon." data-zh="笔记待补充。">Notes coming soon.</p>'
        return ""

    en_blocks = parse_blocks(en_text)
    if not zh_text:
        return "\n".join(render_single_block(k, v, figures_dir, None, fig_refs) for k, v in en_blocks)

    zh_blocks = parse_blocks(zh_text)
    if blocks_compatible(en_blocks, zh_blocks):
        return "\n".join(
            render_single_block(ek, ev, figures_dir, zv, fig_refs)
            for (ek, ev), (_, zv) in zip(en_blocks, zh_blocks)
        )

    # Graceful fallback when EN and ZH have different block structures
    en_rendered = "\n".join(render_single_block(k, v, figures_dir, None, fig_refs) for k, v in en_blocks)
    zh_rendered = "\n".join(render_single_block(k, v, figures_dir, None, fig_refs) for k, v in zh_blocks)
    return (
        f'<div data-lang-block="en">\n{indent_block(en_rendered, 4)}\n</div>\n'
        f'<div data-lang-block="zh">\n{indent_block(zh_rendered, 4)}\n</div>'
    )
