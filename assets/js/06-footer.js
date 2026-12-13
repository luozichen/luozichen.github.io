/* Footer, on every page: the email reveal and the "last updated" stamp.
   The stamp is UTC so the date means the same thing to a reader in any timezone,
   and it is rebuilt here rather than in each page's inline script. */
(function () {
    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    function pad(n) { return n < 10 ? '0' + n : '' + n; }

    var currentLastModified = document.lastModified;

    function refreshLastUpdated(overrideDate) {
        if (overrideDate) currentLastModified = overrideDate;
        var el = document.getElementById('last-updated');
        if (!el || !currentLastModified) return;
        var d = new Date(currentLastModified);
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

    function copyEmail(labelEl) {
        var zh = document.documentElement.lang === 'zh';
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

    document.addEventListener('click', function (e) {
        var trigger = e.target && e.target.closest ? e.target.closest('[data-email-copy]') : null;
        if (!trigger) return;
        copyEmail(trigger.querySelector('[data-email-label]') || trigger);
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
    window.addEventListener('nb:navigate', syncEmailLabels);

    refreshLastUpdated();
})();
