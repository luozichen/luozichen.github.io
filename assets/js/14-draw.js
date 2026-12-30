/* Persistent per-page notebook annotation pen & highlighter.
   Zero DOM overhead until activated or saved strokes exist for the page;
   strokes scroll with the page as crisp SVG paths and persist in localStorage per page. */
(function () {
    var SVG_NS = 'http://www.w3.org/2000/svg';
    var STORAGE_PREFIX = 'nb-draw:v1:';
    var MAX_STROKES = 200;
    var PEN_PALETTE = [
        { color: 'var(--nb-ink-red)', label: 'Red ink' },
        { color: 'var(--nb-ink-accent)', label: 'Purple ink' },
        { color: 'var(--nb-ink-fg)', label: 'Ink' }
    ];
    var HL_PALETTE = [
        { color: 'var(--nb-hl-yellow)', label: 'Yellow highlighter' },
        { color: 'var(--nb-hl-green)', label: 'Green highlighter' },
        { color: 'var(--nb-hl-pink)', label: 'Pink highlighter' }
    ];
    var cleanup = null;

    function pageStorageKey() {
        var path = (location.pathname || '/').replace(/\.zh\.html$/, '.html');
        return STORAGE_PREFIX + path;
    }

    function readSavedStrokes() {
        try {
            var raw = localStorage.getItem(pageStorageKey());
            if (!raw) return [];
            var parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    function writeSavedStrokes(list) {
        try {
            var key = pageStorageKey();
            if (!list.length) {
                localStorage.removeItem(key);
                return;
            }
            var trimmed = list.length > MAX_STROKES ? list.slice(list.length - MAX_STROKES) : list;
            localStorage.setItem(key, JSON.stringify(trimmed));
        } catch (e) {
            /* ignore quota or private-mode storage errors */
        }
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

    function isRibbonPoints(list) {
        return list && list.length > 0 && list[0].length >= 3;
    }

    function pointsToRibbonPath(list) {
        var n = list.length;
        if (!n) return '';
        if (n === 1) {
            var p0 = list[0];
            var r0 = Math.max(0.5, p0[2] || 1.2);
            return 'M' + (p0[0] - r0).toFixed(1) + ' ' + p0[1].toFixed(1)
                + ' A' + r0.toFixed(2) + ' ' + r0.toFixed(2) + ' 0 1 0 ' + (p0[0] + r0).toFixed(1) + ' ' + p0[1].toFixed(1)
                + ' A' + r0.toFixed(2) + ' ' + r0.toFixed(2) + ' 0 1 0 ' + (p0[0] - r0).toFixed(1) + ' ' + p0[1].toFixed(1) + ' Z';
        }
        var left = new Array(n);
        var right = new Array(n);
        var lastNx = 0;
        var lastNy = 1;
        for (var i = 0; i < n; i++) {
            var prev = list[i > 0 ? i - 1 : i];
            var next = list[i < n - 1 ? i + 1 : i];
            var dx = next[0] - prev[0];
            var dy = next[1] - prev[1];
            var len = Math.hypot(dx, dy);
            var nx, ny;
            if (len > 0.001) {
                nx = -dy / len;
                ny = dx / len;
                lastNx = nx;
                lastNy = ny;
            } else {
                nx = lastNx;
                ny = lastNy;
            }
            var r = Math.max(0.45, list[i][2] || 1.1);
            left[i] = [list[i][0] + nx * r, list[i][1] + ny * r];
            right[i] = [list[i][0] - nx * r, list[i][1] - ny * r];
        }

        var rStart = Math.max(0.45, list[0][2] || 1.1);
        var rEnd = Math.max(0.45, list[n - 1][2] || 1.1);
        var d = 'M' + right[0][0].toFixed(1) + ' ' + right[0][1].toFixed(1)
            + ' A' + rStart.toFixed(2) + ' ' + rStart.toFixed(2) + ' 0 0 0 ' + left[0][0].toFixed(1) + ' ' + left[0][1].toFixed(1);
        for (var j = 1; j < n - 1; j++) {
            var lmx = (left[j][0] + left[j + 1][0]) * 0.5;
            var lmy = (left[j][1] + left[j + 1][1]) * 0.5;
            d += ' Q' + left[j][0].toFixed(1) + ' ' + left[j][1].toFixed(1) + ' ' + lmx.toFixed(1) + ' ' + lmy.toFixed(1);
        }
        d += ' L' + left[n - 1][0].toFixed(1) + ' ' + left[n - 1][1].toFixed(1)
            + ' A' + rEnd.toFixed(2) + ' ' + rEnd.toFixed(2) + ' 0 0 0 ' + right[n - 1][0].toFixed(1) + ' ' + right[n - 1][1].toFixed(1);
        for (var k = n - 2; k > 0; k--) {
            var rmx = (right[k][0] + right[k - 1][0]) * 0.5;
            var rmy = (right[k][1] + right[k - 1][1]) * 0.5;
            d += ' Q' + right[k][0].toFixed(1) + ' ' + right[k][1].toFixed(1) + ' ' + rmx.toFixed(1) + ' ' + rmy.toFixed(1);
        }
        d += ' L' + right[0][0].toFixed(1) + ' ' + right[0][1].toFixed(1) + ' Z';
        return d;
    }

    function createPathEl(rec) {
        var el = document.createElementNS(SVG_NS, 'path');
        var isHl = rec.m === 'hl';
        if (!isHl && isRibbonPoints(rec.p)) {
            el.setAttribute('fill', rec.c);
            el.setAttribute('stroke', 'none');
            el.setAttribute('d', pointsToRibbonPath(rec.p));
            return el;
        }
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke', rec.c);
        el.setAttribute('stroke-width', String(rec.w || (isHl ? 15 : 2.2)));
        el.setAttribute('stroke-linecap', isHl ? 'butt' : 'round');
        el.setAttribute('stroke-linejoin', 'round');
        if (isHl) el.setAttribute('class', 'nb-draw-hl');
        el.setAttribute('d', pointsToPath(rec.p));
        return el;
    }

    function isEditableTarget(target) {
        if (!target) return false;
        var tag = target.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    }

    function initDraw() {
        if (cleanup) { cleanup(); cleanup = null; }
        var dock = document.querySelector('.nb-draw-dock');
        if (!dock) return;

        var toggleBtn = dock.querySelector('[data-draw-toggle]');
        var undoBtn = dock.querySelector('[data-draw-undo]');
        var clearBtn = dock.querySelector('[data-draw-clear]');
        var colorBtns = Array.prototype.slice.call(dock.querySelectorAll('[data-draw-color]'));
        var modeBtns = Array.prototype.slice.call(dock.querySelectorAll('[data-draw-mode]'));
        if (!toggleBtn) return;

        var active = false;
        var drawing = false;
        var activePointerId = null;
        var mode = 'pen';
        var inkByMode = {
            pen: PEN_PALETTE[0].color,
            hl: HL_PALETTE[0].color
        };
        var layer = null;
        var strokes = [];      // [{ el, rec }]
        var redoStack = [];    // [rec]
        var currentRec = null;
        var currentPath = null;
        var lastMoveTime = 0;
        var smoothVel = 0;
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

        function syncPalette() {
            var pal = mode === 'hl' ? HL_PALETTE : PEN_PALETTE;
            var cur = inkByMode[mode];
            colorBtns.forEach(function (b, idx) {
                var item = pal[idx];
                if (!item) return;
                b.setAttribute('data-draw-color', item.color);
                b.style.setProperty('--sw', item.color);
                b.setAttribute('aria-label', item.label);
                b.classList.toggle('is-on', item.color === cur);
            });
            modeBtns.forEach(function (b) {
                var on = b.getAttribute('data-draw-mode') === mode;
                b.classList.toggle('is-on', on);
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
        }

        function persist() {
            writeSavedStrokes(strokes.map(function (s) { return s.rec; }));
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
                if (active) {
                    lbl.textContent = mode === 'hl'
                        ? (isZh ? '荧光笔' : 'Highlight')
                        : (isZh ? '绘图中' : 'Drawing');
                } else {
                    lbl.textContent = isZh ? '画笔' : 'Draw';
                }
            }
        }

        function setMode(nextMode) {
            if (nextMode !== 'pen' && nextMode !== 'hl') return;
            mode = nextMode;
            syncPalette();
            updateControls();
        }

        function setActive(next) {
            active = Boolean(next);
            if (active) ensureLayer();
            document.documentElement.classList.toggle('nb-drawing', active);
            if (layer) {
                layer.classList.toggle('is-active', active);
            }
            updateControls();
        }

        function undo() {
            if (!strokes.length) return;
            var item = strokes.pop();
            if (item && item.el && item.el.parentNode) item.el.parentNode.removeChild(item.el);
            if (item && item.rec) redoStack.push(item.rec);
            persist();
            updateControls();
        }

        function redo() {
            if (!redoStack.length) return;
            ensureLayer();
            var rec = redoStack.pop();
            var el = createPathEl(rec);
            layer.appendChild(el);
            strokes.push({ el: el, rec: rec });
            persist();
            updateControls();
        }

        function clearAll() {
            while (strokes.length) {
                var item = strokes.pop();
                if (item && item.el && item.el.parentNode) item.el.parentNode.removeChild(item.el);
            }
            redoStack = [];
            persist();
            updateControls();
        }

        function restoreSaved() {
            var saved = readSavedStrokes();
            if (!saved.length) return;
            ensureLayer();
            saved.forEach(function (rec) {
                if (!rec || !Array.isArray(rec.p) || !rec.p.length || typeof rec.c !== 'string') return;
                var el = createPathEl(rec);
                layer.appendChild(el);
                strokes.push({ el: el, rec: rec });
            });
            updateControls();
        }

        function onPointerDown(e) {
            if (!active) return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            if (e.target && e.target.closest && e.target.closest('.nb-draw-dock')) return;

            e.preventDefault();
            ensureLayer();
            syncLayerSize();
            drawing = true;
            activePointerId = e.pointerId;
            redoStack = [];
            try { layer.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }

            var isHl = mode === 'hl';
            var width = isHl ? 15 : 2.2;
            var startX = Math.round(e.pageX * 10) / 10;
            var startY = Math.round(e.pageY * 10) / 10;
            lastMoveTime = e.timeStamp || performance.now();
            smoothVel = 0;

            if (isHl) {
                currentRec = {
                    m: mode,
                    c: inkByMode[mode],
                    w: width,
                    p: [[startX, startY]]
                };
            } else {
                var startR = 1.45;
                if (e.pointerType === 'pen' && typeof e.pressure === 'number' && e.pressure > 0 && e.pressure !== 0.5) {
                    startR = Number((0.7 + e.pressure * 1.35).toFixed(2));
                }
                currentRec = {
                    m: mode,
                    c: inkByMode[mode],
                    p: [[startX, startY, startR]]
                };
            }
            currentPath = createPathEl(currentRec);
            layer.appendChild(currentPath);
            strokes.push({ el: currentPath, rec: currentRec });
            updateControls();
        }

        function appendSample(ev, isHl) {
            var pts = currentRec.p;
            var prev = pts[pts.length - 1];
            var x = Math.round(ev.pageX * 10) / 10;
            var y = Math.round(ev.pageY * 10) / 10;
            var dx = x - prev[0];
            var dy = y - prev[1];
            var distSq = dx * dx + dy * dy;
            if (distSq < (isHl ? 4 : 3.2)) return false;

            if (isHl) {
                pts.push([x, y]);
                return true;
            }

            var now = ev.timeStamp || performance.now();
            var dt = Math.max(4, now - lastMoveTime);
            lastMoveTime = now;
            var vel = Math.sqrt(distSq) / dt; // px/ms
            smoothVel = smoothVel * 0.65 + vel * 0.35;

            var minR = 0.55;
            var maxR = 1.85;
            var speedFactor = Math.min(1, smoothVel / 1.35);
            var targetR = maxR - (maxR - minR) * speedFactor;
            if (ev.pointerType === 'pen' && typeof ev.pressure === 'number' && ev.pressure > 0 && ev.pressure !== 0.5) {
                targetR *= (0.65 + ev.pressure * 0.7);
            }
            var prevR = prev[2] || 1.25;
            var r = Math.round((prevR * 0.55 + targetR * 0.45) * 100) / 100;
            pts.push([x, y, Math.max(0.45, Math.min(2.3, r))]);
            return true;
        }

        function onPointerMove(e) {
            if (!drawing || !currentPath || !currentRec) return;
            if (activePointerId !== null && e.pointerId !== activePointerId) return;
            if (e.cancelable) e.preventDefault();
            var isHl = currentRec.m === 'hl';
            var events = (!isHl && typeof e.getCoalescedEvents === 'function') ? e.getCoalescedEvents() : null;
            var changed = false;
            if (events && events.length) {
                for (var i = 0; i < events.length; i++) {
                    if (appendSample(events[i], isHl)) changed = true;
                }
            } else {
                changed = appendSample(e, isHl);
            }
            if (!changed) return;
            currentPath.setAttribute('d', isHl ? pointsToPath(currentRec.p) : pointsToRibbonPath(currentRec.p));
        }

        function onPointerUp(e) {
            if (!drawing) return;
            if (e && activePointerId !== null && e.pointerId !== activePointerId) return;
            if (layer && activePointerId !== null) {
                try { layer.releasePointerCapture(activePointerId); } catch (err) { /* ignore */ }
            }
            if (currentRec && currentPath && currentRec.m !== 'hl' && currentRec.p.length >= 4 && smoothVel > 0.35) {
                var pts = currentRec.p;
                var n = pts.length;
                pts[n - 1][2] = Math.max(0.45, Math.round(pts[n - 1][2] * 0.65 * 100) / 100);
                pts[n - 2][2] = Math.max(0.48, Math.round(pts[n - 2][2] * 0.85 * 100) / 100);
                currentPath.setAttribute('d', pointsToRibbonPath(pts));
            }
            drawing = false;
            activePointerId = null;
            currentPath = null;
            currentRec = null;
            persist();
        }

        function onTouchBlock(e) {
            if (!active) return;
            if (e.target && e.target.closest && e.target.closest('.nb-draw-dock')) return;
            if (e.cancelable) e.preventDefault();
        }

        function onKeyDown(e) {
            if (isEditableTarget(e.target)) return;
            var key = (e.key || '').toLowerCase();
            if (!active) return;

            if (key === 'escape') {
                setActive(false);
            } else if ((e.ctrlKey || e.metaKey) && key === 'z') {
                e.preventDefault();
                if (e.shiftKey) redo();
                else undo();
            } else if ((e.ctrlKey || e.metaKey) && key === 'y') {
                e.preventDefault();
                redo();
            } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
                if (key === 'p') {
                    e.preventDefault();
                    setMode('pen');
                } else if (key === 'h') {
                    e.preventDefault();
                    setMode('hl');
                } else if (key === '1' || key === '2' || key === '3') {
                    var idx = parseInt(key, 10) - 1;
                    if (colorBtns[idx]) colorBtns[idx].click();
                }
            }
        }

        function triggerGlow(el) {
            if (!el) return;
            el.classList.remove('nb-draw-glow');
            void el.offsetWidth;
            el.classList.add('nb-draw-glow');
        }

        function onToggle() {
            setActive(!active);
            triggerGlow(toggleBtn);
        }
        function onModeClick(e) {
            var btn = e.currentTarget;
            var next = btn.getAttribute('data-draw-mode');
            setMode(next);
            if (!active) setActive(true);
            triggerGlow(btn);
            triggerGlow(toggleBtn);
        }
        function onColorClick(e) {
            var btn = e.currentTarget;
            var c = btn.getAttribute('data-draw-color');
            if (c) inkByMode[mode] = c;
            syncPalette();
        }

        toggleBtn.addEventListener('click', onToggle);
        if (undoBtn) undoBtn.addEventListener('click', undo);
        if (clearBtn) clearBtn.addEventListener('click', clearAll);
        modeBtns.forEach(function (b) { b.addEventListener('click', onModeClick); });
        colorBtns.forEach(function (b) { b.addEventListener('click', onColorClick); });
        window.addEventListener('pointerdown', onPointerDown, { passive: false });
        window.addEventListener('pointermove', onPointerMove, { passive: false });
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerUp);
        window.addEventListener('touchstart', onTouchBlock, { passive: false });
        window.addEventListener('touchmove', onTouchBlock, { passive: false });
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('resize', syncLayerSize, { passive: true });
        window.addEventListener('nb:langchange', updateControls);

        syncPalette();
        restoreSaved();
        updateControls();

        cleanup = function () {
            setActive(false);
            toggleBtn.removeEventListener('click', onToggle);
            if (undoBtn) undoBtn.removeEventListener('click', undo);
            if (clearBtn) clearBtn.removeEventListener('click', clearAll);
            modeBtns.forEach(function (b) { b.removeEventListener('click', onModeClick); });
            colorBtns.forEach(function (b) { b.removeEventListener('click', onColorClick); });
            window.removeEventListener('pointerdown', onPointerDown);
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            window.removeEventListener('pointercancel', onPointerUp);
            window.removeEventListener('touchstart', onTouchBlock);
            window.removeEventListener('touchmove', onTouchBlock);
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('resize', syncLayerSize);
            window.removeEventListener('nb:langchange', updateControls);
            if (ro) { ro.disconnect(); ro = null; }
            if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
            layer = null;
            strokes = [];
            redoStack = [];
        };
    }

    initDraw();
    window.addEventListener('nb:navigate', initDraw);
})();
