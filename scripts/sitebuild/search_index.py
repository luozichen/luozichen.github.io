"""Build-time bilingual client-side search index (assets/search-index.json)."""

from __future__ import annotations

import json
import re
from typing import Any

from .blog import load_blog_posts
from .config import ASSETS_DIR, CONTENT, NOTEBOOKS, REPO
from .markdown import parse_frontmatter

_MD_NOISE_RE = re.compile(
    r"\{\{[^}]+\}\}|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\([^)]+\)|<[^>]+>"
)


def _clean_text(text: str, limit: int = 240) -> str:
    if not text:
        return ""
    # Strip markdown/HTML formatting while keeping inner readable text
    s = _MD_NOISE_RE.sub(lambda m: m.group(1) or m.group(2) or m.group(3) or m.group(4) or " ", text)
    s = re.sub(r"^\s*[-*#>]+\s+", "", s, flags=re.MULTILINE)
    s = re.sub(r"\s+", " ", s).strip()
    if len(s) > limit:
        s = s[:limit].rsplit(" ", 1)[0].rstrip(".,;:!?") + "…"
    return s


def _split_bilingual_md(body: str) -> tuple[str, str]:
    en_parts: list[str] = []
    zh_parts: list[str] = []
    mode = "en"
    for line in body.splitlines():
        stripped = line.strip()
        if stripped == "<!-- en -->":
            mode = "en"
            continue
        if stripped == "<!-- zh -->":
            mode = "zh"
            continue
        if mode == "zh":
            zh_parts.append(line)
        else:
            en_parts.append(line)
    return _clean_text("\n".join(en_parts)), _clean_text("\n".join(zh_parts))


def _default_zh_url(url: str) -> str:
    base, sep, frag = url.partition("#")
    if base.endswith(".html") and not base.endswith(".zh.html"):
        return f"{base[:-5]}.zh.html{sep}{frag}"
    return url


def _item(
    kind: str,
    url: str,
    url_zh: str,
    te: str,
    tz: str,
    se: str = "",
    sz: str = "",
    tags: str = "",
) -> dict[str, str]:
    obj: dict[str, str] = {
        "k": kind,
        "u": url,
        "te": te.strip(),
        "tz": (tz or te).strip(),
    }
    if url_zh and url_zh != _default_zh_url(url):
        obj["uz"] = url_zh
    if se:
        obj["se"] = se.strip()
    if sz:
        obj["sz"] = sz.strip()
    if tags:
        obj["g"] = tags.strip()
    return obj


