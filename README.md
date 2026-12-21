# Zichen Luo's Personal Website

**Visit the live site here: [https://luozichen.github.io/](https://luozichen.github.io/)**

*(You're looking at the source code repository. Click the link above to open the actual website.)*

---

## How to edit the site

**Rule of thumb:** edit the source files under `content/`, `assets/css/`, `assets/js/`, or `data/feed.json`, and do not hand-edit generated files (`study/**`, `journal/**`, `running.html`, `assets/site.js`, `assets/site.css`, `sitemap.xml`).

### 1. Edit an existing CSHINE module (e.g. `N405`, `GG8020`, `V785`)

1. Open its Markdown file in `content/cshine/sections/` (for example, `content/cshine/sections/n405.md`).
2. Delete `coming_soon: true` from the frontmatter at the top (this also automatically upgrades its card on `study/research/index.html`).
3. Write your notes in plain Markdown:
   - Inline math `$Q = CV$` and display math `$$V(t) = V_0 e^{-t/\tau}$$` are rendered automatically with KaTeX.
   - Subheadings (`###` / `####`), `**bold**`, `*italic*`, `` `code` ``, `==green specifications==`, numbered or bullet lists, and `> callout quotes` all work.
   - Optional frontmatter fields `toc_desc_en` and `toc_desc_zh` add a short label after the module name in the left-hand menu; `hub_title_*` and `hub_desc_*` customize its card on `study/research/index.html`.
   - For bilingual notes, put `<!-- en -->` above the English text and `<!-- zh -->` above the Chinese text. English-only or partially translated files still build cleanly.
   - To insert an animated deep-dive figure from `content/cshine/figures/`, put `{{figure:name}}` on its own line (e.g. `{{figure:cf8000-cfd}}`).

### 2. Add a new CSHINE module (e.g. `N568E`)

1. Create a new file `content/cshine/sections/n568e.md` using `content/cshine/sections/cf8000.md` as an example.
2. Add `"n568e.md"` to `"sections"` under Part 2 in `content/cshine/order.json` (both TOCs and the `study/research/index.html` hub update automatically).

### 3. Edit other pages

| Section | Source file to edit |
|---|---|
| CSHINE notes, hub cards & order | `content/cshine/sections/*.md`, `content/cshine/order.json` |
| Research overview SVGs (shared by hub + notes) | `content/cshine/diagrams/*.svg` |
| CSHINE deep-dive figures | `content/cshine/figures/*.html` |
| ML / LLM architectures hub cards | `content/ml.json` |
| Running PBs, race results, photos, goals | `content/running.json` |
| Notes page PDF list | `content/notes.json` |
| Feed entries & scripts | `data/feed.json`, `content/feed.template.html`, `assets/feed/*.js` |
| Shared `<head>`, nav rail & footer (all 10 pages) | `content/partials/{head-common,nav,footer}.html` |
| Home page | `index.html` |
| Shared JavaScript modules | `assets/js/*.js` |
| Styles | `assets/css/*.css` (`tokens`, `prose`, `rail`, `footer`, `panel`, `search`, `pdf-viewer`, `home`, `components`, `feed`, `cshine-3d`, `diagrams`) |

### 4. Build & deploy

- **Automatic (GitHub Actions):** pushing to `main` (or editing a file directly in the GitHub web editor) triggers `.github/workflows/deploy.yml`, which runs `python3 scripts/build.py` (including link/asset/SVG validation), compiles Tailwind CSS, and deploys to GitHub Pages. *(Requires **Settings -> Pages -> Source** set to **GitHub Actions**.)*
- **Local preview:**
  ```bash
  # Live-rebuilding dev server on http://127.0.0.1:8000 (HTML, JS, and Tailwind CSS)
  python3 scripts/build.py --watch

  # Or run one-shot build + validation manually:
  python3 scripts/build.py
  ~/tools/tw -c tailwind.config.js -i assets/input.css -o assets/site.css --minify
  ```
