function filterPosts(category) {
    activeCategory = category;
    activeTag = null;
    syncUrlFilterParams();
    renderTimeline();
}

function filterByTag(tag) {
    activeTag = tag;
    if (tag) activeCategory = 'All';
    syncUrlFilterParams();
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
    img.src = resolveSiteUrl(src);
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
        syncUrlFilterParams();
        renderTimeline();
    }
    focusHashPost(true);
});

window.addEventListener('nb:langchange', () => {
    if (document.getElementById('timeline') && allPosts.length > 0) renderTimeline();
});

window.addEventListener('nb:private-action', () => {
    if (document.getElementById('timeline')) loadFeed();
    if (document.querySelector('.nb-feed-preview')) window.nbInitFeedPreview();
});

window.nbInitFeed = function () {
    if (!document.getElementById('timeline')) return;
    readInitialFilterFromUrl();
    highlightedPostId = null;
    if (allPosts.length > 0) {
        updateFilterCounts();
        renderTimeline();
        if (window.location.hash) {
            requestAnimationFrame(() => focusHashPost(false));
        }
    }
    loadFeed();
    loadPostLikes();
    loadPostCommentCounts();
};

window.nbInitFeedPreview = function () {
    if (document.getElementById('timeline')) return;
    const previewMount = document.querySelector('.nb-feed-preview');
    if (!previewMount) return;
    if (allPosts.length > 0) {
        renderFeedPreview(previewMount, allPosts);
    } else {
        const cachedLive = readCachedLivePosts();
        if (cachedLive.length >= 2) {
            renderFeedPreview(previewMount, mergeAndSortPosts([], cachedLive));
        }
    }
    loadFeedPreview(previewMount);
};

window.nbInitFeed();
window.nbInitFeedPreview();
