/* Footer view counter and like button. */
(function () {
    var API_BASE = 'https://luozichen.pythonanywhere.com';
    var API_TIMEOUT_MS = 12000;
    var elViews = document.getElementById('siteViewsCount');
    var elLikes = document.getElementById('siteLikesCount');
    var btnLike = document.getElementById('siteLikeBtn');
    var lblLike = document.getElementById('siteLikeLabel');

    var liked = false;
    var serverConfirmedLiked = false;
    var likePending = false;
    var lastKnownLikes = null;
    try { liked = localStorage.getItem('nb_site_liked') === '1'; } catch (e) { /* private mode */ }

    function isZh() {
        return document.documentElement.lang === 'zh';
    }

    function formatCount(n) {
        return typeof n === 'number' && isFinite(n) && n >= 0 ? n.toLocaleString() : '—';
    }

    function setCounts(views, likes) {
        if (elViews && typeof views === 'number' && isFinite(views)) {
            elViews.textContent = formatCount(views);
            try { localStorage.setItem('nb_views_cache', String(views)); } catch (e) {}
        }
        if (typeof likes === 'number' && isFinite(likes)) {
            lastKnownLikes = likes;
            if (elLikes) elLikes.textContent = formatCount(likePending ? likes + 1 : likes);
            try { localStorage.setItem('nb_likes_cache', String(likes)); } catch (e) {}
        }
    }

    function paintLiked() {
        if (!btnLike) return;
        btnLike.classList.toggle('is-liked', liked);
        btnLike.setAttribute('aria-pressed', String(liked));
        if (lblLike) {
            lblLike.setAttribute('data-en', liked ? 'Liked' : 'Like');
            lblLike.setAttribute('data-zh', liked ? '已赞' : '点赞');
            lblLike.textContent = isZh()
                ? (liked ? '已赞' : '点赞')
                : (liked ? 'Liked' : 'Like');
        }
    }

    function popHeart() {
        if (!btnLike) return;
        btnLike.classList.remove('is-pop');
        void btnLike.offsetWidth;
        btnLike.classList.add('is-pop');
        setTimeout(function () { btnLike.classList.remove('is-pop'); }, 220);
    }

    // Hydrate from local cache immediately so reloads never flash blanks
    try {
        var cachedViews = parseInt(localStorage.getItem('nb_views_cache') || '', 10);
        var cachedLikes = parseInt(localStorage.getItem('nb_likes_cache') || '', 10);
        if (!isNaN(cachedViews) && elViews) elViews.textContent = formatCount(cachedViews);
        if (!isNaN(cachedLikes)) {
            lastKnownLikes = cachedLikes;
            if (elLikes) elLikes.textContent = formatCount(cachedLikes);
        }
    } catch (e) {}

    paintLiked();
    window.addEventListener('nb:langchange', paintLiked);

    function fetchWithTimeout(url, options, ms) {
        if (typeof AbortController === 'undefined') return fetch(url, options);
        var ctrl = new AbortController();
        var timer = setTimeout(function () { ctrl.abort(); }, ms || API_TIMEOUT_MS);
        var opts = Object.assign({}, options, { signal: ctrl.signal });
        return fetch(url, opts).finally(function () { clearTimeout(timer); });
    }

    var page = window.location.pathname.replace(/^\/+/, '') || 'index.html';
    var payload = {
        page: page,
        referrer: document.referrer || 'direct',
        screen_resolution: window.screen.width + 'x' + window.screen.height,
        language: navigator.language || 'unknown'
    };

    function sendHello() {
        payload.page = window.location.pathname.replace(/^\/+/, '') || 'index.html';
        fetchWithTimeout(API_BASE + '/api/hello', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }, API_TIMEOUT_MS)
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (d) {
                if (!d || typeof d !== 'object') return;
                var views = typeof d.views === 'number' ? d.views : d.count;
                var likes = typeof d.likes === 'number' ? d.likes : null;
                setCounts(views, likes);
                if (d.liked === true) {
                    serverConfirmedLiked = true;
                    if (!liked) {
                        liked = true;
                        paintLiked();
                    }
                    try { localStorage.setItem('nb_site_liked', '1'); } catch (e) {}
                }
            })
            .catch(function () { /* analytics offline */ });
    }

    if (document.prerendering) {
        document.addEventListener('prerenderingchange', sendHello, { once: true });
    } else {
        sendHello();
    }
    window.addEventListener('nb:navigate', function () {
        var nextPage = window.location.pathname.replace(/^\/+/, '') || 'index.html';
        if (nextPage !== payload.page) sendHello();
    });

    if (btnLike) {
        btnLike.addEventListener('click', function () {
            popHeart();
            if (liked || likePending) return;

            likePending = true;
            liked = true;
            paintLiked();

            if (elLikes && lastKnownLikes !== null) {
                elLikes.textContent = formatCount(lastKnownLikes + 1);
            }

            fetchWithTimeout(API_BASE + '/api/like', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: '{}'
            }, API_TIMEOUT_MS)
                .then(function (r) {
                    if (!r.ok) throw new Error('like failed');
                    return r.json().catch(function () { return {}; });
                })
                .then(function (d) {
                    likePending = false;
                    serverConfirmedLiked = true;
                    try { localStorage.setItem('nb_site_liked', '1'); } catch (e) {}
                    if (d && typeof d.likes === 'number') {
                        setCounts(null, d.likes);
                    }
                })
                .catch(function () {
                    likePending = false;
                    if (!serverConfirmedLiked) {
                        liked = false;
                        paintLiked();
                        if (elLikes) {
                            elLikes.textContent = lastKnownLikes !== null ? formatCount(lastKnownLikes) : '—';
                        }
                    }
                });
        });
    }
})();
