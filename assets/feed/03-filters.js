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

const CATEGORY_LABELS = {
    'Physics': { en: 'Physics', zh: '物理', cls: 'is-physics' },
    'Machine Learning': { en: 'ML & AI', zh: '机器学习', cls: 'is-ml' },
    'Running': { en: 'Running', zh: '跑步', cls: 'is-running' },
    'Theory': { en: 'Theory', zh: '理论', cls: 'is-theory' }
};

function syncUrlFilterParams() {
    try {
        const params = new URLSearchParams(window.location.search);
        if (activeTag) {
            params.set('tag', activeTag);
            params.delete('cat');
        } else if (activeCategory && activeCategory !== 'All') {
            params.set('cat', activeCategory);
            params.delete('tag');
        } else {
            params.delete('cat');
            params.delete('tag');
        }
        const qs = params.toString();
        const nextUrl = window.location.pathname + (qs ? '?' + qs : '') + (window.location.hash || '');
        history.replaceState(null, '', nextUrl);
    } catch (e) { /* ignore */ }
}

function readInitialFilterFromUrl() {
    try {
        const params = new URLSearchParams(window.location.search);
        const tag = params.get('tag');
        const cat = params.get('cat');
        if (tag && /^[A-Za-z0-9_-]+$/.test(tag)) {
            activeTag = tag;
            activeCategory = 'All';
            return;
        }
        if (cat && (cat === 'All' || Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, cat))) {
            activeCategory = cat;
            activeTag = null;
            return;
        }
    } catch (e) { /* ignore */ }
    activeCategory = 'All';
    activeTag = null;
}

function updateFilterCounts() {
    const counts = { All: allPosts.length };
    allPosts.forEach(post => {
        const cats = Array.isArray(post.category) ? post.category : (post.category ? [post.category] : []);
        cats.forEach(c => { counts[c] = (counts[c] || 0) + 1; });
    });
    document.querySelectorAll('[data-filter-count]').forEach(el => {
        const key = el.getAttribute('data-filter-count');
        if (key) el.textContent = String(counts[key] || 0);
    });
}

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

function getPostImages(post) {
    const imgs = [];
    if (Array.isArray(post.images)) {
        post.images.forEach(src => {
            if (isSafeImagePath(src)) imgs.push(src);
        });
    } else if (isSafeImagePath(post.image)) {
        imgs.push(post.image);
    }
    return imgs;
}

function getLocalYear(date, tz) {
    const targetTz = tz || 'Asia/Shanghai';
    try {
        const y = new Intl.DateTimeFormat('en-US', { timeZone: targetTz, year: 'numeric' }).format(date);
        const n = parseInt(y, 10);
        if (!isNaN(n)) return n;
    } catch (e) { /* fallback */ }
    return date.getUTCFullYear();
}
