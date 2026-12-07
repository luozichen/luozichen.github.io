/* Blog feed, filtering, and lightbox logic for blog.html */
let allPosts = [];
let activeCategory = 'All';
let activeTag = null;
let highlightedPostId = null;

function currentLang() {
    if (document.documentElement.lang === 'zh') return 'zh';
    try { return localStorage.getItem('preferred-lang') === 'zh' ? 'zh' : 'en'; } catch (e) { return 'en'; }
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

// Load Blog Posts from JSON
async function loadFeed() {
    try {
        const response = await fetch('blog/posts.json');
        if (!response.ok) throw new Error("Failed to fetch posts");
        allPosts = await response.json();
        allPosts.sort((a, b) => new Date(b.date) - new Date(a.date));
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

        // Clickable tags
        if (Array.isArray(post.tags) && post.tags.length > 0) {
            const tagsWrap = document.createElement('div');
            tagsWrap.className = 'flex flex-wrap gap-1.5 pt-1';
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
            postEl.appendChild(tagsWrap);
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
    if (modal.classList.contains('hidden')) return;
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
    if (allPosts.length > 0) renderTimeline();
});

loadFeed();
