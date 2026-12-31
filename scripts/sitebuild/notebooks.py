"""Long-form notebook builder (CSHINE) and Research hub page generator."""

from __future__ import annotations

import html
import json
import pathlib
import re
from typing import Any

from .assets import apply_partials
from .config import CONTENT, REPO
from .html_utils import attr_escape, html_attr_raw, indent_block, load_diagram, render_toc_tree
from .markdown import parse_blocks, parse_frontmatter, render_body, split_languages


_PANEL_SKIP_IN_CARD = {"v2718", "v3718"}


def _panel_src(sec_id: str, meta: dict[str, Any]) -> str | None:
    if meta.get("panel") is False or sec_id in _PANEL_SKIP_IN_CARD:
        return None
    panel_id = str(meta.get("panel") or sec_id)
    if (REPO / "assets/panels" / f"{panel_id}.svg").is_file():
        return f"../../assets/panels/{panel_id}.svg"
    return None


def _chapter_tag(part: dict[str, Any], idx: int) -> str:
    eyebrow = str(part.get("eyebrow_en", "")).strip()
    m = re.match(r"^Chap\.?\s*(.+)$", eyebrow, re.IGNORECASE)
    return m.group(1).strip() if m else str(idx + 1)


def render_section(
    meta: dict[str, Any],
    body: str,
    part_accent: str,
    diagrams_dir: pathlib.Path,
    figures_dir: pathlib.Path,
    fig_refs: dict[str, tuple[str, str]] | None = None,
) -> str:
    sec_id = meta["id"]
    kind = meta.get("kind", "sect")
    title_en = meta["title_en"]
    title_zh = meta.get("title_zh", title_en)
    overview = meta.get("overview_diagram")

    parts: list[str] = []
    anchor_link = (
        f'<a class="nb-anchor-link" href="#{attr_escape(sec_id)}" data-anchor-copy '
        f'aria-label="Copy link to section" title="Copy link to section">#</a>'
    )
    if kind == "module":
        sub_en = meta.get("subtitle_en", "")
        sub_zh = meta.get("subtitle_zh", sub_en)
        parts.append(f'<div class="nb-module nb-anchor acc-{part_accent}" id="{attr_escape(sec_id)}">')
        parts.append('    <div class="mh">')
        parts.append(f'        <span class="mn">{html.escape(title_en)}{anchor_link}</span>')
        if sub_en:
            parts.append(
                f'        <span class="mf" data-en="{attr_escape(sub_en)}" data-zh="{attr_escape(sub_zh)}">{html.escape(sub_en)}</span>'
            )
        parts.append("    </div>")
    else:
        card_id = meta.get("card_id", f"{sec_id}-card")
        num = str(meta.get("num", "")).strip()
        num_html = f'<span class="num">{html.escape(num)}</span>' if num else ""
        parts.append(f'<div class="nb-sect acc-{part_accent}" id="{attr_escape(card_id)}">')
        parts.append(
            f'    <h3 class="nb-anchor" id="{attr_escape(sec_id)}">{num_html}'
            f'<span data-en="{attr_escape(title_en)}" data-zh="{attr_escape(title_zh)}">{html.escape(title_en)}</span>{anchor_link}</h3>'
        )

    if overview:
        svg = load_diagram(overview, diagrams_dir)
        panel_src = _panel_src(sec_id, meta)
        box_cls = f"nb-diagram-box is-{part_accent}" if part_accent != "blue" else "nb-diagram-box"
        card_ref = fig_refs.get(sec_id) if fig_refs else None
        if card_ref:
            card_anchor, card_num = card_ref
            parts.append(f'    <div class="{box_cls} nb-anchor" id="{attr_escape(card_anchor)}">')
            parts.append(
                f'        <div class="nb-diag-num" data-en="Fig. {attr_escape(card_num)}" '
                f'data-zh="图 {attr_escape(card_num)}">Fig. {html.escape(card_num)}</div>'
            )
        else:
            parts.append(f'    <div class="{box_cls}">')
        if panel_src:
            parts.append('        <div class="nb-diag-split">')
            parts.append(
                f'            <img class="nb-panel-thumb" src="{attr_escape(panel_src)}" '
                f'alt="" loading="lazy" decoding="async">'
            )
            parts.append(indent_block(svg, 12))
            parts.append("        </div>")
        else:
            parts.append(indent_block(svg, 8))
        parts.append("    </div>")

    rendered_body = render_body(meta, body, figures_dir, fig_refs)
    if rendered_body:
        parts.append(indent_block(rendered_body, 4))

    parts.append("</div>")
    return "\n".join(parts)


