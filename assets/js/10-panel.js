/* Private panel (renders generic server-supplied payload; in-memory session only). */
(function () {
    var ENDPOINT = 'https://luozichen.pythonanywhere.com/api/private';
    var sessionToken = null;
    var currentPayload = null;
    var activeTabId = null;
    var backdrop = null;
    var dialog = null;
    var actionsEl = null;
    var titleTextEl = null;
    var bodyEl = null;

    function lang() {
        return document.documentElement.lang === 'zh' ? 'zh' : 'en';
    }

    function t(en, zh) {
        return lang() === 'zh' ? zh : en;
    }

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function fetchJson(url, options) {
        if (typeof AbortController === 'undefined') return fetch(url, options);
        var ctrl = new AbortController();
        var timer = setTimeout(function () { ctrl.abort(); }, 10000);
        var opts = Object.assign({}, options, { signal: ctrl.signal });
        return fetch(url, opts).finally(function () { clearTimeout(timer); });
    }

    function ensureModal() {
        if (backdrop) return;
        backdrop = el('div', 'nb-priv-backdrop');
        backdrop.id = 'nb-priv-backdrop';

        dialog = el('div', 'nb-priv-dialog');
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-labelledby', 'nb-priv-title');

        var head = el('div', 'nb-priv-head');
        var titleWrap = el('div', 'nb-priv-title');
        titleWrap.id = 'nb-priv-title';
        titleTextEl = el('span', '', t('Zichen only', '仅子辰'));
        titleWrap.appendChild(titleTextEl);

        actionsEl = el('div', 'nb-priv-actions');
        head.appendChild(titleWrap);
        head.appendChild(actionsEl);

        bodyEl = el('div', 'nb-priv-body');

        dialog.appendChild(head);
        dialog.appendChild(bodyEl);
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
    }

    function closeModal() {
        sessionToken = null;
        currentPayload = null;
        activeTabId = null;
        if (bodyEl) bodyEl.replaceChildren();
        if (dialog) dialog.classList.remove('is-wide');
        if (!backdrop) return;
        backdrop.classList.remove('is-open');
    }

    function renderHeaderActions(unlocked, title) {
        actionsEl.replaceChildren();
        titleTextEl.textContent = title || t('Zichen only', '仅子辰');

        if (unlocked) {
            var refreshBtn = el('button', 'nb-priv-btn', t('Refresh', '刷新'));
            refreshBtn.type = 'button';
            refreshBtn.addEventListener('click', function () {
                refreshBtn.disabled = true;
                refreshBtn.textContent = t('Loading…', '加载中…');
                reloadPayload().finally(function () {
                    refreshBtn.disabled = false;
                    refreshBtn.textContent = t('Refresh', '刷新');
                });
            });
            actionsEl.appendChild(refreshBtn);
        }

        var closeBtn = el('button', 'nb-priv-btn', '×');
        closeBtn.type = 'button';
        closeBtn.setAttribute('aria-label', t('Close', '关闭'));
        closeBtn.addEventListener('click', closeModal);
        actionsEl.appendChild(closeBtn);
    }

    function renderPrompt(errorMsg) {
        dialog.classList.remove('is-wide');
        renderHeaderActions(false, '');
        bodyEl.replaceChildren();

        var form = el('form', 'nb-priv-form');
        form.setAttribute('autocomplete', 'off');

        var hint = el('p', 'nb-priv-hint', t('Enter password to continue.', '请输入密码以继续。'));
        form.appendChild(hint);

        var errEl = el('p', 'nb-priv-err', errorMsg || '');
        errEl.setAttribute('role', 'alert');
        if (!errorMsg) errEl.hidden = true;
        form.appendChild(errEl);

        var input = el('input', 'nb-priv-input');
        input.type = 'password';
        input.required = true;
        input.placeholder = t('Password', '密码');
        input.setAttribute('aria-label', t('Password', '密码'));
        form.appendChild(input);

        var submitBtn = el('button', 'nb-priv-btn is-primary', t('Unlock', '解锁'));
        submitBtn.type = 'submit';
        form.appendChild(submitBtn);

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var password = input.value;
            if (!password) return;
            submitBtn.disabled = true;
            submitBtn.textContent = t('Checking…', '验证中…');
            errEl.hidden = true;

            fetchJson(ENDPOINT + '/open', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: password, lang: lang() })
            })
                .then(function (r) {
                    return r.json().catch(function () { return {}; }).then(function (body) {
                        return { ok: r.ok, body: body };
                    });
                })
                .then(function (res) {
                    input.value = '';
                    if (!res.ok || !res.body || !res.body.token || !res.body.payload) {
                        errEl.textContent = (res.body && res.body.error)
                            ? res.body.error
                            : t('Authentication failed.', '验证失败。');
                        errEl.hidden = false;
                        submitBtn.disabled = false;
                        submitBtn.textContent = t('Unlock', '解锁');
                        input.focus();
                        return;
                    }
                    sessionToken = res.body.token;
                    currentPayload = res.body.payload;
                    renderPayload(currentPayload);
                })
                .catch(function () {
                    input.value = '';
                    errEl.textContent = t('Server unreachable.', '无法连接服务器。');
                    errEl.hidden = false;
                    submitBtn.disabled = false;
                    submitBtn.textContent = t('Unlock', '解锁');
                });
        });

        bodyEl.appendChild(form);
        setTimeout(function () { input.focus(); }, 20);
    }

    function reloadPayload() {
        if (!sessionToken) {
            renderPrompt('');
            return Promise.resolve();
        }
        return fetchJson(ENDPOINT + '/data?lang=' + encodeURIComponent(lang()), {
            method: 'GET',
            headers: { 'Authorization': 'Bearer ' + sessionToken }
        })
            .then(function (r) {
                if (r.status === 401) {
                    sessionToken = null;
                    currentPayload = null;
                    renderPrompt(t('Session expired.', '会话已过期。'));
                    return null;
                }
                return r.ok ? r.json() : null;
            })
            .then(function (body) {
                if (body && body.payload) {
                    currentPayload = body.payload;
                    renderPayload(currentPayload);
                }
            })
            .catch(function () {});
    }

    function colCellClasses(col, isHeader) {
        var cls = [];
        if (col.align === 'right') cls.push('is-right');
        if (col.nowrap) cls.push('is-nowrap');
        if (col.clamp) cls.push('is-clamp');
        if (col.wide) cls.push('is-wide-col');
        if (!isHeader && col.wrap) cls.push('is-wrap');
        return cls.join(' ');
    }

    function buildTable(panel) {
        var cols = Array.isArray(panel.columns) ? panel.columns : [];
        var rows = Array.isArray(panel.rows) ? panel.rows : [];
        var stackable = Boolean(panel.wide && cols.length >= 4);
        var table = el('table', 'nb-priv-table' + (stackable ? ' is-stackable' : ''));

        var thead = document.createElement('thead');
        var trHead = document.createElement('tr');
        cols.forEach(function (col) {
            trHead.appendChild(el('th', colCellClasses(col, true), col.label || ''));
        });
        thead.appendChild(trHead);
        table.appendChild(thead);

        var tbody = document.createElement('tbody');
        if (!rows.length) {
            var emptyTr = document.createElement('tr');
            emptyTr.className = 'is-empty';
            var emptyTd = el('td', 'nb-priv-hint', panel.empty || '—');
            emptyTd.setAttribute('colspan', String(Math.max(1, cols.length)));
            emptyTr.appendChild(emptyTd);
            tbody.appendChild(emptyTr);
        } else {
            rows.forEach(function (row) {
                var tr = document.createElement('tr');
                (Array.isArray(row) ? row : []).forEach(function (cell, idx) {
                    var col = cols[idx] || {};
                    var td = el('td', colCellClasses(col, false), cell);
                    if (stackable && col.label) {
                        td.setAttribute('data-label', col.label);
                    }
                    tr.appendChild(td);
                });
                tbody.appendChild(tr);
            });
        }
        table.appendChild(tbody);
        return table;
    }

    function renderPayload(payload) {
        dialog.classList.add('is-wide');
        renderHeaderActions(true, payload.title || '');
        bodyEl.replaceChildren();

        if (Array.isArray(payload.summary) && payload.summary.length) {
            var cards = el('div', 'nb-priv-cards');
            payload.summary.forEach(function (item) {
                var c = el('div', 'nb-priv-card');
                c.appendChild(el('div', 'nb-priv-card-lbl', item.label || ''));
                c.appendChild(el('div', 'nb-priv-card-val', item.value !== undefined ? item.value : '—'));
                cards.appendChild(c);
            });
            bodyEl.appendChild(cards);
        }

        var tabs = Array.isArray(payload.tabs) ? payload.tabs : [];
        if (!tabs.length) return;

        var active = tabs.find(function (tb) { return tb.id === activeTabId; }) || tabs[0];
        activeTabId = active.id;

        if (tabs.length > 1) {
            var tabBar = el('div', 'nb-priv-tabs');
            tabs.forEach(function (tb) {
                var btn = el('button', 'nb-priv-tab' + (tb.id === activeTabId ? ' is-active' : ''), tb.label || '');
                btn.type = 'button';
                btn.addEventListener('click', function () {
                    activeTabId = tb.id;
                    renderPayload(payload);
                });
                tabBar.appendChild(btn);
            });
            bodyEl.appendChild(tabBar);
        }

        var grid = el('div', 'nb-priv-grid');
        (Array.isArray(active.panels) ? active.panels : []).forEach(function (panel) {
            var sec = el('section', 'nb-priv-panel' + (panel.wide ? ' is-wide' : ''));
            if (panel.heading) sec.appendChild(el('h3', '', panel.heading));
            sec.appendChild(buildTable(panel));
            grid.appendChild(sec);
        });
        bodyEl.appendChild(grid);
    }

    window.openPrivatePanel = function () {
        if (typeof window.closeRail === 'function') window.closeRail();
        ensureModal();
        backdrop.classList.add('is-open');
        if (sessionToken && currentPayload) {
            renderPayload(currentPayload);
            reloadPayload();
        } else {
            renderPrompt('');
        }
    };
})();
