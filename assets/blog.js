/* Blog feed, filtering, likes, and lightbox logic for blog.html */
const BLOG_API_BASE = (window.nb && window.nb.API_BASE) || 'https://luozichen.pythonanywhere.com';
const BLOG_API_TIMEOUT_MS = 12000;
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

function fetchBlogJson(url, options) {
    if (window.nb && window.nb.fetchWithTimeout) {
        return window.nb.fetchWithTimeout(url, options, BLOG_API_TIMEOUT_MS);
    }
    if (typeof AbortController === 'undefined') return fetch(url, options);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), BLOG_API_TIMEOUT_MS);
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

function paintPostCommentButton(btn, postId, lang) {
    const isOpen = openCommentPosts.has(postId);
    const count = typeof postCommentCounts[postId] === 'number' && isFinite(postCommentCounts[postId])
        ? postCommentCounts[postId]
        : 0;
    btn.classList.toggle('is-open', isOpen);
    btn.setAttribute('aria-expanded', String(isOpen));
    const lblText = lang === 'zh' ? '评论' : 'Comment';
    btn.setAttribute('aria-label', lblText);
    const lblEl = btn.querySelector('.nb-post-comment-lbl');
    if (lblEl) lblEl.textContent = lblText;
    const numEl = btn.querySelector('.nb-stat-num');
    if (numEl) {
        if (count > 0) {
            numEl.textContent = count.toLocaleString();
            numEl.hidden = false;
        } else {
            numEl.textContent = '';
            numEl.hidden = true;
        }
    }
}

function syncAllPostCommentButtons() {
    const lang = currentLang();
    document.querySelectorAll('button.nb-post-comment[data-post-id]').forEach(btn => {
        const pid = btn.getAttribute('data-post-id');
        if (pid) paintPostCommentButton(btn, pid, lang);
    });
}

function loadPostCommentCounts() {
    fetchBlogJson(BLOG_API_BASE + '/api/posts/comments', { method: 'GET' })
        .then(r => (r.ok ? r.json() : null))
        .then(d => {
            if (!d || typeof d !== 'object' || !d.counts || typeof d.counts !== 'object') return;
            postCommentCounts = Object.assign({}, d.counts);
            savePostCommentsCache();
            syncAllPostCommentButtons();
        })
        .catch(() => { /* backend offline */ });
}

function formatCommentTime(iso, lang) {
    try {
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(d);
    } catch (e) {
        return '';
    }
}

function renderCommentItems(listEl, comments, lang) {
    if (!comments || comments.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'nb-comment-empty';
        empty.textContent = lang === 'zh' ? '还没有评论，来抢个沙发吧。' : 'No comments yet. Be the first to say hi.';
        listEl.replaceChildren(empty);
        return;
    }
    const frag = document.createDocumentFragment();
    comments.forEach(c => {
        const item = document.createElement('div');
        item.className = 'nb-comment-item';

        const meta = document.createElement('div');
        meta.className = 'nb-comment-meta';

        const authorEl = document.createElement('strong');
        authorEl.className = 'nb-comment-author';
        authorEl.textContent = c.author || (lang === 'zh' ? '匿名' : 'Anonymous');
        meta.appendChild(authorEl);

        const timeStr = formatCommentTime(c.created_at, lang);
        if (timeStr) {
            const timeEl = document.createElement('span');
            timeEl.className = 'nb-comment-time';
            timeEl.textContent = timeStr;
            meta.appendChild(timeEl);
        }
        item.appendChild(meta);

        const bodyEl = document.createElement('p');
        bodyEl.className = 'nb-comment-body';
        bodyEl.textContent = c.body || '';
        item.appendChild(bodyEl);

        frag.appendChild(item);
    });
    listEl.replaceChildren(frag);
}

