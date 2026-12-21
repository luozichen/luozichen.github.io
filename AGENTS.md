# Repository Guide (`luozichen.github.io`)

Personal academic website for Zichen Luo (Experimental Nuclear Physics, Tsinghua University), hosted on GitHub Pages via `.github/workflows/deploy.yml`.

## Source of Truth vs Generated Files

Edit the **source files** below, then run `python3 scripts/build.py` (or push to `main` for GitHub Actions to build & deploy):

| What you want to change | Edit here (source of truth) | Built output (do not hand-edit) |
|---|---|---|
| CSHINE detector/module notes | `content/cshine/sections/*.md` | `study/research/cshine.html`, `study/research/index.html` |
| CSHINE section order / TOC / placeholders | `content/cshine/order.json` | `study/research/cshine.html`, `study/research/index.html` |
| Research overview SVGs (shared by hub + notes) | `content/cshine/diagrams/*.svg` | `study/research/index.html`, `study/research/cshine.html` |
| CSHINE mid-prose animated/tabbed figures | `content/cshine/figures/*.html` | `study/research/cshine.html` |
| Study / Journal hubs | `content/{study,journal}.template.html` | `study/index.html`, `journal/index.html` |
| Blog index & long-form posts | `content/blog/posts/*.md` (+ `content/blog/{index,post}.template.html`) | `journal/blog.html`, `journal/blog/<slug>.html` |
| Research hub layout | `content/research-index.template.html` | `study/research/index.html` |
| ML / LLM architectures hub cards | `content/ml.json` (+ `content/ml.template.html`) | `study/ml.html` |
| Physics Notes page PDF list & viewer | `content/notes.json`, `content/notes.template.html`, `assets/notes.js` | `study/notes.html` |
| Running PBs, race results, photos, goals | `content/running.json` (+ `content/running.template.html`) | `running.html` |
| Shared `<head>`, nav rail & footer (all 10 pages) | `content/partials/{head-common,nav,footer}.html` | Synced across all 10 pages by `scripts/build.py` |
| Feed entries & layout | `data/feed.json` (+ `content/feed.template.html`, `assets/feed/*.js`) | `journal/feed.html`, `assets/feed.js`, `feed.xml` |
| Home page | `index.html` (head/nav/footer & feed preview synced via comment markers) | — |
| 3D CSHINE+ spectrometer viewer | `assets/cshine-3d.js`, `assets/cshine-3d/{detectors,fx}.js` | Loaded on `study/research/index.html` |
| Shared site JavaScript | `assets/js/*.js` (`00-core.js` … `13-search.js`) | `assets/site.js` (concatenated by `scripts/build.py`) |
| Shared styles | `assets/css/*.css` (`tokens`, `prose`, `rail`, `footer`, `panel`, `search`, `pdf-viewer`, `home`, `components`, `feed`, `cshine-3d`, imported by `assets/input.css`) | `assets/site.css` |
| Research diagram styles | `assets/css/diagrams.css` | `assets/diagrams.css` (loaded only on `study/research/*`) |
| Build pipeline & sitemap config | `scripts/sitebuild/*.py` (`scripts/build.py` CLI entry) | `sitemap.xml` + generated pages |

## Build Commands

```bash
# 1. Rebuild JS bundle, generated HTML pages, sitemap & run validation (zero-dependency Python 3)
python3 scripts/build.py

# 2. Validate existing built pages without rewriting
python3 scripts/build.py --check

# 3. Rebuild Tailwind CSS bundles (uses standalone Tailwind v3.4.17 CLI)
~/tools/tw -c tailwind.config.js -i assets/input.css -o assets/site.css --minify
~/tools/tw -i assets/css/diagrams.css -o assets/diagrams.css --minify

# 4. Local dev server with auto-rebuild on save (HTML, JS, and Tailwind CSS)
python3 scripts/build.py --watch
```

GitHub Actions (`.github/workflows/deploy.yml`) runs steps 1 and 3 automatically on every push to `main`.

## Adding a New Long-Form Notebook

`scripts/sitebuild/notebooks.py` provides a reusable `build_notebook(notebook_dir, output_rel)` engine driven by `NOTEBOOKS` in `scripts/sitebuild/config.py`:
1. Create a folder `content/<slug>/` with `template.html`, `order.json`, `sections/*.md` (and optional `diagrams/*.svg`, `figures/*.html`).
2. Add `(CONTENT / "<slug>", "<output/path.html>")` to `NOTEBOOKS` in `scripts/sitebuild/config.py`.
3. Run `python3 scripts/build.py` — the page and `sitemap.xml` update automatically, and `validate_site()` verifies all anchors, links, assets, and SVG IDs.

## Site Conventions

- **Bilingual (EN / 中文):** `assets/site.js` swaps elements with `data-en` and `data-zh` attributes. In `content/cshine/sections/*.md`, use `<!-- en -->` and `<!-- zh -->` markers (English-only or mismatched EN/ZH structures are supported gracefully).
- **Chinese mirrors (SEO):** `build_zh_mirrors()` in `scripts/sitebuild/i18n_mirrors.py` writes a sibling `<page>.zh.html` for every page in `SITE_HTML_PAGES`, with `data-zh` text pre-rendered, `lang="zh"`, internal links pointed at other mirrors, and `hreflang` alternates on both versions. Never hand-edit `*.zh.html`; per-page Chinese `<title>`/description live in `ZH_META` (`scripts/sitebuild/config.py`).
- **LaTeX math:** KaTeX `0.19.1` loads automatically on demand from `assets/site.js` whenever `$...$`, `$$...$$`, `\(...\)`, or `\[...\]` appears on any page, bilingual string, or `data/feed.json` entry.
- **CSS color tokens:** Accent and foreground variables store raw RGB channels (`--accent`, `--fg`, `--bg`, `--muted`, `--border`, `--surface`), so always wrap them as `rgb(var(--accent))` (never bare `var(--accent)`). Pre-resolved tokens like `--head-amber`, `--diag-accent`, and `--fig-accent` are used directly with `var(...)`.
- **Diagrams & animations:** Pure CSS + static SVG paths (zero runtime JS for SVG waveforms). Overview cards (`.nb-diagram-box`) are tinted; mid-prose deep-dive figures (`.nb-fig`) use a neutral `rgb(var(--surface))` inset with a 3px left accent bar. All diagram animations are hover-only with a complete static resting state and `@media (prefers-reduced-motion: reduce)` guards. Every SVG `<clipPath>` / `<pattern>` `id` on a page must be unique.
- **SEO / indexing:** All main pages are indexable and listed in `sitemap.xml`.
- **Copy style:** Casual, direct, human tone; `study/research/cshine` in particular aims for a conversational tone. Avoid em dashes (`—`) in new prose.
- **Private panel ("Zichen only"):** Keep all markup, styles, JS, comments, docs, and git commit messages in this public repository completely generic regarding the lock-icon private panel (`nb-priv-*`, `openPrivatePanel`, `/api/private/*`). Never reveal, describe, hardcode, or hint at its backend contents, schema, or purpose anywhere in this repository.
- **Git commits:** Commit each logical change separately (one feature, bug fix, optimization, or refactor per commit, together with its rebuilt outputs). Never bundle multiple unrelated features or changes into a single commit, so any individual change can be reverted cleanly.
