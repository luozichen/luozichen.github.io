function readCachedLivePosts() {
    try {
        const raw = JSON.parse(localStorage.getItem(LIVE_POSTS_CACHE_KEY) || '[]');
        return Array.isArray(raw) ? raw.filter(p => p && typeof p === 'object' && typeof p.date === 'string') : [];
    } catch (e) {
        return [];
    }
}

function saveCachedLivePosts(posts) {
    try {
        localStorage.setItem(LIVE_POSTS_CACHE_KEY, JSON.stringify(Array.isArray(posts) ? posts.slice(0, 50) : []));
    } catch (e) { /* private mode */ }
}

// data/feed.json plus whatever the live API has, newest first. Shared by the
// feed timeline and the two-post preview on the home page.
async function fetchAllPosts() {
    const staticPromise = fetch(resolveSiteUrl('data/feed.json')).then(r => {
        if (!r.ok) throw new Error('Failed to fetch posts');
        return r.json();
    });
    const livePromise = fetchFeedJson(FEED_API_BASE + '/api/posts', { method: 'GET' })
        .then(r => (r.ok ? r.json() : null))
        .then(d => (d && Array.isArray(d.posts) ? { ok: true, posts: d.posts } : { ok: false, posts: [] }))
        .catch(() => ({ ok: false, posts: [] }));

    const [staticPosts, liveRes] = await Promise.all([staticPromise, livePromise]);
    let livePosts = liveRes.posts;
    if (liveRes.ok) {
        saveCachedLivePosts(livePosts);
    } else {
        livePosts = readCachedLivePosts();
    }
    const merged = mergeAndSortPosts(staticPosts, livePosts);
    allPosts = merged;
    return merged;
}

// Load posts from static JSON and merge any live API posts
async function loadFeed() {
    try {
        allPosts = await fetchAllPosts();
        if (!document.getElementById('timeline')) return;
        updateFilterCounts();
        renderTimeline();
        if (window.location.hash) {
            requestAnimationFrame(() => focusHashPost(false));
        }
    } catch (error) {
        const timeline = document.getElementById('timeline');
        if (!timeline || timeline.children.length > 0) return; // keep pre-rendered HTML if fetch failed
        const lang = currentLang();
        const errBox = document.createElement('div');
        errBox.className = 'py-10 nb-error font-mono text-xs';
        errBox.textContent = lang === 'zh' ? '加载动态流失败，请稍后再试。' : 'Failed to load feed. Please try again later.';
        timeline.replaceChildren(errBox);
    }
}

// Home page preview: the two newest posts, resolved the same way as the feed so a
// post that only exists live appears without waiting for a rebuild. English only,
// like the rest of the feed's post text.
function previewDateString(date, tz) {
    try {
        return new Intl.DateTimeFormat('en-US', {
            timeZone: tz || 'Asia/Shanghai',
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        }).format(date);
    } catch (error) {
        return date.toISOString().slice(0, 10);
    }
}

