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

    window.toggleTheme = function () {
        const next = current() === 'dark' ? 'light' : 'dark';
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduceMotion) {
            applyTheme(next);
            return;
        }
        if (typeof document.startViewTransition === 'function') {
            document.startViewTransition(function () {
                applyTheme(next);
                // Flush MutationObserver microtasks (e.g. grid-warp.js canvas redraw) before snapshot.
                return Promise.resolve();
            });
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

/* Browser fullscreen toggle (shared by top bar & bottom-left floating dock). */
(function () {
    var root = document.documentElement;
    var supported = Boolean(
        (document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
        (root.requestFullscreen || root.webkitRequestFullscreen)
    );
    if (!supported) {
        root.classList.add('nb-no-fs');
        window.toggleFullscreen = function () {};
        return;
    }

    function isFs() {
        return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    }

    function syncFs() {
        var on = isFs();
        root.classList.toggle('is-fullscreen', on);
        if (on && window.closeRail) window.closeRail();
        var zh = root.lang === 'zh';
        var label = zh
            ? (on ? '\u9000\u51fa\u5168\u5c4f' : '\u8fdb\u5165\u5168\u5c4f')
            : (on ? 'Exit fullscreen' : 'Enter fullscreen');
        var shortLabel = zh
            ? (on ? '\u9000\u51fa\u5168\u5c4f' : '\u5168\u5c4f\u663e\u793a')
            : (on ? 'Exit fullscreen' : 'Fullscreen');
        document.querySelectorAll('[data-fs-toggle]').forEach(function (b) {
            b.setAttribute('aria-pressed', String(on));
            b.setAttribute('aria-label', label);
            b.setAttribute('title', label);
        });
        document.querySelectorAll('[data-fs-label]').forEach(function (el) {
            el.textContent = shortLabel;
        });
    }

    window.toggleFullscreen = function () {
        try {
            if (isFs()) {
                var exit = document.exitFullscreen || document.webkitExitFullscreen;
                if (exit) {
                    var res = exit.call(document);
                    if (res && res.catch) res.catch(function () {});
                }
            } else {
                var req = root.requestFullscreen || root.webkitRequestFullscreen;
                if (req) {
                    var res2 = req.call(root);
                    if (res2 && res2.catch) res2.catch(function () {});
                }
            }
        } catch (e) { /* fullscreen blocked */ }
    };

    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    window.addEventListener('nb:langchange', syncFs);
    syncFs();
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
        var box = target.closest('.nb-sect, .nb-module, .nb-post');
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
        var scrollEl = (target.id !== 'top' && target.closest) ? (target.closest('.nb-sect') || target) : target;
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

/* Auto-collapsing left icon rail (desktop fine-pointer proximity hover) and
   tap-triggered slide-over drawer (mobile/touch), plus back-to-top chip. */
(function () {
    const root = document.documentElement;
    const rail = document.getElementById('nb-rail');
    const mobBar = document.querySelector('.nb-mob-bar');
    const t = document.getElementById('totop');

    const desktopRailMq = window.matchMedia('(min-width: 48rem) and (hover: hover) and (pointer: fine)');
    var openTimer = 0;
    var closeTimer = 0;

    function clearTimers() {
        if (openTimer) { clearTimeout(openTimer); openTimer = 0; }
        if (closeTimer) { clearTimeout(closeTimer); closeTimer = 0; }
    }

    function syncRailLabels() {
        var open = root.classList.contains('nb-rail-open');
        var zh = root.lang === 'zh';
        var text = zh
            ? (open ? '\u5173\u95ed\u5bfc\u822a' : '\u6253\u5f00\u5bfc\u822a')
            : (open ? 'Close navigation' : 'Open navigation');
        document.querySelectorAll('[data-rail-toggle]').forEach(function (b) {
            b.setAttribute('aria-expanded', String(open));
            b.setAttribute('aria-label', text);
            b.setAttribute('title', text);
        });
    }

    function openRail() {
        clearTimers();
        if (root.classList.contains('is-fullscreen') && desktopRailMq.matches) return;
        if (!root.classList.contains('nb-rail-open')) {
            root.classList.add('nb-rail-open');
            syncRailLabels();
        }
    }

    window.closeRail = function () {
        clearTimers();
        if (!root.classList.contains('nb-rail-open')) return;
        root.classList.remove('nb-rail-open');
        syncRailLabels();
    };

    window.toggleRail = function () {
        if (root.classList.contains('nb-rail-open')) window.closeRail();
        else openRail();
    };

    if (rail) {
        var PROXIMITY_OPEN_X = 74;   // 54px rail + 20px magnetic approach zone
        var RAIL_EDGE_X = 54;        // instant open once cursor is directly over rail
        var HYSTERESIS_CLOSE_X = 228; // 212px expanded rail + 16px buffer
        var keepingAcrossNav = false;

        try { sessionStorage.removeItem('nb-rail-keep'); } catch (e) { /* private mode */ }
        if (root.classList.contains('nb-rail-instant')) {
            requestAnimationFrame(function () {
                requestAnimationFrame(function () {
                    root.classList.remove('nb-rail-instant');
                });
            });
        }

        function scheduleOpen(delay) {
            if (closeTimer) { clearTimeout(closeTimer); closeTimer = 0; }
            if (root.classList.contains('nb-rail-open')) return;
            if (delay <= 0) { openRail(); return; }
            if (openTimer) return;
            openTimer = setTimeout(openRail, delay);
        }

        function scheduleClose(delay) {
            if (openTimer) { clearTimeout(openTimer); openTimer = 0; }
            if (!root.classList.contains('nb-rail-open')) return;
            if (closeTimer) return;
            closeTimer = setTimeout(window.closeRail, delay);
        }

        function hasKeyboardFocus() {
            try {
                return Boolean(rail.querySelector(':focus-visible'));
            } catch (err) {
                return false;
            }
        }

        // Keep rail expanded across same-site navigation when clicking a nav tab
        rail.addEventListener('click', function (e) {
            if (!desktopRailMq.matches || !root.classList.contains('nb-rail-open')) return;
            var link = e.target && e.target.closest ? e.target.closest('nav a[href]') : null;
            if (!link || link.target === '_blank') return;
            keepingAcrossNav = true;
            try { sessionStorage.setItem('nb-rail-keep', String(Date.now())); } catch (err) { /* private mode */ }
        });

        // Desktop proximity hover: expand when cursor approaches left edge, auto-collapse when away
        addEventListener('pointermove', function (e) {
            if (e.pointerType === 'touch' || !desktopRailMq.matches) return;
            if (root.classList.contains('is-fullscreen')) {
                window.closeRail();
                return;
            }
            var x = e.clientX;
            if (x <= RAIL_EDGE_X) {
                scheduleOpen(0);
            } else if (x <= PROXIMITY_OPEN_X) {
                scheduleOpen(55);
            } else if (x > HYSTERESIS_CLOSE_X) {
                if (!hasKeyboardFocus()) {
                    scheduleClose(160);
                }
            } else if (root.classList.contains('nb-rail-open')) {
                // Inside expanded rail + hysteresis zone: keep open
                if (closeTimer) { clearTimeout(closeTimer); closeTimer = 0; }
            } else if (openTimer) {
                // Moved out of approach zone before open delay elapsed
                clearTimeout(openTimer);
                openTimer = 0;
            }
        }, { passive: true });

        rail.addEventListener('pointerenter', function (e) {
            if (e.pointerType === 'touch' || !desktopRailMq.matches) return;
            if (!root.classList.contains('is-fullscreen')) scheduleOpen(0);
        });

        document.addEventListener('pointerleave', function () {
            if (desktopRailMq.matches && !keepingAcrossNav) scheduleClose(180);
        });

        addEventListener('blur', function () {
            if (desktopRailMq.matches && !keepingAcrossNav) window.closeRail();
        });

        // Keyboard accessibility: expand on tabbing into rail, collapse when focus leaves
        rail.addEventListener('focusin', function () {
            if (desktopRailMq.matches && !root.classList.contains('is-fullscreen')) openRail();
        });

        rail.addEventListener('focusout', function (e) {
            if (!desktopRailMq.matches) return;
            if (e.relatedTarget && rail.contains(e.relatedTarget)) return;
            scheduleClose(120);
        });

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && root.classList.contains('nb-rail-open')) {
                window.closeRail();
            }
        });

        if (desktopRailMq.addEventListener) {
            desktopRailMq.addEventListener('change', window.closeRail);
        }

        window.addEventListener('nb:langchange', syncRailLabels);
        syncRailLabels();
    }

    if (!t && !mobBar) return;

    var lastY = window.scrollY;
    var ticking = false;

    function onScrollFrame() {
        ticking = false;
        var y = window.scrollY;
        if (t) t.classList.toggle('on', y > 600);
        if (mobBar) {
            mobBar.classList.toggle('is-stuck', y > 12);
            if (!desktopRailMq.matches && !root.classList.contains('nb-rail-open')) {
                var dy = y - lastY;
                if (y <= 60) {
                    mobBar.classList.remove('is-hidden');
                } else if (dy > 6 && y > 96) {
                    mobBar.classList.add('is-hidden');
                } else if (dy < -4) {
                    mobBar.classList.remove('is-hidden');
                }
            } else {
                mobBar.classList.remove('is-hidden');
            }
        }
        lastY = y;
    }

    function schedule() {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(onScrollFrame);
    }

    addEventListener('scroll', schedule, { passive: true });
    onScrollFrame();
})();

/* Sidebar & mobile TOC scroll-spy: highlights the active section heading while reading. */
(function () {
    var links = Array.prototype.slice.call(document.querySelectorAll('.nb-toc a[href^="#"]'));
    if (!links.length) return;

    var byId = Object.create(null);
    var items = [];
    links.forEach(function (a) {
        var id = a.getAttribute('href').slice(1);
        var target = id ? document.getElementById(id) : null;
        if (!target) return;
        if (!byId[id]) {
            byId[id] = { id: id, target: target, links: [] };
            items.push(byId[id]);
        }
        byId[id].links.push(a);
    });
    if (!items.length) return;

    var currentId = null;
    function setActive(id) {
        if (id === currentId) return;
        if (currentId && byId[currentId]) {
            byId[currentId].links.forEach(function (a) {
                a.classList.remove('is-active');
                a.removeAttribute('aria-current');
            });
        }
        currentId = id;
        if (currentId && byId[currentId]) {
            byId[currentId].links.forEach(function (a) {
                a.classList.add('is-active');
                a.setAttribute('aria-current', 'location');
            });
        }
    }

    var queued = false;
    function update() {
        queued = false;
        var atBottom = (window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 24);
        if (atBottom) {
            setActive(items[items.length - 1].id);
            return;
        }
        var active = items[0].id;
        var cutoff = Math.max(190, Math.round(window.innerHeight * 0.25));
        for (var i = 0; i < items.length; i++) {
            if (items[i].target.getBoundingClientRect().top <= cutoff) {
                active = items[i].id;
            }
        }
        setActive(active);
    }

    function schedule() {
        if (queued) return;
        queued = true;
        requestAnimationFrame(update);
    }

    addEventListener('scroll', schedule, { passive: true });
    addEventListener('resize', schedule, { passive: true });
    links.forEach(function (a) {
        a.addEventListener('click', function () {
            var id = a.getAttribute('href').slice(1);
            if (byId[id]) setActive(id);
            var details = a.closest('details.nb-toc-mobile');
            if (details) details.open = false;
        });
    });
    update();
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
        var resetTimer = 0;
        btn.addEventListener('click', function () {
            var zh = document.documentElement.lang === 'zh';
            box.textContent = address;
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(address).catch(function () { /* clipboard denied */ });
            }
            btn.textContent = zh ? '\u5df2\u590d\u5236' : 'Copied';
            clearTimeout(resetTimer);
            resetTimer = setTimeout(function () {
                var nowZh = document.documentElement.lang === 'zh';
                btn.textContent = btn.getAttribute(nowZh ? 'data-zh' : 'data-en') || (nowZh ? '\u90ae\u7bb1' : 'Email');
            }, 1600);
        });
    }

    refreshLastUpdated();
})();

