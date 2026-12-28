"""Static Chinese mirror (`*.zh.html`) generator and hreflang cross-linker."""

from __future__ import annotations

import html
import json
import os
import pathlib
import re
import urllib.parse
from html.parser import HTMLParser

from .blog import BlogPost, blog_page_rels, blog_zh_meta, load_blog_posts
from .config import REPO, SITE_HTML_PAGES, SITE_ORIGIN, ZH_META
from .html_utils import attr_escape, page_url, zh_rel

_VOID_TAGS = frozenset(
    "area base br col embed hr img input link meta param source track wbr".split()
)

_HREFLANG_RE = re.compile(r'[ \t]*<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n')
_OG_BLOCK_RE = re.compile(
    r'(?:[ \t]*<!-- Open Graph & Social Share Preview -->\n)?'
    r'(?:[ \t]*<meta (?:property="(?:og|article):[^"]*"|name="twitter:[^"]*")[^>]*>\n)+'
    r'(?:[ \t]*<script type="application/ld\+json" data-seo-ld="1">[\s\S]*?</script>\n)?'
)


class _ZhSpanFinder(HTMLParser):
    """Locate inner-content ranges of elements carrying a non-empty data-zh attribute."""

    def __init__(self, text: str) -> None:
        super().__init__(convert_charrefs=False)
        self._line_starts = [0]
        for m in re.finditer("\n", text):
            self._line_starts.append(m.end())
        self._stack: list[tuple[str, int, str | None]] = []
        self.spans: list[tuple[int, int, str]] = []

    def _offset(self) -> int:
        line, col = self.getpos()
        return self._line_starts[line - 1] + col

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in _VOID_TAGS:
            return
        start_text = self.get_starttag_text() or ""
        content_start = self._offset() + len(start_text)
        zh = dict(attrs).get("data-zh")
        self._stack.append((tag, content_start, zh or None))

    def handle_endtag(self, tag: str) -> None:
        if not any(t == tag for t, _, _ in self._stack):
            return
        end = self._offset()
        while self._stack:
            t, start, zh = self._stack.pop()
            if t == tag:
                if zh:
                    self.spans.append((start, end, zh))
                break


def prerender_zh(text: str) -> str:
    """Swap the inner HTML of every data-zh element for its Chinese translation."""
    finder = _ZhSpanFinder(text)
    finder.feed(text)
    finder.close()
    # Keep only outermost spans (a translated parent already carries its children).
    chosen: list[tuple[int, int, str]] = []
    for start, end, zh in sorted(finder.spans, key=lambda s: (s[0], -s[1])):
        if chosen and start < chosen[-1][1]:
            continue
        chosen.append((start, end, zh))
    for start, end, zh in reversed(chosen):
        text = text[:start] + zh + text[end:]
    return text


def _hreflang_block(rel: str, indent: str) -> str:
    en, zh = page_url(rel), page_url(zh_rel(rel))
    return (
        f'{indent}<link rel="alternate" hreflang="en" href="{en}">\n'
        f'{indent}<link rel="alternate" hreflang="zh" href="{zh}">\n'
        f'{indent}<link rel="alternate" hreflang="x-default" href="{en}">\n'
    )


def _with_hreflang(text: str, rel: str, canonical: str) -> str:
    text = _HREFLANG_RE.sub("", text)
    m = re.search(r'^([ \t]*)<link rel="canonical" href="[^"]*">\n', text, flags=re.MULTILINE)
    if not m:
        raise SystemExit(f"{rel}: no canonical link to anchor hreflang tags")
    line = f'{m.group(1)}<link rel="canonical" href="{canonical}">\n'
    return text[: m.start()] + line + _hreflang_block(rel, m.group(1)) + text[m.end():]


def _extract_title_desc(text: str) -> tuple[str, str]:
    tm = re.search(r"<title>([\s\S]*?)</title>", text)
    title = html.unescape(tm.group(1)).strip() if tm else "Zichen Luo"
    dm = re.search(r'<meta\s+name="description"\s+content="([^"]*)"', text)
    desc = html.unescape(dm.group(1)).strip() if dm else ""
    return title, desc