def build_notebook(notebook_dir: pathlib.Path, output_rel: str) -> None:
    """Build a long-form notebook page from content/<slug>/{template.html,order.json,sections/*.md}."""
    sections_dir = notebook_dir / "sections"
    diagrams_dir = notebook_dir / "diagrams"
    figures_dir = notebook_dir / "figures"

    order = json.loads((notebook_dir / "order.json").read_text(encoding="utf-8"))
    template = (notebook_dir / "template.html").read_text(encoding="utf-8")

    # Pass 1: parse all sections and assign automatic Fig. <chap>.<sec>.<idx> numbers (0 = overview card)
    parsed_parts: list[list[tuple[dict[str, Any], str]]] = []
    fig_refs: dict[str, tuple[str, str]] = {}
    for p_idx, part in enumerate(order["parts"]):
        chap = _chapter_tag(part, p_idx)
        part_sections: list[tuple[dict[str, Any], str]] = []
        for s_idx, filename in enumerate(part["sections"], 1):
            md_path = sections_dir / filename
            if not md_path.is_file():
                raise FileNotFoundError(f"Section file listed in order.json not found: {md_path}")
            meta, body = parse_frontmatter(md_path.read_text(encoding="utf-8"))
            part_sections.append((meta, body))
            sec_id = meta["id"]
            overview = meta.get("overview_diagram")
            if overview:
                anchor = f"fig-{sec_id}"
                num = f"{chap}.{s_idx}.0"
                fig_refs[sec_id] = (anchor, num)
                if overview not in fig_refs:
                    fig_refs[overview] = (anchor, num)
            en_text, _ = split_languages(body)
            fig_i = 0
            for blk_kind, blk_val in parse_blocks(en_text):
                if blk_kind == "figure":
                    fig_i += 1
                    fig_refs[blk_val] = (f"fig-{blk_val}", f"{chap}.{s_idx}.{fig_i}")
        parsed_parts.append(part_sections)

    toc_groups: list[tuple[str, str, list[str]]] = []
    sections_html: list[str] = []

    for idx, part in enumerate(order["parts"]):
        pid = part["id"]
        accent = part.get("accent", "blue")
        head_cls = f"nb-head-{accent}"
        sect_cls = (
            "mt-20 pt-8 border-t-2 border-border nb-anchor"
            if idx > 0
            else "mt-10 nb-anchor"
        )

        part_toc_link = (
            f'<a href="#{attr_escape(pid)}" class="is-part" '
            f'data-en="{attr_escape(part["toc_en"])}" data-zh="{attr_escape(part["toc_zh"])}">'
            f'{html.escape(part["toc_en"])}</a>'
        )
        sub_toc_items: list[str] = []

        part_anchor = (
            f'<a class="nb-anchor-link" href="#{attr_escape(pid)}" data-anchor-copy '
            f'aria-label="Copy link to section" title="Copy link to section">#</a>'
        )
        part_buf: list[str] = [
            f'<section id="{attr_escape(pid)}" class="{sect_cls}">',
            '    <div class="pb-3 border-b-2 border-border">',
            f'        <div class="nb-eyebrow {head_cls}" data-en="{attr_escape(part["eyebrow_en"])}" data-zh="{attr_escape(part["eyebrow_zh"])}">{html.escape(part["eyebrow_en"])}</div>',
            f'        <h2 class="text-[1.75rem] font-bold font-serif mt-1.5 leading-tight"><span data-en="{attr_escape(part["title_en"])}" data-zh="{attr_escape(part["title_zh"])}">{html.escape(part["title_en"])}</span>{part_anchor}</h2>',
            "    </div>",
        ]

        if part.get("intro_en"):
            intro_en = part["intro_en"]
            intro_zh = part.get("intro_zh", intro_en)
            part_buf.append(
                f'    <p class="text-[1.12rem] text-muted font-serif mt-3" '
                f'data-en="{attr_escape(intro_en)}" data-zh="{attr_escape(intro_zh)}">{html.escape(intro_en)}</p>'
            )

        for meta, body in parsed_parts[idx]:
            sec_id = meta["id"]
            title_en = meta["title_en"]
            title_zh = meta.get("title_zh", title_en)
            toc_desc_en = meta.get("toc_desc_en", "")
            toc_desc_zh = meta.get("toc_desc_zh", toc_desc_en)
            if toc_desc_en:
                toc_en_html = f'{html.escape(title_en)} <span class="nb-toc-desc">· {html.escape(toc_desc_en)}</span>'
                toc_zh_html = f'{html.escape(title_zh)} <span class="nb-toc-desc">· {html.escape(toc_desc_zh)}</span>'
                sub_toc_items.append(
                    f'<a href="#{attr_escape(sec_id)}" class="is-sub" '
                    f'data-en="{html_attr_raw(toc_en_html)}" data-zh="{html_attr_raw(toc_zh_html)}">'
                    f"{toc_en_html}</a>"
                )
            else:
                sub_toc_items.append(
                    f'<a href="#{attr_escape(sec_id)}" class="is-sub" '
                    f'data-en="{attr_escape(title_en)}" data-zh="{attr_escape(title_zh)}">'
                    f"{html.escape(title_en)}</a>"
                )
            part_buf.append("")
            part_buf.append(
                indent_block(
                    render_section(meta, body, accent, diagrams_dir, figures_dir, fig_refs), 4
                )
            )

        if part.get("coming_soon") and not part["sections"]:
            part_buf.append("")
            part_buf.append('    <div class="nb-sect">')
            part_buf.append(
                '        <p class="text-muted italic" data-en="Coming soon." data-zh="敬请期待。">Coming soon.</p>'
            )
            part_buf.append("    </div>")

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
        toc_groups.append((pid, part_toc_link, sub_toc_items))

    toc_html = render_toc_tree(toc_groups)
    out = template
    out = out.replace("{{MOBILE_TOC}}", indent_block(toc_html, 16).lstrip())
    out = out.replace("{{SIDEBAR_TOC}}", indent_block(toc_html, 16).lstrip())
    out = out.replace("{{SECTIONS_BODY}}", indent_block("\n\n".join(sections_html), 16).lstrip())

    out = apply_partials(out)
    dest = REPO / output_rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(out, encoding="utf-8")
    print(f"Built {dest.relative_to(REPO)} ({len(out.splitlines())} lines)")


