/* Interactive 3D CSHINE+ spectrometer viewer for research/index.html.
   3D detector layout & TOF collision animation adapted from Haojie Zhang (with permission),
   restyled for luozichen.github.io warm light/dark tokens and bilingual UI.
   Modularized into ./cshine-3d/detectors.js (instanced hardware & highlight pool) and
   ./cshine-3d/fx.js (zero-alloc collision FX), with render-on-demand (0 GPU when idle),
   WebGL context-loss recovery, and full GPU disposal on PJAX teardown.
   Depends on Three.js 0.169.0 minified pinned in the page's importmap. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildDetectors } from './cshine-3d/detectors.js';
import { createCollisionFX } from './cshine-3d/fx.js';

function disposeSceneResources(scene) {
    const geometries = new Set();
    const materials = new Set();
    scene.traverse((obj) => {
        if (obj.geometry) geometries.add(obj.geometry);
        if (obj.material) {
            if (Array.isArray(obj.material)) {
                for (let i = 0; i < obj.material.length; i++) materials.add(obj.material[i]);
            } else {
                materials.add(obj.material);
            }
        }
    });
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
}

function initCshinePlus3D() {
    if (window.nbDestroyCshine3D) window.nbDestroyCshine3D();
    const mount = document.getElementById('cshine3dMount');
    if (!mount) return;

    const pauseChip = document.getElementById('cshinePauseChip');
    const readoutEl = document.getElementById('cshineEventReadout');
    const capEl = document.getElementById('cshine3dCap');
    const eraButtons = Array.from(document.querySelectorAll('[data-cshine-era]'));
    const legNeutronEl = document.getElementById('cshineLegNeutron');
    const legSsdEl = document.getElementById('cshineLegSsd');
    const legGammaEl = document.getElementById('cshineLegGamma');
    const legRccItem = document.getElementById('cshineLegRccItem');

    const ERA_META = {
        '2024': {
            capEn: 'CSHINE 2024 (RIBLL1) layout matching CSHINEROOT v2024: 1×20 neutron wall (15 cm), 8 SSDTs, 15 CsI(Tl) γ crystals (corner missing) with 3-sided veto and Al/Pb shielding, and 4 T0 + 4 multiplicity units.',
            capZh: 'CSHINE 2024（RIBLL1）布局（与 CSHINEROOT v2024 一致）：1 组 20 单元 15 cm 中子墙、8 套 SSDT、15 块 CsI(Tl) γ 阵列（缺一角）配三面反符合与铝/铅屏蔽、以及 4 T0 + 4 多重度单元。',
            neuEn: 'Neutron Wall (1×20 · 15 cm)',
            neuZh: '中子墙 (1×20 · 15 cm)',
            ssdEn: 'SSDT (8)',
            ssdZh: 'SSDT 望远镜 (8)',
            gamEn: 'CsI(Tl) γ (15) + 3 Veto',
            gamZh: 'CsI(Tl) γ (15) + 3 反符合',
            hasRcc: false
        },
        '2027': {
            capEn: 'CSHINE 2027 layout matching CSHINEROOT v2027: 2×20 neutron walls (15 cm + 10 cm), 12 SSDTs, full 4×4 CsI(Tl) γ array (16) with 3-sided veto and rear Pb, and 4 T0 + 4 multiplicity units.',
            capZh: 'CSHINE 2027 布局（与 CSHINEROOT v2027 一致）：2 组 20 单元中子墙（15 cm + 10 cm）、12 套 SSDT、完整 4×4 CsI(Tl) γ 阵列（16 块）配三面反符合与后铅块、以及 4 T0 + 4 多重度单元。',
            neuEn: 'Neutron Walls (2×20 · 15+10 cm)',
            neuZh: '中子墙 (2×20 · 15+10 cm)',
            ssdEn: 'SSDT (12)',
            ssdZh: 'SSDT 望远镜 (12)',
            gamEn: '4×4 CsI(Tl) γ (16) + 3 Veto',
            gamZh: '4×4 CsI(Tl) γ (16) + 3 反符合',
            hasRcc: false
        },
        '2030': {
            capEn: 'CSHINE+ (2030) baseline matching CSHINEROOT v2030_plus: 3×20 neutron walls (15 + 10 + 10 cm), 12 SSDTs, 4×4 CsI(Tl) γ array (16; planned expansion toward 2×5×5) with 3-sided veto and rear Pb, 4 T0 + 4 multiplicity, and forward 3-ring RCC.',
            capZh: 'CSHINE+（2030）基准布局（与 CSHINEROOT v2030_plus 一致）：3 组 20 单元中子墙（15+10+10 cm）、12 套 SSDT、4×4 CsI(Tl) γ 阵列（16 块，远期拟拓展至 2×5×5）配三面反符合与后铅块、4 T0 + 4 多重度与前角三环 RCC。',
            neuEn: 'Neutron Walls (3×20 · 15+10+10 cm)',
            neuZh: '中子墙 (3×20 · 15+10+10 cm)',
            ssdEn: 'SSDT (12)',
            ssdZh: 'SSDT 望远镜 (12)',
            gamEn: '4×4 CsI(Tl) γ (16) + 3 Veto',
            gamZh: '4×4 CsI(Tl) γ (16) + 3 反符合',
            hasRcc: true
        }
    };

    function setBiText(el, en, zh) {
        if (!el) return;
        el.setAttribute('data-en', en);
        el.setAttribute('data-zh', zh);
        el.textContent = isZhLang() ? zh : en;
    }

    function paintEraMeta(era) {
        const m = ERA_META[era] || ERA_META['2030'];
        setBiText(capEl, m.capEn, m.capZh);
        setBiText(legNeutronEl, m.neuEn, m.neuZh);
        setBiText(legSsdEl, m.ssdEn, m.ssdZh);
        setBiText(legGammaEl, m.gamEn, m.gamZh);
        if (legRccItem) legRccItem.hidden = !m.hasRcc;
        for (const btn of eraButtons) {
            const active = btn.getAttribute('data-cshine-era') === era;
            btn.setAttribute('aria-selected', String(active));
            btn.classList.toggle('is-active', active);
        }
    }

    function isDarkTheme() {
        const attr = document.documentElement.getAttribute('data-theme');
        if (attr === 'dark') return true;
        if (attr === 'light') return false;
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }

    function isZhLang() {
        return document.documentElement.lang === 'zh';
    }

    // Persistent DOM nodes avoid recreating <strong> + Text 60x/s during event flight
    let readoutStrong = null;
    let readoutDetail = null;
    let lastReadoutKey = '';
    function setReadout(label, detail) {
        if (!readoutEl) return;
        const key = label + '\0' + detail;
        if (key === lastReadoutKey) return;
        lastReadoutKey = key;
        if (!readoutStrong || !readoutStrong.isConnected) {
            readoutStrong = document.createElement('strong');
            readoutDetail = document.createTextNode('');
            readoutEl.replaceChildren(readoutStrong, readoutDetail);
        }
        readoutStrong.textContent = label;
        readoutDetail.nodeValue = ' ' + detail;
    }

    function showFallback() {
        const msg = document.createElement('div');
        msg.className = 'nb-3d-fallback';
        msg.textContent = isZhLang()
            ? '当前浏览器不支持 WebGL，无法显示三维谱仪模型。'
            : 'WebGL is unavailable in this browser; 3D spectrometer view could not start.';
        mount.appendChild(msg);
    }

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch (e) {
        showFallback();
        return;
    }

    const scene = new THREE.Scene();
    const getBgHex = () => (isDarkTheme() ? 0x181614 : 0xf5f4f0);
    scene.background = new THREE.Color(getBgHex());

    const initW = Math.max(mount.clientWidth || 640, 1);
    const initH = Math.max(mount.clientHeight || 420, 1);
    const camera = new THREE.PerspectiveCamera(38, initW / initH, 0.1, 260);
    const defaultTarget = new THREE.Vector3(-0.6, 0.2, -0.4);
    const defaultCamDir = new THREE.Vector3(-4.9, 19.3, -26.3).normalize();
    const FIT_WIDTH = 31;

    function fitCamDistance(aspect) {
        const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
        const d = FIT_WIDTH / (2 * Math.tan(halfFov) * Math.max(aspect, 0.1));
        return Math.min(Math.max(d, 22), 42);
    }

    let userMovedCamera = false;
    function applyDefaultFraming() {
        camera.position.copy(defaultTarget).addScaledVector(defaultCamDir, fitCamDistance(camera.aspect));
    }
    applyDefaultFraming();

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultTarget);
    controls.enableDamping = false;
    controls.minDistance = 8;
    controls.maxDistance = 60;
    controls.update();

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.92));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.25);
    keyLight.position.set(16, 28, -18);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    rimLight.position.set(-18, 12, 22);
    scene.add(rimLight);

    const root = new THREE.Group();
    scene.add(root);

    // Subtle floor grid synced to light/dark theme
    let grid = null;
    function rebuildGrid() {
        if (grid) {
            scene.remove(grid);
            grid.geometry.dispose();
            if (Array.isArray(grid.material)) grid.material.forEach((m) => m.dispose());
            else grid.material.dispose();
        }
        const dark = isDarkTheme();
        grid = new THREE.GridHelper(36, 36, dark ? 0x3b3632 : 0xd6d3d1, dark ? 0x2a2623 : 0xe7e5e4);
        grid.position.y = -4.25;
        grid.material.transparent = true;
        grid.material.opacity = dark ? 0.52 : 0.65;
        scene.add(grid);
    }
    rebuildGrid();

    function paintPauseChip(running, paused) {
        if (!pauseChip) return;
        pauseChip.hidden = !running;
        if (!running) return;
        const zh = isZhLang();
        const label = zh ? (paused ? '继续' : '暂停') : (paused ? 'Resume' : 'Pause');
        pauseChip.textContent = paused ? '▶' : '⏸';
        pauseChip.setAttribute('aria-label', label);
        pauseChip.setAttribute('aria-pressed', String(paused));
        pauseChip.title = label;
    }

    const initialBtn = eraButtons.find((b) => b.classList.contains('is-active'));
    const initialEra = initialBtn ? initialBtn.getAttribute('data-cshine-era') : '2030';
    const detectors = buildDetectors(root, initialEra);
    const fx = createCollisionFX(root, detectors, {
        isZhLang,
        onStatusChange: setReadout,
        onRunningChange: (running, paused) => {
            paintPauseChip(running, paused);
            if (running && !paused) wake();
        }
    });
    paintEraMeta(detectors.getEra());

    function onEraClick(e) {
        const era = e.currentTarget.getAttribute('data-cshine-era');
        if (!era || era === detectors.getEra()) return;
        fx.reset();
        detectors.setEra(era);
        paintEraMeta(era);
        wake();
    }
    for (const btn of eraButtons) btn.addEventListener('click', onEraClick);

    const _prevCamPos = new THREE.Vector3().copy(camera.position);
    const _prevTarget = new THREE.Vector3().copy(controls.target);

    let visible = true;
    let contextLost = false;
    let interacting = false;
    let dirty = true;
    let inLoop = false;
    let rafId = null;
    let lastFrameMs = 0;

    function scheduleFrame() {
        if (!inLoop && visible && !contextLost && !rafId) {
            lastFrameMs = performance.now();
            rafId = requestAnimationFrame(loop);
        }
    }

    function wake() {
        dirty = true;
        scheduleFrame();
    }

    function fireEvent() {
        fx.simulateCollision();
        wake();
    }

    controls.addEventListener('start', () => {
        interacting = true;
        userMovedCamera = true;
        wake();
    });
    controls.addEventListener('change', wake);
    controls.addEventListener('end', () => {
        interacting = false;
        wake();
    });

    // Click (not drag) on the scene fires a collision
    let downPoint = null;
    const CLICK_SLOP_SQ = 36;
    const canvasEl = renderer.domElement;

    function onPointerDown(e) {
        if (e.button !== 0) return;
        downPoint = { x: e.clientX, y: e.clientY, id: e.pointerId };
    }
    function onPointerCancel() {
        downPoint = null;
    }
    function onPointerUp(e) {
        if (!downPoint || e.pointerId !== downPoint.id) return;
        const dx = e.clientX - downPoint.x;
        const dy = e.clientY - downPoint.y;
        downPoint = null;
        if (e.button !== 0 || dx * dx + dy * dy > CLICK_SLOP_SQ) return;
        mount.focus({ preventScroll: true });
        fireEvent();
    }
    function onContextLost(e) {
        e.preventDefault();
        contextLost = true;
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    }
    function onContextRestored() {
        contextLost = false;
        wake();
    }

    canvasEl.addEventListener('pointerdown', onPointerDown);
    canvasEl.addEventListener('pointercancel', onPointerCancel);
    canvasEl.addEventListener('pointerup', onPointerUp);
    canvasEl.addEventListener('webglcontextlost', onContextLost);
    canvasEl.addEventListener('webglcontextrestored', onContextRestored);

    function onPauseClick() {
        fx.togglePaused();
    }
    if (pauseChip) pauseChip.addEventListener('click', onPauseClick);

    function onKeyDown(e) {
        if (e.target !== mount) return;
        if (e.key === 'Enter') {
            e.preventDefault();
            fireEvent();
        } else if ((e.key === ' ' || e.key === 'Spacebar') && fx.isRunning()) {
            e.preventDefault();
            fx.togglePaused();
        }
    }
    mount.addEventListener('keydown', onKeyDown);

    function syncTheme() {
        scene.background.setHex(getBgHex());
        rebuildGrid();
        wake();
    }

    const colorSchemeMq = window.matchMedia('(prefers-color-scheme: dark)');
    const themeObs = new MutationObserver(syncTheme);
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    colorSchemeMq.addEventListener('change', syncTheme);

    function syncLabels() {
        paintEraMeta(detectors.getEra());
        fx.notifyStatus();
        paintPauseChip(fx.isRunning(), fx.isPaused());
    }
    window.addEventListener('nb:langchange', syncLabels);
    fx.notifyStatus();

    const resizeObs = new ResizeObserver(() => {
        const w = mount.clientWidth;
        const h = mount.clientHeight;
        if (w > 0 && h > 0) {
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            if (!userMovedCamera) {
                applyDefaultFraming();
                controls.update();
            }
            renderer.setSize(w, h);
            wake();
        }
    });
    resizeObs.observe(mount);

    const io = new IntersectionObserver((entries) => {
        visible = entries[0].isIntersecting;
        if (visible && (dirty || interacting || fx.isAnimating())) {
            wake();
        }
    }, { threshold: 0.05 });
    io.observe(mount);

    function loop(now) {
        rafId = null;
        if (!visible || contextLost) return;
        inLoop = true;

        const dt = Math.min(Math.max((now - lastFrameMs) / 1000, 0), 0.05);
        lastFrameMs = now;

        const animRunning = fx.isAnimating();
        if (animRunning) fx.step(dt);

        _prevCamPos.copy(camera.position);
        _prevTarget.copy(controls.target);
        controls.update();

        const camMoved =
            camera.position.distanceToSquared(_prevCamPos) > 1e-7 ||
            controls.target.distanceToSquared(_prevTarget) > 1e-7;

        if (dirty || animRunning || interacting || camMoved) {
            renderer.render(scene, camera);
            dirty = false;
        }

        inLoop = false;
        if ((dirty || animRunning || interacting || camMoved) && visible && !contextLost && !rafId) {
            rafId = requestAnimationFrame(loop);
        }
    }

    wake();

    window.nbDestroyCshine3D = function () {
        visible = false;
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
        themeObs.disconnect();
        resizeObs.disconnect();
        io.disconnect();
        colorSchemeMq.removeEventListener('change', syncTheme);
        window.removeEventListener('nb:langchange', syncLabels);
        if (pauseChip) pauseChip.removeEventListener('click', onPauseClick);
        for (const btn of eraButtons) btn.removeEventListener('click', onEraClick);
        mount.removeEventListener('keydown', onKeyDown);
        canvasEl.removeEventListener('pointerdown', onPointerDown);
        canvasEl.removeEventListener('pointercancel', onPointerCancel);
        canvasEl.removeEventListener('pointerup', onPointerUp);
        canvasEl.removeEventListener('webglcontextlost', onContextLost);
        canvasEl.removeEventListener('webglcontextrestored', onContextRestored);
        controls.dispose();
        disposeSceneResources(scene);
        renderer.dispose();
        if (canvasEl && canvasEl.parentNode) {
            canvasEl.parentNode.removeChild(canvasEl);
        }
        window.nbDestroyCshine3D = null;
    };
}

window.nbInitCshine3D = initCshinePlus3D;
initCshinePlus3D();
