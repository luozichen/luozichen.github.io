/* Ephemeral margin/page annotation pen for notebooks & blog posts.
   Zero DOM overhead until activated; strokes scroll with the page as crisp SVG paths
   and vanish cleanly on refresh or navigation. */
(function () {
    var SVG_NS = 'http://www.w3.org/2000/svg';
    var cleanup = null;

    function initDraw() {
        if (cleanup) { cleanup(); cleanup = null; }
        var dock = document.querySelector('.nb-draw-dock');
        if (!dock) return;

        var toggleBtn = dock.querySelector('[data-draw-toggle]');
        var undoBtn = dock.querySelector('[data-draw-undo]');
        var clearBtn = dock.querySelector('[data-draw-clear]');
        var colorBtns = Array.prototype.slice.call(dock.querySelectorAll('[data-draw-color]'));
        if (!toggleBtn) return;

        var active = false;
        var drawing = false;
        var ink = 'var(--nb-ink-red)';
        var layer = null;
        var strokes = [];
        var pts = [];
        var currentPath = null;
        var ro = null;

        function syncLayerSize() {
            if (!layer) return;
            var h = Math.max(
                document.documentElement.scrollHeight,
                document.body ? document.body.scrollHeight : 0,
                window.innerHeight
            );
            layer.style.height = h + 'px';
            layer.setAttribute('height', String(h));
        }

        function ensureLayer() {
            if (layer) return layer;
            layer = document.createElementNS(SVG_NS, 'svg');
            layer.setAttribute('class', 'nb-draw-layer');
            layer.setAttribute('aria-hidden', 'true');
            document.body.appendChild(layer);
            syncLayerSize();
            if (typeof ResizeObserver === 'function') {
                ro = new ResizeObserver(syncLayerSize);
                ro.observe(document.documentElement);
            }
            return layer;
        }

        function updateControls() {
            var hasStrokes = strokes.length > 0;
            if (undoBtn) undoBtn.disabled = !hasStrokes;
            if (clearBtn) clearBtn.disabled = !hasStrokes;
            dock.classList.toggle('is-open', active);
            dock.classList.toggle('has-ink', hasStrokes);
            toggleBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
            var lbl = toggleBtn.querySelector('[data-draw-label]');
            if (lbl) {
                var isZh = document.documentElement.lang === 'zh';
                lbl.textContent = active
                    ? (isZh ? '绘图中' : 'Drawing')
                    : (isZh ? '画笔' : 'Draw');
            }
        }

        function setActive(next) {
            active = Boolean(next);
            if (active) ensureLayer();
            document.documentElement.classList.toggle('nb-drawing', active);
            if (layer) layer.classList.toggle('is-active', active);
            updateControls();
        }

        function pointsToPath(list) {
            if (!list.length) return '';
            if (list.length === 1) {
                var p = list[0];
                return 'M' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ' L' + (p[0] + 0.1).toFixed(1) + ' ' + p[1].toFixed(1);
            }
            var d = 'M' + list[0][0].toFixed(1) + ' ' + list[0][1].toFixed(1);
            for (var i = 1; i < list.length - 1; i++) {
                var mx = (list[i][0] + list[i + 1][0]) * 0.5;
                var my = (list[i][1] + list[i + 1][1]) * 0.5;
                d += ' Q' + list[i][0].toFixed(1) + ' ' + list[i][1].toFixed(1) + ' ' + mx.toFixed(1) + ' ' + my.toFixed(1);
            }
            var last = list[list.length - 1];
            d += ' L' + last[0].toFixed(1) + ' ' + last[1].toFixed(1);
            return d;
        }

        function undo() {
            if (!strokes.length) return;
            var el = strokes.pop();
            if (el && el.parentNode) el.parentNode.removeChild(el);
            updateControls();
        }

        function clearAll() {
            while (strokes.length) {
                var el = strokes.pop();
                if (el && el.parentNode) el.parentNode.removeChild(el);
            }
            updateControls();
        }

        function onPointerDown(e) {
            if (!active || e.button !== 0) return;
            if (e.target && e.target.closest && e.target.closest('.nb-draw-dock')) return;
            ensureLayer();
            syncLayerSize();
            drawing = true;
            pts = [[e.pageX, e.pageY]];
            currentPath = document.createElementNS(SVG_NS, 'path');
            currentPath.setAttribute('fill', 'none');
            currentPath.setAttribute('stroke', ink);
            currentPath.setAttribute('stroke-width', '2.2');
            currentPath.setAttribute('stroke-linecap', 'round');
            currentPath.setAttribute('stroke-linejoin', 'round');
            currentPath.setAttribute('d', pointsToPath(pts));
            layer.appendChild(currentPath);
            strokes.push(currentPath);
            updateControls();
        }

        function onPointerMove(e) {
            if (!drawing || !currentPath) return;
            var prev = pts[pts.length - 1];
            var dx = e.pageX - prev[0];
            var dy = e.pageY - prev[1];
            if (dx * dx + dy * dy < 4) return;
            pts.push([e.pageX, e.pageY]);
            currentPath.setAttribute('d', pointsToPath(pts));
        }

        function onPointerUp() {
            if (!drawing) return;
            drawing = false;
            currentPath = null;
            pts = [];
        }

        function onKeyDown(e) {
            if (!active) return;
            if (e.key === 'Escape') {
                setActive(false);
            } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                undo();
            }
        }

        function onToggle() { setActive(!active); }
        function onColorClick(e) {
            var btn = e.currentTarget;
            ink = btn.getAttribute('data-draw-color') || ink;
            colorBtns.forEach(function (b) { b.classList.toggle('is-on', b === btn); });
        }

        toggleBtn.addEventListener('click', onToggle);
        if (undoBtn) undoBtn.addEventListener('click', undo);
        if (clearBtn) clearBtn.addEventListener('click', clearAll);
        colorBtns.forEach(function (b) { b.addEventListener('click', onColorClick); });
        window.addEventListener('pointerdown', onPointerDown);
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerUp);
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('resize', syncLayerSize, { passive: true });
        window.addEventListener('nb:langchange', updateControls);
        updateControls();

        cleanup = function () {
            setActive(false);
            toggleBtn.removeEventListener('click', onToggle);
            if (undoBtn) undoBtn.removeEventListener('click', undo);
            if (clearBtn) clearBtn.removeEventListener('click', clearAll);
            colorBtns.forEach(function (b) { b.removeEventListener('click', onColorClick); });
            window.removeEventListener('pointerdown', onPointerDown);
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            window.removeEventListener('pointercancel', onPointerUp);
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('resize', syncLayerSize);
            window.removeEventListener('nb:langchange', updateControls);
            if (ro) { ro.disconnect(); ro = null; }
            if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
            layer = null;
            strokes = [];
        };
    }

    initDraw();
    window.addEventListener('nb:navigate', initDraw);
})();
