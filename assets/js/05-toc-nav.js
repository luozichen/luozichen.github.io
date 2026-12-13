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

        cleanup = function () {
            removeEventListener('scroll', schedule);
            removeEventListener('resize', schedule);
        };
    }

    initTocSpy();
    window.addEventListener('nb:navigate', initTocSpy);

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
