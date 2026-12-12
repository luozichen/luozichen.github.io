/* Browser fullscreen toggle + Presenter mode (fullscreen + chrome-free view).
   - Fullscreen (`is-fullscreen`): toggles browser fullscreen while keeping the nav rail/menu bar.
   - Presenter (`is-presenting`): enters fullscreen (where supported) and hides the rail,
     mobile bar, and views/like dock, showing only the subtle top-right presentation pill. */
(function () {
    var root = document.documentElement;
    var fsSupported = Boolean(
        (document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
        (root.requestFullscreen || root.webkitRequestFullscreen)
    );
    if (!fsSupported) {
        root.classList.add('nb-no-fs');
    }

    /* Presenter mode temporarily disabled:
    var presenting = false;
    var prevFs = false;
    */

    function isFs() {
        return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    }

    function enterFs() {
        if (!fsSupported || isFs()) return;
        try {
            var req = root.requestFullscreen || root.webkitRequestFullscreen;
            if (req) {
                var res = req.call(root);
                if (res && res.catch) res.catch(function () {});
            }
        } catch (e) { /* fullscreen blocked */ }
    }

    function exitFs() {
        if (!fsSupported || !isFs()) return;
        try {
            var exit = document.exitFullscreen || document.webkitExitFullscreen;
            if (exit) {
                var res = exit.call(document);
                if (res && res.catch) res.catch(function () {});
            }
        } catch (e) { /* fullscreen blocked */ }
    }

    function syncUI() {
        var fsOn = isFs();
        root.classList.toggle('is-fullscreen', fsOn);
        /* Presenter mode temporarily disabled:
        root.classList.toggle('is-presenting', presenting);
        if (presenting && window.closeRail) window.closeRail();
        */

        var zh = root.lang === 'zh';

        // Fullscreen buttons
        var fsLabel = zh
            ? (fsOn ? '\u9000\u51fa\u5168\u5c4f' : '\u8fdb\u5165\u5168\u5c4f')
            : (fsOn ? 'Exit fullscreen' : 'Enter fullscreen');
        var fsShort = zh
            ? (fsOn ? '\u9000\u51fa\u5168\u5c4f' : '\u5168\u5c4f\u663e\u793a')
            : (fsOn ? 'Exit fullscreen' : 'Fullscreen');
        document.querySelectorAll('[data-fs-toggle]').forEach(function (b) {
            b.setAttribute('aria-pressed', String(fsOn));
            b.setAttribute('aria-label', fsLabel);
            b.setAttribute('title', fsLabel);
        });
        document.querySelectorAll('[data-fs-label]').forEach(function (el) {
            el.textContent = fsShort;
        });

        /* Presenter mode temporarily disabled:
        // Presenter buttons
        var prLabel = zh
            ? (presenting ? '\u9000\u51fa\u6f14\u793a\u6a21\u5f0f' : '\u8fdb\u5165\u6f14\u793a\u6a21\u5f0f')
            : (presenting ? 'Exit presenter mode' : 'Enter presenter mode');
        var prShort = zh
            ? (presenting ? '\u9000\u51fa\u6f14\u793a' : '\u6f14\u793a\u6a21\u5f0f')
            : (presenting ? 'Exit presenter' : 'Presenter');
        document.querySelectorAll('[data-present-toggle]').forEach(function (b) {
            b.setAttribute('aria-pressed', String(presenting));
            b.setAttribute('aria-label', prLabel);
            b.setAttribute('title', prLabel);
        });
        document.querySelectorAll('[data-present-label]').forEach(function (el) {
            el.textContent = prShort;
        });
        */
    }

    window.toggleFullscreen = function () {
        if (!fsSupported) return;
        if (isFs()) exitFs();
        else enterFs();
    };

    /* Presenter mode temporarily disabled:
    window.togglePresenter = function () {
        if (presenting) {
            presenting = false;
            exitFs();
        } else {
            presenting = true;
            enterFs();
        }
        syncUI();
    };
    */

    function onFsChange() {
        /* Presenter mode temporarily disabled:
        var nowFs = isFs();
        // Exiting browser fullscreen (e.g. via Esc) also exits presenter mode
        if (prevFs && !nowFs && presenting) {
            presenting = false;
        }
        prevFs = nowFs;
        */
        syncUI();
    }

    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    /* Presenter mode temporarily disabled:
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && presenting && !isFs()) {
            presenting = false;
            syncUI();
        }
    });
    */
    window.addEventListener('nb:langchange', syncUI);

    /* prevFs = isFs(); */
    syncUI();
})();
