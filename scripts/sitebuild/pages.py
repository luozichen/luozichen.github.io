"""Page builders for static hubs, Physics Notes, Running, ML, and sitemap.xml."""

from __future__ import annotations

import datetime
import html
import json
import subprocess
from typing import Any

from .assets import apply_partials
from .blog import blog_page_rels
from .config import CONTENT, NOTEBOOKS, REPO, SITE_HTML_PAGES, SITE_ORIGIN, SITEMAP_URLS
from .html_utils import attr_escape, html_attr_raw, indent_block, js_str_escape, load_diagram, page_url, zh_rel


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
        title_en_html = html.escape(item["title_en"])
        title_zh_html = html.escape(item["title_zh"])
        if item.get("note_en"):
            title_en_html += f" <span class='nb-danger'>{html.escape(item['note_en'])}</span>"
        if item.get("note_zh"):
            title_zh_html += f" <span class='nb-danger'>{html.escape(item['note_zh'])}</span>"
        card = "\n".join([
            f'<a href="#" onclick="viewPaper(\'{fn}\', this); return false;" class="nb-card flex flex-col justify-between gap-2">',
            "    <div>",
            '        <div class="flex items-baseline justify-between gap-3">',
            f'            <h3 class="text-[1.16rem] font-bold" data-en="{attr_escape(title_en_html)}" data-zh="{attr_escape(title_zh_html)}">{title_en_html}</h3>',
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
            diag_name = item.get("diagram")
            diag_block = ""
            if diag_name:
                svg = load_diagram(diag_name, CONTENT / "llm" / "diagrams")
                diag_block = "\n".join([
                    '    <div class="nb-diagram">',
                    indent_block(svg, 8),
                    "    </div>",
                ])
            if href:
                card_lines = [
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
                ]
                if diag_block:
                    card_lines.append(diag_block)
                card_lines.append("</a>")
                cards.append("\n".join(card_lines))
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


def _url_sources(url_path: str) -> list[str]:
    clean = url_path.lstrip("/")
    if clean.endswith(".zh.html"):
        base = clean[:-8]
        clean = "index.html" if base == "index" else (base + ".html")
    if clean == "" or clean == "index.html":
        return ["index.html", "data/feed.json"]
    if clean in ("study/", "study/index.html"):
        return ["content/study.template.html"]
    if clean in ("study/research/", "study/research/index.html"):
        return ["content/research-index.template.html", "content/cshine"]
    if clean == "study/research/cshine.html":
        return ["content/cshine"]
    if clean == "study/notes.html":
        return ["content/notes.json", "content/notes.template.html"]
    if clean == "study/ml.html":
        return ["content/ml.json", "content/ml.template.html"]
    if clean == "study/llm.html":
        return ["content/llm"]
    if clean == "running.html":
        return ["content/running.json", "content/running.template.html"]
    if clean in ("journal/", "journal/index.html"):
        return ["content/journal.template.html"]
    if clean == "journal/feed.html":
        return ["data/feed.json", "content/feed.template.html"]
    if clean == "journal/blog.html":
        return ["content/blog"]
    if clean.startswith("journal/blog/") and clean.endswith(".html"):
        slug = clean[len("journal/blog/"):-len(".html")]
        return [f"content/blog/posts/{slug}.md", "content/blog/post.template.html"]
    return [clean]


def _lastmod_for(url_path: str) -> str | None:
    sources = [s for s in _url_sources(url_path) if (REPO / s).exists()]
    if not sources:
        return None
    try:
        dirty = subprocess.run(
            ["git", "status", "--porcelain", "--", *sources],
            cwd=REPO,
            capture_output=True,
            text=True,
            check=False,
        )
        if dirty.returncode == 0 and dirty.stdout.strip():
            return datetime.date.today().isoformat()
        res = subprocess.run(
            ["git", "log", "-1", "--format=%cs", "--", *sources],
            cwd=REPO,
            capture_output=True,
            text=True,
            check=False,
        )
        date_str = res.stdout.strip()
        if res.returncode == 0 and len(date_str) == 10:
            return date_str
    except OSError:
        pass
    latest = max((REPO / s).stat().st_mtime for s in sources)
    return datetime.date.fromtimestamp(latest).isoformat()


def build_sitemap() -> None:
    urls = list(SITEMAP_URLS)
    for _, output_rel in NOTEBOOKS:
        url_path = "/" + output_rel.lstrip("/")
        if url_path not in urls:
            urls.append(url_path)
    # Append Chinese mirror URLs only for pages included in the public sitemap.
    for u in list(urls):
        rel = "index.html" if u == "/" else (u.lstrip("/") + "index.html" if u.endswith("/") else u.lstrip("/"))
        zh_path = page_url(zh_rel(rel))[len(SITE_ORIGIN):]
        if zh_path not in urls:
            urls.append(zh_path)

    lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for u in urls:
        lines.append("  <url>")
        lines.append(f"    <loc>{SITE_ORIGIN}{u}</loc>")
        lastmod = _lastmod_for(u)
        if lastmod:
            lines.append(f"    <lastmod>{lastmod}</lastmod>")
        lines.append("  </url>")
    lines.append("</urlset>")
    out = "\n".join(lines) + "\n"
    dest = REPO / "sitemap.xml"
    dest.write_text(out, encoding="utf-8")
    print(f"Built sitemap.xml ({len(urls)} URLs)")