function buildCommentsDrawer(postId, lang) {
    const drawer = document.createElement('div');
    drawer.className = 'nb-comments';
    drawer.setAttribute('data-comments-for', postId);

    const listEl = document.createElement('div');
    listEl.className = 'nb-comment-list';
    if (Array.isArray(postCommentsCache[postId])) {
        renderCommentItems(listEl, postCommentsCache[postId], lang);
    } else {
        const loading = document.createElement('p');
        loading.className = 'nb-comment-empty';
        loading.textContent = lang === 'zh' ? '正在加载评论…' : 'Loading comments…';
        listEl.appendChild(loading);
    }
    drawer.appendChild(listEl);

    const form = document.createElement('form');
    form.className = 'nb-comment-form';

    const row = document.createElement('div');
    row.className = 'nb-comment-row';

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'nb-comment-input';
    nameInput.maxLength = 40;
    nameInput.placeholder = lang === 'zh' ? '昵称（可选）' : 'Name (optional)';
    nameInput.setAttribute('aria-label', nameInput.placeholder);
    try {
        const savedAuthor = localStorage.getItem('nb_comment_author');
        if (savedAuthor) nameInput.value = savedAuthor;
    } catch (e) { /* private mode */ }
    row.appendChild(nameInput);

    // Hidden honeypot input to deter automated spam
    const hpInput = document.createElement('input');
    hpInput.type = 'text';
    hpInput.className = 'nb-hp';
    hpInput.tabIndex = -1;
    hpInput.autocomplete = 'off';
    hpInput.setAttribute('aria-hidden', 'true');
    row.appendChild(hpInput);

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'nb-comment-submit';
    submitBtn.textContent = lang === 'zh' ? '发表' : 'Post';
    row.appendChild(submitBtn);

    const bodyInput = document.createElement('textarea');
    bodyInput.className = 'nb-comment-textarea';
    bodyInput.rows = 2;
    bodyInput.maxLength = 1000;
    bodyInput.required = true;
    bodyInput.placeholder = lang === 'zh' ? '写下你的评论…' : 'Write a comment…';
    bodyInput.setAttribute('aria-label', bodyInput.placeholder);

    const statusEl = document.createElement('p');
    statusEl.className = 'nb-comment-status';
    statusEl.hidden = true;

    form.appendChild(bodyInput);
    form.appendChild(row);
    form.appendChild(statusEl);
    drawer.appendChild(form);

    const doneBar = document.createElement('div');
    doneBar.className = 'nb-comment-done';
    doneBar.hidden = true;

    const doneMsg = document.createElement('span');
    doneMsg.className = 'nb-comment-empty';
    doneMsg.textContent = lang === 'zh' ? '评论已发表' : 'Comment posted';
    doneBar.appendChild(doneMsg);

    const againBtn = document.createElement('button');
    againBtn.type = 'button';
    againBtn.className = 'nb-post-copy';
    againBtn.textContent = lang === 'zh' ? '再写一条' : 'Write another';
    againBtn.addEventListener('click', () => {
        doneBar.hidden = true;
        form.hidden = false;
        bodyInput.focus();
    });
    doneBar.appendChild(againBtn);
    drawer.appendChild(doneBar);

    form.addEventListener('submit', e => {
        e.preventDefault();
        const nowZh = currentLang() === 'zh';
        const text = bodyInput.value.trim();
        if (!text) return;
        const authorVal = nameInput.value.trim();
        try {
            if (authorVal) localStorage.setItem('nb_comment_author', authorVal);
        } catch (err) { /* private mode */ }

        submitBtn.disabled = true;
        submitBtn.textContent = nowZh ? '发送中…' : 'Posting…';
        statusEl.hidden = true;
        statusEl.textContent = '';

        fetchBlogJson(BLOG_API_BASE + '/api/posts/comment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                post_id: postId,
                author: authorVal,
                body: text,
                website: hpInput.value
            })
        })
            .then(r => r.json().catch(() => ({})).then(d => ({ ok: r.ok, status: r.status, data: d })))
            .then(res => {
                if (!res.ok || !res.data || !res.data.comment) {
                    const msg = res.status === 429
                        ? (nowZh ? '发言太频繁，请稍后再试。' : 'Too many comments. Please wait a minute.')
                        : (nowZh ? '发表失败，请稍后重试。' : 'Could not post comment. Please try again.');
                    statusEl.textContent = msg;
                    statusEl.hidden = false;
                    return;
                }
                const list = Array.isArray(postCommentsCache[postId]) ? postCommentsCache[postId] : [];
                list.push(res.data.comment);
                postCommentsCache[postId] = list;
                if (typeof res.data.count === 'number' && isFinite(res.data.count)) {
                    postCommentCounts[postId] = res.data.count;
                } else {
                    postCommentCounts[postId] = list.length;
                }
                savePostCommentsCache();
                syncAllPostCommentButtons();
                renderCommentItems(listEl, list, currentLang());
                bodyInput.value = '';
                form.hidden = true;
                doneMsg.textContent = currentLang() === 'zh' ? '评论已发表' : 'Comment posted';
                againBtn.textContent = currentLang() === 'zh' ? '再写一条' : 'Write another';
                doneBar.hidden = false;
            })
            .catch(() => {
                statusEl.textContent = nowZh ? '网络异常，请稍后重试。' : 'Network error. Please try again.';
                statusEl.hidden = false;
            })
            .finally(() => {
                submitBtn.disabled = false;
                submitBtn.textContent = currentLang() === 'zh' ? '发表' : 'Post';
            });
    });

    if (!Array.isArray(postCommentsCache[postId])) {
        fetchBlogJson(BLOG_API_BASE + '/api/posts/comments?post_id=' + encodeURIComponent(postId), { method: 'GET' })
            .then(r => (r.ok ? r.json() : null))
            .then(d => {
                if (!d || !Array.isArray(d.comments)) throw new Error('bad response');
                postCommentsCache[postId] = d.comments;
                postCommentCounts[postId] = d.comments.length;
                savePostCommentsCache();
                syncAllPostCommentButtons();
                renderCommentItems(listEl, d.comments, currentLang());
            })
            .catch(() => {
                const err = document.createElement('p');
                err.className = 'nb-comment-empty';
                err.textContent = currentLang() === 'zh' ? '评论加载失败，请稍后重试。' : 'Could not load comments right now.';
                listEl.replaceChildren(err);
            });
    }

    return drawer;
}

