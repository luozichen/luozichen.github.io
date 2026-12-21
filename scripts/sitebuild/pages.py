"""Page builders for notebooks, research hub, notes, running, ML, and sitemap."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
import html
import json
import pathlib
import re
from typing import Any
from xml.sax.saxutils import escape as xml_escape
try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None  # type: ignore[assignment]

from .assets import apply_partials
from .blog import blog_page_rels
from .config import CONTENT, NOTEBOOKS, REPO, SITE_HTML_PAGES, SITE_ORIGIN, SITEMAP_URLS
from .html_utils import (
    attr_escape,
    html_attr_raw,
    indent_block,
    js_str_escape,
    load_diagram,
    page_url,
    zh_rel,
)
from .markdown import parse_frontmatter, render_body


def render_section(
    meta: dict[str, Any],
    body: str,
    part_accent: str,
    diagrams_dir: pathlib.Path,
    figures_dir: pathlib.Path,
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
        box_cls = f"nb-diagram-box is-{part_accent}" if part_accent != "blue" else "nb-diagram-box"
        parts.append(f'    <div class="{box_cls}" aria-hidden="true">')
        parts.append(indent_block(svg, 8))
        parts.append("    </div>")

    rendered_body = render_body(meta, body, figures_dir)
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

    toc_links: list[str] = []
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

        toc_links.append(
            f'<a href="#{attr_escape(pid)}" class="is-part" '
            f'data-en="{attr_escape(part["toc_en"])}" data-zh="{attr_escape(part["toc_zh"])}">'
            f'{html.escape(part["toc_en"])}</a>'
        )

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

        for filename in part["sections"]:
            md_path = sections_dir / filename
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
            part_buf.append(
                indent_block(
                    render_section(meta, body, accent, diagrams_dir, figures_dir), 4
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

    toc_html = "\n".join(toc_links)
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
        lines.append('    <div class="nb-diagram" aria-hidden="true">')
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


def build_static_page(template_name: str, output_rel: str) -> None:
    """Build a static template page with shared partials applied."""
    tpl = (CONTENT / template_name).read_text(encoding="utf-8")
    out = apply_partials(tpl)
    dest = REPO / output_rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(out, encoding="utf-8")
    print(f"Built {dest.relative_to(REPO)} ({len(out.splitlines())} lines)")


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
    dest = REPO / "study/notes.html"
    dest.parent.mkdir(parents=True, exist_ok=True)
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


def build_ml() -> None:
    data = json.loads((CONTENT / "ml.json").read_text(encoding="utf-8"))
    tpl = (CONTENT / "ml.template.html").read_text(encoding="utf-8")

    section_blocks: list[str] = []
    for idx, sec in enumerate(data.get("sections", [])):
        accent = sec.get("accent", "blue")
        mt_cls = "mt-14" if idx == 0 else "mt-16"
        cards: list[str] = []
        for item in sec.get("items", []):
            href = item.get("href")
            if href:
                cards.append("\n".join([
                    f'<a href="{attr_escape(href)}" class="nb-card is-{accent} flex flex-col justify-between">',
                    "    <div>",
                    '        <div class="flex items-baseline justify-between gap-3">',
                    f'            <h3 class="text-[1.16rem] font-bold" data-en="{attr_escape(item["title_en"])}" data-zh="{attr_escape(item["title_zh"])}">{html.escape(item["title_en"])}</h3>',
                    '            <span class="nb-card-arrow text-[14px] text-muted">→</span>',
                    "        </div>",
                    f'        <p class="mt-1.5 text-[1.02rem] leading-[1.6] text-muted"',
                    f'           data-en="{attr_escape(item["desc_en"])}"',
                    f'           data-zh="{attr_escape(item["desc_zh"])}">',
                    f'            {html.escape(item["desc_en"])}',
                    "        </p>",
                    "    </div>",
                    "</a>",
                ]))
            else:
                cards.append("\n".join([
                    f'<div class="nb-slot is-{accent}">',
                    '    <div class="flex items-baseline justify-between gap-3">',
                    f'        <h3 class="text-[1.16rem] font-bold" data-en="{attr_escape(item["title_en"])}" data-zh="{attr_escape(item["title_zh"])}">{html.escape(item["title_en"])}</h3>',
                    '        <span class="nb-eyebrow shrink-0" data-en="not yet" data-zh="待写">not yet</span>',
                    "    </div>",
                    f'    <p class="mt-1.5 text-[1.02rem] leading-[1.6] text-muted"',
                    f'       data-en="{attr_escape(item["desc_en"])}"',
                    f'       data-zh="{attr_escape(item["desc_zh"])}">',
                    f'        {html.escape(item["desc_en"])}',
                    "    </p>",
                    "</div>",
                ]))

        section_blocks.append("\n".join([
            f'<section class="{mt_cls}">',
            f'    <h2 class="nb-eyebrow nb-head-{accent} pb-2"',
            f'        data-en="{attr_escape(sec["title_en"])}" data-zh="{attr_escape(sec["title_zh"])}">{html.escape(sec["title_en"])}</h2>',
            "",
            '    <div class="mt-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">',
            indent_block("\n\n".join(cards), 8),
            "    </div>",
            "</section>",
        ]))

    out = tpl.replace(
        "{{ML_SECTIONS}}",
        indent_block("\n\n".join(section_blocks), 12).lstrip(),
    )
    out = apply_partials(out)
    dest = REPO / "study/ml.html"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(out, encoding="utf-8")
    print(f"Built {dest.relative_to(REPO)} ({len(out.splitlines())} lines)")


def build_sitemap() -> None:
    urls = list(SITEMAP_URLS)
    all_pages = list(SITE_HTML_PAGES)
    for _, output_rel in NOTEBOOKS:
        url_path = "/" + output_rel.lstrip("/")
        if url_path not in urls:
            urls.append(url_path)
    for rel in blog_page_rels():
        if rel not in all_pages:
            all_pages.append(rel)
        url_path = "/" + rel.lstrip("/")
        if url_path not in urls:
            urls.append(url_path)
    for rel in all_pages:
        zh_path = page_url(zh_rel(rel))[len(SITE_ORIGIN):]
        if zh_path not in urls:
            urls.append(zh_path)

    lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for u in urls:
        lines.append("  <url>")
        lines.append(f"    <loc>{SITE_ORIGIN}{u}</loc>")
        lines.append("  </url>")
    lines.append("</urlset>")
    out = "\n".join(lines) + "\n"
    dest = REPO / "sitemap.xml"
    dest.write_text(out, encoding="utf-8")
    print(f"Built sitemap.xml ({len(urls)} URLs)")


def _parse_iso_dt(raw: str) -> datetime:
    s = raw.strip()
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    dt = datetime.fromisoformat(s)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _rss_title(text: str, limit: int = 84) -> str:
    clean = re.sub(r"\s+", " ", text).strip()
    if len(clean) <= limit:
        return clean
    cut = clean[:limit].rsplit(" ", 1)[0].rstrip(".,;:!?")
    return (cut or clean[:limit]) + "…"


_FEED_CATEGORIES: tuple[tuple[str, str, str, str, str], ...] = (
    ("All", "filter-all", "All", "全部", ""),
    ("Physics", "filter-physics", "Physics", "物理", "is-physics"),
    ("Machine Learning", "filter-ml", "ML & AI", "机器学习", "is-ml"),
    ("Running", "filter-running", "Running", "跑步", "is-running"),
    ("Theory", "filter-theory", "Theory", "理论", "is-theory"),
)

_FEED_CAT_META = {
    key: (en, zh, cls) for key, _, en, zh, cls in _FEED_CATEGORIES if key != "All"
}

_TZ_OFFSETS = {
    "Asia/Shanghai": (8, "CST"),
    "Asia/Singapore": (8, "SGT"),
    "Asia/Tokyo": (9, "JST"),
    "UTC": (0, "UTC"),
}

_SAFE_IMG_RE = re.compile(r"^images/[A-Za-z0-9._/-]+$")
_SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")
_SAFE_REL_HREF_RE = re.compile(r"^(?:#[A-Za-z0-9_-]+|[A-Za-z0-9_./-]+\.html(?:#[A-Za-z0-9_-]+)?)$")
_INLINE_MD_RE = re.compile(
    r"\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`"
)


def _is_safe_href(url: str) -> bool:
    u = url.strip()
    if u.startswith(("https://", "http://")):
        return True
    if ".." in u:
        return False
    return bool(_SAFE_REL_HREF_RE.match(u))


def _render_inline_md(text: str, prefix: str = "") -> str:
    """Render lightweight inline Markdown (links, bold, italic, code) with strict URL allow-listing."""
    out: list[str] = []
    pos = 0
    for m in _INLINE_MD_RE.finditer(text):
        if m.start() > pos:
            out.append(html.escape(text[pos : m.start()]))
        if m.group(1) is not None and m.group(2) is not None:
            label, href = m.group(1), m.group(2)
            if _is_safe_href(href):
                if href.startswith(("http://", "https://")):
                    resolved_href = href
                    ext = ' target="_blank" rel="noopener noreferrer"'
                elif href.startswith("#"):
                    resolved_href = href
                    ext = ""
                else:
                    resolved_href = prefix + href.lstrip("/")
                    ext = ""
                out.append(f'<a href="{attr_escape(resolved_href)}" class="nb-feed-link"{ext}>{html.escape(label)}</a>')
            else:
                out.append(html.escape(m.group(0)))
        elif m.group(3) is not None:
            out.append(f"<strong>{html.escape(m.group(3))}</strong>")
        elif m.group(4) is not None:
            out.append(f"<em>{html.escape(m.group(4))}</em>")
        elif m.group(5) is not None:
            out.append(f"<code>{html.escape(m.group(5))}</code>")
        pos = m.end()
    if pos < len(text):
        out.append(html.escape(text[pos:]))
    return "".join(out)


def _strip_inline_md(text: str) -> str:
    s = re.sub(r"\[([^\]]+)\]\([^)\s]+\)", r"\1", text)
    s = re.sub(r"\*\*([^*]+)\*\*", r"\1", s)
    s = re.sub(r"\*([^*]+)\*", r"\1", s)
    s = re.sub(r"`([^`]+)`", r"\1", s)
    return s


def _format_feed_dt(dt_utc: datetime, tz_name: str | None) -> tuple[str, str, int]:
    """Return (en_str, zh_str, local_year) for a UTC datetime in the post's timezone."""
    tz_key = tz_name or "Asia/Shanghai"
    if tz_key in _TZ_OFFSETS:
        offset_h, abbr = _TZ_OFFSETS[tz_key]
        local = dt_utc.astimezone(timezone(timedelta(hours=offset_h)))
    elif ZoneInfo is not None:
        try:
            local = dt_utc.astimezone(ZoneInfo(tz_key))
            abbr = local.tzname() or "UTC"
        except Exception:
            local = dt_utc.astimezone(timezone(timedelta(hours=8)))
            abbr = "CST"
    else:
        local = dt_utc.astimezone(timezone(timedelta(hours=8)))
        abbr = "CST"
    months = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
    en_str = f"{months[local.month - 1]} {local.day}, {local.year} · {local.hour:02d}:{local.minute:02d} {abbr}"
    zh_str = f"{local.year}年{local.month}月{local.day}日 {local.hour:02d}:{local.minute:02d} {abbr}"
    return en_str, zh_str, local.year


