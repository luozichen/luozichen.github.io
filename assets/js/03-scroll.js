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

/* Hover token-by-token lookup animator for the LLM Embedding overview diagram. */
(function () {
    var STEPS = [
        { x: 5,  w: 14, id: 'ID 12',  dy: 6  },
        { x: 20, w: 24, id: 'ID 42',  dy: 13 },
        { x: 45, w: 16, id: 'ID 291', dy: 27 },
        { x: 62, w: 20, id: 'ID 318', dy: 34 },
        { x: 82, w: 10, id: 'ID 1',   dy: 0  }
    ];
    var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    var states = new WeakMap();

    function pulseArrow(el, delayMs) {
        if (!el) return;
        el.style.transition = 'none';
        el.style.strokeDashoffset = '1';
        el.style.opacity = '0.95';
        window.setTimeout(function () {
            el.style.transition = 'stroke-dashoffset 0.24s ease-out';
            el.style.strokeDashoffset = '0';
        }, delayMs);
    }

    function applyStep(svg, stepIdx, showAll, animateArrows) {
        var s = STEPS[stepIdx] || STEPS[0];
        var tokBox = svg.querySelector('.nb-emb-tok-box');
        var tblRow = svg.querySelector('.nb-emb-tbl-row');
        var idLbl = svg.querySelector('.nb-emb-id-lbl');
        if (tokBox) {
            tokBox.setAttribute('x', String(s.x));
            tokBox.setAttribute('width', String(s.w));
        }
        if (tblRow) tblRow.style.transform = 'translateY(' + s.dy + 'px)';
        if (idLbl) idLbl.textContent = s.id;
        if (animateArrows) {
            pulseArrow(svg.querySelector('.nb-emb-arr-l'), 20);
            pulseArrow(svg.querySelector('.nb-emb-arr-r'), 190);
        } else {
            var al = svg.querySelector('.nb-emb-arr-l');
            var ar = svg.querySelector('.nb-emb-arr-r');
            if (al) { al.style.transition = 'none'; al.style.strokeDashoffset = '0'; }
            if (ar) { ar.style.transition = 'none'; ar.style.strokeDashoffset = '0'; }
        }
        var rows = svg.querySelectorAll('.nb-emb-out');
        for (var i = 0; i < rows.length; i++) {
            var visible = showAll || i <= stepIdx;
            rows[i].style.opacity = visible ? '1' : '0.1';
            var rect = rows[i].querySelector('rect');
            if (rect) {
                rect.setAttribute('fill-opacity', i === stepIdx ? '0.22' : '0.08');
                rect.setAttribute('stroke-width', i === stepIdx ? '1.1' : '0.8');
            }
        }
    }

    function getHost(el) {
        return el && el.closest ? el.closest('.nb-card, .nb-diagram-box') : null;
    }

    function start(host) {
        if (reducedMotion && reducedMotion.matches) return;
        var svg = host.querySelector('svg.nb-emb-svg');
        if (!svg) return;
        var st = states.get(host);
        if (st && st.running) return;
        st = { running: true, idx: 0, timer: null };
        states.set(host, st);

        function tick() {
            if (!st.running || !document.contains(svg)) {
                stop(host, false);
                return;
            }
            applyStep(svg, st.idx, false, true);
            var delay = st.idx === STEPS.length - 1 ? 1300 : 720;
            st.idx = (st.idx + 1) % STEPS.length;
            st.timer = window.setTimeout(tick, delay);
        }
        tick();
    }

    function stop(host, restore) {
        var st = states.get(host);
        if (st) {
            st.running = false;
            if (st.timer) window.clearTimeout(st.timer);
            st.timer = null;
        }
        if (restore) {
            var svg = host.querySelector('svg.nb-emb-svg');
            if (svg) applyStep(svg, 0, true, false);
        }
    }

    document.addEventListener('pointerenter', function (e) {
        var host = getHost(e.target);
        if (host && host.querySelector('svg.nb-emb-svg')) start(host);
    }, true);

    document.addEventListener('pointerleave', function (e) {
        var host = getHost(e.target);
        if (!host || !host.querySelector('svg.nb-emb-svg')) return;
        if (e.relatedTarget && host.contains(e.relatedTarget)) return;
        if (!host.classList.contains('is-playing')) stop(host, true);
    }, true);

    document.addEventListener('click', function (e) {
        var box = e.target && e.target.closest ? e.target.closest('.nb-diagram-box') : null;
        if (!box || !box.querySelector('svg.nb-emb-svg')) return;
        if (box.classList.contains('is-playing')) start(box);
        else stop(box, true);
    });
})();

