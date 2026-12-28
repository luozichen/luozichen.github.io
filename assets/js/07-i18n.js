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

    var sharedParser = null;
    function setTranslatedContent(el, text) {
        if (!text.includes('<') && !text.includes('&')) {
            el.textContent = text;
            return;
        }
        if (!sharedParser) sharedParser = new DOMParser();
        var parsed = sharedParser.parseFromString(text, 'text/html');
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
            if (el.closest('.nb-bar, .nb-mob-bar, .nb-top-controls, .nb-fs-pill, .nb-toc, .nb-toc-mobile, footer')) continue;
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

    function applyLang(lang, persist, root) {
        var normalized = lang === 'zh' ? 'zh' : 'en';
        var zh = normalized === 'zh';
        var scope = root || document;

        scope.querySelectorAll('[data-zh]').forEach(function (el) {
            var translation = el.getAttribute(zh ? 'data-zh' : 'data-en');
            if (translation !== null && translation !== '') {
                setTranslatedContent(el, translation);
            }
        });

        document.documentElement.lang = normalized;
        document.documentElement.removeAttribute('data-lang-pending');
        normaliseButtons(zh);
        if (persist) {
            try { localStorage.setItem('preferred-lang', normalized); } catch (e) { /* private mode */ }
        }
        if (window.nbRefreshLastUpdated) window.nbRefreshLastUpdated();
        window.dispatchEvent(new CustomEvent('nb:langchange', { detail: { lang: normalized } }));
    }

    function finishMatchingLang(lang) {
        var normalized = lang === 'zh' ? 'zh' : 'en';
        document.documentElement.lang = normalized;
        document.documentElement.removeAttribute('data-lang-pending');
        normaliseButtons(normalized === 'zh');
        if (window.nbRefreshLastUpdated) window.nbRefreshLastUpdated();
    }

    window.nbApplyLangCurrent = function (root, sourceLang) {
        var cur = document.documentElement.lang === 'zh' ? 'zh' : 'en';
        var src = sourceLang === 'zh' ? 'zh' : 'en';
        if (sourceLang && src === cur) {
            finishMatchingLang(cur);
            return;
        }
        applyLang(cur, false, root || null);
    };

    window.changeLang = function (lang) {
        var normalized = lang === 'zh' ? 'zh' : 'en';
        if (document.readyState === 'complete' && document.documentElement.lang === normalized) return;

        var swap = function () {
            var anchor = captureReadingAnchor();
            applyLang(normalized, true);
            restoreReadingAnchor(anchor);
        };

        // Do not animate initial load.
        if (document.readyState !== 'complete') { applyLang(normalized, true); return; }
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

    var ZH_FONT_CSS = 'https://cdn.jsdelivr.net/npm/@fontsource-variable/noto-serif-sc/index.css';
    function ensureZhFont() {
        if (document.querySelector('link[data-nb-zh-font]')) return;
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = ZH_FONT_CSS;
        link.setAttribute('data-nb-zh-font', '');
        document.head.appendChild(link);
    }

    function isSystemZh() {
        var sys = (navigator.languages && navigator.languages[0]) || navigator.language || '';
        return /^zh(?:-|$)/i.test(sys);
    }

    function syncSavedLang() {
        var renderedLang = document.documentElement.getAttribute('data-page-lang') === 'zh' ? 'zh' : (document.documentElement.lang === 'zh' ? 'zh' : 'en');
        // Static Chinese mirrors (*.zh.html) always open in Chinese, already pre-rendered at build time.
        if (document.documentElement.getAttribute('data-page-lang') === 'zh') {
            ensureZhFont();
            finishMatchingLang('zh');
            return;
        }
        var saved = null;
        try { saved = localStorage.getItem('preferred-lang'); } catch (e) { /* private mode */ }
        var preferred = (saved === 'zh' || saved === 'en') ? saved : (isSystemZh() ? 'zh' : 'en');
        if (preferred === 'zh') ensureZhFont();
        if (preferred === renderedLang) {
            finishMatchingLang(preferred);
            return;
        }
        applyLang(preferred, false);
    }
    window.addEventListener('nb:langchange', function () {
        if (document.documentElement.lang === 'zh') ensureZhFont();
    });
    syncSavedLang();
    if (document.prerendering) {
        document.addEventListener('prerenderingchange', syncSavedLang, { once: true });
    }

    // follow the system only until the visitor makes a choice
    window.addEventListener('languagechange', function () {
        if (document.documentElement.getAttribute('data-page-lang') === 'zh') return;
        var saved = null;
        try { saved = localStorage.getItem('preferred-lang'); } catch (e) { /* private mode */ }
        if (saved !== 'zh' && saved !== 'en') syncSavedLang();
    });
})();
