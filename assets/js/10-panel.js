/* Lazy-load the panel module on triple-click to keep site.js lean. */
(function () {
    var PANEL_VER = '{{PANEL_VER}}';
    var loading = false;
    var clicks = 0;
    var resetTimer = null;

    window.openPrivatePanel = function () {
        if (typeof window.closeRail === 'function') window.closeRail();
        if (loading) return;
        loading = true;
        var s = document.createElement('script');
        s.src = window.nb.SITE_ROOT + 'assets/panel.js' + (PANEL_VER ? '?v=' + PANEL_VER : '');
        s.onload = function () {
            loading = false;
            if (window.openPrivatePanel && window.openPrivatePanel !== stub) {
                window.openPrivatePanel();
            }
        };
        s.onerror = function () {
            loading = false;
            s.remove();
        };
        document.head.appendChild(s);
    };
    var stub = window.openPrivatePanel;

    document.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('[data-lock-trigger]') : null;
        if (!btn) return;
        clicks += 1;
        clearTimeout(resetTimer);
        if (clicks >= 3) {
            clicks = 0;
            if (typeof window.openPrivatePanel === 'function') window.openPrivatePanel();
            return;
        }
        resetTimer = setTimeout(function () { clicks = 0; }, 1200);
    });
})();
