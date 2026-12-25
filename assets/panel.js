/* Private panel (renders generic server-supplied payload; in-memory session only). */
(function () {
    var ENDPOINT = window.nb.API_BASE + '/api/private';
    var sessionToken = null;
    var currentPayload = null;
    var activeTabId = null;
    var geoCache = Object.create(null);
    var backdrop = null;
    var dialog = null;
    var actionsEl = null;
    var titleTextEl = null;
    var bodyEl = null;

    var lang = window.nb.lang;
    var el = window.nb.el;

    function t(en, zh) {
        return lang() === 'zh' ? zh : en;
    }

    function fetchJson(url, options) {
        return window.nb.fetchWithTimeout(url, options, 10000);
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
        geoCache = Object.create(null);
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

    function postPrivateAction(actionPath, bodyObj) {
        if (!sessionToken) {
            renderPrompt(t('Session expired.', '会话已过期。'));
            return Promise.resolve({ ok: false, error: t('Session expired.', '会话已过期。') });
        }
        var safePath = (typeof actionPath === 'string' && actionPath.startsWith('/')) ? actionPath : '/action';
        var payload = Object.assign({}, bodyObj, { lang: lang() });
        return fetchJson(ENDPOINT + safePath, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + sessionToken
            },
            body: JSON.stringify(payload)
        })
            .then(function (r) {
                if (r.status === 401) {
                    sessionToken = null;
                    currentPayload = null;
                    renderPrompt(t('Session expired.', '会话已过期。'));
                    return { ok: false, error: t('Session expired.', '会话已过期。') };
                }
                return r.json().catch(function () { return {}; }).then(function (body) {
                    return { ok: r.ok, body: body };
                });
            })
            .catch(function () {
                return { ok: false, body: { error: t('Server unreachable.', '无法连接服务器。') } };
            });
    }

    function buildActionCell(cell) {
        var btn = el('button', 'nb-priv-btn is-danger', cell.label || t('Run', '执行'));
        btn.type = 'button';
        var armed = false;
        var armTimer = 0;
        btn.addEventListener('click', function () {
            if (cell.confirm && !armed) {
                armed = true;
                btn.textContent = t('Confirm?', '确认？');
                btn.classList.add('is-armed');
                clearTimeout(armTimer);
                armTimer = setTimeout(function () {
                    armed = false;
                    btn.textContent = cell.label || t('Run', '执行');
                    btn.classList.remove('is-armed');
                }, 3200);
                return;
            }
            clearTimeout(armTimer);
            btn.disabled = true;
            btn.textContent = '…';
            postPrivateAction(cell.action, cell.payload || {}).then(function (res) {
                if (res && res.ok && res.body && res.body.payload) {
                    currentPayload = res.body.payload;
                    renderPayload(currentPayload);
                    window.dispatchEvent(new CustomEvent('nb:private-action'));
                } else {
                    armed = false;
                    btn.disabled = false;
                    btn.textContent = cell.label || t('Run', '执行');
                    btn.classList.remove('is-armed');
                }
            });
        });
        return btn;
    }

    function resolveDeviceTz() {
        try {
            return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
        } catch (e) {
            return '';
        }
    }

    function cleanGeoPart(s, isZh) {
        if (typeof s !== 'string') return '';
        var out = s.trim();
        if (!isZh) {
            out = out.replace(/\s+(?:Sheng|Shi|Province|Municipality)$/i, '').trim();
        }
        return out;
    }

    function formatGeoPlace(data, langKey) {
        if (!data || typeof data !== 'object') return '';
        var isZh = langKey === 'zh';
        var city = cleanGeoPart(data.city, isZh);
        var locality = cleanGeoPart(data.locality, isZh);
        var subdiv = cleanGeoPart(data.principalSubdivision, isZh);
        var country = cleanGeoPart(data.countryName, isZh);
        var cc = typeof data.countryCode === 'string' ? data.countryCode.toUpperCase() : '';
        if (!isZh) {
            if (cc === 'GB') country = 'UK';
            else if (cc === 'US') country = 'USA';
            if (city) {
                if (subdiv && subdiv.toLowerCase() !== city.toLowerCase() && cc !== 'SG') {
                    return city + ', ' + subdiv;
                }
                if (locality && locality.toLowerCase() !== city.toLowerCase()) {
                    return locality + ', ' + city;
                }
                if (country && country.toLowerCase() !== city.toLowerCase()) {
                    return city + ', ' + country;
                }
                return city;
            }
            return [locality, subdiv, country].filter(Boolean).slice(0, 2).join(', ');
        }
        if (subdiv && city && subdiv !== city) return subdiv + '，' + city;
        if (city && locality && locality !== city) return city + '，' + locality;
        return city || locality || subdiv || country || '';
    }

    function reverseGeocode(lat, lon, langKey) {
        var locLang = langKey === 'zh' ? 'zh' : 'en';
        var url = 'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude='
            + encodeURIComponent(lat.toFixed(4))
            + '&longitude=' + encodeURIComponent(lon.toFixed(4))
            + '&localityLanguage=' + encodeURIComponent(locLang);
        return window.nb.fetchWithTimeout(url, { method: 'GET' }, 8000)
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (d) { return formatGeoPlace(d, locLang); })
            .catch(function () { return ''; });
    }

    function buildTabForm(formSpec) {
        var wrap = el('section', 'nb-priv-panel is-wide');
        var form = el('form', 'nb-priv-editor');
        form.setAttribute('autocomplete', 'off');

        var fieldGetters = [];
        var geoTargets = [];
        var geoBusy = false;
        var msgEl = el('span', 'nb-priv-status-msg', '');
        var fields = Array.isArray(formSpec.fields) ? formSpec.fields : [];

        function setGeoButtonsBusy(busy) {
            geoTargets.forEach(function (gt) {
                if (!gt.btn) return;
                gt.btn.disabled = busy;
                gt.btn.textContent = busy ? '…' : gt.label;
            });
        }

        function runGeoAutofill(force) {
            if (!geoTargets.length || geoBusy) return;
            if (!navigator.geolocation) {
                if (force) {
                    msgEl.textContent = t('Unavailable.', '无法获取。');
                    msgEl.classList.add('is-err');
                }
                return;
            }
            geoBusy = true;
            setGeoButtonsBusy(true);
            if (force) {
                msgEl.textContent = '';
                msgEl.classList.remove('is-err');
            }
            navigator.geolocation.getCurrentPosition(
                function (pos) {
                    var lat = pos.coords.latitude;
                    var lon = pos.coords.longitude;
                    var langs = [];
                    geoTargets.forEach(function (gt) {
                        if (langs.indexOf(gt.langKey) === -1) langs.push(gt.langKey);
                    });
                    Promise.all(langs.map(function (lk) {
                        return reverseGeocode(lat, lon, lk).then(function (place) {
                            return { langKey: lk, place: place };
                        });
                    })).then(function (results) {
                        var byLang = Object.create(null);
                        var anyFound = false;
                        results.forEach(function (res) {
                            if (res.place) {
                                byLang[res.langKey] = res.place;
                                geoCache[res.langKey] = res.place;
                                anyFound = true;
                            }
                        });
                        geoTargets.forEach(function (gt) {
                            var val = byLang[gt.langKey];
                            if (!val) return;
                            if (gt.maxLength && val.length > gt.maxLength) {
                                val = val.slice(0, gt.maxLength);
                            }
                            if (gt.input.isConnected && (force || !gt.input.value.trim())) {
                                gt.input.value = val;
                            }
                        });
                        if (force && !anyFound) {
                            msgEl.textContent = t('Unavailable.', '无法获取。');
                            msgEl.classList.add('is-err');
                        }
                    }).finally(function () {
                        geoBusy = false;
                        setGeoButtonsBusy(false);
                    });
                },
                function (err) {
                    geoBusy = false;
                    setGeoButtonsBusy(false);
                    if (force) {
                        var denied = err && err.code === 1;
                        msgEl.textContent = denied
                            ? t('Permission denied.', '未获得权限。')
                            : t('Unavailable.', '无法获取。');
                        msgEl.classList.add('is-err');
                    }
                },
                { enableHighAccuracy: false, timeout: 8000, maximumAge: force ? 0 : 300000 }
            );
        }

        fields.forEach(function (f) {
            var group = el('div', 'nb-priv-field' + (f.type === 'textarea' || f.type === 'checkboxes' ? ' is-full' : ''));
            var isGeo = f.autofill === 'geo';
            var geoBtn = null;
            var geoBtnLabel = f.autofillLabel || t('Auto', '自动');

            if (isGeo) {
                var headRow = el('div', 'nb-priv-field-head');
                if (f.label) {
                    headRow.appendChild(el('label', 'nb-priv-field-lbl', f.label));
                }
                geoBtn = el('button', 'nb-priv-field-act', geoBtnLabel);
                geoBtn.type = 'button';
                geoBtn.addEventListener('click', function () { runGeoAutofill(true); });
                headRow.appendChild(geoBtn);
                group.appendChild(headRow);
            } else if (f.label) {
                group.appendChild(el('label', 'nb-priv-field-lbl', f.label));
            }

            if (f.type === 'textarea') {
                var ta = el('textarea', 'nb-priv-input nb-priv-textarea');
                ta.rows = f.rows || 3;
                if (f.maxLength) ta.maxLength = f.maxLength;
                if (f.placeholder) ta.placeholder = f.placeholder;
                group.appendChild(ta);
                fieldGetters.push({ name: f.name, get: function () { return ta.value; }, reset: function () { ta.value = ''; } });
            } else if (f.type === 'select') {
                var sel = el('select', 'nb-priv-input');
                var opts = Array.isArray(f.options) ? f.options : [];
                var defaultVal = f.default || '';
                if (f.autofill === 'tz') {
                    var devTz = resolveDeviceTz();
                    if (devTz && opts.some(function (opt) { return opt.value === devTz; })) {
                        defaultVal = devTz;
                    }
                }
                opts.forEach(function (opt) {
                    var o = document.createElement('option');
                    o.value = opt.value;
                    o.textContent = opt.label || opt.value;
                    if (defaultVal && opt.value === defaultVal) o.selected = true;
                    sel.appendChild(o);
                });
                group.appendChild(sel);
                fieldGetters.push({
                    name: f.name,
                    get: function () { return sel.value; },
                    reset: function () { if (defaultVal) sel.value = defaultVal; }
                });
            } else if (f.type === 'checkboxes') {
                var boxRow = el('div', 'nb-priv-checks');
                var inputs = [];
                (Array.isArray(f.options) ? f.options : []).forEach(function (opt) {
                    var lbl = el('label', 'nb-priv-check');
                    var cb = document.createElement('input');
                    cb.type = 'checkbox';
                    cb.value = opt.value;
                    lbl.appendChild(cb);
                    lbl.appendChild(document.createTextNode(opt.label || opt.value));
                    boxRow.appendChild(lbl);
                    inputs.push(cb);
                });
                group.appendChild(boxRow);
                fieldGetters.push({
                    name: f.name,
                    get: function () {
                        return inputs.filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
                    },
                    reset: function () {
                        inputs.forEach(function (c) { c.checked = false; });
                    }
                });
            } else {
                var inp = el('input', 'nb-priv-input');
                inp.type = f.type === 'datetime-local' ? 'datetime-local' : 'text';
                if (f.maxLength) inp.maxLength = f.maxLength;
                if (f.placeholder) inp.placeholder = f.placeholder;
                var geoLangKey = f.autofillLang === 'zh' ? 'zh' : 'en';
                if (isGeo && geoCache[geoLangKey]) {
                    var cachedVal = geoCache[geoLangKey];
                    inp.value = f.maxLength ? cachedVal.slice(0, f.maxLength) : cachedVal;
                }
                group.appendChild(inp);

                if (isGeo) {
                    geoTargets.push({
                        input: inp,
                        langKey: geoLangKey,
                        btn: geoBtn,
                        label: geoBtnLabel,
                        maxLength: f.maxLength || 0
                    });
                }

                if (Array.isArray(f.presets) && f.presets.length) {
                    var chips = el('div', 'nb-priv-presets');
                    f.presets.forEach(function (tag) {
                        var chip = el('button', 'nb-priv-chip', '+' + tag);
                        chip.type = 'button';
                        chip.addEventListener('click', function () {
                            var cur = inp.value.trim();
                            var parts = cur ? cur.split(/[,，\s]+/).filter(Boolean) : [];
                            if (parts.indexOf(tag) === -1) {
                                parts.push(tag);
                                inp.value = parts.join(', ');
                            }
                        });
                        chips.appendChild(chip);
                    });
                    group.appendChild(chips);
                }

                fieldGetters.push({
                    name: f.name,
                    get: function () { return inp.value; },
                    reset: function () {
                        if (isGeo && geoCache[geoLangKey]) {
                            var cached = geoCache[geoLangKey];
                            inp.value = f.maxLength ? cached.slice(0, f.maxLength) : cached;
                        } else {
                            inp.value = '';
                        }
                    }
                });
            }

            form.appendChild(group);
        });

        var foot = el('div', 'nb-priv-editor-foot');
        var submitBtn = el('button', 'nb-priv-btn is-primary', formSpec.submitLabel || t('Submit', '提交'));
        submitBtn.type = 'submit';
        foot.appendChild(msgEl);
        foot.appendChild(submitBtn);
        form.appendChild(foot);

        if (geoTargets.some(function (gt) { return !geoCache[gt.langKey] && !gt.input.value.trim(); })) {
            runGeoAutofill(false);
        }

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var data = { op: formSpec.op || '' };
            fieldGetters.forEach(function (fg) { data[fg.name] = fg.get(); });
            submitBtn.disabled = true;
            submitBtn.textContent = t('Submitting…', '提交中…');
            msgEl.textContent = '';
            msgEl.classList.remove('is-err');

            postPrivateAction(formSpec.action, data).then(function (res) {
                submitBtn.disabled = false;
                submitBtn.textContent = formSpec.submitLabel || t('Submit', '提交');
                if (!res || !res.ok) {
                    msgEl.textContent = (res && res.body && res.body.error) || t('Request failed.', '请求失败。');
                    msgEl.classList.add('is-err');
                    return;
                }
                fieldGetters.forEach(function (fg) { fg.reset(); });
                if (res.body && res.body.payload) {
                    currentPayload = res.body.payload;
                    renderPayload(currentPayload);
                    window.dispatchEvent(new CustomEvent('nb:private-action'));
                } else if (res.body && res.body.message) {
                    msgEl.textContent = res.body.message;
                }
            });
        });

        wrap.appendChild(form);
        return wrap;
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
                    var td;
                    if (cell && typeof cell === 'object' && cell.type === 'action') {
                        td = el('td', colCellClasses(col, false), '');
                        td.appendChild(buildActionCell(cell));
                    } else {
                        td = el('td', colCellClasses(col, false), cell);
                    }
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
        if (active.form && typeof active.form === 'object') {
            grid.appendChild(buildTabForm(active.form));
        }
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
