/* Bottom-right Feedback popup modal (lazy DOM creation on first click). */
(function () {
    var ENDPOINT = (window.nb && window.nb.API_BASE ? window.nb.API_BASE : '') + '/api/feedback';
    var backdrop = null;
    var pageEl = null;
    var statusEl = null;
    var msgInput = null;
    var authorInput = null;
    var hpInput = null;
    var submitBtn = null;
    var chipBtns = [];
    var selectedCat = 'general';

    var CATS = [
        { id: 'bug', en: 'Bug / slow', zh: '报错 / 卡顿' },
        { id: 'typo', en: 'Typo', zh: '错别字' },
        { id: 'idea', en: 'Idea', zh: '建议' },
        { id: 'hi', en: 'Say hi', zh: '打个招呼' }
    ];

    function isZh() {
        return document.documentElement.lang === 'zh';
    }

    function t(en, zh) {
        return isZh() ? zh : en;
    }

    function setCategory(id) {
        selectedCat = (selectedCat === id) ? 'general' : id;
        chipBtns.forEach(function (b) {
            var on = b.getAttribute('data-fb-cat') === selectedCat;
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
    }

    function syncCopy() {
        if (!backdrop) return;
        var title = backdrop.querySelector('.nb-fb-title');
        if (title) title.textContent = t('Feedback', '反馈');
        if (msgInput) {
            msgInput.placeholder = t(
                'Bug, slow page, typo, website idea, or just say hi...',
                '反馈问题、页面卡顿、错别字、网站建议，或者只是打个招呼…'
            );
        }
        if (authorInput) {
            authorInput.placeholder = t('Name or @handle (optional)', '称呼或 @账号（可选）');
        }
        if (submitBtn && !submitBtn.disabled) {
            submitBtn.textContent = t('Send', '发送');
        }
        chipBtns.forEach(function (b, idx) {
            if (CATS[idx]) b.textContent = t(CATS[idx].en, CATS[idx].zh);
        });
    }

    function closeModal() {
        if (backdrop) backdrop.classList.remove('is-open');
    }

    function ensureModal() {
        if (backdrop) return;
        var el = window.nb.el;
        backdrop = el('div', 'nb-fb-backdrop');
        backdrop.id = 'nb-fb-backdrop';

        var dialog = el('div', 'nb-fb-dialog');
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-label', 'Feedback');

        var head = el('div', 'nb-fb-head');
        head.appendChild(el('div', 'nb-fb-title', t('Feedback', '反馈')));
        var closeBtn = el('button', 'nb-fb-close', '×');
        closeBtn.type = 'button';
        closeBtn.setAttribute('aria-label', 'Close');
        closeBtn.addEventListener('click', closeModal);
        head.appendChild(closeBtn);

        var form = el('form', 'nb-fb-form');
        form.setAttribute('autocomplete', 'off');

        pageEl = el('div', 'nb-fb-page', '');
        form.appendChild(pageEl);

        var chips = el('div', 'nb-fb-chips');
        chipBtns = CATS.map(function (c) {
            var b = el('button', 'nb-fb-chip', t(c.en, c.zh));
            b.type = 'button';
            b.setAttribute('data-fb-cat', c.id);
            b.setAttribute('aria-pressed', 'false');
            b.addEventListener('click', function () { setCategory(c.id); });
            chips.appendChild(b);
            return b;
        });
        form.appendChild(chips);

        msgInput = el('textarea', 'nb-fb-textarea');
        msgInput.required = true;
        msgInput.maxLength = 1000;
        form.appendChild(msgInput);

        authorInput = el('input', 'nb-fb-input');
        authorInput.type = 'text';
        authorInput.maxLength = 40;
        form.appendChild(authorInput);

        hpInput = el('input', 'nb-fb-hp');
        hpInput.type = 'text';
        hpInput.name = 'website';
        hpInput.tabIndex = -1;
        hpInput.setAttribute('aria-hidden', 'true');
        form.appendChild(hpInput);

        statusEl = el('p', 'nb-fb-status', '');
        statusEl.hidden = true;
        form.appendChild(statusEl);

        var foot = el('div', 'nb-fb-foot');
        submitBtn = el('button', 'nb-fb-submit', t('Send', '发送'));
        submitBtn.type = 'submit';
        foot.appendChild(submitBtn);
        form.appendChild(foot);

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var message = (msgInput.value || '').trim();
            if (!message) return;
            submitBtn.disabled = true;
            submitBtn.textContent = t('Sending…', '发送中…');
            statusEl.hidden = true;
            statusEl.classList.remove('is-ok');

            window.nb.fetchWithTimeout(ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    page: location.pathname + location.hash,
                    category: selectedCat,
                    author: (authorInput.value || '').trim(),
                    message: message,
                    website: hpInput.value || ''
                })
            }, 10000)
                .then(function (r) {
                    return r.json().catch(function () { return {}; }).then(function (body) {
                        return { ok: r.ok, body: body };
                    });
                })
                .then(function (res) {
                    if (!res.ok) {
                        statusEl.textContent = (res.body && res.body.error)
                            ? res.body.error
                            : t('Could not send right now.', '暂时无法发送。');
                        statusEl.hidden = false;
                        submitBtn.disabled = false;
                        submitBtn.textContent = t('Send', '发送');
                        return;
                    }
                    msgInput.value = '';
                    statusEl.textContent = t('Thanks! Feedback sent.', '感谢！已收到你的反馈。');
                    statusEl.classList.add('is-ok');
                    statusEl.hidden = false;
                    submitBtn.disabled = false;
                    submitBtn.textContent = t('Send', '发送');
                    setTimeout(closeModal, 1100);
                })
                .catch(function () {
                    statusEl.textContent = t('Server unreachable.', '无法连接服务器。');
                    statusEl.hidden = false;
                    submitBtn.disabled = false;
                    submitBtn.textContent = t('Send', '发送');
                });
        });

        dialog.appendChild(head);
        dialog.appendChild(form);
        backdrop.appendChild(dialog);
        document.body.appendChild(backdrop);

        backdrop.addEventListener('click', function (e) {
            if (e.target === backdrop) closeModal();
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && backdrop && backdrop.classList.contains('is-open')) {
                closeModal();
            }
        });
        window.addEventListener('nb:langchange', syncCopy);
    }

    function openModal() {
        ensureModal();
        syncCopy();
        if (pageEl) pageEl.textContent = '~' + location.pathname;
        if (statusEl) {
            statusEl.hidden = true;
            statusEl.classList.remove('is-ok');
        }
        backdrop.classList.add('is-open');
        if (msgInput) setTimeout(function () { msgInput.focus(); }, 20);
    }

    document.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('[data-feedback-open]') : null;
        if (!btn) return;
        openModal();
    });
})();
