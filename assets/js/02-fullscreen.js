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
