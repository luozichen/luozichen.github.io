/** Tailwind build config for luozichen.github.io
 *
 *  Colours are CSS custom properties (RGB channels) defined in assets/input.css,
 *  so `bg-primary/5` style alpha modifiers keep working and dark mode is a
 *  variable swap rather than a `dark:` variant on every element.
 *
 *  Build:  ~/tools/tw -c tailwind.config.js -i assets/input.css -o assets/site.css --minify
 */
module.exports = {
  content: [
    "./*.html",
    "./study/**/*.html",
    "./journal/**/*.html",
    "./content/**/*.html",
    "./content/**/*.json",
    "./scripts/**/*.py",
    "./assets/*.js",
    "./assets/js/*.js",
    "./assets/feed/*.js",
    "./data/*.json",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Newsreader', '"Noto Serif SC"', 'Georgia', 'Cambria', '"Times New Roman"', 'Times', '"Songti SC"', '"STSong"', '"Noto Serif CJK SC"', '"SimSun"', 'serif'],
        serif: ['Newsreader', '"Noto Serif SC"', 'Georgia', 'Cambria', '"Times New Roman"', 'Times', '"Songti SC"', '"STSong"', '"Noto Serif CJK SC"', '"SimSun"', 'serif'],
        mono: ['"IBM Plex Mono"', '"JetBrains Mono"', '"Courier New"', 'monospace'],
      },
      colors: {
        background: 'rgb(var(--bg) / <alpha-value>)',
        foreground: 'rgb(var(--fg) / <alpha-value>)',
        primary: 'rgb(var(--accent) / <alpha-value>)',
        border: 'rgb(var(--border) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
      },
      maxWidth: {
        reading: '40rem',
      },
    },
  },
};
