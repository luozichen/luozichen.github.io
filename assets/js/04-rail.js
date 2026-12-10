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
        if (root.classList.contains('is-presenting') && desktopRailMq.matches) return;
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

        function consumeRailKeep() {
            try { sessionStorage.removeItem('nb-rail-keep'); } catch (e) { /* private mode */ }
            if (root.classList.contains('nb-rail-instant')) {
                requestAnimationFrame(function () {
                    requestAnimationFrame(function () {
                        root.classList.remove('nb-rail-instant');
                    });
                });
            }
            syncRailLabels();
        }

        if (document.prerendering) {
            document.addEventListener('prerenderingchange', consumeRailKeep, { once: true });
        } else {
            consumeRailKeep();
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
            if (root.classList.contains('is-presenting')) {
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
            if (!root.classList.contains('is-presenting')) scheduleOpen(0);
        });

        document.addEventListener('pointerleave', function () {
            if (desktopRailMq.matches && !keepingAcrossNav) scheduleClose(180);
        });

        addEventListener('blur', function () {
            if (desktopRailMq.matches && !keepingAcrossNav) window.closeRail();
        });

        // Keyboard accessibility: expand on tabbing into rail, collapse when focus leaves
        rail.addEventListener('focusin', function () {
            if (desktopRailMq.matches && !root.classList.contains('is-presenting')) openRail();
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
        window.addEventListener('nb:navigate', function () {
            keepingAcrossNav = false;
            try { sessionStorage.removeItem('nb-rail-keep'); } catch (e) { /* private mode */ }
            if (!desktopRailMq.matches || root.classList.contains('is-presenting')) {
                window.closeRail();
            }
            syncRailLabels();
        });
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
