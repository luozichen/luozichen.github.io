/* Bilingual client-side search command palette (Cmd/Ctrl+K or /).
   Lazily loads assets/search-index.json on first open; zero impact on initial page load. */
(function () {
    var indexData = null;
    var indexPromise = null;
    var backdrop = null;
    var inputEl = null;
    var listEl = null;
    var countEl = null;
    var results = [];
    var activeIdx = 0;
    var prevFocus = null;

    var KIND_LABELS = {
        page: { en: 'Page', zh: '页面' },
        cshine: { en: 'CSHINE', zh: 'CSHINE' },
        note: { en: 'Note', zh: '笔记' },
        blog: { en: 'Blog', zh: '微博客' },
        ml: { en: 'ML', zh: '机器学习' },
        running: { en: 'Running', zh: '跑步' }
    };

    function isZh() {
        return window.nb && window.nb.isZh ? window.nb.isZh() : document.documentElement.lang === 'zh';
    }

    function isZhMirrorPage() {
        return document.documentElement.hasAttribute('data-page-lang') || /\.zh\.html$/i.test(location.pathname);
    }

    function getAssetBase() {
        var link = document.querySelector('link[href*="assets/site.css"]');
        if (link) {
            try {
                var cssUrl = new URL(link.getAttribute('href'), location.href);
                return {
                    indexUrl: new URL('search-index.json', cssUrl).href,
                    siteRoot: new URL('../', cssUrl).href
                };
            } catch (e) { /* fall through */ }
        }
        return {
            indexUrl: new URL('/assets/search-index.json', location.origin).href,
            siteRoot: location.origin + '/'
        };
    }

    function loadIndex() {
        if (indexData) return Promise.resolve(indexData);
        if (indexPromise) return indexPromise;
        var base = getAssetBase();
        indexPromise = fetch(base.indexUrl)
            .then(function (r) {
                if (!r.ok) throw new Error('search index fetch failed');
                return r.json();
            })
            .then(function (data) {
                indexData = Array.isArray(data) ? data : [];
                return indexData;
            })
            .catch(function () {
                indexPromise = null;
                return null;
            });
        return indexPromise;
    }

    function createSearchSvg() {
        var NS = 'http://www.w3.org/2000/svg';
        var svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('class', 'nb-search-ico');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.8');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        var c = document.createElementNS(NS, 'circle');
        c.setAttribute('cx', '11');
        c.setAttribute('cy', '11');
        c.setAttribute('r', '7');
        var p = document.createElementNS(NS, 'path');
        p.setAttribute('d', 'M20 20l-3.5-3.5');
        svg.appendChild(c);
        svg.appendChild(p);
        return svg;
    }

    function appendHighlighted(parent, text, tokens) {
        if (!text) return;
        if (!tokens.length) {
            parent.appendChild(document.createTextNode(text));
            return;
        }
        var lower = text.toLowerCase();
        var ranges = [];
        for (var i = 0; i < tokens.length; i++) {
            var tok = tokens[i];
            if (!tok) continue;
            var pos = lower.indexOf(tok);
            while (pos !== -1) {
                ranges.push([pos, pos + tok.length]);
                pos = lower.indexOf(tok, pos + tok.length);
            }
        }
        if (!ranges.length) {
            parent.appendChild(document.createTextNode(text));
            return;
        }
        ranges.sort(function (a, b) { return a[0] - b[0]; });
        var merged = [ranges[0]];
        for (var j = 1; j < ranges.length; j++) {
            var last = merged[merged.length - 1];
            if (ranges[j][0] <= last[1]) {
                if (ranges[j][1] > last[1]) last[1] = ranges[j][1];
            } else {
                merged.push(ranges[j]);
            }
        }
        var cursor = 0;
        for (var k = 0; k < merged.length; k++) {
            var start = merged[k][0];
            var end = merged[k][1];
            if (start > cursor) {
                parent.appendChild(document.createTextNode(text.slice(cursor, start)));
            }
            var mark = document.createElement('mark');
            mark.textContent = text.slice(start, end);
            parent.appendChild(mark);
            cursor = end;
        }
        if (cursor < text.length) {
            parent.appendChild(document.createTextNode(text.slice(cursor)));
        }
    }

    function scoreItem(item, tokens, zh) {
        var titlePrimary = (zh ? item.tz : item.te) || '';
        var titleAlt = (zh ? item.te : item.tz) || '';
        var snipPrimary = (zh ? item.sz : item.se) || '';
        var snipAlt = (zh ? item.se : item.sz) || '';
        var tags = item.g || '';

        var t1 = titlePrimary.toLowerCase();
        var t2 = titleAlt.toLowerCase();
        var s1 = snipPrimary.toLowerCase();
        var s2 = snipAlt.toLowerCase();
        var g = tags.toLowerCase();

        var total = 0;
        for (var i = 0; i < tokens.length; i++) {
            var tok = tokens[i];
            var best = 0;
            if (t1.indexOf(tok) === 0) best = Math.max(best, 14);
            else if (t1.indexOf(tok) !== -1) best = Math.max(best, 10);
            if (t2.indexOf(tok) !== -1) best = Math.max(best, 8);
            if (g.indexOf(tok) !== -1) best = Math.max(best, 6);
            if (s1.indexOf(tok) !== -1) best = Math.max(best, 4);
            if (s2.indexOf(tok) !== -1) best = Math.max(best, 3);
            if (best === 0) return 0;
            total += best;
        }
        if (item.k === 'page') total += 1.5;
        return total;
    }

    function resolveItemUrl(item) {
        var raw = isZhMirrorPage() ? (item.uz || item.u) : (item.u || item.uz);
        if (!raw) return null;
        try {
            var url = new URL(raw, getAssetBase().siteRoot);
            if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
            return url.href;
        } catch (e) {
            return null;
        }
    }

    function navigateTo(item) {
        var href = resolveItemUrl(item);
        closeSearch();
        if (!href) return;
        var parsed = new URL(href);
        if (parsed.origin !== location.origin) {
            window.open(href, '_blank', 'noopener,noreferrer');
            return;
        }
        if (parsed.pathname === location.pathname && parsed.hash) {
            location.hash = parsed.hash;
            return;
        }
        location.href = href;
    }

    function syncActiveRow() {
        if (!listEl) return;
        var rows = listEl.querySelectorAll('.nb-search-item');
        for (var i = 0; i < rows.length; i++) {
            var on = i === activeIdx;
            rows[i].classList.toggle('is-active', on);
            rows[i].setAttribute('aria-selected', String(on));
            if (on && rows[i].scrollIntoView) {
                rows[i].scrollIntoView({ block: 'nearest' });
            }
        }
    }

    function renderResults(query) {
        if (!listEl) return;
        var zh = isZh();
        var trimmed = (query || '').trim();
        var tokens = trimmed ? trimmed.toLowerCase().split(/\s+/).filter(Boolean) : [];

        if (!indexData) {
            var msg = document.createElement('li');
            msg.className = 'nb-search-empty';
            msg.textContent = zh ? '正在加载搜索索引…' : 'Loading search index…';
            listEl.replaceChildren(msg);
            if (countEl) countEl.textContent = '';
            return;
        }

        if (!tokens.length) {
            results = indexData.filter(function (it) { return it.k === 'page'; });
        } else {
            var scored = [];
            for (var i = 0; i < indexData.length; i++) {
                var sc = scoreItem(indexData[i], tokens, zh);
                if (sc > 0) scored.push({ item: indexData[i], score: sc });
            }
            scored.sort(function (a, b) { return b.score - a.score; });
            results = scored.slice(0, 14).map(function (x) { return x.item; });
        }

        activeIdx = 0;
        if (!results.length) {
            var empty = document.createElement('li');
            empty.className = 'nb-search-empty';
            empty.textContent = zh ? '没有找到匹配内容' : 'No matching results';
            listEl.replaceChildren(empty);
            if (countEl) countEl.textContent = zh ? '0 条结果' : '0 results';
            return;
        }

        var frag = document.createDocumentFragment();
        results.forEach(function (item, idx) {
            var li = document.createElement('li');
            li.setAttribute('role', 'presentation');

            var a = document.createElement('a');
            a.className = 'nb-search-item' + (idx === 0 ? ' is-active' : '');
            a.setAttribute('role', 'option');
            a.setAttribute('aria-selected', String(idx === 0));
            var href = resolveItemUrl(item);
            if (href) a.href = href;

            var row = document.createElement('div');
            row.className = 'nb-search-row';

            var titleEl = document.createElement('span');
            titleEl.className = 'nb-search-title';
            appendHighlighted(titleEl, (zh ? item.tz : item.te) || item.te || '', tokens);
            row.appendChild(titleEl);

            var kindMeta = KIND_LABELS[item.k] || { en: item.k, zh: item.k };
            var kindEl = document.createElement('span');
            kindEl.className = 'nb-search-kind';
            kindEl.textContent = zh ? kindMeta.zh : kindMeta.en;
            row.appendChild(kindEl);

            a.appendChild(row);

            var snipText = (zh ? item.sz : item.se) || item.se || item.sz || '';
            if (snipText) {
                var snipEl = document.createElement('div');
                snipEl.className = 'nb-search-snip';
                appendHighlighted(snipEl, snipText, tokens);
                a.appendChild(snipEl);
            }

            a.addEventListener('mouseenter', function () {
                activeIdx = idx;
                syncActiveRow();
            });
            a.addEventListener('click', function (e) {
                e.preventDefault();
                navigateTo(item);
            });

            li.appendChild(a);
            frag.appendChild(li);
        });

        listEl.replaceChildren(frag);
        if (countEl) {
            countEl.textContent = trimmed
                ? (zh ? results.length + ' 条结果' : results.length + (results.length === 1 ? ' result' : ' results'))
                : (zh ? '快捷跳转' : 'Quick jump');
        }
    }

    function ensureModal() {
        if (backdrop) return;
        backdrop = document.createElement('div');
        backdrop.className = 'nb-search-backdrop no-print';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-label', 'Search site');

        var dialog = document.createElement('div');
        dialog.className = 'nb-search-dialog';

        var head = document.createElement('div');
        head.className = 'nb-search-head';
        head.appendChild(createSearchSvg());

        inputEl = document.createElement('input');
        inputEl.type = 'search';
        inputEl.className = 'nb-search-input';
        inputEl.autocomplete = 'off';
        inputEl.spellcheck = false;
        inputEl.setAttribute('aria-label', 'Search');
        head.appendChild(inputEl);

        var escKbd = document.createElement('kbd');
        escKbd.className = 'nb-search-kbd';
        escKbd.textContent = 'ESC';
        head.appendChild(escKbd);

        listEl = document.createElement('ul');
        listEl.className = 'nb-search-list';
        listEl.setAttribute('role', 'listbox');

        var foot = document.createElement('div');
        foot.className = 'nb-search-foot';

        var hints = document.createElement('span');
        hints.className = 'nb-search-hints';
        hints.textContent = '\u2191\u2193  \u21b5  ESC';
        foot.appendChild(hints);

        countEl = document.createElement('span');
        foot.appendChild(countEl);

        dialog.appendChild(head);
        dialog.appendChild(listEl);
        dialog.appendChild(foot);
        backdrop.appendChild(dialog);
        document.body.appendChild(backdrop);

        backdrop.addEventListener('click', function (e) {
            if (e.target === backdrop) closeSearch();
        });

        inputEl.addEventListener('input', function () {
            renderResults(inputEl.value);
        });

        inputEl.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (results.length) {
                    activeIdx = (activeIdx + 1) % results.length;
                    syncActiveRow();
                }
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (results.length) {
                    activeIdx = (activeIdx - 1 + results.length) % results.length;
                    syncActiveRow();
                }
            } else if (e.key === 'Enter') {
                if (results[activeIdx]) {
                    e.preventDefault();
                    navigateTo(results[activeIdx]);
                }
            } else if (e.key === 'Escape') {
                e.preventDefault();
                closeSearch();
            }
        });
    }

    function openSearch() {
        ensureModal();
        prevFocus = document.activeElement;
        var zh = isZh();
        inputEl.placeholder = zh ? '搜索笔记、CSHINE、博客、ML…' : 'Search notes, CSHINE, blog, ML…';
        inputEl.value = '';
        void backdrop.offsetWidth;
        backdrop.classList.add('is-open');
        requestAnimationFrame(function () {
            inputEl.focus();
        });
        renderResults('');
        if (!indexData) {
            loadIndex().then(function (data) {
                if (!backdrop.classList.contains('is-open')) return;
                if (!data) {
                    var err = document.createElement('li');
                    err.className = 'nb-search-empty';
                    err.textContent = isZh() ? '搜索索引加载失败' : 'Failed to load search index';
                    listEl.replaceChildren(err);
                    return;
                }
                renderResults(inputEl.value);
            });
        }
    }

    function closeSearch() {
        if (!backdrop || !backdrop.classList.contains('is-open')) return;
        backdrop.classList.remove('is-open');
        if (prevFocus && typeof prevFocus.focus === 'function') {
            prevFocus.focus();
        }
        prevFocus = null;
    }

    window.openSearch = openSearch;
    window.closeSearch = closeSearch;

    document.addEventListener('keydown', function (e) {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            if (backdrop && backdrop.classList.contains('is-open')) closeSearch();
            else openSearch();
            return;
        }
        if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
            var tag = (e.target && e.target.tagName) || '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;
            e.preventDefault();
            openSearch();
        }
    });

    window.addEventListener('nb:navigate', closeSearch);
    window.addEventListener('nb:langchange', function () {
        if (backdrop && backdrop.classList.contains('is-open') && inputEl) {
            inputEl.placeholder = isZh() ? '搜索笔记、CSHINE、博客、ML…' : 'Search notes, CSHINE, blog, ML…';
            renderResults(inputEl.value);
        }
    });
})();
