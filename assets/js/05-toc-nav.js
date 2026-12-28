/* Sidebar & mobile TOC scroll-spy: highlights the active section heading while reading. */
(function () {
    var cleanup = null;

    function initTocSpy() {
        if (cleanup) { cleanup(); cleanup = null; }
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

        function setGroupOpen(group, open) {
            if (!group || group.classList.contains('is-leaf')) return;
            group.classList.toggle('is-open', open);
            if (open) group.classList.remove('is-closing');
            var btn = group.querySelector(':scope > .nb-toc-row > .nb-toc-toggle');
            if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        }

        var currentId = null;
        var currentGroupId = null;
        function setActive(id) {
            if (id === currentId) return;
            if (currentId && byId[currentId]) {
                byId[currentId].links.forEach(function (a) {
                    a.classList.remove('is-active');
                    a.removeAttribute('aria-current');
                    var li = a.closest('li');
                    if (li) li.classList.remove('is-active-li');
                });
            }
            currentId = id;
            var nextGroupId = null;
            if (currentId && byId[currentId]) {
                byId[currentId].links.forEach(function (a) {
                    a.classList.add('is-active');
                    a.setAttribute('aria-current', 'location');
                    var li = a.closest('li');
                    if (li) li.classList.add('is-active-li');
                    var grp = a.closest('.nb-toc-group');
                    if (grp && !nextGroupId) nextGroupId = grp.getAttribute('data-toc-group');
                });
            }
            if (nextGroupId && nextGroupId !== currentGroupId) {
                document.querySelectorAll('.nb-toc-group').forEach(function (grp) {
                    grp.classList.toggle('has-active', grp.getAttribute('data-toc-group') === nextGroupId);
                });
                currentGroupId = nextGroupId;
            }
        }

        var toggles = Array.prototype.slice.call(document.querySelectorAll('.nb-toc-toggle'));
        var groups = Array.prototype.slice.call(document.querySelectorAll('.nb-toc-group'));
        function onToggleClick(e) {
            var btn = e.currentTarget;
            var grp = btn && btn.closest ? btn.closest('.nb-toc-group') : null;
            if (!grp) return;
            var willOpen = !grp.classList.contains('is-open');
            setGroupOpen(grp, willOpen);
            if (!willOpen) grp.classList.add('is-closing');
        }
        function onGroupLeave(e) {
            e.currentTarget.classList.remove('is-closing');
        }
        toggles.forEach(function (btn) { btn.addEventListener('click', onToggleClick); });
        groups.forEach(function (grp) { grp.addEventListener('pointerleave', onGroupLeave); });

        var queued = false;
        var clickLocked = false;
        var clickLockTimer = null;

        function clearClickLock() {
            clickLocked = false;
            if (clickLockTimer) { clearTimeout(clickLockTimer); clickLockTimer = null; }
        }

        function lockClickScroll() {
            clickLocked = true;
            if (clickLockTimer) clearTimeout(clickLockTimer);
            clickLockTimer = setTimeout(clearClickLock, 900);
        }

        function update() {
            queued = false;
            if (clickLocked) return;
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
            if (clickLocked) {
                if (clickLockTimer) clearTimeout(clickLockTimer);
                clickLockTimer = setTimeout(clearClickLock, 140);
                return;
            }
            if (queued) return;
            queued = true;
            requestAnimationFrame(update);
        }

        addEventListener('scroll', schedule, { passive: true });
        addEventListener('scrollend', clearClickLock, { passive: true });
        addEventListener('resize', schedule, { passive: true });
        links.forEach(function (a) {
            a.addEventListener('click', function () {
                var id = a.getAttribute('href').slice(1);
                if (byId[id]) {
                    lockClickScroll();
                    setActive(id);
                }
                if (a.classList.contains('is-sub')) {
                    setGroupOpen(a.closest('.nb-toc-group'), true);
                }
                var details = a.closest('details.nb-toc-mobile');
                if (details) details.open = false;
            });
        });
        update();

        cleanup = function () {
            clearClickLock();
            removeEventListener('scroll', schedule);
            removeEventListener('scrollend', clearClickLock);
            removeEventListener('resize', schedule);
            toggles.forEach(function (btn) { btn.removeEventListener('click', onToggleClick); });
            groups.forEach(function (grp) { grp.removeEventListener('pointerleave', onGroupLeave); });
        };
    }

    initTocSpy();
    window.addEventListener('nb:navigate', initTocSpy);

    /* Copyable fenced code / textbox blocks */
    document.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('button[data-copy-code]') : null;
        if (!btn) return;
        var box = btn.closest('.nb-codebox');
        var code = box ? box.querySelector('pre code') : null;
        if (!code || !navigator.clipboard || !navigator.clipboard.writeText) return;
        navigator.clipboard.writeText(code.textContent || '').then(function () {
            var isZh = document.documentElement.lang === 'zh';
            btn.textContent = isZh ? '已复制' : 'Copied';
            btn.classList.add('is-copied');
            clearTimeout(btn._nbCopyTimer);
            btn._nbCopyTimer = setTimeout(function () {
                var zhNow = document.documentElement.lang === 'zh';
                btn.textContent = zhNow ? (btn.getAttribute('data-zh') || '复制') : (btn.getAttribute('data-en') || 'Copy');
                btn.classList.remove('is-copied');
            }, 1500);
        }).catch(function () { /* ignore */ });
    });

    /* Copyable section heading anchors (#) */
    document.addEventListener('click', function (e) {
        var a = e.target && e.target.closest ? e.target.closest('a[data-anchor-copy]') : null;
        if (!a) return;
        var hash = a.getAttribute('href') || '';
        if (!hash.startsWith('#')) return;
        var url = location.origin + location.pathname + hash;
        try { history.replaceState(null, '', hash); } catch (err) { /* ignore */ }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(function () {
                a.textContent = '\u2713';
                a.classList.add('is-copied');
                clearTimeout(a._nbCopyTimer);
                a._nbCopyTimer = setTimeout(function () {
                    a.textContent = '#';
                    a.classList.remove('is-copied');
                }, 1400);
            }).catch(function () { /* ignore */ });
        }
    });
})();

/* Hover prefetch fallback for browsers without Speculation Rules prerendering (Safari/Firefox). */
(function () {
    if (typeof HTMLScriptElement !== 'undefined' && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
        return;
    }
    var prefetched = Object.create(null);

    function prefetchUrl(href) {
        if (!href || prefetched[href]) return;
        prefetched[href] = true;
        var link = document.createElement('link');
        link.rel = 'prefetch';
        link.href = href;
        link.as = 'document';
        document.head.appendChild(link);
    }

    document.addEventListener('pointerenter', function (e) {
        var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
        if (a.origin !== location.origin) return;
        var raw = a.getAttribute('href') || '';
        if (!raw || raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:')) return;
        var clean = a.origin + a.pathname;
        if (clean === location.origin + location.pathname || a.pathname.indexOf('/articles/') === 0) return;
        prefetchUrl(clean);
    }, true);
})();