function copyPostPermalink(postId, postEl, onCopied) {
    highlightedPostId = postId;
    document.querySelectorAll('.nb-post.is-target').forEach(el => el.classList.remove('is-target'));
    if (postEl) postEl.classList.add('is-target');
    const url = window.location.origin + window.location.pathname + '#' + postId;
    try { history.replaceState(null, '', '#' + postId); } catch (e) { /* ignore */ }
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => {
            if (onCopied) onCopied();
        }).catch(() => {});
    }
}

function paintPostLikeButton(btn, postId, lang) {
    const liked = postLikedSet.has(postId);
    const pending = pendingPostLikes.has(postId);
    const baseCount = typeof postLikeCounts[postId] === 'number' && isFinite(postLikeCounts[postId])
        ? postLikeCounts[postId]
        : 0;
    const displayCount = pending ? baseCount + 1 : baseCount;

    btn.classList.toggle('is-liked', liked);
    btn.setAttribute('aria-pressed', String(liked));
    const lblText = lang === 'zh' ? (liked ? '已赞' : '点赞') : (liked ? 'Liked' : 'Like');
    btn.setAttribute('aria-label', lblText);

    const lblEl = btn.querySelector('.nb-post-like-lbl');
    if (lblEl) lblEl.textContent = lblText;

    const numEl = btn.querySelector('.nb-stat-num');
    if (numEl) {
        if (displayCount > 0) {
            numEl.textContent = displayCount.toLocaleString();
            numEl.hidden = false;
        } else {
            numEl.textContent = '';
            numEl.hidden = true;
        }
    }
}

function syncAllPostLikeButtons() {
    const lang = currentLang();
    document.querySelectorAll('button.nb-post-like[data-post-id]').forEach(btn => {
        const pid = btn.getAttribute('data-post-id');
        if (pid) paintPostLikeButton(btn, pid, lang);
    });
}

