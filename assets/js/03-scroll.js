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

        function getTargetY() {
            var rawY = scrollEl.getBoundingClientRect().top + window.scrollY - scrollMargin;
            var maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
            return Math.max(0, Math.min(maxY, Math.round(rawY)));
        }

        var initialTargetY = getTargetY();
        var initialDelta = initialTargetY - startY;
        if (Math.abs(initialDelta) < 1) {
            glowTarget(target);
            return;
        }

        var duration = Math.max(360, Math.min(780, 260 + Math.sqrt(Math.abs(initialDelta)) * 11));
        var startT = performance.now();
        var settleTries = 0;

        function settle() {
            var finalY = getTargetY();
            if (Math.abs(finalY - window.scrollY) > 2 && settleTries < 5) {
                settleTries += 1;
                window.scrollTo(0, finalY);
                animRaf = requestAnimationFrame(settle);
            } else {
                animRaf = 0;
                glowTarget(target);
            }
        }

        function step(now) {
            var p = Math.min(1, (now - startT) / duration);
            var curTargetY = getTargetY();
            window.scrollTo(0, startY + (curTargetY - startY) * easeInOutCubic(p));
            if (p < 1) {
                animRaf = requestAnimationFrame(step);
            } else {
                animRaf = requestAnimationFrame(settle);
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

/* Live Landau-sampled 10-bin histogram recorder for the V785 overview diagram. */
(function () {
    var REST_COUNTS = [2, 9, 21, 25, 17, 11, 7, 4, 2, 2];
    var LANDAU_CDF = [0.02, 0.11, 0.32, 0.57, 0.74, 0.85, 0.92, 0.96, 0.98, 1.0];
    var MAX_EVENTS = 250;
    var STEP_MS = 100;
    var MAX_H = 60;
    var BASE_Y = 84;
    var PULSE_Y0 = 66;
    var PULSE_XS = [20, 27, 29.5, 32, 34.5, 37, 39.5, 42, 44.5, 47, 49.5, 52, 54.5, 57, 59.5, 62, 64.5, 67, 69.5, 72, 74.5, 77, 79.5, 82, 84.5, 87, 89.5, 92, 94.5, 97, 99.5, 102, 104.5, 107, 109.5, 112];
    var PULSE_U = PULSE_XS.map(function (x) {
        if (x <= 27) return 0;
        var r = (x - 27) / 17.5;
        return r * r * r * Math.exp(3 * (1 - r));
    });
    var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    var states = new WeakMap();

    function buildPulsePath(amp) {
        var parts = new Array(PULSE_XS.length);
        for (var i = 0; i < PULSE_XS.length; i++) {
            var y = PULSE_Y0 - amp * PULSE_U[i];
            parts[i] = (i === 0 ? 'M' : 'L') + PULSE_XS[i].toFixed(1) + ' ' + y.toFixed(1);
        }
        return parts.join(' ');
    }

    function sampleLandauBin() {
        var u = Math.random();
        for (var i = 0; i < LANDAU_CDF.length; i++) {
            if (u <= LANDAU_CDF[i]) return i;
        }
        return 9;
    }

    function renderSvg(svg, counts, total, activeBin, amp) {
        var bins = svg.querySelectorAll('.nb-v785-bin');
        var maxC = 8;
        for (var i = 0; i < counts.length; i++) {
            if (counts[i] > maxC) maxC = counts[i];
        }
        for (var b = 0; b < bins.length; b++) {
            var c = counts[b] || 0;
            var h = c > 0 ? Math.max(2.2, (c / maxC) * MAX_H) : 0;
            var rect = bins[b];
            rect.setAttribute('y', (BASE_Y - h).toFixed(1));
            rect.setAttribute('height', h.toFixed(1));
            rect.setAttribute('fill-opacity', b === activeBin ? '0.68' : '0.28');
            rect.setAttribute('stroke-width', b === activeBin ? '1.25' : '0.9');
        }
        var pulse = svg.querySelector('.nb-v785-live-pulse');
        var bar = svg.querySelector('.nb-v785-live-bar');
        var dot = svg.querySelector('.nb-v785-live-dot');
        var lbl = svg.querySelector('.nb-v785-count');
        if (pulse && amp != null) pulse.setAttribute('d', buildPulsePath(amp));
        if (bar && amp != null) bar.setAttribute('y2', (PULSE_Y0 - amp).toFixed(1));
        if (dot && amp != null) dot.setAttribute('cy', (PULSE_Y0 - amp).toFixed(1));
        if (lbl) lbl.textContent = total == null ? 'Landau' : ('N=' + total);
    }

    function getHost(el) {
        return el && el.closest ? el.closest('.nb-card, .nb-diagram-box') : null;
    }

    function start(host) {
        if (reducedMotion && reducedMotion.matches) return;
        var svg = host.querySelector('svg.nb-v785-svg');
        if (!svg) return;
        var st = states.get(host);
        if (st && st.running) return;
        st = { running: true, counts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], total: 0, timer: null };
        states.set(host, st);
        renderSvg(svg, st.counts, 0, -1, 0);

        function tick() {
            if (!st.running || !document.contains(svg)) {
                stop(host, false);
                return;
            }
            if (st.total >= MAX_EVENTS) {
                st.timer = null;
                return;
            }
            var bin = sampleLandauBin();
            st.counts[bin] += 1;
            st.total += 1;
            var frac = (bin + 0.15 + Math.random() * 0.7) / 10;
            var amp = 7 + frac * 41;
            renderSvg(svg, st.counts, st.total, bin, amp);
            if (st.total < MAX_EVENTS) {
                st.timer = window.setTimeout(tick, STEP_MS);
            } else {
                st.timer = null;
            }
        }
        st.timer = window.setTimeout(tick, 70);
    }

    function stop(host, restore) {
        var st = states.get(host);
        if (st) {
            st.running = false;
            if (st.timer) window.clearTimeout(st.timer);
            st.timer = null;
        }
        if (restore) {
            var svg = host.querySelector('svg.nb-v785-svg');
            if (svg) renderSvg(svg, REST_COUNTS, null, 3, 21.9);
        }
    }

    document.addEventListener('pointerenter', function (e) {
        var host = getHost(e.target);
        if (host && host.querySelector('svg.nb-v785-svg')) start(host);
    }, true);

    document.addEventListener('pointerleave', function (e) {
        var host = getHost(e.target);
        if (!host || !host.querySelector('svg.nb-v785-svg')) return;
        if (e.relatedTarget && host.contains(e.relatedTarget)) return;
        if (!host.classList.contains('is-playing')) stop(host, true);
    }, true);

    document.addEventListener('click', function (e) {
        var box = e.target && e.target.closest ? e.target.closest('.nb-diagram-box') : null;
        if (!box || !box.querySelector('svg.nb-v785-svg')) return;
        if (box.classList.contains('is-playing')) start(box);
        else stop(box, true);
    });
})();