/* Interactive draggable 3D vector space for the LLM Embedding figure. */
(function () {
    var SVG_NS = 'http://www.w3.org/2000/svg';
    var CX = 230;
    var CY = 112;
    var SCALE = 78;
    var AXES = [
        [1.15, 0, 0],
        [0, 1.15, 0],
        [0, 0, 1.05]
    ];
    var GRID_TICKS = [-1, -0.5, 0, 0.5, 1];
    var VECS = [
        { key: 'apple',  v: [0.78,  0.62,  0.14] },
        { key: 'pear',   v: [0.95, -0.18,  0.18] },
        { key: 'google', v: [-0.18, 0.95,  0.16] },
        { key: 'chair',  v: [-0.38, -0.35, -0.84] }
    ];
    var PRESETS = {
        fruit: { yaw: 0.14,  pitch: 0.28 },
        tech:  { yaw: -1.42, pitch: 0.28 }
    };
    var states = new WeakMap();

    function project(p, yaw, pitch) {
        var cy = Math.cos(yaw), sy = Math.sin(yaw);
        var cp = Math.cos(pitch), sp = Math.sin(pitch);
        var x1 = p[0] * cy - p[1] * sy;
        var y1 = p[0] * sy + p[1] * cy;
        var z1 = p[2];
        var y2 = y1 * cp + z1 * sp;
        var z2 = -y1 * sp + z1 * cp;
        var persp = 3.2 / (3.2 + y2 * 0.45);
        return {
            x: CX + x1 * SCALE * persp,
            y: CY - z2 * SCALE * persp,
            depth: y2
        };
    }

    function ensureGridLines(svg) {
        var g = svg.querySelector('.nb-emb3d-grid');
        if (!g || g.childNodes.length) return g;
        var total = GRID_TICKS.length * 2;
        for (var i = 0; i < total; i++) {
            var ln = document.createElementNS(SVG_NS, 'line');
            g.appendChild(ln);
        }
        return g;
    }

    function render(svg, yaw, pitch) {
        var gridG = ensureGridLines(svg);
        if (gridG) {
            var lines = gridG.childNodes;
            var idx = 0;
            for (var t = 0; t < GRID_TICKS.length; t++) {
                var v = GRID_TICKS[t];
                var a1 = project([-1, v, 0], yaw, pitch);
                var a2 = project([1, v, 0], yaw, pitch);
                lines[idx].setAttribute('x1', a1.x.toFixed(1));
                lines[idx].setAttribute('y1', a1.y.toFixed(1));
                lines[idx].setAttribute('x2', a2.x.toFixed(1));
                lines[idx].setAttribute('y2', a2.y.toFixed(1));
                idx++;
                var b1 = project([v, -1, 0], yaw, pitch);
                var b2 = project([v, 1, 0], yaw, pitch);
                lines[idx].setAttribute('x1', b1.x.toFixed(1));
                lines[idx].setAttribute('y1', b1.y.toFixed(1));
                lines[idx].setAttribute('x2', b2.x.toFixed(1));
                lines[idx].setAttribute('y2', b2.y.toFixed(1));
                idx++;
            }
        }
        for (var a = 0; a < AXES.length; a++) {
            var p = project(AXES[a], yaw, pitch);
            var line = svg.querySelector('line[data-axis="' + a + '"]');
            var lbl = svg.querySelector('text[data-axis-lbl="' + a + '"]');
            if (line) {
                line.setAttribute('x2', p.x.toFixed(1));
                line.setAttribute('y2', p.y.toFixed(1));
            }
            if (lbl) {
                var dx = p.x - CX, dy = p.y - CY;
                var len = Math.hypot(dx, dy) || 1;
                lbl.setAttribute('x', (p.x + (dx / len) * 10).toFixed(1));
                lbl.setAttribute('y', (p.y + (dy / len) * 10 + 3).toFixed(1));
                lbl.setAttribute('text-anchor', dx < -8 ? 'end' : (dx > 8 ? 'start' : 'middle'));
            }
        }
        var projected = VECS.map(function (item) {
            return {
                key: item.key,
                p: project(item.v, yaw, pitch),
                base: project([item.v[0], item.v[1], 0], yaw, pitch)
            };
        });
        projected.sort(function (a, b) { return b.p.depth - a.p.depth; });
        var container = svg.querySelector('.nb-emb3d-vecs');
        for (var i = 0; i < projected.length; i++) {
            var item = projected[i];
            var g = svg.querySelector('g[data-vec="' + item.key + '"]');
            if (!g) continue;
            if (container) container.appendChild(g);
            var p = item.p;
            var base = item.base;
            var stem = g.querySelector('.nb-emb3d-stem');
            var ln = g.querySelector('.nb-emb3d-ray');
            var dot = g.querySelector('circle');
            var txt = g.querySelector('text');
            var depthOp = Math.max(0.45, Math.min(1, 0.78 - p.depth * 0.25));
            g.style.opacity = depthOp.toFixed(2);
            if (stem) {
                stem.setAttribute('x1', p.x.toFixed(1));
                stem.setAttribute('y1', p.y.toFixed(1));
                stem.setAttribute('x2', base.x.toFixed(1));
                stem.setAttribute('y2', base.y.toFixed(1));
            }
            if (ln) {
                ln.setAttribute('x2', p.x.toFixed(1));
                ln.setAttribute('y2', p.y.toFixed(1));
            }
            if (dot) {
                dot.setAttribute('cx', p.x.toFixed(1));
                dot.setAttribute('cy', p.y.toFixed(1));
            }
            if (txt) {
                var ox = p.x >= CX ? 7 : -7;
                txt.setAttribute('x', (p.x + ox).toFixed(1));
                txt.setAttribute('y', (p.y + (p.y < CY ? -3 : 6)).toFixed(1));
                txt.setAttribute('text-anchor', p.x >= CX ? 'start' : 'end');
            }
        }
    }

    function ensureState(svg) {
        var st = states.get(svg);
        if (!st) {
            st = { yaw: PRESETS.fruit.yaw, pitch: PRESETS.fruit.pitch, dragging: false, raf: 0 };
            states.set(svg, st);
            render(svg, st.yaw, st.pitch);
        }
        return st;
    }

    function animateTo(svg, targetYaw, targetPitch) {
        var st = ensureState(svg);
        if (st.raf) cancelAnimationFrame(st.raf);
        var startYaw = st.yaw, startPitch = st.pitch;
        var t0 = performance.now();
        var dur = 420;
        function step(now) {
            var u = Math.min(1, (now - t0) / dur);
            var e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
            st.yaw = startYaw + (targetYaw - startYaw) * e;
            st.pitch = startPitch + (targetPitch - startPitch) * e;
            render(svg, st.yaw, st.pitch);
            if (u < 1) st.raf = requestAnimationFrame(step);
            else st.raf = 0;
        }
        st.raf = requestAnimationFrame(step);
    }

    function initAll() {
        document.querySelectorAll('svg.nb-emb3d-svg').forEach(ensureState);
    }

    document.addEventListener('pointerdown', function (e) {
        var svg = e.target && e.target.closest ? e.target.closest('svg.nb-emb3d-svg') : null;
        if (!svg) return;
        var st = ensureState(svg);
        if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; }
        st.dragging = true;
        st.lastX = e.clientX;
        st.lastY = e.clientY;
        st.pid = e.pointerId;
        svg.style.cursor = 'grabbing';
        try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });

    document.addEventListener('pointermove', function (e) {
        document.querySelectorAll('svg.nb-emb3d-svg').forEach(function (svg) {
            var st = states.get(svg);
            if (!st || !st.dragging || st.pid !== e.pointerId) return;
            var dx = e.clientX - st.lastX;
            var dy = e.clientY - st.lastY;
            st.lastX = e.clientX;
            st.lastY = e.clientY;
            st.yaw += dx * 0.012;
            st.pitch = Math.max(-1.25, Math.min(1.25, st.pitch - dy * 0.01));
            render(svg, st.yaw, st.pitch);
        });
    });

    function endDrag(e) {
        document.querySelectorAll('svg.nb-emb3d-svg').forEach(function (svg) {
            var st = states.get(svg);
            if (!st || !st.dragging || st.pid !== e.pointerId) return;
            st.dragging = false;
            svg.style.cursor = 'grab';
            try { svg.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        });
    }
    document.addEventListener('pointerup', endDrag);
    document.addEventListener('pointercancel', endDrag);

    document.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('[data-emb3d-view]') : null;
        if (!btn) return;
        var fig = btn.closest('.nb-fig');
        var svg = fig ? fig.querySelector('svg.nb-emb3d-svg') : null;
        var preset = PRESETS[btn.getAttribute('data-emb3d-view')];
        if (!svg || !preset) return;
        fig.querySelectorAll('[data-emb3d-view]').forEach(function (b) {
            b.classList.toggle('is-on', b === btn);
        });
        animateTo(svg, preset.yaw, preset.pitch);
    });

    initAll();
    window.addEventListener('nb:navigate', initAll);
})();