def _post_images(post: dict[str, Any]) -> list[str]:
    imgs: list[str] = []
    if isinstance(post.get("images"), list):
        for s in post["images"]:
            if isinstance(s, str) and _SAFE_IMG_RE.match(s) and ".." not in s:
                imgs.append(s)
    elif isinstance(post.get("image"), str):
        s = post["image"]
        if _SAFE_IMG_RE.match(s) and ".." not in s:
            imgs.append(s)
    return imgs


def _sync_index_feed_preview(dated_posts: list[tuple[datetime, dict[str, Any]]]) -> None:
    """Populate the <!-- @feed-preview --> block on index.html with the latest 2 posts."""
    idx_path = REPO / "index.html"
    if not idx_path.is_file():
        return
    raw = idx_path.read_text(encoding="utf-8")
    pattern = re.compile(r"(^[ \t]*)<!-- @feed-preview -->[\s\S]*?<!-- /@feed-preview -->", re.MULTILINE)
    if not pattern.search(raw):
        return

    preview_items: list[str] = []
    months = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
    for dt, post in dated_posts[:2]:
        tz_key = post.get("timezone") or "Asia/Shanghai"
        offset_h, _ = _TZ_OFFSETS.get(tz_key, (8, "CST"))
        local = dt.astimezone(timezone(timedelta(hours=offset_h)))
        d_en = f"{months[local.month - 1]} {local.day}, {local.year}"
        title_obj = post.get("title") or {}
        content = post.get("content") or {}
        en_raw = _strip_inline_md(
            str(title_obj.get("en") or title_obj.get("zh") or content.get("en") or content.get("zh") or "")
        ).strip()
        en_snip = _rss_title(en_raw, 110)
        preview_items.append(
            "\n".join([
                '<div class="nb-feed-preview-item">',
                f'    <span class="nb-feed-preview-date">{html.escape(d_en)}</span>',
                f'    <span class="nb-feed-preview-text">{html.escape(en_snip)}</span>',
                "</div>",
            ])
        )

    inner = '<div class="nb-feed-preview">\n' + indent_block("\n".join(preview_items), 4) + "\n</div>"

    def repl(m: re.Match[str]) -> str:
        indent = m.group(1)
        return f"{indent}<!-- @feed-preview -->\n{indent_block(inner, len(indent))}\n{indent}<!-- /@feed-preview -->"

    updated = pattern.sub(repl, raw, count=1)
    if updated != raw:
        idx_path.write_text(updated, encoding="utf-8")
        print("Synced feed preview in index.html")


