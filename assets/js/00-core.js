/* Shared frontend utilities exposed on window.nb for site and page modules. */
(function () {
    var API_BASE = 'https://luozichen.pythonanywhere.com';
    var SITE_ROOT = (function () {
        var link = document.querySelector('link[href*="assets/site.css"]');
        if (link) {
            try {
                var cssUrl = new URL(link.getAttribute('href'), location.href);
                return new URL('../', cssUrl).href;
            } catch (e) { /* fall through */ }
        }
        return location.origin + '/';
    })();

    function isZh() {
        return document.documentElement.lang === 'zh';
    }

    function lang() {
        return isZh() ? 'zh' : 'en';
    }

    function fetchWithTimeout(url, options, ms) {
        if (typeof AbortController === 'undefined') return fetch(url, options);
        var ctrl = new AbortController();
        var timer = setTimeout(function () { ctrl.abort(); }, ms || 12000);
        var opts = Object.assign({}, options, { signal: ctrl.signal });
        return fetch(url, opts).finally(function () { clearTimeout(timer); });
    }

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    window.nb = {
        API_BASE: API_BASE,
        SITE_ROOT: SITE_ROOT,
        isZh: isZh,
        lang: lang,
        fetchWithTimeout: fetchWithTimeout,
        el: el
    };
})();