function loadPostLikes() {
    fetchBlogJson(BLOG_API_BASE + '/api/posts/likes', { method: 'GET' })
        .then(r => (r.ok ? r.json() : null))
        .then(d => {
            if (!d || typeof d !== 'object') return;
            if (d.counts && typeof d.counts === 'object') {
                postLikeCounts = Object.assign({}, d.counts);
            }
            if (Array.isArray(d.liked)) {
                d.liked.forEach(pid => {
                    if (isSafePostId(pid)) {
                        serverConfirmedPostLikes.add(pid);
                        postLikedSet.add(pid);
                    }
                });
            }
            savePostLikesCache();
            syncAllPostLikeButtons();
        })
        .catch(() => { /* backend offline */ });
}

function handlePostLikeClick(postId, btn) {
    btn.classList.remove('is-pop');
    void btn.offsetWidth;
    btn.classList.add('is-pop');
    setTimeout(() => btn.classList.remove('is-pop'), 220);

    if (postLikedSet.has(postId) || pendingPostLikes.has(postId)) return;

    pendingPostLikes.add(postId);
    postLikedSet.add(postId);
    paintPostLikeButton(btn, postId, currentLang());

    fetchBlogJson(BLOG_API_BASE + '/api/posts/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ post_id: postId })
    })
        .then(r => {
            if (!r.ok) throw new Error('post like failed');
            return r.json().catch(() => ({}));
        })
        .then(d => {
            pendingPostLikes.delete(postId);
            serverConfirmedPostLikes.add(postId);
            if (d && typeof d.likes === 'number' && isFinite(d.likes)) {
                postLikeCounts[postId] = d.likes;
            }
            savePostLikesCache();
            syncAllPostLikeButtons();
        })
        .catch(() => {
            pendingPostLikes.delete(postId);
            if (!serverConfirmedPostLikes.has(postId)) {
                postLikedSet.delete(postId);
            }
            syncAllPostLikeButtons();
        });
}

function currentLang() {
    if (document.documentElement.lang === 'zh') return 'zh';
    try {
        const saved = localStorage.getItem('preferred-lang');
        if (saved === 'zh' || saved === 'en') return saved;
    } catch (e) { /* private mode */ }
    const sys = (navigator.languages && navigator.languages[0]) || navigator.language || '';
    return /^zh(?:-|$)/i.test(sys) ? 'zh' : 'en';
}

function isSafeImagePath(src) {
    return typeof src === 'string' && /^images\/[A-Za-z0-9._/-]+$/.test(src) && !src.includes('..');
}

function isSafePostId(id) {
    return typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id);
}

// Categories are data keys; the badge label depends on the active language
const CATEGORY_LABELS = {
    'Physics': { en: 'Physics', zh: '物理', cls: 'is-physics' },
    'Machine Learning': { en: 'Machine Learning', zh: '机器学习', cls: 'is-ml' },
    'Running': { en: 'Running', zh: '跑步', cls: 'is-running' },
    'Theory': { en: 'Theory', zh: '理论', cls: 'is-theory' }
};

function updateActiveTagBar() {
    const bar = document.getElementById('active-tag-bar');
    if (!bar) return;
    if (!activeTag) {
        bar.classList.add('hidden');
        bar.replaceChildren();
        return;
    }
    const lang = currentLang();
    const label = document.createElement('span');
    label.textContent = lang === 'zh' ? '标签筛选：' : 'Filtered by tag:';
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'nb-tag is-on';
    clearBtn.title = lang === 'zh' ? '清除标签筛选' : 'Clear tag filter';
    clearBtn.textContent = '#' + activeTag + ' ×';
    clearBtn.addEventListener('click', () => filterByTag(null));
    bar.replaceChildren(label, clearBtn);
    bar.classList.remove('hidden');
}

function syncCategoryButtons() {
    const filterIds = {
        'All': 'filter-all',
        'Physics': 'filter-physics',
        'Machine Learning': 'filter-ml',
        'Running': 'filter-running',
        'Theory': 'filter-theory'
    };
    Object.keys(filterIds).forEach(cat => {
        const btn = document.getElementById(filterIds[cat]);
        if (btn) {
            const on = !activeTag && cat === activeCategory;
            btn.className = on ? 'nb-filter is-on' : 'nb-filter';
            btn.setAttribute('aria-pressed', String(on));
        }
    });
}

