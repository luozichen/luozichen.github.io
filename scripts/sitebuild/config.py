"""Site paths, page registries, and bilingual mirror metadata."""

from __future__ import annotations

import pathlib

REPO = pathlib.Path(__file__).resolve().parent.parent.parent
CONTENT = REPO / "content"
PARTIALS_DIR = CONTENT / "partials"
ASSETS_DIR = REPO / "assets"
JS_SRC_DIR = ASSETS_DIR / "js"
CSS_SRC_DIR = ASSETS_DIR / "css"

SITE_ORIGIN = "https://luozichen.github.io"
NAV_KEYS = ("home", "research", "notes", "running", "ml", "blog")
ACTIVE_ATTR = ' aria-current="page"'

# Long-form Markdown+SVG notebooks built with the shared notebook engine.
# Adding a new notebook is adding a folder under content/ and one tuple here.
NOTEBOOKS: list[tuple[pathlib.Path, str]] = [
    (CONTENT / "cshine", "research/cshine.html"),
]

# Hand-edited root pages whose shared head/nav/footer blocks are synced in place.
IN_PLACE_PAGES: tuple[str, ...] = ("index.html", "blog.html")

# Canonical public pages included in sitemap.xml (notebooks are appended if not listed).
SITEMAP_URLS: tuple[str, ...] = (
    "/",
    "/research/",
    "/research/cshine.html",
    "/notes.html",
    "/running.html",
    "/ml.html",
    "/blog.html",
)

# All built/synced HTML pages checked by validate_site().
SITE_HTML_PAGES: tuple[str, ...] = (
    "index.html",
    "research/index.html",
    "research/cshine.html",
    "notes.html",
    "running.html",
    "ml.html",
    "blog.html",
)

# Static Chinese mirrors: every page above gets a sibling `<name>.zh.html` with the
# data-zh text pre-rendered, so search engines can index the Chinese version.
# Mirrors live next to their English page so every relative asset/fetch path keeps working.
ZH_META: dict[str, tuple[str, str]] = {
    "index.html": (
        "罗子辰 | 个人网页 | Zichen Luo",
        "罗子辰的个人网页。清华大学实验核物理方向研究生，CSHINE 探测器笔记、物理笔记、跑步与小型大模型实验。",
    ),
    "research/index.html": (
        "罗子辰 | 科研 | CSHINE（2027）与 CSHINE+（2030）",
        "CSHINE（重离子实验紧凑型谱仪）由清华大学实验核物理组（THU ENPG）研制，运行于兰州 RIBLL。内含 CSHINE+ 升级的三维布局与中子探测器阵列子系统的工作笔记。",
    ),
    "research/cshine.html": (
        "罗子辰 | CSHINE 中子探测器笔记",
        "CSHINE 中子探测器阵列：塑料闪烁体单元测试与信号处理电子学模块笔记。",
    ),
    "notes.html": ("罗子辰 | 笔记", "罗子辰的物理学习笔记、“什么是”系列与文章。"),
    "running.html": ("罗子辰 | 跑步", "罗子辰的跑步成绩、比赛记录与训练日志。"),
    "ml.html": (
        "罗子辰 | 机器学习 | 大语言模型架构",
        "关于大语言模型架构的笔记：预训练、从原始 Transformer 到前沿设计的演变，以及 NeonBench。",
    ),
    "blog.html": ("罗子辰 | 微博客", "罗子辰的个人微博客：实验室、比赛与旅行的随手记录。"),
}