/* Unified bilingual switch (EN / 中文).
   Owns translation, button state, last-updated stamp, and View Transition cross-fade
   so individual pages do not duplicate or fight over changeLang(). */
(function () {
    var ALLOWED_TAGS = { STRONG: true, EM: true, CODE: true, A: true, SPAN: true, BR: true };

    function isSafeHref(href) {
        if (!href) return false;
        var trimmed = href.trim().toLowerCase();
        return !trimmed.startsWith('javascript:') && !trimmed.startsWith('data:') && !trimmed.startsWith('vbscript:');
    }

    function sanitizeNode(node) {
        if (node.nodeType === Node.TEXT_NODE) {
            return document.createTextNode(node.nodeValue || '');
        }
        if (node.nodeType === Node.ELEMENT_NODE && ALLOWED_TAGS[node.tagName]) {
            var clean = document.createElement(node.tagName.toLowerCase());
            if (node.hasAttribute('class')) clean.setAttribute('class', node.getAttribute('class'));
            if (node.tagName === 'A' && isSafeHref(node.getAttribute('href'))) {
                clean.setAttribute('href', node.getAttribute('href'));
            }
            for (var i = 0; i < node.childNodes.length; i++) {
                var child = sanitizeNode(node.childNodes[i]);
                if (child) clean.appendChild(child);
            }
            return clean;
        }
        var frag = document.createDocumentFragment();
        for (var j = 0; j < node.childNodes.length; j++) {
            var fallbackChild = sanitizeNode(node.childNodes[j]);
            if (fallbackChild) frag.appendChild(fallbackChild);
        }
        return frag;
    }

    function setTranslatedContent(el, text) {
        if (!text.includes('<') && !text.includes('&')) {
            el.textContent = text;
            return;
        }
        var parsed = new DOMParser().parseFromString(text, 'text/html');
        var nodes = [];
        for (var i = 0; i < parsed.body.childNodes.length; i++) {
            var clean = sanitizeNode(parsed.body.childNodes[i]);
            if (clean) nodes.push(clean);
        }
        el.replaceChildren.apply(el, nodes);
    }

    function normaliseButtons(zh) {
        var btnEn = document.getElementById('btn-en');
        var btnZh = document.getElementById('btn-zh');
        if (btnEn && btnZh) {
            btnEn.className = zh ? '' : 'on';
            btnZh.className = zh ? 'on' : '';
            btnEn.setAttribute('aria-pressed', String(!zh));
            btnZh.setAttribute('aria-pressed', String(zh));
        }
        var label = zh ? 'Switch to English' : '切换到中文';
        document.querySelectorAll('[data-lang-toggle]').forEach(function (b) {
            b.setAttribute('aria-label', label);
            b.setAttribute('title', label);
        });
    }

    /* Capture the content block currently under the reader's gaze (~28% down the viewport)
       so switching between EN and 中文 preserves reading position despite text length changes. */
    function captureReadingAnchor() {
        if (window.scrollY < 40) return null;
        var focalY = Math.round(window.innerHeight * 0.28);
        var scope = document.querySelector('main') || document.querySelector('.nb-wrap') || document.body;
        if (!scope) return null;
        var selector = 'p, li, h1, h2, h3, h4, .nb-fig, .nb-diagram-box, .nb-aside, .nb-card, .nb-slot, .nb-post, .nb-row, tr, figure';
        var nodes = scope.querySelectorAll(selector);
        var best = null;
        var bestScore = Infinity;

        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (el.closest('.nb-bar, .nb-mob-bar, .nb-fs-pill, .nb-toc, .nb-toc-mobile, footer')) continue;
            // If inside an unmatched bilingual fallback block that hides on switch, anchor to its persistent card
            var langBlock = el.closest('[data-lang-block]');
            var target = langBlock ? (langBlock.closest('.nb-sect, .nb-module, section') || langBlock.parentElement) : el;
            if (!target) continue;
            var r = target.getBoundingClientRect();
            if (r.height < 8 || r.bottom <= 0 || r.top >= window.innerHeight) continue;

            var score;
            if (r.top <= focalY && r.bottom >= focalY) {
                // Prefer the most specific (smallest) visible block containing focalY
                score = r.height * 0.001;
            } else {
                score = 1000 + Math.min(Math.abs(r.top - focalY), Math.abs(r.bottom - focalY));
            }
            if (score < bestScore) {
                bestScore = score;
                best = target;
            }
        }
        if (!best) return null;
        var rect = best.getBoundingClientRect();
        var frac = rect.height > 0 ? Math.max(0, Math.min(1, (focalY - rect.top) / rect.height)) : 0;
        var idHost = best.id ? best : best.closest('[id]');
        return {
            el: best,
            fallbackId: idHost ? idHost.id : null,
            frac: frac,
            beforeY: rect.top + frac * rect.height
        };
    }

    function restoreReadingAnchor(anchor) {
        if (!anchor) return;
        var el = anchor.el;
        if (!el || !el.isConnected) {
            el = anchor.fallbackId ? document.getElementById(anchor.fallbackId) : null;
        }
        if (!el) return;
        var r = el.getBoundingClientRect();
        if (r.height < 1) return;
        var afterY = r.top + anchor.frac * r.height;
        var delta = afterY - anchor.beforeY;
        if (Math.abs(delta) > 1) {
            try {
                window.scrollBy({ top: delta, left: 0, behavior: 'instant' });
            } catch (e) {
                window.scrollBy(0, delta);
            }
        }
    }

    function applyLang(lang) {
        var normalized = lang === 'zh' ? 'zh' : 'en';
        var zh = normalized === 'zh';

        document.querySelectorAll('[data-zh]').forEach(function (el) {
            var translation = el.getAttribute(zh ? 'data-zh' : 'data-en');
            if (translation !== null && translation !== '') {
                setTranslatedContent(el, translation);
            }
        });

        document.documentElement.lang = normalized;
        document.documentElement.removeAttribute('data-lang-pending');
        normaliseButtons(zh);
        try { localStorage.setItem('preferred-lang', normalized); } catch (e) { /* private mode */ }
        if (window.nbRefreshLastUpdated) window.nbRefreshLastUpdated();
        window.dispatchEvent(new CustomEvent('nb:langchange', { detail: { lang: normalized } }));
    }

    window.changeLang = function (lang) {
        var normalized = lang === 'zh' ? 'zh' : 'en';
        if (document.readyState === 'complete' && document.documentElement.lang === normalized) return;

        var swap = function () {
            var anchor = captureReadingAnchor();
            applyLang(normalized);
            restoreReadingAnchor(anchor);
        };

        // Do not animate initial load.
        if (document.readyState !== 'complete') { applyLang(normalized); return; }
        if (document.startViewTransition) { document.startViewTransition(swap); return; }

        var wraps = document.querySelectorAll('.nb-wrap');
        if (!wraps.length) { swap(); return; }
        wraps.forEach(function (w) {
            w.style.transition = 'opacity .14s ease';
            w.style.opacity = '0';
        });
        setTimeout(function () {
            swap();
            requestAnimationFrame(function () {
                wraps.forEach(function (w) { w.style.opacity = '1'; });
            });
        }, 140);
    };

    window.toggleLang = function () {
        var next = document.documentElement.lang === 'zh' ? 'en' : 'zh';
        window.changeLang(next);
    };

    var preferred = 'en';
    try { preferred = localStorage.getItem('preferred-lang') || 'en'; } catch (e) { /* private mode */ }
    applyLang(preferred);
})();

