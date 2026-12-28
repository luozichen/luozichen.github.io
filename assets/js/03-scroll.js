/* Scroll reveal for [.nb-reveal] blocks.
   Reveal on entry, and immediately if an element is already above the viewport:
   a fast scroll or an in-page jump would otherwise leave it invisible for good. */
(function () {
    var io = null;

    function initReveal() {
        if (io) { io.disconnect(); io = null; }
        const els = document.querySelectorAll('.nb-reveal');
        if (!els.length) return;

        if (!('IntersectionObserver' in window)) {
            els.forEach(el => el.classList.add('in'));
            return;
        }

        io = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (entry.isIntersecting || entry.boundingClientRect.top < 0) {
                    entry.target.classList.add('in');
                    if (io) io.unobserve(entry.target);
                }
            });
        }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });

        els.forEach(el => {
            if (el.getBoundingClientRect().bottom < 0) el.classList.add('in');
            else io.observe(el);
        });
    }

    initReveal();
    window.addEventListener('nb:navigate', initReveal);
})();

/* Eased smooth scroll for in-page anchor links (TOC, section jumps, back-to-top).
   Uses a cubic ease-in-out rAF curve so section jumps accelerate smoothly and
   decelerate into place, cancelling immediately if the reader scrolls manually. */
(function () {
    var animRaf = 0;

    function cancelScroll() {
        if (animRaf) {
            cancelAnimationFrame(animRaf);
            animRaf = 0;
        }
    }

    function easeInOutCubic(t) {
        return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    function glowTarget(target) {
        if (!target || !target.closest) return;
        var box = target.closest('.nb-fig, .nb-diagram-box') || target.closest('.nb-sect, .nb-module, .nb-post');
        if (!box) return;
        box.classList.remove('nb-arrived');
        void box.offsetWidth;
        box.classList.add('nb-arrived');
        box.addEventListener('animationend', function () {
            box.classList.remove('nb-arrived');
        }, { once: true });
    }

    function smoothScrollTo(target) {
        cancelScroll();
        var startY = window.scrollY;
        var scrollEl = (target.id !== 'top' && target.closest)
            ? (target.closest('.nb-fig, .nb-diagram-box') || target.closest('.nb-sect') || target)
            : target;
        var scrollMargin = target.id === 'top'
            ? 0
            : (parseFloat(getComputedStyle(target).scrollMarginTop) || Math.round(Math.min(160, Math.max(76, window.innerHeight * 0.15))));
        var rawY = scrollEl.getBoundingClientRect().top + startY - scrollMargin;
        var maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        var targetY = Math.max(0, Math.min(maxY, Math.round(rawY)));
        var delta = targetY - startY;
        if (Math.abs(delta) < 1) {
            glowTarget(target);
            return;
        }

        var duration = Math.max(360, Math.min(780, 260 + Math.sqrt(Math.abs(delta)) * 11));
        var startT = performance.now();

        function step(now) {
            var p = Math.min(1, (now - startT) / duration);
            window.scrollTo(0, startY + delta * easeInOutCubic(p));
            if (p < 1) {
                animRaf = requestAnimationFrame(step);
            } else {
                animRaf = 0;
                glowTarget(target);
            }
        }
        animRaf = requestAnimationFrame(step);
    }

    if (location.hash && location.hash.length > 1) {
        var initial = document.getElementById(location.hash.slice(1));
        if (initial) setTimeout(function () { glowTarget(initial); }, 180);
    }

    addEventListener('wheel', cancelScroll, { passive: true });
    addEventListener('touchstart', cancelScroll, { passive: true });
    addEventListener('keydown', function (e) {
        if (animRaf && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'PageUp' ||
            e.key === 'PageDown' || e.key === 'Home' || e.key === 'End' || e.key === ' ')) {
            cancelScroll();
        }
    }, { passive: true });

    document.addEventListener('click', function (e) {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
        if (!a) return;
        var href = a.getAttribute('href');
        if (!href || href.length < 2) return;
        var id = href.slice(1);
        var target = document.getElementById(id);
        if (!target) return;

        e.preventDefault();
        var details = a.closest('details.nb-toc-mobile');
        if (details) details.open = false;

        smoothScrollTo(target);
        try {
            if (location.hash !== '#' + id) history.pushState(null, '', '#' + id);
        } catch (err) { /* file:// or restricted history */ }
    });
})();

/* Click/tap toggle for framed animated diagrams and tabbed inline figures. */
(function () {
    document.addEventListener('click', function (e) {
        var tab = e.target && e.target.closest ? e.target.closest('.nb-dyn-tab[data-tab]') : null;
        if (tab) {
            var fig = tab.closest('.nb-fig');
            if (!fig) return;
            var key = tab.getAttribute('data-tab');
            fig.querySelectorAll('.nb-dyn-tab').forEach(function (b) {
                var on = b.getAttribute('data-tab') === key;
                b.classList.toggle('is-on', on);
                b.setAttribute('aria-selected', String(on));
            });
            fig.querySelectorAll('.nb-dyn-pane').forEach(function (p) {
                p.classList.toggle('is-on', p.getAttribute('data-pane') === key);
            });
            return;
        }
        var box = e.target && e.target.closest ? e.target.closest('.nb-diagram-box') : null;
        if (box) box.classList.toggle('is-playing');
    });
})();
