/* Footer, on every page: the email reveal and the "last updated" stamp.
   The stamp is UTC so the date means the same thing to a reader in any timezone,
   and it is rebuilt here rather than in each page's inline script. */
(function () {
    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    function pad(n) { return n < 10 ? '0' + n : '' + n; }

    function refreshLastUpdated() {
        var el = document.getElementById('last-updated');
        if (!el || !document.lastModified) return;
        var d = new Date(document.lastModified);
        if (isNaN(d.getTime())) return;
        var time = pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ' UTC';
        if (document.documentElement.lang === 'zh') {
            el.textContent = '\u6700\u540e\u66f4\u65b0 ' + d.getUTCFullYear() + ' \u5e74 ' +
                (d.getUTCMonth() + 1) + ' \u6708 ' + d.getUTCDate() + ' \u65e5 ' + time;
        } else {
            el.textContent = 'Last updated ' + d.getUTCDate() + ' ' +
                MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear() + ', ' + time;
        }
    }
    window.nbRefreshLastUpdated = refreshLastUpdated;

    var address = 'zc-luo26' + '@' + 'mails.tsinghua.edu.cn';
    var box = document.getElementById('emailBox');

    function copyEmail(labelEl) {
        var zh = document.documentElement.lang === 'zh';
        if (box) box.textContent = address;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(address).catch(function () { /* clipboard denied */ });
        }
        if (!labelEl) return;
        labelEl.textContent = zh ? '\u5df2\u590d\u5236' : 'Copied';
        clearTimeout(labelEl._nbResetTimer);
        labelEl._nbResetTimer = setTimeout(function () {
            var nowZh = document.documentElement.lang === 'zh';
            labelEl.textContent = labelEl.getAttribute(nowZh ? 'data-zh' : 'data-en') || (nowZh ? '\u90ae\u7bb1' : 'Email');
        }, 1600);
    }

    var btn = document.getElementById('revealEmail');
    if (btn) {
        btn.addEventListener('click', function () { copyEmail(btn); });
    }

    document.querySelectorAll('[data-email-copy]').forEach(function (el) {
        el.addEventListener('click', function () {
            copyEmail(el.querySelector('[data-email-label]') || el);
        });
    });

    function syncEmailLabels() {
        var zh = document.documentElement.lang === 'zh';
        var tip = zh ? '\u590d\u5236\u90ae\u7bb1' : 'Copy email';
        document.querySelectorAll('[data-email-copy]').forEach(function (el) {
            el.setAttribute('aria-label', tip);
            el.setAttribute('title', tip);
        });
    }
    syncEmailLabels();
    window.addEventListener('nb:langchange', syncEmailLabels);

    refreshLastUpdated();
})();
