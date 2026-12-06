# assets/

Shared styles and behaviour for the site. Everything here is generated or hand-written
in this folder — no CDN, no `node_modules`.

| file | what it is |
|---|---|
| `input.css` | design tokens (CSS vars, light + dark), base reset, the `nb-*` components. **Edit this, not `site.css`.** |
| `site.css` | generated, minified Tailwind build. Committed so GitHub Pages can serve it. |
| `site.js` | theme toggle, bilingual switching, footer email/timestamp, scroll-reveal, TOC scroll-spy, and visit ping; loaded with `defer` on every page. |
| `grid-warp.js` | WebGL2 / Canvas 2D drifting graph-paper background that warps toward the cursor (`?warp=off` disables it). |

## Rebuilding site.css

Tailwind's standalone CLI, no Node required:

```bash
cd ~/github/luozichen/luozichen.github.io
~/tools/tw -c tailwind.config.js -i assets/input.css -o assets/site.css --minify
```

`~/tools/tw` is `tailwindcss-linux-x64` v3.4.17 (download it again from
github.com/tailwindlabs/tailwindcss/releases if the WSL install is lost).

Tailwind scans `*.html`, `notes/**`, `research/**`, `assets/*.js` and `blog/*.json` for
class names, so **rebuild after adding a class that is not already used somewhere**.
Class names built by string concatenation at runtime are not detected — write them out
in full in the template.

## Dark mode

Colours are CSS custom properties holding RGB channels, so `bg-primary/5` keeps working
and a theme switch is a variable swap:

- `<html data-theme="dark">` forces dark, `data-theme="light"` forces light.
- With no attribute, `prefers-color-scheme` decides.
- The inline script in every `<head>` applies `localStorage.theme` before first paint, so
  there is no flash of the wrong theme.
- Every page uses the shared `nb-*` primitives and CSS custom properties, so light and dark
  modes switch cleanly with zero legacy utility overrides.
