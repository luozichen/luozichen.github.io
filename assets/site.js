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

/* Scroll reveal for [.nb-reveal] blocks.
   Reveal on entry, and immediately if an element is already above the viewport:
   a fast scroll or an in-page jump would otherwise leave it invisible for good. */
(function () {
    const els = document.querySelectorAll('.nb-reveal');
    if (!els.length) return;

    if (!('IntersectionObserver' in window)) {
        els.forEach(el => el.classList.add('in'));
        return;
    }

    const io = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (entry.isIntersecting || entry.boundingClientRect.top < 0) {
                entry.target.classList.add('in');
                io.unobserve(entry.target);
            }
        });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });

    els.forEach(el => {
        if (el.getBoundingClientRect().bottom < 0) el.classList.add('in');
        else io.observe(el);
    });
})();

/* Back-to-top chip, shown once the reader is well down the page. */
(function () {
    const t = document.getElementById('totop');
    if (!t) return;
    addEventListener('scroll', () => t.classList.toggle('on', scrollY > 600), { passive: true });
})();

/* Cross-page fade for browsers without the View Transitions API.
   Same-origin http(s) links only; modified clicks, new-tab links, hash links and
   downloads are left alone so they keep behaving normally. */
(function () {
    if ('startViewTransition' in document) return;   // CSS handles it

    const internal = a => {
        if (!a || a.target === '_blank' || a.hasAttribute('download')) return false;
        if (a.origin !== location.origin) return false;
        const to = a.getAttribute('href') || '';
        if (!to || to.startsWith('#')) return false;
        if (to.startsWith('mailto:') || to.startsWith('tel:')) return false;
        return true;
    };

    document.addEventListener('click', e => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const a = e.target.closest('a');
        if (!internal(a)) return;
        const href = a.href;
        e.preventDefault();
        document.documentElement.classList.add('nb-leaving');
        setTimeout(() => { location.href = href; }, 150);
    });
})();
