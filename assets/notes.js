/* In-site PDF.js viewer for notes.html.
   Fetches each PDF as a blob so /articles/ paths stay out of browser address bars and search indices,
   then lazily loads PDF.js (pinned version with SRI) to render a site-styled reader. */
(function () {
    var PDFJS_VER = '3.11.174';
    var PDFJS_CDN = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@' + PDFJS_VER + '/build/';
    var PDFJS_LIB_URL = PDFJS_CDN + 'pdf.min.js';
    var PDFJS_LIB_SRI = 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e';
    var PDFJS_WORKER_URL = PDFJS_CDN + 'pdf.worker.min.js';
    var PDFJS_WORKER_SRI = 'sha384-SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2';
    var PDFJS_CMAPS_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@' + PDFJS_VER + '/cmaps/';

    var pdfjsPromise = null;
    var workerBlobUrl = null;

    var overlay = null;
    var titleEl = null;
    var stageEl = null;
    var pageInput = null;
    var pageTotalEl = null;
    var prevBtn = null;
    var nextBtn = null;
    var zoomOutBtn = null;
    var zoomResetBtn = null;
    var zoomInBtn = null;
    var invertBtn = null;
    var newTabBtn = null;
    var downloadBtn = null;
    var closeBtn = null;

    var currentPdf = null;
    var currentBlobUrl = null;
    var blobSharedToTab = false;
    var currentDownloadName = 'note.pdf';
    var currentScale = 1.0;
    var baseScale = 1.0;
    var pageSlots = [];
    var pageObserver = null;
    var renderEpoch = 0;
    var prevFocus = null;
    var scrollTick = false;

    function isZh() {
        return window.nb && window.nb.isZh ? window.nb.isZh() : document.documentElement.lang === 'zh';
    }

    function isDarkTheme() {
        var attr = document.documentElement.getAttribute('data-theme');
        if (attr === 'dark') return true;
        if (attr === 'light') return false;
        return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    }

    function isSafeArticleFilename(name) {
        if (typeof name !== 'string' || !name || name.length > 240) return false;
        if (name.indexOf('/') !== -1 || name.indexOf('\\') !== -1 || name.indexOf('..') !== -1) return false;
        if (/[\u0000-\u001f]/.test(name)) return false;
        return /\.(?:dat|pdf)$/i.test(name);
    }

    function svgIcon(paths) {
        var NS = 'http://www.w3.org/2000/svg';
        var svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.85');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        for (var i = 0; i < paths.length; i++) {
            var p = document.createElementNS(NS, 'path');
            p.setAttribute('d', paths[i]);
            svg.appendChild(p);
        }
        return svg;
    }

    function loadPdfJs() {
        if (window.pdfjsLib && workerBlobUrl) return Promise.resolve(window.pdfjsLib);
        if (pdfjsPromise) return pdfjsPromise;

        pdfjsPromise = Promise.all([
            new Promise(function (resolve, reject) {
                if (window.pdfjsLib) { resolve(window.pdfjsLib); return; }
                var s = document.createElement('script');
                s.src = PDFJS_LIB_URL;
                s.integrity = PDFJS_LIB_SRI;
                s.crossOrigin = 'anonymous';
                s.onload = function () {
                    if (window.pdfjsLib) resolve(window.pdfjsLib);
                    else reject(new Error('pdfjsLib missing'));
                };
                s.onerror = function () { reject(new Error('Failed to load PDF.js')); };
                document.head.appendChild(s);
            }),
            fetch(PDFJS_WORKER_URL, { integrity: PDFJS_WORKER_SRI, mode: 'cors' })
                .then(function (r) {
                    if (!r.ok) throw new Error('Worker fetch failed');
                    return r.blob();
                })
                .then(function (blob) {
                    workerBlobUrl = URL.createObjectURL(new Blob([blob], { type: 'text/javascript' }));
                    return workerBlobUrl;
                })
        ]).then(function (res) {
            var lib = res[0];
            lib.GlobalWorkerOptions.workerSrc = res[1];
            return lib;
        }).catch(function (err) {
            pdfjsPromise = null;
            throw err;
        });

        return pdfjsPromise;
    }

    function syncButtonLabels() {
        if (!overlay) return;
        var zh = isZh();
        prevBtn.title = zh ? '上一页' : 'Previous page';
        prevBtn.setAttribute('aria-label', prevBtn.title);
        nextBtn.title = zh ? '下一页' : 'Next page';
        nextBtn.setAttribute('aria-label', nextBtn.title);
        zoomOutBtn.title = zh ? '缩小 (-)' : 'Zoom out (-)';
        zoomOutBtn.setAttribute('aria-label', zoomOutBtn.title);
        zoomResetBtn.title = zh ? '重置缩放 (0)' : 'Reset zoom (0)';
        zoomInBtn.title = zh ? '放大 (+)' : 'Zoom in (+)';
        zoomInBtn.setAttribute('aria-label', zoomInBtn.title);
        invertBtn.title = zh ? '切换护眼深色纸张' : 'Toggle dark paper invert';
        invertBtn.setAttribute('aria-label', invertBtn.title);
        newTabBtn.title = zh ? '在新标签页打开' : 'Open in new tab';
        newTabBtn.setAttribute('aria-label', newTabBtn.title);
        downloadBtn.title = zh ? '下载 PDF' : 'Download PDF';
        downloadBtn.setAttribute('aria-label', downloadBtn.title);
        closeBtn.title = zh ? '关闭 (Esc)' : 'Close (Esc)';
        closeBtn.setAttribute('aria-label', closeBtn.title);
    }

    function ensureOverlay() {
        if (overlay) return;
        overlay = document.createElement('div');
        overlay.className = 'nb-pdf-overlay no-print';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', 'PDF viewer');

        var bar = document.createElement('div');
        bar.className = 'nb-pdf-bar';

        titleEl = document.createElement('div');
        titleEl.className = 'nb-pdf-title';
        bar.appendChild(titleEl);

        var controls = document.createElement('div');
        controls.className = 'nb-pdf-controls';

        prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'nb-pdf-btn';
        prevBtn.appendChild(svgIcon(['M15 18l-6-6 6-6']));
        prevBtn.addEventListener('click', function () { jumpToPage(getCurrentPage() - 1); });

        var pageBox = document.createElement('span');
        pageBox.className = 'nb-pdf-page-box';
        pageInput = document.createElement('input');
        pageInput.type = 'number';
        pageInput.min = '1';
        pageInput.value = '1';
        pageInput.className = 'nb-pdf-page-input';
        pageInput.setAttribute('aria-label', 'Page number');
        pageInput.addEventListener('change', function () {
            var n = parseInt(pageInput.value, 10);
            if (isFinite(n)) jumpToPage(n);
        });
        pageInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                var n = parseInt(pageInput.value, 10);
                if (isFinite(n)) jumpToPage(n);
                pageInput.blur();
            }
        });
        pageTotalEl = document.createElement('span');
        pageTotalEl.textContent = '/ 1';
        pageBox.appendChild(pageInput);
        pageBox.appendChild(pageTotalEl);

        nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'nb-pdf-btn';
        nextBtn.appendChild(svgIcon(['M9 18l6-6-6-6']));
        nextBtn.addEventListener('click', function () { jumpToPage(getCurrentPage() + 1); });

        var sep1 = document.createElement('span');
        sep1.className = 'nb-pdf-sep';
        sep1.setAttribute('aria-hidden', 'true');

        zoomOutBtn = document.createElement('button');
        zoomOutBtn.type = 'button';
        zoomOutBtn.className = 'nb-pdf-btn';
        zoomOutBtn.appendChild(svgIcon(['M5 12h14']));
        zoomOutBtn.addEventListener('click', function () { setZoom(currentScale / 1.2); });

        zoomResetBtn = document.createElement('button');
        zoomResetBtn.type = 'button';
        zoomResetBtn.className = 'nb-pdf-btn nb-pdf-zoom-lbl';
        zoomResetBtn.textContent = '100%';
        zoomResetBtn.addEventListener('click', function () { setZoom(1.0); });

        zoomInBtn = document.createElement('button');
        zoomInBtn.type = 'button';
        zoomInBtn.className = 'nb-pdf-btn';
        zoomInBtn.appendChild(svgIcon(['M12 5v14', 'M5 12h14']));
        zoomInBtn.addEventListener('click', function () { setZoom(currentScale * 1.2); });

        var sep2 = document.createElement('span');
        sep2.className = 'nb-pdf-sep';
        sep2.setAttribute('aria-hidden', 'true');

        invertBtn = document.createElement('button');
        invertBtn.type = 'button';
        invertBtn.className = 'nb-pdf-btn';
        invertBtn.appendChild(svgIcon(['M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.7 6.7 0 0 0 10.7 10.7Z']));
        invertBtn.addEventListener('click', function () {
            var on = overlay.classList.toggle('is-inverted');
            invertBtn.classList.toggle('is-active', on);
            invertBtn.setAttribute('aria-pressed', String(on));
        });

        newTabBtn = document.createElement('button');
        newTabBtn.type = 'button';
        newTabBtn.className = 'nb-pdf-btn';
        newTabBtn.appendChild(svgIcon(['M14 3h7v7', 'M10 14L21 3', 'M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5']));
        newTabBtn.addEventListener('click', function () {
            if (currentBlobUrl) {
                blobSharedToTab = true;
                window.open(currentBlobUrl, '_blank', 'noopener');
            }
        });

        downloadBtn = document.createElement('button');
        downloadBtn.type = 'button';
        downloadBtn.className = 'nb-pdf-btn';
        downloadBtn.appendChild(svgIcon(['M12 3v12', 'M7 10l5 5 5-5', 'M5 21h14']));
        downloadBtn.addEventListener('click', function () {
            if (!currentBlobUrl) return;
            var a = document.createElement('a');
            a.href = currentBlobUrl;
            a.download = currentDownloadName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        });

        closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'nb-pdf-btn';
        closeBtn.appendChild(svgIcon(['M6 6l12 12', 'M18 6L6 18']));
        closeBtn.addEventListener('click', closeViewer);

        controls.appendChild(prevBtn);
        controls.appendChild(pageBox);
        controls.appendChild(nextBtn);
        controls.appendChild(sep1);
        controls.appendChild(zoomOutBtn);
        controls.appendChild(zoomResetBtn);
        controls.appendChild(zoomInBtn);
        controls.appendChild(sep2);
        controls.appendChild(invertBtn);
        controls.appendChild(newTabBtn);
        controls.appendChild(downloadBtn);
        controls.appendChild(closeBtn);

        bar.appendChild(controls);

        stageEl = document.createElement('div');
        stageEl.className = 'nb-pdf-stage';
        stageEl.addEventListener('scroll', function () {
            if (scrollTick) return;
            scrollTick = true;
            requestAnimationFrame(function () {
                scrollTick = false;
                updateActivePageFromScroll();
            });
        }, { passive: true });

        overlay.appendChild(bar);
        overlay.appendChild(stageEl);
        document.body.appendChild(overlay);
        syncButtonLabels();
    }

    function getCurrentPage() {
        var n = parseInt(pageInput ? pageInput.value : '1', 10);
        return isFinite(n) && n >= 1 ? n : 1;
    }

    function updateNavButtons(pageNum) {
        var total = currentPdf ? currentPdf.numPages : 1;
        if (pageInput && document.activeElement !== pageInput) {
            pageInput.value = String(pageNum);
        }
        if (prevBtn) prevBtn.disabled = pageNum <= 1;
        if (nextBtn) nextBtn.disabled = pageNum >= total;
    }

    function updateActivePageFromScroll() {
        if (!stageEl || !pageSlots.length) return;
        var stageRect = stageEl.getBoundingClientRect();
        var mid = stageRect.top + stageRect.height * 0.35;
        var active = 1;
        for (var i = 0; i < pageSlots.length; i++) {
            var r = pageSlots[i].wrap.getBoundingClientRect();
            if (r.top <= mid) active = i + 1;
            else break;
        }
        updateNavButtons(active);
    }

    function jumpToPage(num) {
        if (!currentPdf || !pageSlots.length) return;
        var clamped = Math.max(1, Math.min(currentPdf.numPages, num));
        var slot = pageSlots[clamped - 1];
        if (slot && slot.wrap) {
            slot.wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
            updateNavButtons(clamped);
        }
    }

    function renderSlot(slot, epoch) {
        if (!currentPdf || slot.renderedScale === currentScale || slot.rendering) return;
        slot.rendering = true;
        currentPdf.getPage(slot.pageNum).then(function (page) {
            if (epoch !== renderEpoch || !currentPdf) { slot.rendering = false; return; }
            var scale = baseScale * currentScale;
            var dpr = Math.min(window.devicePixelRatio || 1, 2.2);
            var cssVp = page.getViewport({ scale: scale });
            var renderVp = page.getViewport({ scale: scale * dpr });

            slot.wrap.style.width = Math.round(cssVp.width) + 'px';
            slot.wrap.style.height = Math.round(cssVp.height) + 'px';

            var canvas = slot.canvas;
            canvas.width = Math.round(renderVp.width);
            canvas.height = Math.round(renderVp.height);

            var ctx = canvas.getContext('2d', { alpha: false });
            var task = page.render({ canvasContext: ctx, viewport: renderVp });
            slot.renderTask = task;
            return task.promise.then(function () {
                if (epoch === renderEpoch) {
                    slot.renderedScale = currentScale;
                }
                slot.rendering = false;
                slot.renderTask = null;
            });
        }).catch(function () {
            slot.rendering = false;
            slot.renderTask = null;
        });
    }

    function setupPages() {
        if (!currentPdf || !stageEl) return;
        renderEpoch++;
        var epoch = renderEpoch;
        if (pageObserver) { pageObserver.disconnect(); pageObserver = null; }
        pageSlots = [];

        currentPdf.getPage(1).then(function (firstPage) {
            if (epoch !== renderEpoch || !currentPdf) return;
            var unscaled = firstPage.getViewport({ scale: 1 });
            var availW = Math.max(280, Math.min(920, stageEl.clientWidth - 36));
            baseScale = availW / unscaled.width;

            var frag = document.createDocumentFragment();
            var cssW = Math.round(unscaled.width * baseScale * currentScale);
            var cssH = Math.round(unscaled.height * baseScale * currentScale);

            for (var p = 1; p <= currentPdf.numPages; p++) {
                var wrap = document.createElement('div');
                wrap.className = 'nb-pdf-page-wrap';
                wrap.style.width = cssW + 'px';
                wrap.style.height = cssH + 'px';
                var canvas = document.createElement('canvas');
                wrap.appendChild(canvas);
                frag.appendChild(wrap);
                pageSlots.push({
                    pageNum: p,
                    wrap: wrap,
                    canvas: canvas,
                    renderedScale: 0,
                    rendering: false,
                    renderTask: null
                });
            }
            stageEl.replaceChildren(frag);
            zoomResetBtn.textContent = Math.round(currentScale * 100) + '%';
            pageTotalEl.textContent = '/ ' + currentPdf.numPages;
            pageInput.max = String(currentPdf.numPages);
            updateNavButtons(1);

            if ('IntersectionObserver' in window) {
                pageObserver = new IntersectionObserver(function (entries) {
                    entries.forEach(function (entry) {
                        if (!entry.isIntersecting) return;
                        var idx = Number(entry.target.getAttribute('data-page-idx'));
                        if (pageSlots[idx]) renderSlot(pageSlots[idx], epoch);
                    });
                }, { root: stageEl, rootMargin: '600px 0px' });
                pageSlots.forEach(function (slot, idx) {
                    slot.wrap.setAttribute('data-page-idx', String(idx));
                    pageObserver.observe(slot.wrap);
                });
            } else {
                pageSlots.forEach(function (slot) { renderSlot(slot, epoch); });
            }
            if (pageSlots[0]) renderSlot(pageSlots[0], epoch);
        });
    }

    function setZoom(nextScale) {
        if (!currentPdf) return;
        var clamped = Math.max(0.5, Math.min(2.6, nextScale));
        if (Math.abs(clamped - currentScale) < 0.01) return;
        var curPage = getCurrentPage();
        currentScale = clamped;
        zoomResetBtn.textContent = Math.round(currentScale * 100) + '%';
        renderEpoch++;
        var epoch = renderEpoch;

        currentPdf.getPage(1).then(function (firstPage) {
            if (epoch !== renderEpoch) return;
            var unscaled = firstPage.getViewport({ scale: 1 });
            var cssW = Math.round(unscaled.width * baseScale * currentScale);
            var cssH = Math.round(unscaled.height * baseScale * currentScale);
            pageSlots.forEach(function (slot) {
                if (slot.renderTask) {
                    try { slot.renderTask.cancel(); } catch (e) { /* ignore */ }
                }
                slot.renderedScale = 0;
                slot.rendering = false;
                slot.wrap.style.width = cssW + 'px';
                slot.wrap.style.height = cssH + 'px';
            });
            if (pageObserver) {
                pageObserver.disconnect();
                pageSlots.forEach(function (slot) { pageObserver.observe(slot.wrap); });
            }
            var targetSlot = pageSlots[curPage - 1];
            if (targetSlot) {
                targetSlot.wrap.scrollIntoView({ behavior: 'auto', block: 'start' });
                renderSlot(targetSlot, epoch);
            }
        });
    }

    function cleanupCurrentDoc() {
        renderEpoch++;
        if (pageObserver) { pageObserver.disconnect(); pageObserver = null; }
        pageSlots.forEach(function (slot) {
            if (slot.renderTask) {
                try { slot.renderTask.cancel(); } catch (e) { /* ignore */ }
            }
        });
        pageSlots = [];
        if (currentPdf) {
            try { currentPdf.destroy(); } catch (e) { /* ignore */ }
            currentPdf = null;
        }
        if (currentBlobUrl) {
            if (!blobSharedToTab) {
                try { URL.revokeObjectURL(currentBlobUrl); } catch (e) { /* ignore */ }
            }
            currentBlobUrl = null;
            blobSharedToTab = false;
        }
    }

    function closeViewer() {
        if (!overlay || !overlay.classList.contains('is-open')) return;
        overlay.classList.remove('is-open');
        document.body.style.overflow = '';
        cleanupCurrentDoc();
        if (stageEl) stageEl.replaceChildren();
        if (prevFocus && typeof prevFocus.focus === 'function') {
            prevFocus.focus();
        }
        prevFocus = null;
    }

    function deriveTitle(filename, triggerEl) {
        if (triggerEl && triggerEl.closest) {
            var card = triggerEl.closest('.nb-card');
            if (card) {
                var h3 = card.querySelector('h3');
                if (h3 && h3.textContent.trim()) return h3.textContent.trim();
            }
        }
        return filename.replace(/\.(?:dat|pdf)$/i, '').replace(/_/g, ' ');
    }

    async function viewPaper(filename, triggerEl) {
        if (!isSafeArticleFilename(filename)) return;
        if (triggerEl && triggerEl.dataset.loading === '1') return;

        var errEl = document.getElementById('paper-error');
        if (errEl) {
            errEl.textContent = '';
            errEl.classList.add('hidden');
        }

        var zh = isZh();
        var cueEl = triggerEl ? (triggerEl.querySelector('[data-cue]') || triggerEl) : null;
        if (triggerEl) {
            triggerEl.dataset.loading = '1';
            triggerEl.classList.add('is-loading');
            triggerEl.setAttribute('aria-busy', 'true');
        }
        if (cueEl) {
            cueEl.textContent = zh ? '正在加载…' : 'Loading…';
        }

        ensureOverlay();
        cleanupCurrentDoc();
        prevFocus = triggerEl || document.activeElement;
        currentScale = 1.0;
        currentDownloadName = filename.replace(/\.dat$/i, '.pdf');
        if (!/\.pdf$/i.test(currentDownloadName)) currentDownloadName += '.pdf';

        titleEl.textContent = deriveTitle(filename, triggerEl);
        syncButtonLabels();
        var startInverted = isDarkTheme();
        overlay.classList.toggle('is-inverted', startInverted);
        invertBtn.classList.toggle('is-active', startInverted);
        invertBtn.setAttribute('aria-pressed', String(startInverted));

        var loadingMsg = document.createElement('div');
        loadingMsg.className = 'nb-pdf-status';
        loadingMsg.textContent = zh ? '正在加载文档…' : 'Loading document…';
        stageEl.replaceChildren(loadingMsg);
        pageInput.value = '1';
        pageTotalEl.textContent = '/ …';
        zoomResetBtn.textContent = '100%';
        prevBtn.disabled = true;
        nextBtn.disabled = true;

        overlay.classList.add('is-open');
        document.body.style.overflow = 'hidden';
        requestAnimationFrame(function () { closeBtn.focus(); });

        try {
            var response = await fetch('articles/' + encodeURIComponent(filename));
            if (!response.ok) throw new Error('HTTP error ' + response.status);
            var buf = await response.arrayBuffer();
            var pdfBlob = new Blob([buf], { type: 'application/pdf' });
            currentBlobUrl = URL.createObjectURL(pdfBlob);

            var lib;
            try {
                lib = await loadPdfJs();
            } catch (libErr) {
                // Fallback to native browser PDF tab if CDN is unreachable
                var fallbackUrl = currentBlobUrl;
                currentBlobUrl = null;
                closeViewer();
                window.open(fallbackUrl, '_blank', 'noopener');
                return;
            }

            if (!overlay.classList.contains('is-open')) return;
            var doc = await lib.getDocument({
                data: new Uint8Array(buf),
                cMapUrl: PDFJS_CMAPS_URL,
                cMapPacked: true
            }).promise;
            if (!overlay.classList.contains('is-open')) {
                doc.destroy();
                return;
            }
            currentPdf = doc;
            setupPages();
        } catch (error) {
            closeViewer();
            if (errEl) {
                errEl.textContent = isZh()
                    ? '文档加载失败，请稍后重试。'
                    : 'Sorry, there was an error loading the document. Please try again later.';
                errEl.classList.remove('hidden');
            }
        } finally {
            if (triggerEl) {
                delete triggerEl.dataset.loading;
                triggerEl.classList.remove('is-loading');
                triggerEl.removeAttribute('aria-busy');
            }
            if (cueEl) {
                var nowZh = isZh();
                cueEl.textContent = cueEl.getAttribute(nowZh ? 'data-zh' : 'data-en') || cueEl.textContent;
            }
        }
    }

    document.addEventListener('keydown', function (e) {
        if (!overlay || !overlay.classList.contains('is-open')) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            closeViewer();
            return;
        }
        var tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        if (e.key === '+' || e.key === '=') {
            e.preventDefault();
            setZoom(currentScale * 1.2);
        } else if (e.key === '-') {
            e.preventDefault();
            setZoom(currentScale / 1.2);
        } else if (e.key === '0') {
            e.preventDefault();
            setZoom(1.0);
        } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
            e.preventDefault();
            jumpToPage(getCurrentPage() + 1);
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
            e.preventDefault();
            jumpToPage(getCurrentPage() - 1);
        }
    });

    window.addEventListener('nb:navigate', closeViewer);
    window.addEventListener('nb:langchange', syncButtonLabels);
    window.viewPaper = viewPaper;
    window.closePaperViewer = closeViewer;
})();
