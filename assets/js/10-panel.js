/* Lazy-load the panel module on first interaction to keep site.js lean. */
(function () {
    var PANEL_VER = '{{PANEL_VER}}';
    var loading = false;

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
})();