def build_feed_page() -> None:
    """Build feed.html from content/feed.template.html + data/feed.json (pre-rendered for SEO & instant paint)."""
    posts_path = REPO / "data" / "feed.json"
    posts = json.loads(posts_path.read_text(encoding="utf-8"))
    dated: list[tuple[datetime, dict[str, Any]]] = []
    for p in posts:
        try:
            dated.append((_parse_iso_dt(p["date"]), p))
        except (KeyError, ValueError):
            continue
    dated.sort(key=lambda pair: pair[0], reverse=True)

    # Category counts
    counts: dict[str, int] = {"All": len(dated)}
    for _, post in dated:
        cats = post.get("category") or []
        if isinstance(cats, str):
            cats = [cats]
        for c in cats:
            counts[c] = counts.get(c, 0) + 1

    filter_btns: list[str] = []
    for key, btn_id, en_lbl, zh_lbl, _ in _FEED_CATEGORIES:
        is_on = key == "All"
        cls = "nb-filter is-on" if is_on else "nb-filter"
        pressed = "true" if is_on else "false"
        n = counts.get(key, 0)
        filter_btns.append(
            f'<button type="button" onclick="filterPosts(\'{js_str_escape(key)}\')" id="{btn_id}" '
            f'class="{cls}" aria-pressed="{pressed}">'
            f'<span data-en="{attr_escape(en_lbl)}" data-zh="{attr_escape(zh_lbl)}">{html.escape(en_lbl)}</span>'
            f'<span class="nb-filter-n" data-filter-count="{attr_escape(key)}">{n}</span>'
            f"</button>"
        )

    # Feed entries are English-only by his call: the zh fields stay in data/feed.json but
    # are never rendered here, and no post-derived string carries data-zh, so switching to
    # 中文 leaves the feed in English. Do not add a translation back to these strings
    # (data-lang-block="en" would also be hidden while lang is zh - see components.css).
    # Group posts by local year
    years_order: list[int] = []
    by_year: dict[int, list[tuple[str, dict[str, Any]]]] = {}
    for dt, post in dated:
        en_dt, _zh_dt, yr = _format_feed_dt(dt, post.get("timezone"))
        if yr not in by_year:
            years_order.append(yr)
            by_year[yr] = []
        by_year[yr].append((en_dt, post))

    year_blocks: list[str] = []
    for yr in years_order:
        entries = by_year[yr]
        yr_en = f"{len(entries)} {'post' if len(entries) == 1 else 'posts'}"
        cards: list[str] = []
        for en_dt, post in entries:
            raw_id = str(post.get("id", "")).strip()
            valid_id = raw_id if _SAFE_ID_RE.match(raw_id) else ""
            id_attr = f' id="{attr_escape(valid_id)}"' if valid_id else ""

            loc = post.get("location") or {}
            loc_en = str(loc.get("en", "")).strip() if isinstance(loc, dict) else ""
            loc_zh = str(loc.get("zh", "")).strip() if isinstance(loc, dict) else ""

            cats = post.get("category") or []
            if isinstance(cats, str):
                cats = [cats]

            meta_left: list[str] = []
            if valid_id:
                meta_left.append(
                    f'<a href="#{attr_escape(valid_id)}" class="nb-permalink" '
                    f'title="Copy link to post">{html.escape(en_dt)}</a>'
                )
            else:
                meta_left.append(
                    f'<span>{html.escape(en_dt)}</span>'
                )
            if loc_en:
                meta_left.append(
                    f'<span class="nb-post-loc">· {html.escape(loc_en)}</span>'
                )

            badge_html: list[str] = []
            for c in cats:
                c_en, c_zh, c_cls = _FEED_CAT_META.get(c, (str(c), str(c), ""))
                cls_str = f"nb-badge {c_cls}".strip()
                badge_html.append(f'<span class="{cls_str}">{html.escape(c_en)}</span>')

            parts: list[str] = [f'<article{id_attr} class="nb-post">']
            parts.append('    <header class="nb-post-meta">')
            parts.append('        <div class="nb-post-meta-left">' + " ".join(meta_left) + "</div>")
            if badge_html:
                parts.append('        <div class="nb-post-cats">' + "".join(badge_html) + "</div>")
            parts.append("    </header>")

            title_obj = post.get("title") or {}
            if isinstance(title_obj, dict) and (title_obj.get("en") or title_obj.get("zh")):
                t_en = str(title_obj.get("en") or title_obj.get("zh") or "").strip()
                parts.append(f'    <h3 class="nb-post-title">{html.escape(t_en)}</h3>')

            content = post.get("content") or {}
            body_en = _render_inline_md(str(content.get("en") or content.get("zh") or ""), prefix="../")
            parts.append(f'    <p class="nb-post-body">{body_en}</p>')

            imgs = _post_images(post)
            if len(imgs) == 1:
                src = imgs[0]
                parts.append(
                    '    <div class="nb-post-media">'
                    f'<button type="button" class="nb-post-img-btn" onclick="openImageModal(\'{js_str_escape(src)}\', this)" aria-label="Zoom image">'
                    f'<img src="../{attr_escape(src)}" alt="Post attachment" loading="lazy">'
                    "</button></div>"
                )
            elif len(imgs) > 1:
                grid_cls = "nb-post-gallery is-2" if len(imgs) == 2 else "nb-post-gallery is-3"
                btns = "".join(
                    f'<button type="button" class="nb-post-img-btn" onclick="openImageModal(\'{js_str_escape(src)}\', this)" aria-label="Zoom image">'
                    f'<img src="../{attr_escape(src)}" alt="Post attachment" loading="lazy"></button>'
                    for src in imgs
                )
                parts.append(f'    <div class="{grid_cls}">{btns}</div>')

            tags = [str(t) for t in (post.get("tags") or []) if t]
            if tags or valid_id:
                parts.append('    <footer class="nb-post-foot">')
                if tags:
                    tag_btns = "".join(
                        f'<button type="button" class="nb-tag" onclick="filterByTag(\'{js_str_escape(t)}\')">#{html.escape(t)}</button>'
                        for t in tags
                    )
                    parts.append(f'        <div class="flex flex-wrap gap-1.5">{tag_btns}</div>')
                parts.append("    </footer>")

            parts.append("</article>")
            cards.append("\n".join(parts))

        year_blocks.append(
            "\n".join([
                f'<section class="nb-year-group" data-year="{yr}">',
                f'    <h2 class="nb-year-head"><span>{yr}</span><span class="nb-year-count">{html.escape(yr_en)}</span></h2>',
                '    <div class="nb-year-list">',
                indent_block("\n\n".join(cards), 8),
                "    </div>",
                "</section>",
            ])
        )

    tpl = (CONTENT / "feed.template.html").read_text(encoding="utf-8")
    out = (
        tpl.replace("{{FEED_FILTERS}}", indent_block("\n".join(filter_btns), 16).lstrip())
        .replace("{{FEED_POSTS}}", indent_block("\n\n".join(year_blocks), 16).lstrip())
    )
    out = apply_partials(out)
    dest = REPO / "journal/feed.html"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(out, encoding="utf-8")
    print(f"Built {dest.relative_to(REPO)} ({len(dated)} posts, {len(out.splitlines())} lines)")
    _sync_index_feed_preview(dated)