function focusHashPost(smooth) {
    const raw = (window.location.hash || '').slice(1);
    if (!isSafePostId(raw)) return;
    const target = document.getElementById(raw);
    if (!target) return;
    if (highlightedPostId) {
        const prev = document.getElementById(highlightedPostId);
        if (prev) prev.classList.remove('is-target');
    }
    highlightedPostId = raw;
    target.classList.add('is-target');
    target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'center' });
}

function mergeAndSortPosts(staticPosts, livePosts) {
    const byId = Object.create(null);
    const merged = [];
    const addList = list => {
        if (!Array.isArray(list)) return;
        list.forEach(p => {
            if (!p || typeof p !== 'object') return;
            const pid = isSafePostId(p.id) ? p.id : null;
            if (pid && byId[pid]) return;
            if (pid) byId[pid] = true;
            merged.push(p);
        });
    };
    addList(livePosts);
    addList(staticPosts);
    merged.sort((a, b) => new Date(b.date) - new Date(a.date));
    return merged;
}

// Load posts from static JSON and merge any live API posts
async function loadFeed() {
    try {
        const staticPromise = fetch('blog/posts.json').then(r => {
            if (!r.ok) throw new Error('Failed to fetch posts');
            return r.json();
        });
        const livePromise = fetchBlogJson(BLOG_API_BASE + '/api/posts', { method: 'GET' })
            .then(r => (r.ok ? r.json() : null))
            .then(d => (d && Array.isArray(d.posts) ? d.posts : []))
            .catch(() => []);

        const [staticPosts, livePosts] = await Promise.all([staticPromise, livePromise]);
        allPosts = mergeAndSortPosts(staticPosts, livePosts);
        renderTimeline();
        if (window.location.hash) {
            requestAnimationFrame(() => focusHashPost(false));
        }
    } catch (error) {
        const timeline = document.getElementById('timeline');
        const lang = currentLang();
        const errBox = document.createElement('div');
        errBox.className = 'py-10 nb-error font-mono text-xs';
        errBox.textContent = lang === 'zh' ? '加载动态流失败，请稍后再试。' : 'Failed to load feed. Please try again later.';
        timeline.replaceChildren(errBox);
    }
}

