/* Feed timeline, filtering, inline Markdown, likes, comments, and lightbox for feed.html */
const FEED_API_BASE = (window.nb && window.nb.API_BASE) || 'https://luozichen.pythonanywhere.com';
const FEED_API_TIMEOUT_MS = 20000;
const LIVE_POSTS_CACHE_KEY = 'nb_live_posts_cache';
let allPosts = [];
let activeCategory = 'All';
let activeTag = null;
let highlightedPostId = null;

let postLikeCounts = {};
let postLikedSet = new Set();
let serverConfirmedPostLikes = new Set();
let pendingPostLikes = new Set();

let postCommentCounts = {};
let postCommentsCache = Object.create(null);
let openCommentPosts = new Set();

try {
    const cachedCounts = JSON.parse(localStorage.getItem('nb_post_likes_cache') || '{}');
    if (cachedCounts && typeof cachedCounts === 'object') postLikeCounts = cachedCounts;
    const cachedLiked = JSON.parse(localStorage.getItem('nb_post_liked_ids') || '[]');
    if (Array.isArray(cachedLiked)) postLikedSet = new Set(cachedLiked);
    const cachedCommCounts = JSON.parse(localStorage.getItem('nb_post_comments_cache') || '{}');
    if (cachedCommCounts && typeof cachedCommCounts === 'object') postCommentCounts = cachedCommCounts;
} catch (e) { /* private mode */ }

function savePostCommentsCache() {
    try {
        localStorage.setItem('nb_post_comments_cache', JSON.stringify(postCommentCounts));
    } catch (e) { /* private mode */ }
}

function savePostLikesCache() {
    try {
        localStorage.setItem('nb_post_likes_cache', JSON.stringify(postLikeCounts));
        localStorage.setItem('nb_post_liked_ids', JSON.stringify(Array.from(postLikedSet)));
    } catch (e) { /* private mode */ }
}

function fetchFeedJson(url, options) {
    if (window.nb && window.nb.fetchWithTimeout) {
        return window.nb.fetchWithTimeout(url, options, FEED_API_TIMEOUT_MS);
    }
    if (typeof AbortController === 'undefined') return fetch(url, options);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FEED_API_TIMEOUT_MS);
    const opts = Object.assign({}, options, { signal: ctrl.signal });
    return fetch(url, opts).finally(() => clearTimeout(timer));
}

function createHeartSvg() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'nb-stat-icon nb-like-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.9');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z');
    svg.appendChild(path);
    return svg;
}

function createLinkSvg() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'nb-stat-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.9');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const p1 = document.createElementNS(NS, 'path');
    p1.setAttribute('d', 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71');
    const p2 = document.createElementNS(NS, 'path');
    p2.setAttribute('d', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71');
    svg.appendChild(p1);
    svg.appendChild(p2);
    return svg;
}

function createCommentSvg() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'nb-stat-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.9');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z');
    svg.appendChild(p);
    return svg;
}

function getFeedSiteRoot() {
    return (window.nb && window.nb.SITE_ROOT) || (location.origin + '/');
}

function resolveSiteUrl(relPath) {
    try {
        return new URL(relPath, getFeedSiteRoot()).href;
    } catch (e) {
        return relPath;
    }
}

function isSafeHref(url) {
    if (typeof url !== 'string') return false;
    const u = url.trim();
    if (/^https?:\/\//i.test(u)) return true;
    if (u.includes('..')) return false;
    return /^(?:#[A-Za-z0-9_-]+|[A-Za-z0-9_./-]+\.html(?:#[A-Za-z0-9_-]+)?)$/.test(u);
}

// Safely render lightweight inline Markdown ([label](url), **bold**, *italic*, `code`) using DOM nodes only.
function appendInlineMarkdown(parent, text) {
    const str = typeof text === 'string' ? text : '';
    const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g;
    let pos = 0;
    let m;
    while ((m = re.exec(str)) !== null) {
        if (m.index > pos) {
            parent.appendChild(document.createTextNode(str.slice(pos, m.index)));
        }
        if (m[1] !== undefined && m[2] !== undefined) {
            const label = m[1];
            const href = m[2];
            if (isSafeHref(href)) {
                const a = document.createElement('a');
                if (/^https?:\/\//i.test(href)) {
                    a.href = href;
                    a.target = '_blank';
                    a.rel = 'noopener noreferrer';
                } else if (href.startsWith('#')) {
                    a.href = href;
                } else {
                    a.href = resolveSiteUrl(href);
                }
                a.className = 'nb-feed-link';
                a.textContent = label;
                parent.appendChild(a);
            } else {
                parent.appendChild(document.createTextNode(m[0]));
            }
        } else if (m[3] !== undefined) {
            const strong = document.createElement('strong');
            strong.textContent = m[3];
            parent.appendChild(strong);
        } else if (m[4] !== undefined) {
            const em = document.createElement('em');
            em.textContent = m[4];
            parent.appendChild(em);
        } else if (m[5] !== undefined) {
            const code = document.createElement('code');
            code.textContent = m[5];
            parent.appendChild(code);
        }
        pos = re.lastIndex;
    }
    if (pos < str.length) {
        parent.appendChild(document.createTextNode(str.slice(pos)));
    }
}
