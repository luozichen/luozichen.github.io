"""Site paths, page registries, and bilingual mirror metadata."""

from __future__ import annotations

import pathlib

REPO = pathlib.Path(__file__).resolve().parent.parent.parent
CONTENT = REPO / "content"
PARTIALS_DIR = CONTENT / "partials"
ASSETS_DIR = REPO / "assets"
JS_SRC_DIR = ASSETS_DIR / "js"
FEED_JS_SRC_DIR = ASSETS_DIR / "feed"
CSS_SRC_DIR = ASSETS_DIR / "css"

SITE_ORIGIN = "https://luozichen.github.io"
NAV_KEYS = ("home", "study", "research", "notes", "ml", "journal", "blog", "feed", "running")
NAV_TREES: dict[str, tuple[str, ...]] = {
    "study": ("study", "research", "notes", "ml"),
    "journal": ("journal", "blog", "feed"),
}
ACTIVE_ATTR = ' aria-current="page"'

# Long-form Markdown+SVG notebooks built with the shared notebook engine.
# Adding a new notebook is adding a folder under content/ and one tuple here.
NOTEBOOKS: list[tuple[pathlib.Path, str]] = [
    (CONTENT / "cshine", "study/research/cshine.html"),
    (CONTENT / "llm", "study/llm.html"),
]

# Hand-edited root pages whose shared head/nav/footer blocks are synced in place.
IN_PLACE_PAGES: tuple[str, ...] = ("index.html",)

# Canonical public pages included in sitemap.xml (notebooks are appended if not listed).
SITEMAP_URLS: tuple[str, ...] = (
    "/",
    "/study/",
    "/study/research/",
    "/study/research/cshine.html",
    "/study/research/playground.html",
    "/study/ml.html",
    "/study/llm.html",
    "/running.html",
)

# All built/synced HTML pages checked by validate_site().
SITE_HTML_PAGES: tuple[str, ...] = (
    "index.html",
    "study/index.html",
    "study/research/index.html",
    "study/research/cshine.html",
    "study/research/playground.html",
    "study/notes.html",
    "study/ml.html",
    "study/llm.html",
    "running.html",
    "journal/index.html",
    "journal/feed.html",
    "journal/blog.html",
)

# Static Chinese mirrors: every page above gets a sibling `<name>.zh.html` with the
# data-zh text pre-rendered, so search engines can index the Chinese version.
# Mirrors live next to their English page so every relative asset/fetch path keeps working.
ZH_META: dict[str, tuple[str, str]] = {
    "index.html": (
        "罗子辰 | 个人网页 | Zichen Luo",
        "罗子辰的个人网页。清华大学实验核物理方向研究生，CSHINE 探测器笔记、物理笔记、跑步与小型大模型实验。",
    ),
    "study/index.html": (
        "罗子辰 | 学习目录",
        "罗子辰的学习目录：实验核物理科研（CSHINE）、物理学习笔记与大语言模型架构笔记。",
    ),
    "study/research/index.html": (
        "罗子辰 | 科研 | CSHINE（2027）与 CSHINE+（2030）",
        "CSHINE（重离子实验紧凑型谱仪）由清华大学实验核物理组（THU ENPG）研制，运行于兰州 RIBLL。内含 CSHINE+ 升级的三维布局与中子探测器阵列子系统的工作笔记。",
    ),
    "study/research/cshine.html": (
        "罗子辰 | CSHINE 中子探测器笔记",
        "CSHINE 中子探测器阵列：塑料闪烁体单元测试与信号处理电子学模块笔记。",
    ),
    "study/research/playground.html": (
        "罗子辰 | 核电子学虚拟实验台",
        "CAEN VME64 与 NIM 核电子学模块的可视化机箱排布沙盒（施工中）。",
    ),
    "study/notes.html": ("罗子辰 | 物理笔记", "罗子辰的物理学习笔记、“什么是”系列与文章。"),
    "study/ml.html": (
        "罗子辰 | 大语言模型架构（直观图解）",
        "关于大语言模型架构的笔记：预训练、从原始 Transformer 到前沿设计的演变，以及 NeonBench。",
    ),
    "study/llm.html": (
        "罗子辰 | 大语言模型架构（直观图解）",
        "从零理解大语言模型架构：词嵌入、缩放点积注意力、前馈网络与现代 Transformer 演进笔记。",
    ),
    "running.html": ("罗子辰 | 跑步", "罗子辰的跑步成绩、比赛记录与训练日志。"),
    "journal/index.html": (
        "罗子辰 | 日志目录",
        "罗子辰的日志目录：更长的博客文章，以及实验室、比赛与旅行的随手动态。",
    ),
    "journal/feed.html": ("罗子辰 | 动态", "罗子辰的个人动态：实验室、比赛与旅行的随手记录。"),
    "journal/blog.html": ("罗子辰 | 博客", "罗子辰的长文与随笔。"),
}