// Render Timeline based on category/tag filters and language selection
function renderTimeline() {
    const timeline = document.getElementById('timeline');
    const lang = currentLang();
    updateActiveTagBar();
    syncCategoryButtons();

    let filteredPosts = activeCategory === 'All'
        ? allPosts
        : allPosts.filter(post => {
            if (Array.isArray(post.category)) {
                return post.category.includes(activeCategory);
            }
            return post.category === activeCategory;
        });

    if (activeTag) {
        filteredPosts = filteredPosts.filter(post =>
            Array.isArray(post.tags) && post.tags.includes(activeTag)
        );
    }

    if (filteredPosts.length === 0) {
        const emptyBox = document.createElement('div');
        emptyBox.className = 'py-10 text-muted font-mono text-xs';
        emptyBox.textContent = lang === 'zh' ? '暂无匹配动态。' : 'No matching posts found.';
        timeline.replaceChildren(emptyBox);
        return;
    }

    const frag = document.createDocumentFragment();
    filteredPosts.forEach(post => {
        const date = new Date(post.date);
        const dateStr = formatDate(date, lang, post.timezone);
        const content = lang === 'zh' ? post.content.zh : post.content.en;
        const location = post.location ? (lang === 'zh' ? post.location.zh : post.location.en) : '';

        const postEl = document.createElement('article');
        const validId = isSafePostId(post.id) ? post.id : null;
        if (validId) postEl.id = validId;
        postEl.className = 'nb-post space-y-3' + (validId && validId === highlightedPostId ? ' is-target' : '');

        // Header row
        const header = document.createElement('div');
        header.className = 'flex items-center gap-3';

        const avatar = document.createElement('img');
        avatar.src = 'images/profile.jpg';
        avatar.alt = 'Zichen';
        avatar.className = 'w-8 h-8 rounded border border-border bg-surface shrink-0 object-cover';
        header.appendChild(avatar);

        const metaCol = document.createElement('div');
        metaCol.className = 'min-w-0';

        const heading = document.createElement('h2');
        heading.className = 'text-[1.08rem] font-bold text-foreground flex flex-wrap items-center gap-1.5';
        heading.appendChild(document.createTextNode(lang === 'zh' ? '罗子辰' : 'Zichen Luo'));

        const categories = Array.isArray(post.category) ? post.category : (post.category ? [post.category] : []);
        categories.forEach(cat => {
            const meta = CATEGORY_LABELS[cat];
            const badge = document.createElement('span');
            badge.className = 'nb-badge' + (meta ? ' ' + meta.cls : '');
            badge.textContent = (meta && meta[lang]) || cat;
            heading.appendChild(badge);
        });
        metaCol.appendChild(heading);

        const metaRow = document.createElement('div');
        metaRow.className = 'text-[12px] font-mono text-muted mt-0.5 flex flex-wrap items-baseline gap-x-1.5';
        if (validId) {
            const permalink = document.createElement('a');
            permalink.href = '#' + validId;
            permalink.className = 'nb-permalink';
            permalink.title = lang === 'zh' ? '复制直达链接' : 'Copy link to post';
            permalink.textContent = dateStr;
            let copyTimer = 0;
            permalink.addEventListener('click', () => {
                highlightedPostId = validId;
                document.querySelectorAll('.nb-post.is-target').forEach(el => el.classList.remove('is-target'));
                postEl.classList.add('is-target');
                const url = window.location.origin + window.location.pathname + '#' + validId;
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(url).then(() => {
                        const nowZh = currentLang() === 'zh';
                        permalink.textContent = nowZh ? '已复制链接' : 'Link copied';
                        clearTimeout(copyTimer);
                        copyTimer = setTimeout(() => { permalink.textContent = dateStr; }, 1400);
                    }).catch(() => {});
                }
            });
            metaRow.appendChild(permalink);
        } else {
            const dateSpan = document.createElement('span');
            dateSpan.textContent = dateStr;
            metaRow.appendChild(dateSpan);
        }
        if (location) {
            const locSpan = document.createElement('span');
            locSpan.textContent = '· ' + location;
            metaRow.appendChild(locSpan);
        }
        metaCol.appendChild(metaRow);

        header.appendChild(metaCol);
        postEl.appendChild(header);

        // Post body
        const bodyP = document.createElement('p');
        bodyP.className = 'text-[1.12rem] text-foreground/90 leading-[1.75] whitespace-pre-line';
        bodyP.textContent = content || '';
        postEl.appendChild(bodyP);

        // Optional attached image
        if (isSafeImagePath(post.image)) {
            const imgWrap = document.createElement('div');
            imgWrap.className = 'mt-3 border border-border rounded overflow-hidden max-w-md bg-surface flex justify-center';
            const imgBtn = document.createElement('button');
            imgBtn.type = 'button';
            imgBtn.className = 'block w-full p-0 border-0 bg-transparent cursor-zoom-in flex justify-center';
            imgBtn.setAttribute('aria-label', lang === 'zh' ? '放大查看图片' : 'Zoom image');
            const img = document.createElement('img');
            img.src = post.image;
            img.alt = 'Post attachment';
            img.loading = 'lazy';
            img.className = 'max-w-full h-auto max-h-[28rem] object-contain hover:opacity-95 transition-opacity duration-150';
            imgBtn.addEventListener('click', () => openImageModal(post.image, imgBtn));
            imgBtn.appendChild(img);
            imgWrap.appendChild(imgBtn);
            postEl.appendChild(imgWrap);
        }

        // Post footer row: clickable tags + per-post like button
        const hasTags = Array.isArray(post.tags) && post.tags.length > 0;
        if (hasTags || validId) {
            const footRow = document.createElement('div');
            footRow.className = 'nb-post-foot';

            if (hasTags) {
                const tagsWrap = document.createElement('div');
                tagsWrap.className = 'flex flex-wrap gap-1.5';
                post.tags.forEach(tag => {
                    const tagBtn = document.createElement('button');
                    tagBtn.type = 'button';
                    const isSelected = activeTag === tag;
                    tagBtn.className = isSelected ? 'nb-tag is-on' : 'nb-tag';
                    tagBtn.setAttribute('aria-pressed', String(isSelected));
                    tagBtn.textContent = '#' + tag;
                    tagBtn.addEventListener('click', () => filterByTag(isSelected ? null : tag));
                    tagsWrap.appendChild(tagBtn);
                });
                footRow.appendChild(tagsWrap);
            }

            if (validId) {
                const actions = document.createElement('div');
                actions.className = 'nb-post-actions';

                const copyBtn = document.createElement('button');
                copyBtn.type = 'button';
                copyBtn.className = 'nb-post-copy';
                const copyTitle = lang === 'zh' ? '复制直达链接' : 'Copy link to post';
                copyBtn.setAttribute('aria-label', copyTitle);
                copyBtn.title = copyTitle;
                copyBtn.appendChild(createLinkSvg());
                const copyLbl = document.createElement('span');
                copyLbl.textContent = lang === 'zh' ? '链接' : 'Link';
                copyBtn.appendChild(copyLbl);
                let copyBtnTimer = 0;
                copyBtn.addEventListener('click', () => {
                    copyPostPermalink(validId, postEl, () => {
                        const nowZh = currentLang() === 'zh';
                        copyLbl.textContent = nowZh ? '已复制' : 'Copied';
                        copyBtn.classList.add('is-copied');
                        clearTimeout(copyBtnTimer);
                        copyBtnTimer = setTimeout(() => {
                            copyLbl.textContent = currentLang() === 'zh' ? '链接' : 'Link';
                            copyBtn.classList.remove('is-copied');
                        }, 1400);
                    });
                });
                actions.appendChild(copyBtn);

                const commentBtn = document.createElement('button');
                commentBtn.type = 'button';
                commentBtn.className = 'nb-post-copy nb-post-comment';
                commentBtn.setAttribute('data-post-id', validId);
                commentBtn.appendChild(createCommentSvg());
                const commLbl = document.createElement('span');
                commLbl.className = 'nb-post-comment-lbl';
                commentBtn.appendChild(commLbl);
                const commNum = document.createElement('strong');
                commNum.className = 'nb-stat-num';
                commentBtn.appendChild(commNum);
                paintPostCommentButton(commentBtn, validId, lang);
                commentBtn.addEventListener('click', () => {
                    const existing = postEl.querySelector('.nb-comments[data-comments-for="' + validId + '"]');
                    if (openCommentPosts.has(validId)) {
                        openCommentPosts.delete(validId);
                        if (existing) existing.remove();
                    } else {
                        openCommentPosts.add(validId);
                        if (!existing) {
                            postEl.appendChild(buildCommentsDrawer(validId, currentLang()));
                        }
                    }
                    paintPostCommentButton(commentBtn, validId, currentLang());
                });
                actions.appendChild(commentBtn);

                const likeBtn = document.createElement('button');
                likeBtn.type = 'button';
                likeBtn.className = 'nb-like nb-post-like';
                likeBtn.setAttribute('data-post-id', validId);
                likeBtn.appendChild(createHeartSvg());
                const lblSpan = document.createElement('span');
                lblSpan.className = 'nb-post-like-lbl';
                likeBtn.appendChild(lblSpan);
                const numStrong = document.createElement('strong');
                numStrong.className = 'nb-stat-num';
                likeBtn.appendChild(numStrong);
                paintPostLikeButton(likeBtn, validId, lang);
                likeBtn.addEventListener('click', () => handlePostLikeClick(validId, likeBtn));
                actions.appendChild(likeBtn);

                footRow.appendChild(actions);
            }

            postEl.appendChild(footRow);
            if (validId && openCommentPosts.has(validId)) {
                postEl.appendChild(buildCommentsDrawer(validId, lang));
            }
        }

        frag.appendChild(postEl);
    });
    timeline.replaceChildren(frag);
    if (window.nbRenderMath) window.nbRenderMath(timeline);
}