def _build_json_ld(
    rel: str,
    canonical: str,
    lang: str,
    title: str,
    desc: str,
    og_image: str,
    post: BlogPost | None,
) -> dict[str, object] | None:
    if rel == "index.html":
        return None
    author = {
        "@type": "Person",
        "name": "罗子辰" if lang == "zh" else "Zichen Luo",
        "url": f"{SITE_ORIGIN}/",
    }
    in_lang = "zh-CN" if lang == "zh" else "en"
    if post is not None:
        ld: dict[str, object] = {
            "@context": "https://schema.org",
            "@type": "BlogPosting",
            "headline": post.title_zh if lang == "zh" else post.title_en,
            "description": desc,
            "url": canonical,
            "inLanguage": in_lang,
            "author": author,
            "image": og_image,
        }
        if post.date:
            ld["datePublished"] = post.date
        if post.tags:
            ld["keywords"] = list(post.tags)
        return ld
    if rel == "study/research/cshine.html":
        return {
            "@context": "https://schema.org",
            "@type": "TechArticle",
            "headline": title,
            "description": desc,
            "url": canonical,
            "inLanguage": in_lang,
            "author": author,
            "image": og_image,
        }
    return {
        "@context": "https://schema.org",
        "@type": "WebPage",
        "name": title,
        "description": desc,
        "url": canonical,
        "inLanguage": in_lang,
        "isPartOf": {"@type": "WebSite", "name": "Zichen Luo (罗子辰)", "url": f"{SITE_ORIGIN}/"},
    }


