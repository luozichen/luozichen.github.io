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
    fetchFeedJson(FEED_API_BASE + '/api/posts/comments', { method: 'GET' })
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

        fetchFeedJson(FEED_API_BASE + '/api/posts/comment', {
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
        fetchFeedJson(FEED_API_BASE + '/api/posts/comments?post_id=' + encodeURIComponent(postId), { method: 'GET' })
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
