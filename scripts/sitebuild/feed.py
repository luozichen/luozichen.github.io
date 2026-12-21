"""Feed timeline builder (journal/feed.html), RSS feed (feed.xml), and home preview sync."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
import html
import json
import re
from typing import Any
from xml.sax.saxutils import escape as xml_escape
try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None  # type: ignore[assignment]

from .assets import apply_partials
from .config import CONTENT, REPO, SITE_ORIGIN
from .html_utils import attr_escape, indent_block, js_str_escape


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
