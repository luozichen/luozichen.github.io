# Repository Guide (`luozichen.github.io`)

Personal academic website for Zichen Luo (Experimental Nuclear Physics, Tsinghua University), hosted on GitHub Pages via `.github/workflows/deploy.yml`.

## Source of Truth vs Generated Files

Edit the **source files** below, then run `python3 scripts/build.py` (or push to `main` for GitHub Actions to build & deploy):

| What you want to change | Edit here (source of truth) | Built output (do not hand-edit) |
|---|---|---|
| CSHINE detector/module notes | `content/cshine/sections/*.md` | `research/cshine.html` |
| CSHINE section order / TOC / placeholders | `content/cshine/order.json` | `research/cshine.html` |
| Research overview SVGs (shared by hub + notes) | `content/cshine/diagrams/*.svg` | `research/index.html`, `research/cshine.html` |
| CSHINE mid-prose animated/tabbed figures | `content/cshine/figures/*.html` | `research/cshine.html` |
| Research hub cards layout | `content/research-index.template.html` | `research/index.html` |
| Notes page PDF list | `content/notes.json` (+ `content/notes.template.html`) | `notes.html` |
| Running PBs, race results, photos, goals | `content/running.json` (+ `content/running.template.html`) | `running.html` |
| Shared top navbar & footer (all 7 pages) | `content/partials/nav.html`, `content/partials/footer.html` | Synced across all 7 pages by `scripts/build.py` |
| Blog posts | `blog/posts.json` (rendered by `assets/blog.js`) | `blog.html` |
| Home / ML pages | `index.html`, `ml.html` (nav/footer synced via comment markers) | — |
| Styles | `assets/css/tokens.css`, `assets/css/layout.css`, `assets/css/diagrams.css` (imported by `assets/input.css`) | `assets/site.css` |

## Build Commands

```bash
# 1. Rebuild generated HTML pages & sync shared nav/footer (zero-dependency Python 3)
python3 scripts/build.py

# 2. Rebuild Tailwind CSS (uses standalone Tailwind v3.4.17 CLI)
~/tools/tw -c tailwind.config.js -i assets/input.css -o assets/site.css --minify
```

GitHub Actions (`.github/workflows/deploy.yml`) runs both steps automatically on every push to `main`.

## Site Conventions

- **Bilingual (EN / 中文):** `assets/site.js` swaps elements with `data-en` and `data-zh` attributes. In `content/cshine/sections/*.md`, use `<!-- en -->` and `<!-- zh -->` markers (English-only or mismatched EN/ZH structures are supported gracefully).
- **LaTeX math:** KaTeX `0.19.1` loads automatically on demand from `assets/site.js` whenever `$...$`, `$$...$$`, `\(...\)`, or `\[...\]` appears on any page, bilingual string, or `blog/posts.json` entry.
- **CSS color tokens:** Accent and foreground variables store raw RGB channels (`--accent`, `--fg`, `--bg`, `--muted`, `--border`, `--surface`), so always wrap them as `rgb(var(--accent))` (never bare `var(--accent)`). Pre-resolved tokens like `--head-amber`, `--diag-accent`, and `--fig-accent` are used directly with `var(...)`.
- **Diagrams & animations:** Pure CSS + static SVG paths (zero runtime JS for SVG waveforms). Overview cards (`.nb-diagram-box`) are tinted; mid-prose deep-dive figures (`.nb-fig`) use a neutral `rgb(var(--surface))` inset with a 3px left accent bar. All diagram animations are hover-only with a complete static resting state and `@media (prefers-reduced-motion: reduce)` guards. Every SVG `<clipPath>` / `<pattern>` `id` on a page must be unique.
- **SEO / indexing:** All main pages are indexable and listed in `sitemap.xml` (only the legacy redirect stub `notes/cshine.html` stays `noindex`).
- **Copy style:** Casual, direct, human tone; `research/cshine` in particular aims for a conversational tone. Avoid em dashes (`—`) in new prose.
- **Private panel ("Zichen only"):** Keep all markup, styles, JS, comments, docs, and git commit messages in this public repository completely generic regarding the lock-icon private panel (`nb-priv-*`, `openPrivatePanel`, `/api/private/*`). Never reveal, describe, hardcode, or hint at its backend contents, schema, or purpose anywhere in this repository.