def _render_cshine_hub_card(
    meta: dict[str, Any], accent: str, diagrams_dir: pathlib.Path
) -> str:
    sec_id = meta["id"]
    is_module = meta.get("kind") == "module"
    coming_soon = bool(meta.get("coming_soon", False))
    title_en = meta.get("hub_title_en") or meta["title_en"]
    title_zh = meta.get("hub_title_zh") or meta.get("title_zh", title_en)
    desc_en = meta.get("hub_desc_en") or meta.get("subtitle_en", "")
    desc_zh = meta.get("hub_desc_zh") or meta.get("subtitle_zh", desc_en)
    overview = meta.get("overview_diagram")

    card_cls = f"nb-slot is-{accent}" if coming_soon else f"nb-card is-{accent}"
    if is_module:
        title_html = f'<h3 class="text-[1.16rem] font-bold">{html.escape(title_en)}</h3>'
    else:
        title_html = (
            f'<h3 class="text-[1.16rem] font-bold" '
            f'data-en="{attr_escape(title_en)}" data-zh="{attr_escape(title_zh)}">'
            f'{html.escape(title_en)}</h3>'
        )

    if coming_soon:
        badge_html = '<span class="nb-eyebrow" data-en="not yet" data-zh="待写">not yet</span>'
    else:
        badge_html = '<span class="nb-card-arrow text-[14px] text-muted">→</span>'

    lines = [
        f'<a href="cshine.html#{attr_escape(sec_id)}" class="{card_cls} flex flex-col justify-between">',
        "    <div>",
        '        <div class="flex items-baseline justify-between gap-3">',
        f"            {title_html}",
        f"            {badge_html}",
        "        </div>",
        f'        <p class="mt-1.5 text-[1.02rem] leading-[1.6] text-muted"',
        f'           data-en="{attr_escape(desc_en)}"',
        f'           data-zh="{attr_escape(desc_zh)}">{html.escape(desc_en)}</p>',
        "    </div>",
    ]
    if overview:
        svg = load_diagram(overview, diagrams_dir)
        panel_src = _panel_src(sec_id, meta)
        lines.append('    <div class="nb-diagram" aria-hidden="true">')
        if panel_src:
            lines.append('        <div class="nb-diag-split">')
            lines.append(
                f'            <img class="nb-panel-thumb" src="{attr_escape(panel_src)}" '
                f'alt="" loading="lazy" decoding="async">'
            )
            lines.append(indent_block(svg, 12))
            lines.append("        </div>")
        else:
            lines.append(indent_block(svg, 8))
        lines.append("    </div>")
    lines.append("</a>")
    return "\n".join(lines)