def build_search_index() -> None:
    """Emit assets/search-index.json covering pages, notebooks, notes, feed, ML, and running."""
    items: list[dict[str, str]] = [
        _item(
            "page",
            "index.html",
            "index.zh.html",
            "Home",
            "主页",
            "Zichen Luo, experimental nuclear physics at Tsinghua University.",
            "罗子辰的个人网页，清华大学实验核物理方向研究生。",
            "home about bio tsighua tsinghua",
        ),
        _item(
            "page",
            "study/index.html",
            "study/index.zh.html",
            "Study",
            "学习",
            "Study directory: experimental nuclear physics research (CSHINE), physics notes, and ML.",
            "学习目录：实验核物理科研（CSHINE）、物理笔记与机器学习。",
            "study directory research notes ml",
        ),
        _item(
            "page",
            "study/research/index.html",
            "study/research/index.zh.html",
            "Research: CSHINE & CSHINE+",
            "科研：CSHINE 与 CSHINE+",
            "Compact Spectrometer for Heavy Ion Experiment (THU ENPG, RIBLL Lanzhou) and 3D CSHINE+ viewer.",
            "重离子实验紧凑型谱仪（清华大学实验核物理组，兰州 RIBLL）与 CSHINE+ 三维谱仪视图。",
            "study research physics cshine spectrometer 3d",
        ),
        _item(
            "page",
            "study/research/cshine.html",
            "study/research/cshine.zh.html",
            "CSHINE Neutron Detector Notes",
            "CSHINE 中子探测器笔记",
            "Working notes on plastic scintillator units, PMTs, NIM/VME electronics, and readout.",
            "CSHINE 中子探测器阵列塑料闪烁体单元、光电倍增管与信号处理电子学工作笔记。",
            "study cshine neutron detector scintillator pmt electronics",
        ),
        _item(
            "page",
            "study/notes.html",
            "study/notes.zh.html",
            "Physics Notes & Write-ups",
            "物理学习笔记与专题文章",
            "Undergraduate study notes, derivations, 'What is...?' series, and course essays.",
            "清华大学物理系本科学习笔记、推导、“什么是……？”系列与课程结项作业。",
            "study notes pdf archive physics",
        ),
        _item(
            "page",
            "study/ml.html",
            "study/ml.zh.html",
            "ML & LLM Architectures",
            "机器学习与大模型架构",
            "Notes on Transformer components, modern LLM architectures, and NeonBench.",
            "大语言模型架构笔记：原始 Transformer 组件、前沿演进与 NeonBench。",
            "study ml llm transformer architecture neonbench",
        ),
        _item(
            "page",
            "running.html",
            "running.zh.html",
            "Running",
            "跑步",
            "Personal bests, race logs, relays, and training notes from Tsinghua.",
            "个人最好成绩、比赛记录、接力赛与清华长跑训练日志。",
            "running marathon 5k 10k track pb",
        ),
        _item(
            "page",
            "journal/index.html",
            "journal/index.zh.html",
            "Journal",
            "日志",
            "Journal directory: short reverse-chronological feed updates and longer blog posts.",
            "日志目录：随手动态记录与更长的博客文章。",
            "journal directory feed blog",
        ),
        _item(
            "page",
            "journal/feed.html",
            "journal/feed.zh.html",
            "Feed",
            "动态",
            "Short updates and moments from the lab, races, talks, and travel.",
            "实验室、比赛、学术报告与旅行的随手记录。",
            "journal feed posts updates moments timeline",
        ),
        _item(
            "page",
            "journal/blog.html",
            "journal/blog.zh.html",
            "Blog",
            "博客",
            "Long-form essays, field journals, and multi-part write-ups.",
            "长文、出差纪行与随笔。",
            "journal blog essays writing field journal",
        ),
    ]

    # 1. Notebooks (CSHINE)
    for notebook_dir, output_rel in NOTEBOOKS:
        sections_dir = notebook_dir / "sections"
        order = json.loads((notebook_dir / "order.json").read_text(encoding="utf-8"))
        zh_out = output_rel[:-5] + ".zh.html" if output_rel.endswith(".html") else output_rel
        for part in order.get("parts", []):
            pid = part["id"]
            items.append(
                _item(
                    "cshine",
                    f"{output_rel}#{pid}",
                    f"{zh_out}#{pid}",
                    part.get("title_en", pid),
                    part.get("title_zh", part.get("title_en", pid)),
                    _clean_text(part.get("intro_en", "")),
                    _clean_text(part.get("intro_zh", "")),
                    f"{part.get('eyebrow_en', '')} {part.get('eyebrow_zh', '')}".strip(),
                )
            )
            for filename in part.get("sections", []):
                md_path = sections_dir / filename
                meta, body = parse_frontmatter(md_path.read_text(encoding="utf-8"))
                sec_id = meta["id"]
                se, sz = _split_bilingual_md(body)
                sub_en = str(meta.get("subtitle_en", "") or "").strip()
                sub_zh = str(meta.get("subtitle_zh", "") or "").strip()
                te = str(meta.get("title_en", sec_id))
                tz = str(meta.get("title_zh", te))
                if sub_en and sub_en not in te:
                    te = f"{te} ({sub_en})"
                if sub_zh and sub_zh not in tz:
                    tz = f"{tz}（{sub_zh}）"
                items.append(
                    _item(
                        "cshine",
                        f"{output_rel}#{sec_id}",
                        f"{zh_out}#{sec_id}",
                        te,
                        tz,
                        se or _clean_text(str(meta.get("hub_desc_en", ""))),
                        sz or _clean_text(str(meta.get("hub_desc_zh", ""))),
                        f"CSHINE {meta.get('kind', '')}".strip(),
                    )
                )

    # 2. Physics Notes
    notes_data = json.loads((CONTENT / "notes.json").read_text(encoding="utf-8"))
    for entry in notes_data.get("what_is_series", []):
        items.append(
            _item(
                "note",
                "study/notes.html",
                "study/notes.zh.html",
                entry.get("title_en", ""),
                entry.get("title_zh", ""),
                _clean_text(entry.get("desc_en", "")),
                _clean_text(entry.get("desc_zh", "")),
                f"What is PDF {entry.get('date_en', '')}",
            )
        )
    for entry in notes_data.get("writeups", []):
        items.append(
            _item(
                "note",
                "study/notes.html",
                "study/notes.zh.html",
                entry.get("title_en", ""),
                entry.get("title_zh", ""),
                _clean_text(entry.get("desc_en", "")),
                _clean_text(entry.get("desc_zh", "")),
                f"PDF {entry.get('date_en', '')} {entry.get('meta_en', '')}",
            )
        )

    # 3. ML / LLM cards
    ml_data = json.loads((CONTENT / "ml.json").read_text(encoding="utf-8"))
    for sec in ml_data.get("sections", []):
        sec_en = sec.get("title_en", "")
        sec_zh = sec.get("title_zh", "")
        for card in sec.get("items", []):
            href = card.get("href") or "study/ml.html"
            href_zh = "study/ml.zh.html" if href == "study/ml.html" else href
            items.append(
                _item(
                    "ml",
                    href,
                    href_zh,
                    card.get("title_en", ""),
                    card.get("title_zh", ""),
                    _clean_text(card.get("desc_en", "")),
                    _clean_text(card.get("desc_zh", "")),
                    f"{sec_en} {sec_zh}".strip(),
                )
            )

    # 4. Running PBs
    running_data = json.loads((CONTENT / "running.json").read_text(encoding="utf-8"))
    pb_summary_en = ", ".join(
        f"{pb.get('distance_en', '')} {pb.get('time', '')}"
        for pb in running_data.get("personal_bests", [])
    )
    if pb_summary_en:
        items.append(
            _item(
                "running",
                "running.html",
                "running.zh.html",
                "Running Personal Bests",
                "跑步个人最好成绩 (PB)",
                pb_summary_en,
                pb_summary_en,
                "PB 1k 1500m 3k 5k 10k marathon",
            )
        )

    # 5. Feed posts
    posts_data = json.loads((REPO / "data" / "feed.json").read_text(encoding="utf-8"))
    posts_sorted = sorted(posts_data, key=lambda p: str(p.get("date", "")), reverse=True)
    for post in posts_sorted:
        pid = str(post.get("id", "")).strip()
        content: dict[str, Any] = post.get("content") or {}
        title_obj: dict[str, Any] = post.get("title") or {}
        raw_en = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", str(content.get("en", "")))
        raw_zh = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", str(content.get("zh", "")))
        en = _clean_text(raw_en, 220)
        zh = _clean_text(raw_zh, 220)
        date_day = str(post.get("date", ""))[:10]
        cats = post.get("category") or []
        if isinstance(cats, str):
            cats = [cats]
        tags = post.get("tags") or []
        tag_str = " ".join([date_day] + [str(c) for c in cats] + [str(t) for t in tags])
        te = _clean_text(str(title_obj.get("en", "")), 72) or _clean_text(raw_en, 72) or date_day
        tz = _clean_text(str(title_obj.get("zh", "")), 44) or _clean_text(raw_zh, 44) or te
        frag = f"#{pid}" if pid else ""
        items.append(
            _item(
                "feed",
                f"journal/feed.html{frag}",
                f"journal/feed.zh.html{frag}",
                te,
                tz,
                en,
                zh,
                tag_str,
            )
        )

    # 6. Blog posts & sections
    for post in load_blog_posts():
        zh_out = _default_zh_url(post.output_rel)
        tag_str = " ".join([post.date, post.date_display_en] + list(post.tags))
        items.append(
            _item(
                "blog",
                post.output_rel,
                zh_out,
                post.title_en,
                post.title_zh,
                post.summary_en or post.subtitle_en,
                post.summary_zh or post.subtitle_zh,
                tag_str,
            )
        )
        for sec in post.sections:
            se, sz = _split_bilingual_md(sec.body)
            items.append(
                _item(
                    "blog",
                    f"{post.output_rel}#{sec.sec_id}",
                    f"{zh_out}#{sec.sec_id}",
                    f"{sec.title_en} · {post.title_en}",
                    f"{sec.title_zh} · {post.title_zh}",
                    se,
                    sz,
                    f"{sec.eyebrow_en} {sec.eyebrow_zh} {tag_str}".strip(),
                )
            )

    dest = ASSETS_DIR / "search-index.json"
    payload = json.dumps(items, ensure_ascii=False, separators=(",", ":"))
    dest.write_text(payload, encoding="utf-8")
    print(f"Built {dest.relative_to(REPO)} ({len(items)} entries, {len(payload.encode('utf-8')) // 1024} KB)")