def _with_social_meta(
    text: str,
    rel: str,
    canonical: str,
    lang: str,
    post: BlogPost | None = None,
) -> str:
    """Inject or refresh Open Graph, Twitter card, and JSON-LD metadata right after <title>."""
    text = _OG_BLOCK_RE.sub("", text)
    title, desc = _extract_title_desc(text)
    og_type = "article" if (rel == "study/research/cshine.html" or post is not None) else "website"
    og_locale = "zh_CN" if lang == "zh" else "en_US"
    og_image = f"{SITE_ORIGIN}/images/og-card.png?v=2"
    og_alt = (
        "罗子辰，清华大学实验核物理"
        if lang == "zh"
        else "Zichen Luo, Experimental Nuclear Physics, Tsinghua University"
    )
    m = re.search(r'^([ \t]*)<title>[\s\S]*?</title>\n', text, flags=re.MULTILINE)
    if not m:
        return text
    ind = m.group(1)
    article_lines = ""
    if post is not None:
        parts = []
        if post.date:
            parts.append(f'{ind}<meta property="article:published_time" content="{attr_escape(post.date)}">\n')
        parts.append(f'{ind}<meta property="article:author" content="Zichen Luo">\n')
        for tag in post.tags:
            parts.append(f'{ind}<meta property="article:tag" content="{attr_escape(tag)}">\n')
        article_lines = "".join(parts)

    ld_obj = _build_json_ld(rel, canonical, lang, title, desc, og_image, post)
    ld_line = ""
    if ld_obj is not None:
        ld_json = json.dumps(ld_obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
        ld_line = f'{ind}<script type="application/ld+json" data-seo-ld="1">{ld_json}</script>\n'

    block = (
        f'{ind}<meta property="og:site_name" content="Zichen Luo (罗子辰)">\n'
        f'{ind}<meta property="og:type" content="{og_type}">\n'
        f'{ind}<meta property="og:locale" content="{og_locale}">\n'
        f'{ind}<meta property="og:url" content="{attr_escape(canonical)}">\n'
        f'{ind}<meta property="og:title" content="{attr_escape(title)}">\n'
        f'{ind}<meta property="og:description" content="{attr_escape(desc)}">\n'
        f'{ind}<meta property="og:image" content="{og_image}">\n'
        f'{ind}<meta property="og:image:width" content="1200">\n'
        f'{ind}<meta property="og:image:height" content="630">\n'
        f'{ind}<meta property="og:image:alt" content="{attr_escape(og_alt)}">\n'
        f'{article_lines}'
        f'{ind}<meta name="twitter:card" content="summary_large_image">\n'
        f'{ind}<meta name="twitter:site" content="@luozhangzichen">\n'
        f'{ind}<meta name="twitter:title" content="{attr_escape(title)}">\n'
        f'{ind}<meta name="twitter:description" content="{attr_escape(desc)}">\n'
        f'{ind}<meta name="twitter:image" content="{og_image}">\n'
        f'{ld_line}'
    )
    return text[: m.end()] + block + text[m.end():]


def build_zh_mirrors() -> None:
    """Emit `<page>.zh.html` with Chinese pre-rendered, and cross-link both versions via hreflang."""
    blog_by_rel = {p.output_rel: p for p in load_blog_posts()}
    pages = list(SITE_HTML_PAGES)
    for rel in blog_page_rels():
        if rel not in pages:
            pages.append(rel)
    zh_meta = dict(ZH_META)
    zh_meta.update(blog_zh_meta())
    page_set = set(pages)
    for rel in pages:
        src = REPO / rel
        post = blog_by_rel.get(rel)
        en_text = src.read_text(encoding="utf-8")
        en_canonical = page_url(rel)
        updated_en = _with_hreflang(en_text, rel, en_canonical)
        updated_en = _with_social_meta(updated_en, rel, en_canonical, "en", post)
        if updated_en != en_text:
            src.write_text(updated_en, encoding="utf-8")

        zh_canonical = page_url(zh_rel(rel))
        out = prerender_zh(updated_en)
        out = _with_hreflang(out, rel, zh_canonical)
        out = re.sub(r'<html lang="en"', '<html lang="zh" data-page-lang="zh"', out, count=1)
        if rel in zh_meta:
            title, desc = zh_meta[rel]
            out = re.sub(r"<title>[\s\S]*?</title>", f"<title>{html.escape(title)}</title>", out, count=1)
            out = re.sub(
                r'(<meta name="description"\s+content=")[^"]*(")',
                lambda m: m.group(1) + attr_escape(desc) + m.group(2),
                out,
                count=1,
            )
        out = _with_social_meta(out, rel, zh_canonical, "zh", post)

        # Point links to other site pages at their Chinese mirrors (scripts left untouched).
        page_dir = src.parent

        def repl_href(m: re.Match[str]) -> str:
            raw = m.group(3)
            url = html.unescape(raw)
            if not url or url.startswith(("#", "http://", "https://", "mailto:", "tel:", "javascript:", "data:")):
                return m.group(0)
            parts = urllib.parse.urlsplit(url)
            path = urllib.parse.unquote(parts.path)
            target = (REPO / path.lstrip("/")) if path.startswith("/") else (page_dir / path)
            target = target.resolve()
            if target.is_dir():
                target = target / "index.html"
            try:
                target_rel = target.relative_to(REPO).as_posix()
            except ValueError:
                return m.group(0)
            if target_rel not in page_set:
                return m.group(0)
            zh_target = REPO / zh_rel(target_rel)
            new_path = pathlib.PurePosixPath(
                os.path.relpath(zh_target, src.parent)
            ).as_posix()
            new = new_path + (f"#{parts.fragment}" if parts.fragment else "")
            return f'{m.group(1)}{m.group(2)}{attr_escape(new)}{m.group(2)}'

        chunks = re.split(r"(<script\b[^>]*>[\s\S]*?</script>)", out)
        for i in range(0, len(chunks), 2):
            chunks[i] = re.sub(r'(<a\b[^>]*?\shref=)(["\'])(.*?)\2', repl_href, chunks[i])
        out = "".join(chunks)

        dest = REPO / zh_rel(rel)
        dest.write_text(out, encoding="utf-8")
        print(f"Built {dest.relative_to(REPO)} (zh mirror)")