def _render_cshine_hub_slot(item: dict[str, Any], accent: str) -> str:
    name = item["name"]
    desc_en = item.get("hub_desc_en") or item["desc_en"]
    desc_zh = item.get("hub_desc_zh") or item["desc_zh"]
    return "\n".join([
        f'<div class="nb-slot is-{accent}">',
        '    <div class="flex items-baseline justify-between gap-3">',
        f'        <h3 class="text-[1.16rem] font-bold">{html.escape(name)}</h3>',
        '        <span class="nb-eyebrow" data-en="not yet" data-zh="待写">not yet</span>',
        "    </div>",
        f'    <p class="mt-1.5 text-[1.02rem] leading-[1.6] text-muted"',
        f'       data-en="{attr_escape(desc_en)}"',
        f'       data-zh="{attr_escape(desc_zh)}">{html.escape(desc_en)}</p>',
        "</div>",
    ])


def build_research_index() -> None:
    cshine_dir = CONTENT / "cshine"
    sections_dir = cshine_dir / "sections"
    diagrams_dir = cshine_dir / "diagrams"

    order = json.loads((cshine_dir / "order.json").read_text(encoding="utf-8"))
    tpl = (CONTENT / "research-index.template.html").read_text(encoding="utf-8")

    hub_sections: list[str] = []
    for idx, part in enumerate(order["parts"]):
        accent = part.get("accent", "blue")
        mt_cls = "mt-14" if idx == 0 else "mt-16"
        hub_title_en = part.get("hub_title_en") or part["title_en"]
        hub_title_zh = part.get("hub_title_zh") or part["title_zh"]

        pending_before: dict[str, list[dict[str, Any]]] = {}
        trailing_slots: list[dict[str, Any]] = []
        for slot in part.get("not_yet_written", []):
            anchor = slot.get("hub_before")
            if anchor:
                pending_before.setdefault(anchor, []).append(slot)
            else:
                trailing_slots.append(slot)

        cards: list[str] = []
        for filename in part["sections"]:
            md_path = sections_dir / filename
            meta, _ = parse_frontmatter(md_path.read_text(encoding="utf-8"))
            sec_id = meta["id"]
            for slot in pending_before.pop(sec_id, []):
                cards.append(_render_cshine_hub_slot(slot, accent))
            cards.append(_render_cshine_hub_card(meta, accent, diagrams_dir))

        for leftover in pending_before.values():
            for slot in leftover:
                cards.append(_render_cshine_hub_slot(slot, accent))
        for slot in trailing_slots:
            cards.append(_render_cshine_hub_slot(slot, accent))

        if part.get("coming_soon") and not cards:
            card_title = part.get("hub_card_title") or hub_title_en
            card_desc_en = part.get("hub_desc_en") or part.get("intro_en", "Coming soon.")
            card_desc_zh = part.get("hub_desc_zh") or part.get("intro_zh", "敬请期待。")
            pid = part["id"]
            cards.append("\n".join([
                f'<a href="cshine.html#{attr_escape(pid)}" class="nb-slot is-{accent} flex flex-col justify-between">',
                "    <div>",
                '        <div class="flex items-baseline justify-between gap-3">',
                f'            <h3 class="text-[1.16rem] font-bold">{html.escape(card_title)}</h3>',
                '            <span class="nb-eyebrow shrink-0" data-en="coming soon" data-zh="敬请期待">coming soon</span>',
                "        </div>",
                f'        <p class="mt-1.5 text-[1.02rem] leading-[1.6] text-muted"',
                f'           data-en="{attr_escape(card_desc_en)}"',
                f'           data-zh="{attr_escape(card_desc_zh)}">{html.escape(card_desc_en)}</p>',
                "    </div>",
                "</a>",
            ]))

        sec_html = "\n".join([
            f'<section class="{mt_cls}">',
            f'    <h2 class="nb-eyebrow nb-head-{accent} pb-2"',
            f'        data-en="{attr_escape(hub_title_en)}" data-zh="{attr_escape(hub_title_zh)}">{html.escape(hub_title_en)}</h2>',
            "",
            '    <div class="mt-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">',
            indent_block("\n\n".join(cards), 8),
            "    </div>",
            "</section>",
        ])
        hub_sections.append(sec_html)

    def repl_diagram(m: re.Match[str]) -> str:
        return indent_block(load_diagram(m.group(1), diagrams_dir), 24).lstrip()

    out = tpl.replace(
        "{{CSHINE_HUB_SECTIONS}}",
        indent_block("\n\n".join(hub_sections), 8).lstrip(),
    )
    out = re.sub(r"\{\{\s*diagram\s*:\s*([A-Za-z0-9_-]+)\s*\}\}", repl_diagram, out)
    out = apply_partials(out)
    dest = REPO / "study/research/index.html"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(out, encoding="utf-8")
    print(f"Built {dest.relative_to(REPO)} ({len(out.splitlines())} lines)")
