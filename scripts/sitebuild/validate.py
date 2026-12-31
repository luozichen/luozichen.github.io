"""Static integrity validator for content JSON, built HTML pages, SVG IDs, and links."""

from __future__ import annotations

import html
import json
import re
import urllib.parse

from .blog import blog_page_rels
from .config import CONTENT, NOTEBOOKS, REPO, SITE_HTML_PAGES
from .html_utils import zh_rel

_UNRESOLVED_TOKEN_RE = re.compile(
    r"\{\{\s*(?:HEAD_COMMON|NAV|FOOTER|MOBILE_TOC|SIDEBAR_TOC|SECTIONS_BODY|"
    r"CSHINE_HUB_SECTIONS|ML_SECTIONS|FEED_FILTERS|FEED_POSTS|BLOG_POSTS|POST_[A-Z_]+|"
    r"WHAT_IS_CARDS|WRITEUP_CARDS|RUNNING_[A-Z]+|PREFIX|CSS_VER|DIAG_VER|JS_VER|FEED_VER|CSHINE3D_VER|NOTES_VER|"
    r"ACTIVE_[A-Z]+|TREE_[A-Z]+|MARGIN|diagram\s*:|figure\s*:|ref\s*:)[^{}]*\}\}"
)


def validate_site() -> list[str]:
    """Run static integrity checks across JSON data and built HTML pages."""
    errors: list[str] = []

    # 1. Verify JSON data files and referenced media/documents
    notes_data = json.loads((CONTENT / "notes.json").read_text(encoding="utf-8"))
    for item in notes_data.get("what_is_series", []):
        for f in item.get("files", []):
            p = REPO / "articles" / f["file"]
            if not p.is_file():
                errors.append(f"notes.json missing article: articles/{f['file']}")
    for item in notes_data.get("writeups", []):
        p = REPO / "articles" / item["file"]
        if not p.is_file():
            errors.append(f"notes.json missing article: articles/{item['file']}")

    running_data = json.loads((CONTENT / "running.json").read_text(encoding="utf-8"))
    for photo in running_data.get("photos", []):
        p = REPO / photo["src"].lstrip("/")
        if not p.is_file():
            errors.append(f"running.json missing photo: {photo['src']}")

    ml_data = json.loads((CONTENT / "ml.json").read_text(encoding="utf-8"))
    for sec in ml_data.get("sections", []):
        for item in sec.get("items", []):
            href = item.get("href")
            if href and not href.startswith(("http://", "https://", "#")):
                clean_href = href.split("#", 1)[0].split("?", 1)[0]
                base = REPO if clean_href.startswith("/") else (REPO / "study")
                target = (base / clean_href.lstrip("/")).resolve()
                if not target.exists():
                    errors.append(f"ml.json broken href: {href}")

    posts_data = json.loads((REPO / "data/feed.json").read_text(encoding="utf-8"))
    for post in posts_data:
        imgs = []
        if post.get("image"):
            imgs.append(post["image"])
        if isinstance(post.get("images"), list):
            imgs.extend(post["images"])
        for img in imgs:
            if isinstance(img, str) and img and not img.startswith(("http://", "https://")):
                p = REPO / img.lstrip("/")
                if not p.is_file():
                    errors.append(f"data/feed.json ({post.get('id')}) missing image: {img}")

    manifest_path = REPO / "manifest.webmanifest"
    manifest_raw = ""
    if manifest_path.is_file():
        manifest_raw = manifest_path.read_text(encoding="utf-8")
        manifest_data = json.loads(manifest_raw)
        for icon in manifest_data.get("icons", []):
            src = icon.get("src", "")
            if src and not src.startswith(("http://", "https://")):
                p = REPO / src.lstrip("/")
                if not p.is_file():
                    errors.append(f"manifest.webmanifest missing icon: {src}")
    else:
        errors.append("Missing manifest.webmanifest")

    # 2. Parse all built HTML pages for IDs, SVG duplicate IDs, links, and unresolved placeholders
    page_ids: dict[str, set[str]] = {}
    page_contents: dict[str, str] = {}

    pages_to_check = list(SITE_HTML_PAGES)
    for _, output_rel in NOTEBOOKS:
        if output_rel not in pages_to_check:
            pages_to_check.append(output_rel)
    for rel in blog_page_rels():
        if rel not in pages_to_check:
            pages_to_check.append(rel)
    pages_to_check += [zh_rel(rel) for rel in list(pages_to_check)]
    if "404.html" not in pages_to_check:
        pages_to_check.append("404.html")

    for rel in pages_to_check:
        path = REPO / rel
        if not path.is_file():
            errors.append(f"Missing expected HTML page: {rel}")
            continue
        text = path.read_text(encoding="utf-8")
        page_contents[rel] = text
        page_ids[rel] = set(re.findall(r'\bid="([^"]+)"', text))

        # Check unresolved template placeholders
        for m in _UNRESOLVED_TOKEN_RE.finditer(text):
            errors.append(f"{rel}: unresolved template placeholder {m.group(0)}")

        # Check duplicate IDs inside SVGs (clipPath / pattern / gradient collisions)
        svg_ids: dict[str, int] = {}
        for svg_block in re.findall(r"<svg\b[\s\S]*?</svg>", text):
            for sid in re.findall(r'\bid="([^"]+)"', svg_block):
                svg_ids[sid] = svg_ids.get(sid, 0) + 1
        for sid, count in sorted(svg_ids.items()):
            if count > 1:
                errors.append(f'{rel}: duplicate SVG id="{sid}" ({count} occurrences)')

    # 3. Check local href/src references and #anchor fragments
    for rel, text in page_contents.items():
        page_path = REPO / rel
        # Strip <script> blocks so JS template strings are not treated as DOM attributes
        no_script = re.sub(r"<script\b[^>]*>[\s\S]*?</script>", "", text)

        for attr, raw_url in re.findall(r'\b(href|src)="([^"]+)"', no_script):
            url = html.unescape(raw_url).strip()
            if not url or url.startswith(("http://", "https://", "mailto:", "tel:", "javascript:", "data:")):
                continue

            if url.startswith("#"):
                frag = url[1:]
                if frag and frag not in page_ids.get(rel, set()):
                    errors.append(f"{rel}: broken in-page anchor #{frag}")
                continue

            parsed = urllib.parse.urlsplit(url)
            clean_path = urllib.parse.unquote(parsed.path)
            if clean_path.startswith("/"):
                target = (REPO / clean_path.lstrip("/")).resolve()
            else:
                target = (page_path.parent / clean_path).resolve()

            if target.is_dir():
                target = target / "index.html"
            if not target.is_file():
                errors.append(f'{rel}: missing local {attr}="{url}"')
                continue

            if attr == "href" and parsed.fragment:
                try:
                    target_rel = target.relative_to(REPO).as_posix()
                except ValueError:
                    target_rel = ""
                if target_rel in page_ids and parsed.fragment not in page_ids[target_rel]:
                    errors.append(f'{rel}: broken anchor href="{url}" (no id="{parsed.fragment}" in {target_rel})')

    # 4. Check for orphaned images in images/ and orphaned notebook diagrams
    ref_corpus = "\n".join(
        [manifest_raw, (REPO / "data/feed.json").read_text(encoding="utf-8"), *page_contents.values()]
    )
    images_dir = REPO / "images"
    if images_dir.is_dir():
        for img_path in sorted(images_dir.iterdir()):
            if img_path.is_file() and img_path.name not in ref_corpus:
                errors.append(f"Orphaned image (unreferenced): images/{img_path.name}")

    for notebook_dir, _ in NOTEBOOKS:
        diag_dir = notebook_dir / "diagrams"
        fig_dir = notebook_dir / "figures"
        nb_corpus = "\n".join(
            p.read_text(encoding="utf-8", errors="ignore")
            for p in notebook_dir.rglob("*")
            if p.is_file() and p.parent not in (diag_dir, fig_dir)
        )
        if diag_dir.is_dir():
            for svg_path in sorted(diag_dir.glob("*.svg")):
                if svg_path.stem not in nb_corpus:
                    errors.append(f"Orphaned diagram (unreferenced): {svg_path.relative_to(REPO)}")
        if fig_dir.is_dir():
            for fig_path in sorted(fig_dir.glob("*.html")):
                if fig_path.stem not in nb_corpus:
                    errors.append(f"Orphaned figure (unreferenced): {fig_path.relative_to(REPO)}")

    return errors
