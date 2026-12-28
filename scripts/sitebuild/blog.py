"""Modular bilingual Blog engine (content/blog/posts/*.md -> journal/blog.html & journal/blog/<slug>.html)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from email.utils import format_datetime
import html
import pathlib
import re
from typing import Any
from xml.sax.saxutils import escape as xml_escape

from .assets import apply_partials
from .config import CONTENT, REPO, SITE_ORIGIN
from .html_utils import attr_escape, indent_block, render_toc_tree
from .markdown import parse_frontmatter, render_body

BLOG_DIR = CONTENT / "blog"
BLOG_POSTS_DIR = BLOG_DIR / "posts"

_SECTION_RE = re.compile(r"^\s*<!--\s*section\s*:\s*(.+?)\s*-->\s*$", re.MULTILINE)
_SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


@dataclass(frozen=True)
class BlogSection:
    sec_id: str
    eyebrow_en: str
    eyebrow_zh: str
    title_en: str
    title_zh: str
    toc_en: str
    toc_zh: str
    body: str


@dataclass(frozen=True)
class BlogPost:
    slug: str
    output_rel: str
    date: str
    date_display_en: str
    date_display_zh: str
    title_en: str
    title_zh: str
    subtitle_en: str
    subtitle_zh: str
    summary_en: str
    summary_zh: str
    tags: tuple[str, ...]
    sections: tuple[BlogSection, ...]
    body: str


def _parse_section_attrs(raw: str) -> dict[str, str]:
    attrs: dict[str, str] = {}
    for part in raw.split("|"):
        part = part.strip()
        if "=" not in part:
            continue
        k, v = part.split("=", 1)
        attrs[k.strip()] = v.strip()
    return attrs


def _parse_sections(body: str) -> list[BlogSection]:
    matches = list(_SECTION_RE.finditer(body))
    if not matches:
        return []
    sections: list[BlogSection] = []
    for idx, m in enumerate(matches):
        attrs = _parse_section_attrs(m.group(1))
        start = m.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(body)
        sec_body = body[start:end].strip()
        sec_id = attrs.get("id") or f"section-{idx + 1}"
        title_en = attrs.get("title_en") or sec_id
        title_zh = attrs.get("title_zh") or title_en
        eyebrow_en = attrs.get("eyebrow_en", "")
        eyebrow_zh = attrs.get("eyebrow_zh") or eyebrow_en
        toc_en = attrs.get("toc_en") or title_en
        toc_zh = attrs.get("toc_zh") or title_zh
        sections.append(
            BlogSection(
                sec_id=sec_id,
                eyebrow_en=eyebrow_en,
                eyebrow_zh=eyebrow_zh,
                title_en=title_en,
                title_zh=title_zh,
                toc_en=toc_en,
                toc_zh=toc_zh,
                body=sec_body,
            )
        )
    return sections


def _parse_tags(raw: Any) -> tuple[str, ...]:
    if not isinstance(raw, str):
        return ()
    return tuple(t.strip() for t in raw.split(",") if t.strip())


def load_blog_posts() -> list[BlogPost]:
    """Discover and parse all blog posts in content/blog/posts/*.md, newest first."""
    if not BLOG_POSTS_DIR.is_dir():
        return []
    posts: list[BlogPost] = []
    for md_path in sorted(BLOG_POSTS_DIR.glob("*.md")):
        meta, body = parse_frontmatter(md_path.read_text(encoding="utf-8"))
        slug = str(meta.get("slug") or md_path.stem).strip().lower()
        if not _SLUG_RE.match(slug):
            raise ValueError(f"Invalid blog post slug '{slug}' in {md_path}")
        title_en = str(meta.get("title_en") or slug).strip()
        title_zh = str(meta.get("title_zh") or title_en).strip()
        date_val = str(meta.get("date") or "").strip()
        date_en = str(meta.get("date_display_en") or date_val).strip()
        date_zh = str(meta.get("date_display_zh") or date_en).strip()
        subtitle_en = str(meta.get("subtitle_en") or "").strip()
        subtitle_zh = str(meta.get("subtitle_zh") or subtitle_en).strip()
        summary_en = str(meta.get("summary_en") or "").strip()
        summary_zh = str(meta.get("summary_zh") or summary_en).strip()
        sections = tuple(_parse_sections(body))
        posts.append(
            BlogPost(
                slug=slug,
                output_rel=f"journal/blog/{slug}.html",
                date=date_val,
                date_display_en=date_en,
                date_display_zh=date_zh,
                title_en=title_en,
                title_zh=title_zh,
                subtitle_en=subtitle_en,
                subtitle_zh=subtitle_zh,
                summary_en=summary_en,
                summary_zh=summary_zh,
                tags=_parse_tags(meta.get("tags")),
                sections=sections,
                body=body,
            )
        )
    posts.sort(key=lambda p: (p.date, p.slug), reverse=True)
    return posts


def blog_page_rels() -> list[str]:
    return [p.output_rel for p in load_blog_posts()]


def blog_zh_meta() -> dict[str, tuple[str, str]]:
    return {
        p.output_rel: (f"罗子辰 | 博客 | {p.title_zh}", p.summary_zh or p.subtitle_zh or p.title_zh)
        for p in load_blog_posts()
    }


def _render_blog_index_cards(posts: list[BlogPost]) -> str:
    if not posts:
        return "\n".join([
            '<div class="nb-slot max-w-[44rem]">',
            '    <p class="text-[1.04rem] text-muted" data-en="Nothing published here yet." data-zh="这里暂时还没有文章。">Nothing published here yet.</p>',
            '    <p class="mt-2 text-[0.94rem] text-muted" data-en="In the meantime, short updates live in <a href=\'feed.html\' class=\'nb-link\'>Feed</a>." data-zh="在此之前，零散的日常记录都在<a href=\'feed.html\' class=\'nb-link\'>动态</a>里。">In the meantime, short updates live in <a href="feed.html" class="nb-link">Feed</a>.</p>',
            "</div>",
        ])

    cards: list[str] = []
    for post in posts:
        sec_count = len(post.sections)
        meta_parts: list[str] = []
        if post.date_display_en:
            meta_parts.append(
                f'<span class="nb-meta" data-en="{attr_escape(post.date_display_en)}" '
                f'data-zh="{attr_escape(post.date_display_zh)}">{html.escape(post.date_display_en)}</span>'
            )
        if sec_count > 1:
            meta_parts.append(
                f'<span class="nb-meta" data-en="{sec_count} sections" '
                f'data-zh="{sec_count} 节">{sec_count} sections</span>'
            )
        tag_spans = "".join(
            f'<span class="nb-badge">#{html.escape(tg)}</span>' for tg in post.tags
        )
        lines = [
            f'<a href="blog/{attr_escape(post.slug)}.html" class="nb-card flex flex-col justify-between gap-4">',
            "    <div>",
            '        <div class="flex items-baseline justify-between gap-4">',
            f'            <h2 class="text-[1.24rem] font-bold leading-snug" data-en="{attr_escape(post.title_en)}" data-zh="{attr_escape(post.title_zh)}">{html.escape(post.title_en)}</h2>',
            '            <span class="nb-card-arrow text-[14px] text-muted shrink-0" aria-hidden="true">→</span>',
            "        </div>",
        ]
        if post.subtitle_en:
            lines.append(
                f'        <p class="mt-1 text-[0.94rem] font-mono text-muted" data-en="{attr_escape(post.subtitle_en)}" data-zh="{attr_escape(post.subtitle_zh)}">{html.escape(post.subtitle_en)}</p>'
            )
        if post.summary_en:
            lines.append(
                f'        <p class="mt-2.5 text-[1.04rem] leading-[1.65] text-muted" data-en="{attr_escape(post.summary_en)}" data-zh="{attr_escape(post.summary_zh)}">{html.escape(post.summary_en)}</p>'
            )
        lines.append("    </div>")
        lines.append('    <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">')
        lines.append(f'        <div class="flex flex-wrap items-center gap-3">{" ".join(meta_parts)}</div>')
        if tag_spans:
            lines.append(f'        <div class="flex flex-wrap items-center gap-1.5">{tag_spans}</div>')
        lines.append("    </div>")
        lines.append("</a>")
        cards.append("\n".join(lines))
    return "\n\n".join(cards)


def _render_blog_post_page(post: BlogPost, template: str) -> str:
    figures_dir = BLOG_DIR / "figures"
    toc_groups: list[tuple[str, str, list[str]]] = []
    sections_html: list[str] = []

    if post.sections:
        for idx, sec in enumerate(post.sections):
            part_link = (
                f'<a href="#{attr_escape(sec.sec_id)}" class="is-part" '
                f'data-en="{attr_escape(sec.toc_en)}" data-zh="{attr_escape(sec.toc_zh)}">'
                f"{html.escape(sec.toc_en)}</a>"
            )
            toc_groups.append((sec.sec_id, part_link, []))
            anchor = (
                f'<a class="nb-anchor-link" href="#{attr_escape(sec.sec_id)}" data-anchor-copy '
                f'aria-label="Copy link to section" title="Copy link to section">#</a>'
            )
            sect_cls = "mt-14 pt-8 border-t border-border nb-anchor" if idx > 0 else "nb-anchor"
            buf = [f'<section id="{attr_escape(sec.sec_id)}" class="{sect_cls}">']
            if sec.eyebrow_en:
                buf.append(
                    f'    <div class="nb-eyebrow" data-en="{attr_escape(sec.eyebrow_en)}" '
                    f'data-zh="{attr_escape(sec.eyebrow_zh)}">{html.escape(sec.eyebrow_en)}</div>'
                )
            buf.append(
                f'    <h2 class="text-[1.5rem] font-bold font-serif mt-1.5 mb-4 leading-snug">'
                f'<span data-en="{attr_escape(sec.title_en)}" data-zh="{attr_escape(sec.title_zh)}">'
                f"{html.escape(sec.title_en)}</span>{anchor}</h2>"
            )
            rendered = render_body({}, sec.body, figures_dir)
            if rendered:
                buf.append(indent_block(rendered, 4))
            buf.append("</section>")
            sections_html.append("\n".join(buf))
    else:
        rendered = render_body({}, post.body, figures_dir)
        if rendered:
            sections_html.append(rendered)

    toc_html = render_toc_tree(toc_groups) if toc_groups else ""
    tags_html = "".join(f'<span class="nb-badge">#{html.escape(tg)}</span>' for tg in post.tags)

    subtitle_html = ""
    if post.subtitle_en:
        subtitle_html = (
            f'<p class="mt-2 text-[1.12rem] text-muted font-serif italic" '
            f'data-en="{attr_escape(post.subtitle_en)}" data-zh="{attr_escape(post.subtitle_zh)}">'
            f"{html.escape(post.subtitle_en)}</p>"
        )

    out = template
    out = out.replace("{{POST_SLUG}}", attr_escape(post.slug))
    out = out.replace("{{POST_DESC}}", attr_escape(post.summary_en or post.subtitle_en or post.title_en))
    out = out.replace("{{POST_TITLE_RAW}}", html.escape(post.title_en))
    out = out.replace("{{POST_TITLE_EN}}", attr_escape(post.title_en))
    out = out.replace("{{POST_TITLE_ZH}}", attr_escape(post.title_zh))
    out = out.replace("{{POST_SUBTITLE_HTML}}", subtitle_html)
    out = out.replace("{{POST_DATE_EN}}", attr_escape(post.date_display_en))
    out = out.replace("{{POST_DATE_ZH}}", attr_escape(post.date_display_zh))
    out = out.replace("{{POST_DATE_TEXT}}", html.escape(post.date_display_en))
    out = out.replace("{{POST_TAGS_HTML}}", tags_html)
    out = out.replace("{{MOBILE_TOC}}", indent_block(toc_html, 16).lstrip())
    out = out.replace("{{SIDEBAR_TOC}}", indent_block(toc_html, 16).lstrip())
    out = out.replace("{{POST_BODY}}", indent_block("\n\n".join(sections_html), 16).lstrip())
    return apply_partials(out)


def build_blog() -> list[BlogPost]:
    """Build journal/blog.html and individual journal/blog/<slug>.html pages."""
    posts = load_blog_posts()

    index_tpl = (BLOG_DIR / "index.template.html").read_text(encoding="utf-8")
    cards_html = _render_blog_index_cards(posts)
    index_out = apply_partials(
        index_tpl.replace("{{BLOG_POSTS}}", indent_block(cards_html, 16).lstrip())
    )
    index_dest = REPO / "journal/blog.html"
    index_dest.parent.mkdir(parents=True, exist_ok=True)
    index_dest.write_text(index_out, encoding="utf-8")
    print(f"Built {index_dest.relative_to(REPO)} ({len(posts)} post(s), {len(index_out.splitlines())} lines)")

    post_tpl = (BLOG_DIR / "post.template.html").read_text(encoding="utf-8")
    for post in posts:
        post_out = _render_blog_post_page(post, post_tpl)
        dest = REPO / post.output_rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(post_out, encoding="utf-8")
        print(f"Built {dest.relative_to(REPO)} ({len(post.sections)} section(s), {len(post_out.splitlines())} lines)")

    return posts


def _parse_blog_dt(raw: str) -> datetime:
    dt = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def build_blog_rss(posts: list[BlogPost] | None = None) -> None:
    """Generate RSS 2.0 feed (blog.xml) from content/blog/posts/*.md, parallel to feed.xml."""
    if posts is None:
        posts = load_blog_posts()
    dated: list[tuple[datetime, BlogPost]] = []
    for p in posts:
        try:
            dated.append((_parse_blog_dt(p.date), p))
        except ValueError:
            continue
    dated.sort(key=lambda pair: pair[0], reverse=True)

    rss_url = f"{SITE_ORIGIN}/blog.xml"
    blog_page_url = f"{SITE_ORIGIN}/journal/blog.html"
    last_build = format_datetime(dated[0][0]) if dated else format_datetime(datetime.now(timezone.utc))

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
        "  <channel>",
        "    <title>Zichen Luo | Blog</title>",
        f"    <link>{blog_page_url}</link>",
        f'    <atom:link href="{rss_url}" rel="self" type="application/rss+xml"/>',
        "    <description>Long-form essays and field notes from Zichen Luo: experimental nuclear physics at Tsinghua, beam-time diaries, running, and ML.</description>",
        "    <language>en</language>",
        f"    <lastBuildDate>{last_build}</lastBuildDate>",
    ]

    for dt, post in dated:
        link = f"{SITE_ORIGIN}/{post.output_rel}"
        desc_parts = [p for p in (post.summary_en or post.subtitle_en, post.summary_zh or post.subtitle_zh) if p]
        desc = "\n\n".join(desc_parts) or post.title_en
        lines.append("    <item>")
        lines.append(f"      <title>{xml_escape(post.title_en)}</title>")
        lines.append(f"      <link>{xml_escape(link)}</link>")
        lines.append(f'      <guid isPermaLink="true">{xml_escape(link)}</guid>')
        lines.append(f"      <pubDate>{format_datetime(dt)}</pubDate>")
        for tag in post.tags:
            lines.append(f"      <category>{xml_escape(tag)}</category>")
        lines.append(f"      <description>{xml_escape(desc)}</description>")
        lines.append("    </item>")

    lines.extend(["  </channel>", "</rss>"])
    dest = REPO / "blog.xml"
    dest.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Built blog.xml ({len(dated)} items)")