function formatDate(date, lang, tz) {
    const targetTz = tz || 'Asia/Shanghai';

    const timeStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: targetTz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).format(date);

    const dateStr = new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
        timeZone: targetTz,
        year: 'numeric',
        month: 'short',
        day: 'numeric'
    }).format(date);

    // Timezone suffix abbreviation (CST, SGT, JST, GMT, BST, UTC, ...)
    let tzName = ' CST';
    const TZ_ABBR = {
        'Asia/Shanghai': 'CST',
        'Asia/Singapore': 'SGT',
        'Asia/Tokyo': 'JST',
        'UTC': 'UTC'
    };
    if (TZ_ABBR[targetTz]) {
        tzName = ` ${TZ_ABBR[targetTz]}`;
    } else {
        try {
            const parts = new Intl.DateTimeFormat('en-GB', {
                timeZone: targetTz,
                timeZoneName: 'short'
            }).formatToParts(date);
            const tzPart = parts.find(p => p.type === 'timeZoneName');
            if (tzPart) {
                let val = tzPart.value;
                if (val === 'GMT+1' || val === 'GMT+01:00') val = 'BST';
                else if (val === 'GMT' || val === 'GMT+0' || val === 'GMT+00:00') val = 'GMT';
                tzName = ` ${val}`;
            }
        } catch (e) {
            if (targetTz === 'Europe/London') tzName = ' GMT/BST';
        }
    }

    return lang === 'zh'
        ? `${dateStr} ${timeStr}${tzName}`
        : `${dateStr} at ${timeStr}${tzName}`;
}

