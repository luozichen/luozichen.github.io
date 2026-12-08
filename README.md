# Zichen Luo's Personal Website

**Visit the live site here: [https://luozichen.github.io/](https://luozichen.github.io/)**

*(You're looking at the source code repository. Click the link above to open the actual website.)*

---

## How to edit the site

**Rule of thumb:** edit the source files under `content/` (or `blog/posts.json`), and do not hand-edit the generated HTML pages (`research/cshine.html`, `research/index.html`, `running.html`, `notes.html`).

### 1. Edit an existing CSHINE module (e.g. `N405`, `GG8020`, `V785`)

1. Open its Markdown file in `content/cshine/sections/` (for example, `content/cshine/sections/n405.md`).
2. Delete `coming_soon: true` from the frontmatter at the top.
3. Write your notes in plain Markdown:
   - Inline math `$Q = CV$` and display math `$$V(t) = V_0 e^{-t/\tau}$$` are rendered automatically with KaTeX.
   - Subheadings (`###` / `####`), `**bold**`, `*italic*`, `` `code` ``, `==green specifications==`, numbered or bullet lists, and `> callout quotes` all work.
   - Optional frontmatter fields `toc_desc_en` and `toc_desc_zh` add a short label after the module name in the left-hand menu.
   - For bilingual notes, put `<!-- en -->` above the English text and `<!-- zh -->` above the Chinese text. English-only or partially translated files still build cleanly.
   - To insert an animated deep-dive figure from `content/cshine/figures/`, put `{{figure:name}}` on its own line (e.g. `{{figure:cf8000-cfd}}`).

### 2. Add a new CSHINE module (e.g. `N568E`)

1. Create a new file `content/cshine/sections/n568e.md` using `content/cshine/sections/cf8000.md` as an example.
2. Add `"n568e.md"` to `"sections"` under Part 2 in `content/cshine/order.json` (both desktop and mobile TOCs update automatically).

### 3. Edit other pages

| Section | Source file to edit |
|---|---|
| CSHINE notes & order | `content/cshine/sections/*.md`, `content/cshine/order.json` |
| Research overview SVGs (shared by hub + notes) | `content/cshine/diagrams/*.svg` |
| CSHINE deep-dive figures | `content/cshine/figures/*.html` |
| Running PBs, race results, photos, goals | `content/running.json` |
| Notes page PDF list | `content/notes.json` |
| Blog posts | `blog/posts.json` |
| Top navbar & footer (synced to all 7 pages) | `content/partials/nav.html`, `content/partials/footer.html` |
| Home / ML pages | `index.html`, `ml.html` |
| Styles | `assets/css/tokens.css`, `assets/css/layout.css`, `assets/css/diagrams.css` |

### 4. Build & deploy

- **Automatic (GitHub Actions):** pushing to `main` (or editing a file directly in the GitHub web editor) triggers `.github/workflows/deploy.yml`, which runs `python3 scripts/build.py`, compiles Tailwind CSS, and deploys to GitHub Pages. *(Requires **Settings -> Pages -> Source** set to **GitHub Actions**.)*
- **Local preview:**
  ```bash
  # Rebuild generated HTML pages and sync shared nav/footer (Python 3 stdlib only)
  python3 scripts/build.py

  # Rebuild Tailwind CSS if you changed styles or added new Tailwind classes
  ~/tools/tw -c tailwind.config.js -i assets/input.css -o assets/site.css --minify
  ```