def build_feed() -> None:
    """Generate RSS 2.0 feed (feed.xml) from data/feed.json."""
    posts_path = REPO / "data" / "feed.json"
    posts = json.loads(posts_path.read_text(encoding="utf-8"))
    dated: list[tuple[datetime, dict[str, Any]]] = []
    for p in posts:
        try:
            dated.append((_parse_iso_dt(p["date"]), p))
        except (KeyError, ValueError):
            continue
    dated.sort(key=lambda pair: pair[0], reverse=True)

    feed_url = f"{SITE_ORIGIN}/feed.xml"
    feed_page_url = f"{SITE_ORIGIN}/journal/feed.html"
    last_build = format_datetime(dated[0][0]) if dated else format_datetime(datetime.now(timezone.utc))

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
        "  <channel>",
        "    <title>Zichen Luo | Feed</title>",
        f"    <link>{feed_page_url}</link>",
        f'    <atom:link href="{feed_url}" rel="self" type="application/rss+xml"/>',
        "    <description>Updates and moments from Zichen Luo: experimental nuclear physics at Tsinghua, running, ML experiments, and travel.</description>",
        "    <language>en</language>",
        f"    <lastBuildDate>{last_build}</lastBuildDate>",
    ]

    for dt, post in dated:
        pid = str(post.get("id", "")).strip()
        title_obj = post.get("title") or {}
        content = post.get("content") or {}
        en = _strip_inline_md(str(content.get("en") or "")).strip()
        zh = _strip_inline_md(str(content.get("zh") or "")).strip()
        t_en = str(title_obj.get("en") or "").strip() if isinstance(title_obj, dict) else ""
        title = t_en or _rss_title(en or zh or pid or "Update")
        link = f"{feed_page_url}#{pid}" if pid else feed_page_url
        desc_parts = [p for p in (en, zh) if p]
        desc = "\n\n".join(desc_parts)
        cats = post.get("category") or []
        if isinstance(cats, str):
            cats = [cats]

        lines.append("    <item>")
        lines.append(f"      <title>{xml_escape(title)}</title>")
        lines.append(f"      <link>{xml_escape(link)}</link>")
        lines.append(f'      <guid isPermaLink="true">{xml_escape(link)}</guid>')
        lines.append(f"      <pubDate>{format_datetime(dt)}</pubDate>")
        for c in cats:
            lines.append(f"      <category>{xml_escape(str(c))}</category>")
        lines.append(f"      <description>{xml_escape(desc)}</description>")
        lines.append("    </item>")

    lines.extend(["  </channel>", "</rss>"])
    dest = REPO / "feed.xml"
    dest.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Built feed.xml ({len(dated)} items)")