/* Hover swap animation for the Positional Encoding figure (man bites dog <-> dog bites man). */
(function () {
    var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    var states = new WeakMap();

    function applySwap(svg, swapped) {
        var man = svg.querySelector('.nb-pos-man');
        var dog = svg.querySelector('.nb-pos-dog');
        if (man) man.style.transform = swapped ? 'translateX(240px)' : 'translateX(0px)';
        if (dog) dog.style.transform = swapped ? 'translateX(-240px)' : 'translateX(0px)';
    }

    function start(fig) {
        if (reducedMotion && reducedMotion.matches) return;
        var svg = fig.querySelector('svg.nb-pos-svg');
        if (!svg) return;
        var st = states.get(fig);
        if (st && st.running) return;
        st = { running: true, swapped: false, timer: null };
        states.set(fig, st);

        function toggle() {
            if (!st.running || !document.contains(svg)) {
                stop(fig, false);
                return;
            }
            st.swapped = !st.swapped;
            applySwap(svg, st.swapped);
            st.timer = window.setTimeout(toggle, 1500);
        }
        st.timer = window.setTimeout(toggle, 260);
    }

    function stop(fig, restore) {
        var st = states.get(fig);
        if (st) {
            st.running = false;
            if (st.timer) window.clearTimeout(st.timer);
            st.timer = null;
        }
        if (restore) {
            var svg = fig.querySelector('svg.nb-pos-svg');
            if (svg) applySwap(svg, false);
        }
    }

    document.addEventListener('pointerenter', function (e) {
        var fig = e.target && e.target.closest ? e.target.closest('.nb-fig') : null;
        if (fig && fig.querySelector('svg.nb-pos-svg')) start(fig);
    }, true);

    document.addEventListener('pointerleave', function (e) {
        var fig = e.target && e.target.closest ? e.target.closest('.nb-fig') : null;
        if (!fig || !fig.querySelector('svg.nb-pos-svg')) return;
        if (e.relatedTarget && fig.contains(e.relatedTarget)) return;
        stop(fig, true);
    }, true);
})();
