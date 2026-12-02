/* Shared site behaviour for luozichen.github.io.
   Loaded with `defer` on every page; the theme is applied pre-paint by a tiny
   inline script in <head>, this file only owns the toggle. */
(function () {
    const root = document.documentElement;
    const btn = document.getElementById('theme-toggle');

    function current() {
        const set = root.getAttribute('data-theme');
        if (set === 'dark' || set === 'light') return set;
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    function label() {
        if (!btn) return;
        const next = current() === 'dark' ? 'light' : 'dark';
        // NB: do not write data-zh/data-en here - changeLang() would then replace
        // the glyph with the label text.
        btn.setAttribute('aria-label', 'Switch to ' + next + ' mode');
        btn.setAttribute('title', 'Switch to ' + next + ' mode');
    }

    window.toggleTheme = function () {
        const next = current() === 'dark' ? 'light' : 'dark';
        root.setAttribute('data-theme', next);
        try { localStorage.setItem('theme', next); } catch (e) { /* private mode */ }
        label();
    };

    label();

    // follow the system only until the visitor makes a choice
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
        if (!localStorage.getItem('theme')) label();
    });
})();