function filterPosts(category) {
    activeCategory = category;
    activeTag = null;
    renderTimeline();
}

function filterByTag(tag) {
    activeTag = tag;
    if (tag) activeCategory = 'All';
    renderTimeline();
}

// Lightbox Zoom Modal triggers
let modalTriggerEl = null;

function openImageModal(src, triggerEl) {
    if (!isSafeImagePath(src)) return;
    modalTriggerEl = triggerEl || document.activeElement;
    const modal = document.getElementById('image-modal');
    const img = document.getElementById('modal-img');
    const closeBtn = document.getElementById('modal-close');
    img.src = src;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        if (closeBtn) closeBtn.focus();
    }, 10);
}

function closeImageModal() {
    const modal = document.getElementById('image-modal');
    if (!modal || modal.classList.contains('hidden')) return;
    modal.classList.add('opacity-0');
    setTimeout(() => {
        modal.classList.remove('flex');
        modal.classList.add('hidden');
        if (modalTriggerEl && typeof modalTriggerEl.focus === 'function') {
            modalTriggerEl.focus();
        }
        modalTriggerEl = null;
    }, 200);
}

document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeImageModal();
});

window.addEventListener('hashchange', () => {
    if (!document.getElementById('timeline')) return;
    const raw = (window.location.hash || '').slice(1);
    if (!isSafePostId(raw)) return;
    if (!document.getElementById(raw) && (activeCategory !== 'All' || activeTag)) {
        activeCategory = 'All';
        activeTag = null;
        renderTimeline();
    }
    focusHashPost(true);
});

window.addEventListener('nb:langchange', () => {
    if (document.getElementById('timeline') && allPosts.length > 0) renderTimeline();
});

window.addEventListener('nb:private-action', () => {
    if (document.getElementById('timeline')) loadFeed();
});

window.nbInitBlog = function () {
    if (!document.getElementById('timeline')) return;
    activeCategory = 'All';
    activeTag = null;
    highlightedPostId = null;
    if (allPosts.length > 0) {
        renderTimeline();
        if (window.location.hash) {
            requestAnimationFrame(() => focusHashPost(false));
        }
    } else {
        loadFeed();
    }
    loadPostLikes();
    loadPostCommentCounts();
};

window.nbInitBlog();
