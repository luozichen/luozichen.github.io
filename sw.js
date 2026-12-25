/* Minimal network-first service worker for PWA installability on luozichen.github.io.
   Caches only same-origin static assets as an offline fallback; never caches API requests
   or external origins, and always prefers fresh network responses when online. */
const CACHE_NAME = 'nb-pwa-v1';

self.addEventListener('install', function () {
    self.skipWaiting();
});

self.addEventListener('activate', function (event) {
    event.waitUntil(
        caches.keys().then(function (keys) {
            return Promise.all(
                keys.filter(function (k) { return k !== CACHE_NAME; })
                    .map(function (k) { return caches.delete(k); })
            );
        }).then(function () {
            return self.clients.claim();
        })
    );
});

self.addEventListener('fetch', function (event) {
    var req = event.request;
    if (req.method !== 'GET') return;

    var url;
    try {
        url = new URL(req.url);
    } catch (e) {
        return;
    }

    // Only handle same-origin non-API requests
    if (url.origin !== self.location.origin) return;
    if (url.pathname.indexOf('/api/') === 0) return;

    event.respondWith(
        fetch(req).then(function (res) {
            if (res && res.ok && res.type === 'basic') {
                var copy = res.clone();
                caches.open(CACHE_NAME).then(function (cache) {
                    var putDone = cache.put(req, copy);
                    if (url.searchParams.has('v')) {
                        cache.keys().then(function (keys) {
                            keys.forEach(function (k) {
                                try {
                                    var ku = new URL(k.url);
                                    if (ku.pathname === url.pathname && ku.search !== url.search) {
                                        cache.delete(k);
                                    }
                                } catch (e) {}
                            });
                        }).catch(function () {});
                    }
                    return putDone;
                }).catch(function () {});
            }
            return res;
        }).catch(function () {
            return caches.match(req).then(function (cached) {
                return cached || caches.match('/');
            });
        })
    );
});