function previewText(post) {
    const title = post.title && typeof post.title === 'object' ? (post.title.en || post.title.zh) : '';
    const body = post.content && typeof post.content === 'object' ? (post.content.en || post.content.zh) : '';
    const plain = String(title || body || '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .trim();
    return plain.length > 110 ? plain.slice(0, 109).trimEnd() + '…' : plain;
}

function renderFeedPreview(mount, posts) {
    if (!mount || !mount.isConnected || !Array.isArray(posts) || !posts.length) return;
    const items = posts.slice(0, 2).map(post => {
        const item = document.createElement('div');
        item.className = 'nb-feed-preview-item';
        const dateEl = document.createElement('span');
        dateEl.className = 'nb-feed-preview-date';
        dateEl.textContent = previewDateString(new Date(post.date), post.timezone);
        const textEl = document.createElement('span');
        textEl.className = 'nb-feed-preview-text';
        textEl.textContent = previewText(post);
        item.append(dateEl, textEl);
        return item;
    });
    if (items.length) mount.replaceChildren(...items);
}

async function loadFeedPreview(mount) {
    try {
        const posts = await fetchAllPosts();
        renderFeedPreview(mount, posts);
    } catch (error) {
        /* the pre-rendered preview stays if the fetch fails */
    }
}

// Feed entries are English-only by his call (the builder in
// scripts/sitebuild/pages.py applies the same rule): post-derived text never
// follows the language toggle, so switching to 中文 leaves the posts in English.
function buildPostCard(post, lang) {
    const date = new Date(post.date);
    const dateStr = formatDate(date, post.timezone);
    const content = (post.content && (post.content.en || post.content.zh)) || '';
    const titleObj = post.title;
    const titleStr = (titleObj && typeof titleObj === 'object')
        ? (titleObj.en || titleObj.zh || '').trim()
        : '';
    const location = post.location ? post.location.en : '';

    const postEl = document.createElement('article');
    const validId = isSafePostId(post.id) ? post.id : null;
    if (validId) postEl.id = validId;
    postEl.className = 'nb-post' + (validId && validId === highlightedPostId ? ' is-target' : '');

    // Crisp metadata header (no repeated avatar/name)
    const metaHeader = document.createElement('header');
    metaHeader.className = 'nb-post-meta';

    const metaLeft = document.createElement('div');
    metaLeft.className = 'nb-post-meta-left';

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
        metaLeft.appendChild(permalink);
    } else {
        const dateSpan = document.createElement('span');
        dateSpan.textContent = dateStr;
        metaLeft.appendChild(dateSpan);
    }

    if (location) {
        const locSpan = document.createElement('span');
        locSpan.className = 'nb-post-loc';
        locSpan.textContent = '· ' + location;
        metaLeft.appendChild(locSpan);
    }
    metaHeader.appendChild(metaLeft);

    const categories = Array.isArray(post.category) ? post.category : (post.category ? [post.category] : []);
    if (categories.length > 0) {
        const catsWrap = document.createElement('div');
        catsWrap.className = 'nb-post-cats';
        categories.forEach(cat => {
            const meta = CATEGORY_LABELS[cat];
            const badge = document.createElement('span');
            badge.className = 'nb-badge' + (meta ? ' ' + meta.cls : '');
            badge.textContent = (meta && meta.en) || cat;
            catsWrap.appendChild(badge);
        });
        metaHeader.appendChild(catsWrap);
    }
    postEl.appendChild(metaHeader);

    // Optional milestone title
    if (titleStr) {
        const titleEl = document.createElement('h3');
        titleEl.className = 'nb-post-title';
        titleEl.textContent = titleStr;
        postEl.appendChild(titleEl);
    }

    // Post body with safe inline Markdown
    const bodyP = document.createElement('p');
    bodyP.className = 'nb-post-body';
    appendInlineMarkdown(bodyP, content);
    postEl.appendChild(bodyP);

    // Optional single image or multi-image grid
    const imgs = getPostImages(post);
    if (imgs.length === 1) {
        const imgWrap = document.createElement('div');
        imgWrap.className = 'nb-post-media';
        const imgBtn = document.createElement('button');
        imgBtn.type = 'button';
        imgBtn.className = 'nb-post-img-btn';
        imgBtn.setAttribute('aria-label', lang === 'zh' ? '放大查看图片' : 'Zoom image');
        const img = document.createElement('img');
        img.src = resolveSiteUrl(imgs[0]);
        img.alt = 'Post attachment';
        img.loading = 'lazy';
        imgBtn.addEventListener('click', () => openImageModal(imgs[0], imgBtn));
        imgBtn.appendChild(img);
        imgWrap.appendChild(imgBtn);
        postEl.appendChild(imgWrap);
    } else if (imgs.length > 1) {
        const grid = document.createElement('div');
        grid.className = 'nb-post-gallery ' + (imgs.length === 2 ? 'is-2' : 'is-3');
        imgs.forEach(src => {
            const imgBtn = document.createElement('button');
            imgBtn.type = 'button';
            imgBtn.className = 'nb-post-img-btn';
            imgBtn.setAttribute('aria-label', lang === 'zh' ? '放大查看图片' : 'Zoom image');
            const img = document.createElement('img');
            img.src = resolveSiteUrl(src);
            img.alt = 'Post attachment';
            img.loading = 'lazy';
            imgBtn.addEventListener('click', () => openImageModal(src, imgBtn));
            imgBtn.appendChild(img);
            grid.appendChild(imgBtn);
        });
        postEl.appendChild(grid);
    }

    // Post footer row: clickable tags + quieter actions
    const hasTags = Array.isArray(post.tags) && post.tags.length > 0;
    if (hasTags || validId) {
        const footRow = document.createElement('footer');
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

    return postEl;
}

// Render Timeline grouped by year
function renderTimeline() {
    const timeline = document.getElementById('timeline');
    if (!timeline) return;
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

    const yearsOrder = [];
    const byYear = Object.create(null);
    filteredPosts.forEach(post => {
        const yr = getLocalYear(new Date(post.date), post.timezone);
        if (!byYear[yr]) {
            yearsOrder.push(yr);
            byYear[yr] = [];
        }
        byYear[yr].push(post);
    });

    const frag = document.createDocumentFragment();
    yearsOrder.forEach(yr => {
        const entries = byYear[yr];
        const group = document.createElement('section');
        group.className = 'nb-year-group';
        group.setAttribute('data-year', String(yr));

        const head = document.createElement('h2');
        head.className = 'nb-year-head';
        const yrSpan = document.createElement('span');
        yrSpan.textContent = String(yr);
        const cntSpan = document.createElement('span');
        cntSpan.className = 'nb-year-count';
        cntSpan.textContent = entries.length + (entries.length === 1 ? ' post' : ' posts');
        head.appendChild(yrSpan);
        head.appendChild(cntSpan);
        group.appendChild(head);

        const list = document.createElement('div');
        list.className = 'nb-year-list';
        entries.forEach(post => list.appendChild(buildPostCard(post, lang)));
        group.appendChild(list);

        frag.appendChild(group);
    });

    timeline.replaceChildren(frag);
    if (window.nbRenderMath) window.nbRenderMath(timeline);
}

function formatDate(date, tz) {
    const targetTz = tz || 'Asia/Shanghai';

    const timeStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: targetTz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).format(date);

    const dateStr = new Intl.DateTimeFormat('en-US', {
        timeZone: targetTz,
        year: 'numeric',
        month: 'short',
        day: 'numeric'
    }).format(date);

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

    return `${dateStr} · ${timeStr}${tzName}`;
}
