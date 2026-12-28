/* Site-wide LaTeX math rendering via KaTeX (loaded on demand when math is present).
   Supports $$...$$, \[...\], $...$, and \(...\) across static pages, bilingual swaps,
   and dynamically rendered feed posts via window.nbRenderMath(rootEl). */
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
                    var tag = (p.tagName || '').toUpperCase();
                    if (tag === 'FOREIGNOBJECT') break;
                    if (SKIP_TAGS[tag]) return NodeFilter.FILTER_REJECT;
                    p = p.parentElement;
                }
                return MATH_RE.test(node.nodeValue || '') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
            }
        });
        return Boolean(walker.nextNode());
    }

    function renderTarget(el) {
        if (!el || !el.isConnected) return;
        window.renderMathInElement(el, OPTS);
        var fos = el.querySelectorAll ? el.querySelectorAll('foreignObject') : [];
        for (var i = 0; i < fos.length; i++) {
            window.renderMathInElement(fos[i], OPTS);
        }
    }

    function flush() {
        if (typeof window.renderMathInElement !== 'function') return;
        var targets = pending.splice(0, pending.length);
        targets.forEach(renderTarget);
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
            renderTarget(target);
            return;
        }
        if (pending.indexOf(target) === -1) pending.push(target);
        ensureKaTeX();
    }

    window.nbRenderMath = renderMath;
    window.addEventListener('nb:langchange', function () { renderMath(document.body); });
    renderMath(document.body);
})();