/* Site-wide LaTeX math rendering via KaTeX (loaded on demand when math is present).
   Supports $$...$$, \[...\], $...$, and \(...\) across static pages, bilingual swaps,
   and dynamically rendered blog posts via window.nbRenderMath(rootEl). */
(function () {
    var KATEX_CSS = 'https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.css';
    var KATEX_CSS_SRI = 'sha384-WwGtaC6ywCHxA5cstpj/3+xIZvTez8dq2IcBQaXRkenHZ7FVVq1ZROtURwfbtTlG';
    var KATEX_JS = 'https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.js';
    var KATEX_JS_SRI = 'sha384-a1WQdjRj162i159OYq041X6I4K8NenkrI09LlPmiHg0YOb7CR+wJOraXwK9abpnE';
    var AUTORENDER_JS = 'https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/contrib/auto-render.min.js';
    var AUTORENDER_JS_SRI = 'sha384-bjyGPfbij8/NDKJhSGZNP/khQVgtHUE5exjm4Ydllo42FwIgYsdLO2lXGmRBf5Mz';

    var MATH_RE = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^\s$](?:[^$\n]*[^\s$])?\$/;
    var SKIP_TAGS = { SCRIPT: true, NOSCRIPT: true, STYLE: true, TEXTAREA: true, PRE: true, CODE: true, OPTION: true, SVG: true };
    var OPTS = {
        delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '\\[', right: '\\]', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\(', right: '\\)', display: false }
        ],
        throwOnError: false,
        ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option', 'svg']
    };

    var state = 'idle'; // idle | loading | ready | failed
    var pending = [];

    function hasMath(root) {
        if (!root || !document.createTreeWalker) return false;
        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode: function (node) {
                var p = node.parentElement;
                while (p && p !== root) {
                    if (SKIP_TAGS[p.tagName]) return NodeFilter.FILTER_REJECT;
                    p = p.parentElement;
                }
                return MATH_RE.test(node.nodeValue || '') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
            }
        });
        return Boolean(walker.nextNode());
    }

    function flush() {
        if (typeof window.renderMathInElement !== 'function') return;
        var targets = pending.splice(0, pending.length);
        targets.forEach(function (el) {
            if (el && el.isConnected) window.renderMathInElement(el, OPTS);
        });
    }

    function loadScript(src, integrity, onLoad, onError) {
        var s = document.createElement('script');
        s.src = src;
        s.integrity = integrity;
        s.crossOrigin = 'anonymous';
        s.defer = true;
        s.onload = onLoad;
        s.onerror = onError;
        document.head.appendChild(s);
    }

    function ensureKaTeX() {
        if (state === 'ready' || state === 'loading' || state === 'failed') return;
        if (typeof window.renderMathInElement === 'function') {
            state = 'ready';
            flush();
            return;
        }
        state = 'loading';
        if (!document.querySelector('link[data-nb-katex]')) {
            var link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = KATEX_CSS;
            link.integrity = KATEX_CSS_SRI;
            link.crossOrigin = 'anonymous';
            link.setAttribute('data-nb-katex', '');
            document.head.appendChild(link);
        }
        loadScript(KATEX_JS, KATEX_JS_SRI, function () {
            loadScript(AUTORENDER_JS, AUTORENDER_JS_SRI, function () {
                state = 'ready';
                flush();
            }, function () { state = 'failed'; });
        }, function () { state = 'failed'; });
    }

    function renderMath(root) {
        var target = root || document.body;
        if (!target || !hasMath(target)) return;
        if (state === 'ready' && typeof window.renderMathInElement === 'function') {
            window.renderMathInElement(target, OPTS);
            return;
        }
        if (pending.indexOf(target) === -1) pending.push(target);
        ensureKaTeX();
    }

    window.nbRenderMath = renderMath;
    window.addEventListener('nb:langchange', function () { renderMath(document.body); });
    renderMath(document.body);
})();

/* Lightweight page-visit ping (centralised so every page reports its full path). */
(function () {
    var page = window.location.pathname.replace(/^\/+/, '') || 'index.html';
    var payload = {
        page: page,
        referrer: document.referrer || 'direct',
        screen_resolution: window.screen.width + 'x' + window.screen.height,
        language: navigator.language || 'unknown'
    };

    fetch('https://luozichen.pythonanywhere.com/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    }).catch(function () { /* analytics offline */ });
})();
