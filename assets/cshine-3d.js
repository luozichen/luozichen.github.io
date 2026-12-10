/* Interactive 3D CSHINE+ spectrometer viewer for research/index.html.
   3D detector layout & TOF collision animation adapted from Haojie Zhang (with permission),
   restyled for luozichen.github.io warm light/dark tokens and bilingual UI.
   Depends on Three.js 0.169.0 pinned in the page's importmap. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

(function initCshinePlus3D() {
    const mount = document.getElementById('cshine3dMount');
    if (!mount) return;

    const eventBtn = document.getElementById('cshineEventBtn');
    const pauseBtn = document.getElementById('cshinePauseBtn');
    const chamberBtn = document.getElementById('cshineChamberBtn');
    const topBtn = document.getElementById('cshineTopBtn');
    const resetBtn = document.getElementById('cshineResetBtn');
    const readoutEl = document.getElementById('cshineEventReadout');

    function isDarkTheme() {
        const attr = document.documentElement.getAttribute('data-theme');
        if (attr === 'dark') return true;
        if (attr === 'light') return false;
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }

    function isZhLang() {
        return document.documentElement.lang === 'zh';
    }

    function setReadout(label, detail) {
        if (!readoutEl) return;
        const strong = document.createElement('strong');
        strong.textContent = label;
        readoutEl.replaceChildren(strong, document.createTextNode(' ' + detail));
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
    const defaultCamPos = new THREE.Vector3(-4.5, 19.5, -24.5);
    const defaultTarget = new THREE.Vector3(0.4, 0.2, 1.8);
    camera.position.copy(defaultCamPos);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultTarget);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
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

    // Warm subtle floor grid synced to light/dark theme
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

    const edgeMatDark = new THREE.LineBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.65 });
    const edgeMatLight = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.55 });

    function addWithEdges(parent, geo, mat, eMat = edgeMatDark) {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), eMat));
        parent.add(mesh);
        return mesh;
    }

    // 1. Beamline axis (+Z forward) & Target point at origin
    const beamLineGeo = new THREE.CylinderGeometry(0.045, 0.045, 22, 10);
    const beamLineMat = new THREE.MeshBasicMaterial({ color: 0x57534e });
    const beamLine = new THREE.Mesh(beamLineGeo, beamLineMat);
    beamLine.rotation.x = Math.PI / 2;
    beamLine.position.z = 1.5;
    root.add(beamLine);

    const beamArrow = new THREE.ArrowHelper(
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(0, 0, -10.2),
        2.4,
        0xef4444,
        0.65,
        0.32
    );
    root.add(beamArrow);

    const targetSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 18, 18),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.45 })
    );
    root.add(targetSphere);

    // 2. Slotted circular target-chamber baseplate
    const plateShape = new THREE.Shape();
    const plateR = 5.4;
    const slitHalf = 0.42;
    const slitAngle = Math.asin(slitHalf / plateR);
    plateShape.absarc(0, 0, plateR, -Math.PI / 2 + slitAngle, Math.PI * 1.5 - slitAngle, false);
    plateShape.lineTo(-slitHalf, -1.35);
    plateShape.absarc(0, 0, 1.4, -Math.PI / 2 - 0.3, Math.PI * 1.5 + 0.3, true);
    const basePlateGeo = new THREE.ExtrudeGeometry(plateShape, { depth: 0.16, bevelEnabled: false, curveSegments: 48 });
    basePlateGeo.rotateX(Math.PI / 2);
    const basePlateMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.55, metalness: 0.35 });
    const basePlate = addWithEdges(root, basePlateGeo, basePlateMat, edgeMatDark);
    basePlate.position.y = -2.25;

    // Optional translucent cylindrical vacuum target chamber
    const chamberGroup = new THREE.Group();
    chamberGroup.visible = false;
    const chamberCylGeo = new THREE.CylinderGeometry(5.65, 5.65, 5.2, 48, 1, true);
    const chamberCylMat = new THREE.MeshPhysicalMaterial({
        color: 0xcbd5e1,
        transparent: true,
        opacity: 0.22,
        roughness: 0.12,
        metalness: 0.1,
        side: THREE.DoubleSide,
        depthWrite: false
    });
    chamberGroup.add(new THREE.Mesh(chamberCylGeo, chamberCylMat));
    const ringGeo = new THREE.TorusGeometry(5.65, 0.06, 12, 64);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5, roughness: 0.4 });
    const topRing = new THREE.Mesh(ringGeo, ringMat);
    topRing.rotation.x = Math.PI / 2;
    topRing.position.y = 2.6;
    chamberGroup.add(topRing);
    const botRing = topRing.clone();
    botRing.position.y = -2.6;
    chamberGroup.add(botRing);
    chamberGroup.position.y = 0.25;
    root.add(chamberGroup);

    // 3. Forward 3-Ring RCC (Deep Blue annular crystal array at +Z)
    const rccGroup = new THREE.Group();
    rccGroup.position.set(0, 0, 3.65);
    const rccMats = [];
    const rccRings = [
        { rIn: 0.56, rOut: 1.02, segs: 16, col: 0x1d4ed8 },
        { rIn: 1.06, rOut: 1.54, segs: 16, col: 0x2563eb },
        { rIn: 1.58, rOut: 2.08, segs: 16, col: 0x1e40af }
    ];
    for (const ring of rccRings) {
        const dPhi = (Math.PI * 2) / ring.segs;
        for (let i = 0; i < ring.segs; i++) {
            const a0 = i * dPhi + 0.025;
            const a1 = (i + 1) * dPhi - 0.025;
            const segShape = new THREE.Shape();
            segShape.absarc(0, 0, ring.rOut, a0, a1, false);
            segShape.absarc(0, 0, ring.rIn, a1, a0, true);
            segShape.closePath();
            const segGeo = new THREE.ExtrudeGeometry(segShape, { depth: 0.28, bevelEnabled: false, curveSegments: 6 });
            const segMat = new THREE.MeshStandardMaterial({
                color: ring.col,
                emissive: 0x3b82f6,
                emissiveIntensity: 0.08,
                roughness: 0.35,
                metalness: 0.3
            });
            addWithEdges(rccGroup, segGeo, segMat, edgeMatDark);
            const midA = (a0 + a1) / 2;
            const midR = (ring.rIn + ring.rOut) / 2;
            rccMats.push({
                mat: segMat,
                baseColor: ring.col,
                pos: new THREE.Vector3(Math.cos(midA) * midR, Math.sin(midA) * midR, 3.65)
            });
        }
    }
    root.add(rccGroup);

    // 4. 12 SSDT Silicon-Strip Telescopes
    const ssdtUnits = [];
    const ssdtBoxGeo = new THREE.BoxGeometry(1.18, 1.18, 1.48);
    const ssdtWinGeo = new THREE.BoxGeometry(0.92, 0.92, 0.08);
    const ssdtWinMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.6 });
    const ssdtAzimuthsDeg = [34, 58, 82, -34, -58, -82];
    const ssdtElevsDeg = [-13, 18];
    const R_SSDT = 3.55;

    for (const azDeg of ssdtAzimuthsDeg) {
        for (const elDeg of ssdtElevsDeg) {
            const az = THREE.MathUtils.degToRad(azDeg);
            const el = THREE.MathUtils.degToRad(elDeg);
            const pos = new THREE.Vector3(
                R_SSDT * Math.cos(el) * Math.sin(az),
                R_SSDT * Math.sin(el),
                R_SSDT * Math.cos(el) * Math.cos(az)
            );
            const g = new THREE.Group();
            g.position.copy(pos);
            g.lookAt(0, 0, 0);

            const bodyMat = new THREE.MeshStandardMaterial({
                color: 0xf472b6,
                emissive: 0xdb2777,
                emissiveIntensity: 0.06,
                roughness: 0.38,
                metalness: 0.18
            });
            addWithEdges(g, ssdtBoxGeo, bodyMat, edgeMatDark);
            const win = new THREE.Mesh(ssdtWinGeo, ssdtWinMat);
            win.position.z = 0.75;
            g.add(win);

            root.add(g);
            ssdtUnits.push({ group: g, mat: bodyMat, pos: pos.clone() });
        }
    }

    // 5. Near-Beam Multiplicity Array (4 cyan units at upstream angle)
    const multUnits = [];
    const multBoxGeo = new THREE.BoxGeometry(0.92, 0.92, 0.96);
    const multPmtGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.65, 16);
    const multPmtMat = new THREE.MeshStandardMaterial({ color: 0x0891b2, roughness: 0.35, metalness: 0.45 });
    const multPositions = [
        [-0.96, -0.58, -2.55], [-0.96, 0.46, -2.55],
        [0.96, -0.58, -2.55],  [0.96, 0.46, -2.55]
    ];
    for (const [mx, my, mz] of multPositions) {
        const g = new THREE.Group();
        g.position.set(mx, my, mz);
        const mMat = new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x06b6d4,
            emissiveIntensity: 0.06,
            roughness: 0.32,
            metalness: 0.25
        });
        addWithEdges(g, multBoxGeo, mMat, edgeMatDark);
        const pmt = addWithEdges(g, multPmtGeo, multPmtMat, edgeMatLight);
        pmt.rotation.x = Math.PI / 2;
        pmt.position.z = -0.78;
        root.add(g);
        multUnits.push({ mat: mMat, pos: new THREE.Vector3(mx, my, mz) });
    }

    // 6. Three 20-Unit Curved Neutron Detector Walls (5 cols x 4 rows = 60 units)
    const neutronUnits = [];
    const nScintGeo = new THREE.BoxGeometry(1.42, 1.42, 1.65);
    const nPmtGeo = new THREE.CylinderGeometry(0.38, 0.38, 1.25, 14);
    const nFrameSideGeo = new THREE.BoxGeometry(0.14, 7.6, 1.9);
    const nFrameTopGeo = new THREE.BoxGeometry(1.75, 0.16, 1.9);
    const nBaseFootGeo = new THREE.BoxGeometry(2.1, 0.28, 2.6);
    const nFrameMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.48, metalness: 0.3 });
    const nPmtMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.55 });
    const nBaseMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55, metalness: 0.25 });

    const wallConfigs = [
        { name: 'Left-Fwd Wall', azCenter: 38, azStep: 10.5 },
        { name: 'Right-Fwd Wall', azCenter: -38, azStep: 10.5 },
        { name: 'Right-Wing Wall', azCenter: -96, azStep: 10.5 }
    ];
    const R_NEUTRON = 11.4;
    const nRowYs = [-2.55, -0.85, 0.85, 2.55];

    for (const wall of wallConfigs) {
        for (let col = -2; col <= 2; col++) {
            const azDeg = wall.azCenter + col * wall.azStep;
            const az = THREE.MathUtils.degToRad(azDeg);
            const colGroup = new THREE.Group();
            const cx = R_NEUTRON * Math.sin(az);
            const cz = R_NEUTRON * Math.cos(az);
            colGroup.position.set(cx, 0, cz);
            colGroup.lookAt(0, 0, 0);

            const sideL = addWithEdges(colGroup, nFrameSideGeo, nFrameMat, edgeMatLight);
            sideL.position.set(-0.82, 0.0, -0.2);
            const sideR = addWithEdges(colGroup, nFrameSideGeo, nFrameMat, edgeMatLight);
            sideR.position.set(0.82, 0.0, -0.2);
            const capTop = addWithEdges(colGroup, nFrameTopGeo, nFrameMat, edgeMatLight);
            capTop.position.set(0, 3.85, -0.2);
            const baseFoot = addWithEdges(colGroup, nBaseFootGeo, nBaseMat, edgeMatLight);
            baseFoot.position.set(0, -3.95, -0.2);

            for (let row = 0; row < 4; row++) {
                const uy = nRowYs[row];
                const pitchAngle = Math.atan2(uy, R_NEUTRON);
                const uGroup = new THREE.Group();
                uGroup.position.set(0, uy, 0);
                uGroup.rotation.x = pitchAngle;

                const scintMat = new THREE.MeshStandardMaterial({
                    color: 0xf8fafc,
                    emissive: 0x10b981,
                    emissiveIntensity: 0.0,
                    roughness: 0.4,
                    metalness: 0.15
                });
                addWithEdges(uGroup, nScintGeo, scintMat, edgeMatDark);

                const pmt = addWithEdges(uGroup, nPmtGeo, nPmtMat, edgeMatLight);
                pmt.rotation.x = Math.PI / 2;
                pmt.position.z = -1.42;

                colGroup.add(uGroup);
                neutronUnits.push({ mat: scintMat, pos: new THREE.Vector3(cx, uy, cz), wall: wall.name });
            }
            root.add(colGroup);
        }
    }

    // 7. Left-Wing 4x4 Gamma EM Calorimeter (16 crystals + 16 rear PMTs)
    const emcGroup = new THREE.Group();
    const emcAz = THREE.MathUtils.degToRad(108);
    const R_EMC = 10.6;
    const emcWorldPos = new THREE.Vector3(R_EMC * Math.sin(emcAz), -1.65, R_EMC * Math.cos(emcAz));
    emcGroup.position.copy(emcWorldPos);
    emcGroup.lookAt(0, 0, 0);

    const emcHousingMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        emissive: 0xf97316,
        emissiveIntensity: 0.0,
        roughness: 0.42,
        metalness: 0.38
    });
    addWithEdges(emcGroup, new THREE.BoxGeometry(3.4, 3.4, 3.6), emcHousingMat, edgeMatDark);
    const barGeo = new THREE.BoxGeometry(0.18, 0.22, 3.85);
    const barL = addWithEdges(emcGroup, barGeo, nFrameMat, edgeMatDark);
    barL.position.set(-1.35, 1.85, 0);
    const barR = addWithEdges(emcGroup, barGeo, nFrameMat, edgeMatDark);
    barR.position.set(1.35, 1.85, 0);

    const emcCells = [];
    const emcPmtGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.85, 12);
    const emcFaceGeo = new THREE.BoxGeometry(0.68, 0.68, 0.12);
    emcGroup.updateMatrixWorld(true);
    for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
            const px = (c - 1.5) * 0.76;
            const py = (r - 1.5) * 0.76;
            const pmt = addWithEdges(emcGroup, emcPmtGeo, nPmtMat, edgeMatLight);
            pmt.rotation.x = Math.PI / 2;
            pmt.position.set(px, py, -2.2);
            const cellMat = new THREE.MeshStandardMaterial({
                color: 0x60a5fa,
                emissive: 0xf97316,
                emissiveIntensity: 0.0,
                roughness: 0.22,
                metalness: 0.2
            });
            const face = new THREE.Mesh(emcFaceGeo, cellMat);
            face.position.set(px, py, 1.84);
            emcGroup.add(face);
            const worldPos = new THREE.Vector3(px, py, 1.84).applyMatrix4(emcGroup.matrixWorld);
            emcCells.push({ mat: cellMat, pos: worldPos, row: r, col: c });
        }
    }
    root.add(emcGroup);

    // Collision Evolution FX Engine (Beam -> Fireball -> TOF flight -> Latched Hits)
    const fxGroup = new THREE.Group();
    root.add(fxGroup);

    const projMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 18, 18),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    const projGlow = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 16, 16),
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.55, depthWrite: false })
    );
    projMesh.add(projGlow);
    projMesh.visible = false;
    fxGroup.add(projMesh);

    const projTrailGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, -11.5),
        new THREE.Vector3(0, 0, -11.5)
    ]);
    const projTrailMat = new THREE.LineBasicMaterial({ color: 0xf87171, transparent: true, opacity: 0.9 });
    const projTrail = new THREE.Line(projTrailGeo, projTrailMat);
    projTrail.visible = false;
    fxGroup.add(projTrail);

    const fireballCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 20, 20),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
    );
    fxGroup.add(fireballCore);

    const shockShell = new THREE.Mesh(
        new THREE.SphereGeometry(1.0, 24, 24),
        new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    fxGroup.add(shockShell);

    const impactLight = new THREE.PointLight(0xfb923c, 0, 24);
    fxGroup.add(impactLight);

    const pHeadGeo = new THREE.SphereGeometry(0.18, 12, 12);
    const pSparkGeo = new THREE.SphereGeometry(0.11, 8, 8);
    const hitRingGeo = new THREE.RingGeometry(0.18, 0.34, 24);

    let flyingParticles = [];
    let evtTime = -1;
    let paused = false;
    let lastStatus = { kind: 'ready', tNs: '0.0', hitGamma: 0, hitCharged: 0, hitN: 0 };
    const BEAM_DURATION = 0.48;

    let currentCentrality = { en: 'Mid-Central', zh: '半中心碰撞' };
    const randInt = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

    function paintReadout() {
        const zh = isZhLang();
        if (lastStatus.kind === 'ready') {
            setReadout(zh ? '事件：' : 'Event:', zh ? '就绪 · 点击「发射事件」或拖拽 360° 观察' : 'Ready · click Fire Event or drag to orbit');
        } else if (lastStatus.kind === 'beam') {
            setReadout(zh ? '演化阶段：' : 'Stage:', zh ? '重离子束团入射 → 靶心' : 'Heavy-Ion Beam Incoming → Target');
        } else {
            setReadout(
                zh ? `${currentCentrality.zh} · t=+${lastStatus.tNs} ns：` : `${currentCentrality.en} · t=+${lastStatus.tNs} ns:`,
                zh
                    ? `γ(${lastStatus.hitGamma}) · 轻带电(${lastStatus.hitCharged}) · 中子(${lastStatus.hitN})`
                    : `γ(${lastStatus.hitGamma}) · Charged(${lastStatus.hitCharged}) · n(${lastStatus.hitN})`
            );
        }
    }

    function setPaused(nextPaused) {
        paused = nextPaused;
        if (!pauseBtn) return;
        pauseBtn.classList.toggle('is-active', paused);
        pauseBtn.setAttribute('data-en', paused ? '▶ Resume' : '⏸ Pause');
        pauseBtn.setAttribute('data-zh', paused ? '▶ 继续' : '⏸ 暂停');
        pauseBtn.textContent = isZhLang() ? pauseBtn.getAttribute('data-zh') : pauseBtn.getAttribute('data-en');
    }

    function clearEvolutionFx() {
        for (const p of flyingParticles) {
            fxGroup.remove(p.mesh);
            p.mesh.material.dispose();
            fxGroup.remove(p.line);
            p.line.geometry.dispose();
            p.lineMat.dispose();
            if (p.ring) {
                fxGroup.remove(p.ring);
                p.ringMat.dispose();
            }
        }
        flyingParticles = [];
        for (const nu of neutronUnits) {
            nu.mat.color.setHex(0xf8fafc);
            nu.mat.emissiveIntensity = 0;
        }
        for (const su of ssdtUnits) {
            su.mat.color.setHex(0xf472b6);
            su.mat.emissiveIntensity = 0.06;
        }
        for (const rc of rccMats) {
            rc.mat.color.setHex(rc.baseColor);
            rc.mat.emissiveIntensity = 0.08;
        }
        for (const ec of emcCells) {
            ec.mat.color.setHex(0x60a5fa);
            ec.mat.emissiveIntensity = 0;
        }
        for (const mu of multUnits) {
            mu.mat.color.setHex(0x38bdf8);
            mu.mat.emissiveIntensity = 0.06;
        }
        emcHousingMat.emissiveIntensity = 0;
    }

    function spawnParticle(targetPos, colorHex, speed, type, hitObj, isSpark = false) {
        const dist = targetPos.length();
        const mesh = new THREE.Mesh(
            isSpark ? pSparkGeo : pHeadGeo,
            new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 })
        );
        mesh.position.set(0, 0, 0);
        mesh.visible = false;
        fxGroup.add(mesh);

        const posArr = new Float32Array(6);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
        const lineMat = new THREE.LineBasicMaterial({
            color: colorHex,
            transparent: true,
            opacity: isSpark ? 0.45 : 0.92
        });
        const line = new THREE.Line(geo, lineMat);
        line.visible = false;
        fxGroup.add(line);

        let ring = null;
        let ringMat = null;
        if (!isSpark) {
            ringMat = new THREE.MeshBasicMaterial({
                color: colorHex,
                transparent: true,
                opacity: 0,
                side: THREE.DoubleSide,
                depthWrite: false
            });
            ring = new THREE.Mesh(hitRingGeo, ringMat);
            ring.position.copy(targetPos);
            ring.lookAt(0, 0, 0);
            ring.visible = false;
            fxGroup.add(ring);
        }

        flyingParticles.push({
            mesh, line, lineMat, ring, ringMat,
            targetPos: targetPos.clone(),
            speed, dist,
            hitTime: dist / speed,
            hitObj, type, isSpark,
            hitTriggered: false,
            hitElapsed: 0
        });
    }

    function simulateCollision() {
        clearEvolutionFx();

        const rCent = Math.random();
        let cfg;
        if (rCent < 0.36) {
            currentCentrality = { en: 'Central', zh: '中心碰撞' };
            cfg = { gammaProb: 0.72, maxGamma: 2, rcc: [2, 6], ssdt: [2, 5], neutron: [3, 6], multProb: 0.65, sparks: [10, 18] };
        } else if (rCent < 0.76) {
            currentCentrality = { en: 'Mid-Central', zh: '半中心碰撞' };
            cfg = { gammaProb: 0.48, maxGamma: 1, rcc: [1, 4], ssdt: [1, 3], neutron: [1, 4], multProb: 0.42, sparks: [6, 12] };
        } else {
            currentCentrality = { en: 'Peripheral', zh: '擦边碰撞' };
            cfg = { gammaProb: 0.26, maxGamma: 1, rcc: [0, 2], ssdt: [0, 2], neutron: [0, 2], multProb: 0.25, sparks: [3, 7] };
        }

        if (Math.random() < cfg.gammaProb) {
            const nGamma = randInt(1, cfg.maxGamma);
            const usedEmc = new Set();
            for (let i = 0; i < nGamma; i++) {
                const emcIdx = Math.floor(Math.random() * emcCells.length);
                if (usedEmc.has(emcIdx)) continue;
                usedEmc.add(emcIdx);
                const ec = emcCells[emcIdx];
                spawnParticle(ec.pos, 0xf97316, 28.0 + Math.random() * 5.0, 'gamma', { mat: ec.mat, base: 0, hold: 1.05, peak: 1.85, hitColor: 0xfb923c });
            }
        }

        const nRcc = randInt(cfg.rcc[0], cfg.rcc[1]);
        const usedRcc = new Set();
        const rccColors = [0x38bdf8, 0x60a5fa, 0x818cf8];
        for (let i = 0; i < nRcc; i++) {
            const idx = Math.floor(Math.random() * rccMats.length);
            if (usedRcc.has(idx)) continue;
            usedRcc.add(idx);
            const rc = rccMats[idx];
            const col = rccColors[Math.floor(Math.random() * rccColors.length)];
            spawnParticle(rc.pos, col, 8.5 + Math.random() * 5.5, 'rcc', { mat: rc.mat, base: 0.08, hold: 1.15, peak: 1.9, hitColor: col });
        }

        const nSsdt = randInt(cfg.ssdt[0], cfg.ssdt[1]);
        const usedSsdt = new Set();
        const ssdtColors = [0xf43f5e, 0xec4899, 0xe879f9];
        for (let i = 0; i < nSsdt; i++) {
            const idx = Math.floor(Math.random() * ssdtUnits.length);
            if (usedSsdt.has(idx)) continue;
            usedSsdt.add(idx);
            const su = ssdtUnits[idx];
            const col = ssdtColors[Math.floor(Math.random() * ssdtColors.length)];
            spawnParticle(su.pos, col, 7.2 + Math.random() * 4.5, 'ssdt', { mat: su.mat, base: 0.06, hold: 0.95, peak: 1.75, hitColor: 0xfb7185 });
        }

        if (Math.random() < cfg.multProb) {
            const nMult = randInt(1, 2);
            const usedMult = new Set();
            for (let i = 0; i < nMult; i++) {
                const idx = Math.floor(Math.random() * multUnits.length);
                if (usedMult.has(idx)) continue;
                usedMult.add(idx);
                const mu = multUnits[idx];
                spawnParticle(mu.pos, 0x22d3ee, 6.8 + Math.random() * 3.8, 'mult', { mat: mu.mat, base: 0.06, hold: 1.0, peak: 1.75, hitColor: 0x67e8f9 });
            }
        }

        const nNeutrons = randInt(cfg.neutron[0], cfg.neutron[1]);
        const usedN = new Set();
        for (let i = 0; i < nNeutrons; i++) {
            const idx = Math.floor(Math.random() * neutronUnits.length);
            if (usedN.has(idx)) continue;
            usedN.add(idx);
            const nu = neutronUnits[idx];
            spawnParticle(nu.pos, 0x10b981, 4.8 + Math.random() * 4.6, 'neutron', { mat: nu.mat, base: 0, hold: 0.92, peak: 1.7, hitColor: 0x34d399 });
        }

        if (flyingParticles.length === 0) {
            const nu = neutronUnits[Math.floor(Math.random() * neutronUnits.length)];
            spawnParticle(nu.pos, 0x10b981, 6.5 + Math.random() * 2.5, 'neutron', { mat: nu.mat, base: 0, hold: 0.92, peak: 1.7, hitColor: 0x34d399 });
        }

        const nSparks = randInt(cfg.sparks[0], cfg.sparks[1]);
        const sparkPalette = [0xfde047, 0x93c5fd, 0xfda4af, 0x86efac];
        for (let i = 0; i < nSparks; i++) {
            const theta = Math.acos(2 * Math.random() - 1);
            const phi = Math.random() * Math.PI * 2;
            const r = 5.5 + Math.random() * 7.5;
            const dest = new THREE.Vector3(
                r * Math.sin(theta) * Math.cos(phi),
                r * Math.sin(theta) * Math.sin(phi),
                r * Math.cos(theta)
            );
            const col = sparkPalette[Math.floor(Math.random() * sparkPalette.length)];
            spawnParticle(dest, col, 5.5 + Math.random() * 7.0, 'spark', null, true);
        }

        setPaused(false);
        evtTime = 0;
        projMesh.visible = true;
        projTrail.visible = true;
    }

    if (eventBtn) eventBtn.addEventListener('click', simulateCollision);
    if (pauseBtn) pauseBtn.addEventListener('click', () => setPaused(!paused));
    if (chamberBtn) {
        chamberBtn.addEventListener('click', () => {
            chamberGroup.visible = !chamberGroup.visible;
            chamberBtn.classList.toggle('is-active', chamberGroup.visible);
            chamberBtn.setAttribute('data-en', chamberGroup.visible ? 'Vacuum Chamber: On' : 'Vacuum Chamber: Off');
            chamberBtn.setAttribute('data-zh', chamberGroup.visible ? '真空靶室：显示' : '真空靶室：隐藏');
            chamberBtn.textContent = isZhLang() ? chamberBtn.getAttribute('data-zh') : chamberBtn.getAttribute('data-en');
        });
    }
    if (topBtn) {
        topBtn.addEventListener('click', () => {
            camera.position.set(0, 31, -0.01);
            controls.target.set(0, 0, 1.5);
            controls.update();
        });
    }
    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            camera.position.copy(defaultCamPos);
            controls.target.copy(defaultTarget);
            controls.update();
        });
    }

    function syncTheme() {
        scene.background.setHex(getBgHex());
        rebuildGrid();
    }

    const themeObs = new MutationObserver(syncTheme);
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncTheme);
    window.addEventListener('nb:langchange', paintReadout);
    paintReadout();

    const resizeObs = new ResizeObserver(() => {
        const w = mount.clientWidth;
        const h = mount.clientHeight;
        if (w > 0 && h > 0) {
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h);
        }
    });
    resizeObs.observe(mount);

    let visible = true;
    let rafId = null;
    const io = new IntersectionObserver((entries) => {
        visible = entries[0].isIntersecting;
        if (visible && !rafId) loop();
    }, { threshold: 0.05 });
    io.observe(mount);

    const clock = new THREE.Clock();

    function loop() {
        if (!visible) {
            rafId = null;
            return;
        }
        rafId = requestAnimationFrame(loop);
        const dt = Math.min(clock.getDelta(), 0.05);

        if (evtTime >= 0 && !paused) {
            evtTime += dt;

            if (evtTime < BEAM_DURATION) {
                const u = evtTime / BEAM_DURATION;
                const zCur = -11.5 * (1 - u);
                const zTail = Math.max(-11.5, zCur - 3.6);
                projMesh.visible = true;
                projMesh.position.set(0, 0, zCur);
                projTrail.visible = true;
                const arr = projTrail.geometry.attributes.position.array;
                arr[2] = zTail;
                arr[5] = zCur;
                projTrail.geometry.attributes.position.needsUpdate = true;

                fireballCore.material.opacity = 0;
                shockShell.material.opacity = 0;
                impactLight.intensity = 0;

                if (lastStatus.kind !== 'beam') {
                    lastStatus = { kind: 'beam', tNs: '0.0', hitGamma: 0, hitCharged: 0, hitN: 0 };
                    paintReadout();
                }
            } else {
                projMesh.visible = false;
                projTrail.visible = false;
                const tPost = evtTime - BEAM_DURATION;

                const fbEnv = Math.exp(-tPost * 4.5);
                fireballCore.scale.setScalar(0.6 + tPost * 3.8);
                fireballCore.material.opacity = fbEnv * 0.95;

                const swEnv = Math.exp(-tPost * 2.6);
                shockShell.scale.setScalar(0.25 + tPost * 4.6);
                shockShell.material.opacity = swEnv * 0.42;
                impactLight.intensity = fbEnv * 14.0;

                let hitGamma = 0;
                let hitCharged = 0;
                let hitN = 0;

                for (const p of flyingParticles) {
                    const frac = Math.min(1, tPost / p.hitTime);
                    const curPos = p.targetPos.clone().multiplyScalar(frac);
                    const tailFrac = Math.max(0, frac - (p.isSpark ? 0.25 : 0.42));
                    const tailPos = p.targetPos.clone().multiplyScalar(tailFrac);

                    p.line.visible = true;
                    const arr = p.line.geometry.attributes.position.array;
                    arr[0] = tailPos.x; arr[1] = tailPos.y; arr[2] = tailPos.z;
                    arr[3] = curPos.x;  arr[4] = curPos.y;  arr[5] = curPos.z;
                    p.line.geometry.attributes.position.needsUpdate = true;

                    if (frac < 1) {
                        p.mesh.visible = true;
                        p.mesh.position.copy(curPos);
                        p.lineMat.opacity = p.isSpark ? 0.48 : 0.92;
                    } else {
                        p.mesh.visible = false;
                        p.hitTriggered = true;
                        p.hitElapsed = tPost - p.hitTime;
                        const fade = Math.exp(-p.hitElapsed * 2.0);
                        p.lineMat.opacity = (p.isSpark ? 0.35 : 0.72) * fade;

                        if (p.hitObj) {
                            if (p.hitObj.hitColor) p.hitObj.mat.color.setHex(p.hitObj.hitColor);
                            const burst = (p.hitObj.peak - p.hitObj.hold) * Math.exp(-p.hitElapsed * 2.6);
                            p.hitObj.mat.emissiveIntensity = p.hitObj.base + p.hitObj.hold + burst;
                        }
                        if (p.ring) {
                            p.ring.visible = p.hitElapsed < 1.2;
                            p.ring.scale.setScalar(1.0 + p.hitElapsed * 3.4);
                            p.ringMat.opacity = Math.max(0, 0.9 * Math.exp(-p.hitElapsed * 2.8));
                        }
                    }

                    if (p.hitTriggered) {
                        if (p.type === 'gamma') hitGamma++;
                        else if (p.type === 'ssdt' || p.type === 'rcc' || p.type === 'mult') hitCharged++;
                        else if (p.type === 'neutron') hitN++;
                    }
                }

                lastStatus = {
                    kind: 'active',
                    tNs: (tPost * 18.5).toFixed(1),
                    hitGamma,
                    hitCharged,
                    hitN
                };
                paintReadout();
            }
        }

        controls.update();
        renderer.render(scene, camera);
    }

    loop();
})();
