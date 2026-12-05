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

/* Footer, on every page: the email reveal and the "last updated" stamp.
   The stamp is UTC so the date means the same thing to a reader in any timezone,
   and it is rebuilt here rather than in each page's inline script. */
(function () {
    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    function pad(n) { return n < 10 ? '0' + n : '' + n; }

    function refreshLastUpdated() {
        var el = document.getElementById('last-updated');
        if (!el || !document.lastModified) return;
        var d = new Date(document.lastModified);
        if (isNaN(d.getTime())) return;
        var time = pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ' UTC';
        if (document.documentElement.lang === 'zh') {
            el.textContent = '\u6700\u540e\u66f4\u65b0 ' + d.getUTCFullYear() + ' \u5e74 ' +
                (d.getUTCMonth() + 1) + ' \u6708 ' + d.getUTCDate() + ' \u65e5 ' + time;
        } else {
            el.textContent = 'Last updated ' + d.getUTCDate() + ' ' +
                MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear() + ', ' + time;
        }
    }
    window.nbRefreshLastUpdated = refreshLastUpdated;

    var btn = document.getElementById('revealEmail');
    var box = document.getElementById('emailBox');
    if (btn && box) {
        var address = 'zc-luo26' + '@' + 'mails.tsinghua.edu.cn';
        btn.addEventListener('click', function () {
            var zh = document.documentElement.lang === 'zh';
            box.textContent = address;
            try { navigator.clipboard.writeText(address); } catch (e) { /* no clipboard */ }
            var original = btn.getAttribute('data-en') || 'Email';
            btn.textContent = zh ? '\u5df2\u590d\u5236' : 'Copied';
            setTimeout(function () { btn.textContent = original; }, 1600);
        });
    }

    refreshLastUpdated();
})();

/* Language switch: fade the page, and keep the EN / 中文 state honest.
   The per-page inline changeLang() only restyles the buttons when it runs, so on a
   fresh load neither was marked active - EN looked blue after a toggle and plain on
   first load. This wraps whatever the page defined, normalises the pair after every
   call, and swaps inside a view transition so the text cross-fades. */
(function () {
    const btnEn = document.getElementById('btn-en');
    const btnZh = document.getElementById('btn-zh');
    if (!btnEn || !btnZh) return;

    // The switch is a segmented control now: one class, no utility soup. Assigning
    // className wholesale also throws away the `font-sans` the page's own changeLang
    // puts on these buttons, which changed the typeface between languages.
    function normalise() {
        const zh = document.documentElement.lang === 'zh';
        btnEn.className = zh ? '' : 'on';
        btnZh.className = zh ? 'on' : '';
        btnEn.setAttribute('aria-pressed', String(!zh));
        btnZh.setAttribute('aria-pressed', String(zh));
    }

    const original = window.changeLang;
    if (typeof original !== 'function') return;

    window.changeLang = function (lang) {
        const swap = () => {
            original.call(window, lang);
            normalise();
            if (window.nbRefreshLastUpdated) window.nbRefreshLastUpdated();
        };

        // the call on page load should not animate
        if (document.readyState !== 'complete') { swap(); return; }

        if (document.startViewTransition) { document.startViewTransition(swap); return; }

        const wrap = document.querySelector('.nb-wrap');
        if (!wrap) { swap(); return; }
        wrap.style.transition = 'opacity .14s ease';
        wrap.style.opacity = '0';
        setTimeout(function () {
            swap();
            requestAnimationFrame(function () { wrap.style.opacity = '1'; });
        }, 140);
    };

    normalise();

    // Some pages never apply the stored language themselves (index.html landed in
    // English every time), so do it here if the page hasn't already.
    try {
        if (localStorage.getItem('preferred-lang') === 'zh' && document.documentElement.lang !== 'zh') {
            window.changeLang('zh');
        }
    } catch (e) { /* private mode */ }
})();
