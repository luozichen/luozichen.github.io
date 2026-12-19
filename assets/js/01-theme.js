/* Shared site behaviour for luozichen.github.io.
   Loaded with `defer` on every page; the theme is applied pre-paint by a tiny
   inline script in <head>, this file only owns the toggle. */
(function () {
    const root = document.documentElement;
    const btn = document.getElementById('theme-toggle');

    const themeMeta = document.querySelector('meta[name="theme-color"]');

    function current() {
        const set = root.getAttribute('data-theme');
        if (set === 'dark' || set === 'light') return set;
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    function syncThemeMeta(mode) {
        if (themeMeta) {
            themeMeta.setAttribute('content', mode === 'dark' ? '#141210' : '#faf9f5');
        }
    }

    function label() {
        const mode = current();
        syncThemeMeta(mode);
        const next = mode === 'dark' ? 'light' : 'dark';
        const zh = root.lang === 'zh';
        // NB: do not write data-zh/data-en here - changeLang() would then replace
        // the glyph with the label text.
        const text = zh
            ? (next === 'dark' ? '切换到深色模式' : '切换到浅色模式')
            : ('Switch to ' + next + ' mode');
        const shortLabel = zh
            ? (next === 'dark' ? '深色模式' : '浅色模式')
            : (next === 'dark' ? 'Dark mode' : 'Light mode');
        document.querySelectorAll('[data-theme-toggle], #theme-toggle').forEach(function (el) {
            el.setAttribute('aria-label', text);
            el.setAttribute('title', text);
        });
        document.querySelectorAll('[data-theme-label]').forEach(function (el) {
            el.textContent = shortLabel;
        });
    }

    let fadeTimer = null;

    function applyTheme(next) {
        root.setAttribute('data-theme', next);
        try { localStorage.setItem('theme', next); } catch (e) { /* private mode */ }
        label();
    }

    // Switch the theme in a single frame, with every element's own transition suppressed for
    // that frame. The fixed rail carries `background-color 0.2s` (assets/css/rail.css), so
    // without this it eases into the new palette ~200 ms after the page has already flipped.
    function applyThemeSnapped(next) {
        root.classList.add('nb-theme-snap');
        applyTheme(next);
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                root.classList.remove('nb-theme-snap');
            });
        });
    }

    window.toggleTheme = function () {
        const next = current() === 'dark' ? 'light' : 'dark';
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduceMotion) {
            applyThemeSnapped(next);
            return;
        }
        if (typeof document.startViewTransition === 'function') {
            // Element-level transitions have to be off while the new state is snapshotted. The rail
            // carries `background-color 0.2s` (rail.css), and a transition that has only just
            // started is captured at its *starting* colour - so the crossfade showed the rail still
            // in the old theme while the page underneath had already switched. The class goes on
            // before the change and comes off once the new snapshot exists (vt.ready).
            root.classList.add('nb-theme-snap');
            const release = function () { root.classList.remove('nb-theme-snap'); };
            const vt = document.startViewTransition(function () {
                applyTheme(next);
                // Flush MutationObserver microtasks (e.g. grid-warp.js canvas redraw) before snapshot.
                return Promise.resolve();
            });
            if (vt && vt.ready && typeof vt.ready.then === 'function') {
                vt.ready.then(release, release);
            } else {
                setTimeout(release, 350);
            }
            return;
        }
        clearTimeout(fadeTimer);
        root.classList.add('nb-theme-fading');
        applyTheme(next);
        fadeTimer = setTimeout(function () {
            root.classList.remove('nb-theme-fading');
        }, 300);
    };

    label();
    window.addEventListener('nb:langchange', label);

    // follow the system only until the visitor makes a choice
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
        var saved = null;
        try { saved = localStorage.getItem('theme'); } catch (e) { /* private mode */ }
        if (!saved) label();
    });
})();
