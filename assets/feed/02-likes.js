function copyPostPermalink(postId, postEl, onCopied) {
    highlightedPostId = postId;
    document.querySelectorAll('.nb-post.is-target').forEach(el => el.classList.remove('is-target'));
    if (postEl) postEl.classList.add('is-target');
    const url = window.location.origin + window.location.pathname + '#' + postId;
    try { history.replaceState(null, '', window.location.pathname + window.location.search + '#' + postId); } catch (e) { /* ignore */ }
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
    fetchFeedJson(FEED_API_BASE + '/api/posts/likes', { method: 'GET' })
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

    fetchFeedJson(FEED_API_BASE + '/api/posts/like', {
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
