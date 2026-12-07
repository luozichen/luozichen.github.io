# CSHINE Notes — Editing Guide

This folder separates your writing from the HTML layout and SVG diagrams so editing or adding modules is fast and clean.

## Folder layout

- `order.json` — defines Part 1 / Part 2 headings, the order of sections (used to auto-generate both desktop and mobile TOCs), and the "Not yet written" list.
- `sections/*.md` — **one clean Markdown file per section or module** (edit these!).
- `diagrams/*.svg` — overview schematics shared by both `research/index.html` and `research/cshine.html` (single source of truth).
- `figures/*.html` — mid-prose animated/interactive deep-dive figures embedded via `{{figure:name}}`.
- `template.html` — page chrome for `research/cshine.html`.

## How to edit an existing module (e.g. `N405`)

1. Open `content/cshine/sections/n405.md`.
2. Delete `coming_soon: true` from the top frontmatter.
3. Write your notes in Markdown (you can write English only, or add `<!-- en -->` and `<!-- zh -->` blocks for bilingual support).
4. Push to `main` — the GitHub Action (`.github/workflows/deploy.yml`) automatically runs `python3 scripts/build.py` and deploys the updated site.

## How to add a brand-new module (e.g. `N568E`)

1. Create `content/cshine/sections/n568e.md`:

```markdown
---
id: n568e
kind: module
title_en: N568E
title_zh: N568E
subtitle_en: 16-channel preamplifier
subtitle_zh: 16 路前置放大器
---

<!-- en -->
Your English notes here. Inline math like $Q = CV$ and display equations work:

$$V(t) = V_0 e^{-t/\tau}$$

<!-- zh -->
这里写中文笔记（可选；不写 `<!-- zh -->` 也可以正常编译）。
```

2. Add `"n568e.md"` to `"sections"` under Part 2 in `content/cshine/order.json` (and optionally remove it from `"not_yet_written"`).
3. Push to `main` (or run `python3 scripts/build.py` locally to preview immediately).

## Supported Markdown features

- Paragraphs, `**bold**`, `*italic*`, `` `code` ``, `[links](url)`
- Subheadings inside a module: `### Subheading` or `#### Subheading`
- Numbered lists (`1. ...`) and bullet lists (`- ...`)
- Callout asides: `> A PMT is, to a good approximation, a current source.`
- LaTeX math (KaTeX): `$...$`, `\(...\)`, `$$...$$`, `\[...\]`
- Inline figures: `{{figure:cf8000-cfd}}` on its own line
