/* PDF blob viewer for notes.html.
   Fetches each PDF as a blob so /articles/ paths stay out of browser address bars and search indices. */
(function () {
    function isSafeArticleFilename(name) {
        if (typeof name !== 'string' || !name || name.length > 240) return false;
        if (name.indexOf('/') !== -1 || name.indexOf('\\') !== -1 || name.indexOf('..') !== -1) return false;
        if (/[\u0000-\u001f]/.test(name)) return false;
        return /\.(?:dat|pdf)$/i.test(name);
    }

    async function viewPaper(filename, triggerEl) {
        if (!isSafeArticleFilename(filename)) {
            return;
        }
        if (triggerEl && triggerEl.dataset.loading === '1') return;
        var errEl = document.getElementById('paper-error');
        if (errEl) {
            errEl.textContent = '';
            errEl.classList.add('hidden');
        }

        var isZh = window.nb ? window.nb.isZh : function () { return document.documentElement.lang === 'zh'; };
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

        // Open the tab synchronously before awaiting fetch so browsers do not block it as a popup.
        var win = window.open('', '_blank');
        try {
            var response = await fetch('articles/' + encodeURIComponent(filename));
            if (!response.ok) throw new Error('HTTP error ' + response.status);
            var blob = await response.blob();
            var url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
            if (win) {
                win.location.href = url;
            } else {
                window.location.href = url;
            }
        } catch (error) {
            if (win) win.close();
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

    window.viewPaper = viewPaper;
})();
