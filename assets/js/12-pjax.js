/* Always-on soft navigation (PJAX) for same-origin site pages.
   Keeps the Document, nav rail, browser fullscreen, and presenter mode intact
   when navigating between pages on the site, with automatic fallback to normal
   navigation if anything unexpected occurs. */
(function () {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    if (!window.fetch || !window.DOMParser || !window.history || !history.pushState) return;

    var NON_HTML_RE = /\.(?:pdf|png|jpe?g|gif|webp|svg|ico|zip|gz|tar|xml|json|txt|css|js|woff2?|mp4|webm)$/i;
    var activeController = null;
    var loadedScripts = Object.create(null);
    var currentPathKey = location.pathname + location.search;

    function isSoftNavLink(a) {
        if (!a || a.target === '_blank' || a.hasAttribute('download') || a.hasAttribute('data-no-soft-nav')) return false;
        if (a.origin !== location.origin) return false;
        var raw = a.getAttribute('href') || '';
        if (!raw || raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('javascript:')) return false;
        if (a.pathname.indexOf('/articles/') === 0) return false;
        if (NON_HTML_RE.test(a.pathname)) return false;
        return true;
    }

    function getPageFooter(wrap) {
        if (!wrap) return null;
        for (var i = wrap.children.length - 1; i >= 0; i--) {
            if (wrap.children[i].tagName === 'FOOTER') return wrap.children[i];
        }
        return null;
    }

    function extractContentNodes(wrap) {
        var nodes = [];
        var anchor = wrap.querySelector('.nb-top-controls') || wrap.querySelector('.nb-fs-pill') || wrap.querySelector('#nb-rail');
        var footer = getPageFooter(wrap);
        var cur = anchor ? anchor.nextSibling : wrap.firstChild;
        while (cur && cur !== footer) {
            nodes.push(cur);
            cur = cur.nextSibling;
        }
        return nodes;
    }

    function syncHeadMeta(doc) {
        if (doc.title) document.title = doc.title;
        var newDesc = doc.querySelector('meta[name="description"]');
        var curDesc = document.querySelector('meta[name="description"]');
        if (newDesc && curDesc) curDesc.setAttribute('content', newDesc.getAttribute('content') || '');
        var newCanon = doc.querySelector('link[rel="canonical"]');
        var curCanon = document.querySelector('link[rel="canonical"]');
        if (newCanon && curCanon) curCanon.setAttribute('href', newCanon.getAttribute('href') || '');
    }

    function syncRailNav(doc) {
        var curLinks = document.querySelectorAll('#nb-rail nav a[href]');
        var newLinks = doc.querySelectorAll('#nb-rail nav a[href]');
        if (curLinks.length && curLinks.length === newLinks.length) {
            for (var i = 0; i < curLinks.length; i++) {
                var href = newLinks[i].getAttribute('href');
                if (href !== null) curLinks[i].setAttribute('href', href);
                var ariaCur = newLinks[i].getAttribute('aria-current');
                if (ariaCur) curLinks[i].setAttribute('aria-current', ariaCur);
                else curLinks[i].removeAttribute('aria-current');
            }
        }
        var curTrees = document.querySelectorAll('#nb-rail nav .nb-rail-tree');
        var newTrees = doc.querySelectorAll('#nb-rail nav .nb-rail-tree');
        if (curTrees.length && curTrees.length === newTrees.length) {
            for (var j = 0; j < curTrees.length; j++) {
                curTrees[j].classList.toggle('is-active', newTrees[j].classList.contains('is-active'));
            }
        }
    }

    function syncBodyModal(doc) {
        var curModal = document.getElementById('image-modal');
        var newModal = doc.getElementById('image-modal');
        if (newModal && !curModal) {
            document.body.appendChild(document.importNode(newModal, true));
        } else if (!newModal && curModal) {
            curModal.parentNode.removeChild(curModal);
        }
    }

    function ensurePageStyles(doc, targetUrl) {
        var links = doc.querySelectorAll('link[rel="stylesheet"][data-page-style]');
        var pending = [];
        for (var i = 0; i < links.length; i++) {
            var key = links[i].getAttribute('data-page-style');
            if (!key || document.head.querySelector('link[data-page-style="' + key + '"]')) continue;
            var rawHref = links[i].getAttribute('href');
            if (!rawHref) continue;
            var absHref = new URL(rawHref, targetUrl).href;
            pending.push(new Promise(function (resolve) {
                var el = document.createElement('link');
                el.rel = 'stylesheet';
                el.href = absHref;
                el.setAttribute('data-page-style', key);
                el.onload = resolve;
                el.onerror = resolve;
                document.head.appendChild(el);
            }));
        }
        return pending.length ? Promise.all(pending) : Promise.resolve();
    }

    function loadExternalScriptOnce(absSrc, isModule) {
        if (loadedScripts[absSrc]) return;
        loadedScripts[absSrc] = true;
        var s = document.createElement('script');
        if (isModule) s.type = 'module';
        s.src = absSrc;
        document.body.appendChild(s);
    }

    function runPageScripts(doc, targetUrl) {
        // 1. Feed (feed.html) and home page feed preview (index.html)
        if (document.getElementById('timeline')) {
            if (typeof window.nbInitFeed === 'function') {
                window.nbInitFeed();
            } else {
                var feedTag = doc.querySelector('script[src*="feed.js"]');
                if (feedTag) {
                    loadExternalScriptOnce(new URL(feedTag.getAttribute('src'), targetUrl).href, false);
                }
            }
        } else if (document.querySelector('.nb-feed-preview')) {
            if (typeof window.nbInitFeedPreview === 'function') {
                window.nbInitFeedPreview();
            } else {
                var previewFeedTag = doc.querySelector('script[src*="feed.js"]');
                if (previewFeedTag) {
                    loadExternalScriptOnce(new URL(previewFeedTag.getAttribute('src'), targetUrl).href, false);
                }
            }
        }

        // 2. 3D spectrometer viewer (research/index.html)
        if (document.getElementById('cshine3dMount')) {
            if (typeof window.nbInitCshine3D === 'function') {
                window.nbInitCshine3D();
            } else {
                var c3dTag = doc.querySelector('script[src*="cshine-3d.js"]');
                if (c3dTag) {
                    loadExternalScriptOnce(new URL(c3dTag.getAttribute('src'), targetUrl).href, true);
                }
            }
        }

        // 3. Notes PDF blob viewer (notes.html)
        if (document.querySelector('[onclick*="viewPaper"]') && typeof window.viewPaper !== 'function') {
            var notesTag = doc.querySelector('script[src*="notes.js"]');
            if (notesTag) {
                loadExternalScriptOnce(new URL(notesTag.getAttribute('src'), targetUrl).href, false);
            }
        }

        // 4. Nuclear electronics playground (study/research/playground.html)
        if (document.getElementById('pgApp')) {
            if (typeof window.nbInitPlayground === 'function') {
                window.nbInitPlayground();
            } else {
                var pgTag = doc.querySelector('script[src*="playground.js"]');
                if (pgTag) {
                    loadExternalScriptOnce(new URL(pgTag.getAttribute('src'), targetUrl).href, false);
                }
            }
        }
    }

    function scrollAfterNav(targetUrl, isPop) {
        var hash = new URL(targetUrl).hash;
        if (hash && hash.length > 1) {
            var target = document.getElementById(hash.slice(1));
            if (target) {
                target.scrollIntoView({ behavior: 'auto' });
                return;
            }
        }
        if (!isPop) window.scrollTo(0, 0);
    }

    function navigate(targetUrl, pushHistory) {
        if (activeController) {
            try { activeController.abort(); } catch (e) {}
            activeController = null;
        }
        var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        activeController = ctrl;

        var opts = { credentials: 'same-origin' };
        if (ctrl) opts.signal = ctrl.signal;

        return fetch(targetUrl, opts)
            .then(function (res) {
                var ctype = res.headers.get('content-type') || '';
                if (!res.ok || (ctype && ctype.indexOf('text/html') === -1)) {
                    throw new Error('Non-HTML or error response');
                }
                var lastMod = res.headers.get('last-modified') || '';
                return res.text().then(function (html) {
                    return { html: html, lastMod: lastMod, finalUrl: res.url || targetUrl };
                });
            })
            .then(function (data) {
                if (activeController !== ctrl) return;
                activeController = null;

                var doc = new DOMParser().parseFromString(data.html, 'text/html');
                var newWrap = doc.querySelector('.nb-wrap');
                var curWrap = document.querySelector('.nb-wrap');
                var curFooter = getPageFooter(curWrap);
                var newFooter = getPageFooter(newWrap);
                if (!newWrap || !curWrap || !curFooter || !newFooter) {
                    location.href = targetUrl;
                    return;
                }

                var doSwap = function () {
                    try {
                        if (typeof window.nbDestroyCshine3D === 'function') {
                            window.nbDestroyCshine3D();
                        }

                        if (pushHistory) {
                            history.pushState(null, '', targetUrl);
                        }
                        currentPathKey = location.pathname + location.search;

                        syncHeadMeta(doc);
                        document.body.className = doc.body.className;
                        curWrap.className = newWrap.className;
                        curFooter.className = newFooter.className;
                        syncRailNav(doc);
                        syncBodyModal(doc);

                        // Swap content between .nb-top-controls and direct-child <footer>
                        var curNodes = extractContentNodes(curWrap);
                        for (var i = 0; i < curNodes.length; i++) {
                            curWrap.removeChild(curNodes[i]);
                        }
                        var newNodes = extractContentNodes(newWrap);
                        var frag = document.createDocumentFragment();
                        for (var j = 0; j < newNodes.length; j++) {
                            frag.appendChild(document.importNode(newNodes[j], true));
                        }
                        curWrap.insertBefore(frag, curFooter);

                        var newSourceLang = (doc.documentElement.getAttribute('data-page-lang') === 'zh' || doc.documentElement.lang === 'zh') ? 'zh' : 'en';
                        if (window.nbApplyLangCurrent) window.nbApplyLangCurrent(curWrap, newSourceLang);
                        if (window.nbRefreshLastUpdated) window.nbRefreshLastUpdated(data.lastMod || undefined);
                        if (window.nbRenderMath) window.nbRenderMath(curWrap);

                        scrollAfterNav(targetUrl, !pushHistory);
                        window.dispatchEvent(new CustomEvent('nb:navigate', { detail: { url: targetUrl } }));
                        runPageScripts(doc, targetUrl);
                    } catch (swapErr) {
                        location.href = targetUrl;
                    }
                };

                return ensurePageStyles(doc, data.finalUrl).then(function () {
                    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                    if (document.startViewTransition && !reduced) {
                        document.startViewTransition(doSwap);
                    } else {
                        doSwap();
                    }
                });
            })
            .catch(function (err) {
                if (err && err.name === 'AbortError') return;
                location.href = targetUrl;
            });
    }

    document.addEventListener('click', function (e) {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!isSoftNavLink(a)) return;

        var dest = new URL(a.href);
        if (dest.pathname === location.pathname && dest.search === location.search) {
            if (!dest.hash) {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
            return;
        }

        e.preventDefault();
        navigate(a.href, true);
    });

    window.nbNavigate = navigate;

    window.addEventListener('popstate', function () {
        var nextKey = location.pathname + location.search;
        if (nextKey === currentPathKey) {
            scrollAfterNav(location.href, true);
            return;
        }
        navigate(location.href, false);
    });
})();
