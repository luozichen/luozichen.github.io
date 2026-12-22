/* Detector geometry builder and instanced hit-highlight manager for CSHINE (2024 / 2027 / 2030+).
   Mirrors CSHINEROOT's versioned eras in geometry/create_cshine_geo.C at 1 scene unit = 10 cm,
   anchored to the published 2024 RIBLL1 experiment (Dawei Si NIMA 1070, 2025; Junhuai Xu PRC 113, 2026):
     - Chamber: RIBLL1 LSC (1.5 m inner diameter, R = 7.5 units)
     - 2024: 8 SSDTs (1-6 beam-right + 7@90 + 8@-70), 1x20 Neutron wall (15 cm, exact Table 2 at R~22.1),
             15 CsI(Tl) + 3 veto + Al/Pb at R=11.5 az=+110 deg, 4 BaF2 T0 (R=1.8), 2x(4x8) forward CsI Multi
     - 2027: 12 SSDTs (symmetric), 2x20 Neutron walls (15+10 cm at R~22.1), 16 CsI(Tl) + 3 veto + Pb, 4 T0 + 2x(4x8) Multi
     - 2030: 12 SSDTs, 3x20 Neutron walls (15+10+10 cm at R~22.1), 16 CsI(Tl) + 3 veto + Pb, 4 T0 + 2x(4x8) Multi + 3-ring RCC
   Switches eras in-place without recreating the WebGL context or resetting the camera. */
import * as THREE from 'three';

const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

// NIMA 1070 spherical (R_cm, theta_lab_deg, phi_lab_deg) -> scene units (1 unit = 10 cm)
// Right-handed: +Z beam, +Y up, +X beam-LEFT, -X beam-RIGHT (phi_lab = +90 deg -> -X)
function sphToVec3(rCm, thetaDeg, phiDeg) {
    const r = rCm * 0.1;
    const th = THREE.MathUtils.degToRad(thetaDeg);
    const ph = THREE.MathUtils.degToRad(phiDeg);
    return new THREE.Vector3(
        -r * Math.sin(th) * Math.sin(ph),
         r * Math.sin(th) * Math.cos(ph),
         r * Math.cos(th)
    );
}

// Exact 2024 20-unit neutron array coordinates from Dawei Si et al., NIMA 1070, 170055 (2025), Table 2.
// Stored as [row][col] = [R_cm, theta_lab_deg, phi_lab_deg].
const TABLE2_NEUTRON = [
    [[220.5, 30, 104], [220.7, 35, 102], [220.7, 41, 101], [220.7, 46, 100], [220.5, 52,  99]],
    [[221.1, 29,  93], [221.4, 34,  93], [221.4, 40,  92], [221.4, 46,  92], [221.2, 51,  92]],
    [[221.7, 29,  81], [221.9, 35,  83], [222.0, 40,  83], [221.9, 46,  84], [221.7, 51,  85]],
    [[222.1, 30,  70], [222.3, 36,  73], [222.4, 41,  75], [222.3, 46,  76], [222.1, 52,  77]]
];

function buildTable2WallPositions(mirrorLeft) {
    // Returns 5 columns x 4 rows of Vector3 positions (scene units)
    const cols = [];
    for (let c = 0; c < 5; c++) {
        const colPts = [];
        for (let r = 0; r < 4; r++) {
            const [rCm, th, ph] = TABLE2_NEUTRON[r][c];
            colPts.push(sphToVec3(rCm, th, mirrorLeft ? -ph : ph));
        }
        cols.push(colPts);
    }
    return cols;
}

function buildWingWallPositions() {
    const azDegs = [-58, -64, -70, -76, -82];
    const rowYs = [-2.71, -0.57, 1.63, 3.84];
    const rHoriz = 21.95;
    const cols = [];
    for (const azDeg of azDegs) {
        const az = THREE.MathUtils.degToRad(azDeg);
        const x = rHoriz * Math.sin(az);
        const z = rHoriz * Math.cos(az);
        cols.push(rowYs.map((y) => new THREE.Vector3(x, y, z)));
    }
    return cols;
}

const SSD_RIGHT_6 = [
    [42, 30,  62], [42, 46,  62], [42, 62,  62],
    [42, 30, 112], [42, 46, 112], [42, 62, 112]
];
const SSD_LEFT_6 = [
    [42, 30,  -62], [42, 46,  -62], [42, 62,  -62],
    [42, 30, -112], [42, 46, -112], [42, 62, -112]
];

const WALL0_COLS = buildTable2WallPositions(false);
const WALL1_COLS = buildTable2WallPositions(true);
const WALL2_COLS = buildWingWallPositions();

const ERA_SPECS = {
    '2024': {
        ssdSph: [...SSD_RIGHT_6, [42, 90, 90], [42, 70, -90]],
        neutronWalls: [
            { name: 'Beam-Right Wall (15 cm · 2024)', cols: WALL0_COLS, depth: 1.5 }
        ],
        gammaSkipCorner: true,
        gammaSymmetricVeto: false,
        gammaFrontShield: true,
        hasRcc: false
    },
    '2027': {
        ssdSph: [...SSD_RIGHT_6, ...SSD_LEFT_6],
        neutronWalls: [
            { name: 'Beam-Right Wall (15 cm)', cols: WALL0_COLS, depth: 1.5 },
            { name: 'Beam-Left Wall (10 cm)',  cols: WALL1_COLS, depth: 1.0 }
        ],
        gammaSkipCorner: false,
        gammaSymmetricVeto: true,
        gammaFrontShield: false,
        hasRcc: false
    },
    '2030': {
        ssdSph: [...SSD_RIGHT_6, ...SSD_LEFT_6],
        neutronWalls: [
            { name: 'Beam-Right Wall (15 cm)', cols: WALL0_COLS, depth: 1.5 },
            { name: 'Beam-Left Wall (10 cm)',  cols: WALL1_COLS, depth: 1.0 },
            { name: 'Beam-Right Wing (10 cm)', cols: WALL2_COLS, depth: 1.0 }
        ],
        gammaSkipCorner: false,
        gammaSymmetricVeto: true,
        gammaFrontShield: false,
        hasRcc: true
    }
};

function disposeObjectTree(group) {
    const geos = new Set();
    const mats = new Set();
    group.traverse((obj) => {
        if (obj.geometry) geos.add(obj.geometry);
        if (obj.material) {
            if (Array.isArray(obj.material)) {
                for (let i = 0; i < obj.material.length; i++) mats.add(obj.material[i]);
            } else {
                mats.add(obj.material);
            }
        }
    });
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    while (group.children.length > 0) {
        group.remove(group.children[group.children.length - 1]);
    }
}

export function buildDetectors(root, initialEra = '2030') {
    const edgesCache = new WeakMap();
    function getEdgesPositions(geo) {
        let arr = edgesCache.get(geo);
        if (!arr) {
            const eg = new THREE.EdgesGeometry(geo);
            arr = eg.attributes.position.array.slice();
            eg.dispose();
            edgesCache.set(geo, arr);
        }
        return arr;
    }

    const _v = new THREE.Vector3();
    const _mParent = new THREE.Matrix4();
    const _mLocal = new THREE.Matrix4();
    const _q = new THREE.Quaternion();
    const _pos = new THREE.Vector3();
    const _scale = new THREE.Vector3(1, 1, 1);
    const _euler = new THREE.Euler();
    const dummyObj = new THREE.Object3D();

    function composeMatrix(px, py, pz, rx = 0, ry = 0, rz = 0) {
        _euler.set(rx, ry, rz);
        _q.setFromEuler(_euler);
        _pos.set(px, py, pz);
        return new THREE.Matrix4().compose(_pos, _q, _scale);
    }

    function composeChildMatrix(parentMatrix, lx, ly, lz, rx = 0, ry = 0, rz = 0) {
        _euler.set(rx, ry, rz);
        _q.setFromEuler(_euler);
        _pos.set(lx, ly, lz);
        _mLocal.compose(_pos, _q, _scale);
        return new THREE.Matrix4().multiplyMatrices(parentMatrix, _mLocal);
    }

    function buildBatchedEdges(verts, colorHex, opacity) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity });
        return new THREE.LineSegments(geo, mat);
    }

    // ---- Static shared environment (beamline, target, RIBLL1 1.5 m LSC baseplate & shell) ----
    const beamLine = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 34, 10),
        new THREE.MeshBasicMaterial({ color: 0x57534e })
    );
    beamLine.rotation.x = Math.PI / 2;
    beamLine.position.z = 3.0;
    root.add(beamLine);

    root.add(
        new THREE.ArrowHelper(
            new THREE.Vector3(0, 0, 1),
            new THREE.Vector3(0, 0, -13.2),
            3.0,
            0xef4444,
            0.78,
            0.38
        )
    );

    root.add(
        new THREE.Mesh(
            new THREE.SphereGeometry(0.24, 18, 18),
            new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.45 })
        )
    );

    // RIBLL1 Large Scattering Chamber (1.5 m inner diameter -> R = 7.5 units, H = 7.0 units)
    const plateShape = new THREE.Shape();
    const plateR = 7.25;
    const slitHalf = 0.46;
    const slitAngle = Math.asin(slitHalf / plateR);
    plateShape.absarc(0, 0, plateR, -Math.PI / 2 + slitAngle, Math.PI * 1.5 - slitAngle, false);
    plateShape.lineTo(-slitHalf, -1.45);
    plateShape.absarc(0, 0, 1.5, -Math.PI / 2 - 0.3, Math.PI * 1.5 + 0.3, true);
    const basePlateGeo = new THREE.ExtrudeGeometry(plateShape, { depth: 0.16, bevelEnabled: false, curveSegments: 56 });
    basePlateGeo.rotateX(Math.PI / 2);
    const basePlateMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.55, metalness: 0.35 });
    const basePlate = new THREE.Mesh(basePlateGeo, basePlateMat);
    basePlate.position.y = -3.1;
    root.add(basePlate);
    basePlate.updateMatrixWorld(true);
    {
        const plateEdges = [];
        const src = getEdgesPositions(basePlateGeo);
        for (let i = 0; i < src.length; i += 3) {
            _v.set(src[i], src[i + 1], src[i + 2]).applyMatrix4(basePlate.matrixWorld);
            plateEdges.push(_v.x, _v.y, _v.z);
        }
        root.add(buildBatchedEdges(plateEdges, 0x334155, 0.65));
    }

    const chamberGroup = new THREE.Group();
    const chamberCylMat = new THREE.MeshPhysicalMaterial({
        color: 0xcbd5e1,
        transparent: true,
        opacity: 0.18,
        roughness: 0.12,
        metalness: 0.1,
        side: THREE.DoubleSide,
        depthWrite: false
    });
    chamberGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 7.0, 56, 1, true), chamberCylMat));
    const ringGeo = new THREE.TorusGeometry(7.5, 0.07, 12, 72);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5, roughness: 0.4 });
    const topRing = new THREE.Mesh(ringGeo, ringMat);
    topRing.rotation.x = Math.PI / 2;
    topRing.position.y = 3.5;
    chamberGroup.add(topRing);
    const botRing = topRing.clone();
    botRing.position.y = -3.5;
    chamberGroup.add(botRing);
    root.add(chamberGroup);

    // ---- Dynamic era container + live unit arrays shared with fx.js ----
    const eraGroup = new THREE.Group();
    root.add(eraGroup);

    const rccUnits = [];
    const ssdtUnits = [];
    const multUnits = [];
    const t0Units = [];
    const neutronUnits = [];
    const emcCells = [];

    // Pooled highlight overlays (cleared cleanly on era switch)
    const highlightGroup = new THREE.Group();
    root.add(highlightGroup);
    const highlightPool = [];
    const activeHighlights = new Map();

    function acquireHighlightSlot(unit) {
        const existing = activeHighlights.get(unit);
        if (existing) return existing;

        let slot = null;
        for (let i = 0; i < highlightPool.length; i++) {
            if (!highlightPool[i].inUse) {
                slot = highlightPool[i];
                break;
            }
        }
        if (!slot) {
            const mat = new THREE.MeshStandardMaterial();
            const mesh = new THREE.Mesh(unit.geo, mat);
            mesh.matrixAutoUpdate = false;
            mesh.frustumCulled = false;
            highlightGroup.add(mesh);
            slot = { mesh, mat, inUse: false, unit: null };
            highlightPool.push(slot);
        }

        slot.inUse = true;
        slot.unit = unit;
        slot.mesh.geometry = unit.geo;
        slot.mesh.matrix.copy(unit.matrix);
        slot.mesh.matrixWorldNeedsUpdate = true;
        slot.mesh.visible = true;
        slot.mat.roughness = unit.baseMat.roughness;
        slot.mat.metalness = unit.baseMat.metalness;
        slot.mat.emissive.setHex(unit.emissiveColor);

        unit.inst.setMatrixAt(unit.idx, ZERO_MATRIX);
        unit.inst.instanceMatrix.needsUpdate = true;
        activeHighlights.set(unit, slot);
        return slot;
    }

    function setUnitHitGlow(unit, hitColorHex, emissiveIntensity) {
        const slot = acquireHighlightSlot(unit);
        if (hitColorHex) slot.mat.color.setHex(hitColorHex);
        slot.mat.emissiveIntensity = emissiveIntensity;
    }

    function clearUnitHitGlow(unit) {
        const slot = activeHighlights.get(unit);
        if (!slot) return;
        unit.inst.setMatrixAt(unit.idx, unit.matrix);
        unit.inst.instanceMatrix.needsUpdate = true;
        slot.inUse = false;
        slot.unit = null;
        slot.mesh.visible = false;
        activeHighlights.delete(unit);
    }

    function resetHighlights() {
        if (activeHighlights.size === 0) return;
        const touchedInsts = new Set();
        for (const [unit, slot] of activeHighlights.entries()) {
            unit.inst.setMatrixAt(unit.idx, unit.matrix);
            touchedInsts.add(unit.inst);
            slot.inUse = false;
            slot.unit = null;
            slot.mesh.visible = false;
        }
        activeHighlights.clear();
        for (const inst of touchedInsts) {
            inst.instanceMatrix.needsUpdate = true;
        }
    }

    let currentEra = null;

    function setEra(eraKey) {
        const key = ERA_SPECS[eraKey] ? eraKey : '2030';
        if (key === currentEra) return key;
        currentEra = key;

        resetHighlights();
        for (let i = 0; i < highlightPool.length; i++) {
            highlightPool[i].mesh.visible = false;
            highlightPool[i].inUse = false;
            highlightPool[i].unit = null;
        }
        disposeObjectTree(eraGroup);

        rccUnits.length = 0;
        ssdtUnits.length = 0;
        multUnits.length = 0;
        t0Units.length = 0;
        neutronUnits.length = 0;
        emcCells.length = 0;

        const spec = ERA_SPECS[key];
        const darkEdgeVerts = [];
        const lightEdgeVerts = [];
        const pendingMeshEdges = [];

        function pushTransformedEdges(geo, matrixWorld, isLight = false) {
            const src = getEdgesPositions(geo);
            const dst = isLight ? lightEdgeVerts : darkEdgeVerts;
            for (let i = 0; i < src.length; i += 3) {
                _v.set(src[i], src[i + 1], src[i + 2]).applyMatrix4(matrixWorld);
                dst.push(_v.x, _v.y, _v.z);
            }
        }

        function buildInstanced(geo, mat, matrices, edgeKind = null) {
            const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
            for (let i = 0; i < matrices.length; i++) {
                inst.setMatrixAt(i, matrices[i]);
                if (edgeKind !== null) {
                    pushTransformedEdges(geo, matrices[i], edgeKind === 'light');
                }
            }
            inst.instanceMatrix.needsUpdate = true;
            inst.computeBoundingSphere();
            eraGroup.add(inst);
            return inst;
        }

        function addMesh(parent, geo, mat, edgeKind = 'dark') {
            const mesh = new THREE.Mesh(geo, mat);
            parent.add(mesh);
            if (edgeKind !== null) pendingMeshEdges.push({ mesh, geo, isLight: edgeKind === 'light' });
            return mesh;
        }

        // 1. Forward 3-Ring RCC (CSHINE+ 2030 only, z = +3.65)
        if (spec.hasRcc) {
            const rccRings = [
                { rIn: 0.56, rOut: 1.02, segs: 16, col: 0x1d4ed8 },
                { rIn: 1.06, rOut: 1.54, segs: 16, col: 0x2563eb },
                { rIn: 1.58, rOut: 2.08, segs: 16, col: 0x1e40af }
            ];
            for (const ring of rccRings) {
                const dPhi = (Math.PI * 2) / ring.segs;
                const segShape = new THREE.Shape();
                segShape.absarc(0, 0, ring.rOut, 0.025, dPhi - 0.025, false);
                segShape.absarc(0, 0, ring.rIn, dPhi - 0.025, 0.025, true);
                segShape.closePath();
                const segGeo = new THREE.ExtrudeGeometry(segShape, { depth: 0.28, bevelEnabled: false, curveSegments: 6 });
                const segMat = new THREE.MeshStandardMaterial({
                    color: ring.col,
                    emissive: 0x3b82f6,
                    emissiveIntensity: 0.08,
                    roughness: 0.35,
                    metalness: 0.3
                });

                const matrices = [];
                const midR = (ring.rIn + ring.rOut) / 2;
                for (let i = 0; i < ring.segs; i++) {
                    matrices.push(composeMatrix(0, 0, 3.65, 0, 0, i * dPhi));
                }
                const inst = buildInstanced(segGeo, segMat, matrices, 'dark');
                for (let i = 0; i < ring.segs; i++) {
                    const midA = i * dPhi + dPhi / 2;
                    rccUnits.push({
                        inst,
                        idx: i,
                        matrix: matrices[i],
                        geo: segGeo,
                        baseMat: segMat,
                        emissiveColor: 0x3b82f6,
                        pos: new THREE.Vector3(Math.cos(midA) * midR, Math.sin(midA) * midR, 3.65)
                    });
                }
            }
        }

        // 2. SSDT Silicon-Strip Telescopes (R = 42 cm -> 4.2 units; 8 in 2024, 12 symmetric in 2027/2030)
        {
            const ssdtBoxGeo = new THREE.BoxGeometry(0.96, 0.96, 1.15);
            const ssdtBodyMat = new THREE.MeshStandardMaterial({
                color: 0xf472b6,
                emissive: 0xdb2777,
                emissiveIntensity: 0.06,
                roughness: 0.38,
                metalness: 0.18
            });
            const ssdtWinGeo = new THREE.BoxGeometry(0.68, 0.68, 0.08);
            const ssdtWinMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.6 });
            const ssdtBodyMatrices = [];
            const ssdtWinMatrices = [];
            const ssdtPositions = [];

            for (const [rCm, thDeg, phDeg] of spec.ssdSph) {
                const pos = sphToVec3(rCm, thDeg, phDeg);
                dummyObj.position.copy(pos);
                dummyObj.lookAt(0, 0, 0);
                dummyObj.updateMatrix();
                const m = dummyObj.matrix.clone();
                ssdtBodyMatrices.push(m);
                ssdtWinMatrices.push(composeChildMatrix(m, 0, 0, 0.59));
                ssdtPositions.push(pos);
            }
            const ssdtInst = buildInstanced(ssdtBoxGeo, ssdtBodyMat, ssdtBodyMatrices, 'dark');
            buildInstanced(ssdtWinGeo, ssdtWinMat, ssdtWinMatrices, null);
            for (let i = 0; i < ssdtPositions.length; i++) {
                ssdtUnits.push({
                    inst: ssdtInst,
                    idx: i,
                    matrix: ssdtBodyMatrices[i],
                    geo: ssdtBoxGeo,
                    baseMat: ssdtBodyMat,
                    emissiveColor: 0xdb2777,
                    pos: ssdtPositions[i]
                });
            }
        }

        // 3. Forward Small CsI(Tl) Multiplicity Array (2 x 4x8 crystals, 1x1x5 cm^3, PRC 113 Sec. II)
        //    + 4 BaF2 T0 Start Counters (exact NIMA 1070 Table 1: R = 18 cm, theta = 145 deg, phi = +/-57, +/-112 deg)
        {
            const multBoxGeo = new THREE.BoxGeometry(0.1, 0.1, 0.5);
            const multBodyMat = new THREE.MeshStandardMaterial({
                color: 0x38bdf8,
                emissive: 0x06b6d4,
                emissiveIntensity: 0.08,
                roughness: 0.3,
                metalness: 0.25
            });
            const multFrameMat = new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.45, metalness: 0.4 });
            const multBodyMatrices = [];
            const multPositions = [];
            const mPitch = 0.11;
            const modCenters = [new THREE.Vector3(-1.0, 0, 5.0), new THREE.Vector3(1.0, 0, 5.0)];
            for (const cPos of modCenters) {
                dummyObj.position.copy(cPos);
                dummyObj.lookAt(0, 0, 0);
                dummyObj.updateMatrix();
                const modMat = dummyObj.matrix.clone();
                // Compact backing housing behind each 4x8 small-CsI module
                const backing = addMesh(eraGroup, new THREE.BoxGeometry(0.48, 0.92, 0.24), multFrameMat, 'light');
                backing.matrixAutoUpdate = false;
                backing.matrix.copy(composeChildMatrix(modMat, 0, 0, -0.38));

                for (let r = 0; r < 8; r++) {
                    for (let c = 0; c < 4; c++) {
                        const lx = (c - 1.5) * mPitch;
                        const ly = (r - 3.5) * mPitch;
                        const m = composeChildMatrix(modMat, lx, ly, 0);
                        multBodyMatrices.push(m);
                        multPositions.push(new THREE.Vector3(lx, ly, 0).applyMatrix4(modMat));
                    }
                }
            }
            const multInst = buildInstanced(multBoxGeo, multBodyMat, multBodyMatrices, 'dark');
            for (let i = 0; i < multPositions.length; i++) {
                multUnits.push({
                    inst: multInst,
                    idx: i,
                    matrix: multBodyMatrices[i],
                    geo: multBoxGeo,
                    baseMat: multBodyMat,
                    emissiveColor: 0x06b6d4,
                    pos: multPositions[i]
                });
            }

            // 4 BaF2 T0 start counters: NIMA 1070 Table 1 (R = 18 cm, theta = 145 deg, phi = +/-57, +/-112 deg)
            const t0Geo = new THREE.CylinderGeometry(0.2, 0.2, 0.5, 14);
            const t0Mat = new THREE.MeshStandardMaterial({
                color: 0xfacc15,
                emissive: 0xeab308,
                emissiveIntensity: 0.14,
                roughness: 0.28,
                metalness: 0.2
            });
            const t0Matrices = [];
            const t0Positions = [];
            for (const phDeg of [-57, -112, 57, 112]) {
                const pos = sphToVec3(18.0, 145.0, phDeg);
                dummyObj.position.copy(pos);
                dummyObj.lookAt(0, 0, 0);
                dummyObj.updateMatrix();
                t0Matrices.push(composeChildMatrix(dummyObj.matrix, 0, 0, 0, Math.PI / 2, 0, 0));
                t0Positions.push(pos);
            }
            const t0Inst = buildInstanced(t0Geo, t0Mat, t0Matrices, 'dark');
            for (let i = 0; i < t0Positions.length; i++) {
                t0Units.push({
                    inst: t0Inst,
                    idx: i,
                    matrix: t0Matrices[i],
                    geo: t0Geo,
                    baseMat: t0Mat,
                    emissiveColor: 0xfacc15,
                    pos: t0Positions[i]
                });
            }
        }

        // 4. Spherical Neutron Detector Walls at R ~ 22.1 units (221 cm, exact NIMA 1070 Table 2)
        const nFrameMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.48, metalness: 0.3 });
        const nPmtMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.55 });
        {
            const nScintMat = new THREE.MeshStandardMaterial({
                color: 0xf8fafc,
                emissive: 0x10b981,
                emissiveIntensity: 0.0,
                roughness: 0.4,
                metalness: 0.15
            });
            const nBaseMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55, metalness: 0.25 });
            const nPmtGeo = new THREE.CylinderGeometry(0.26, 0.26, 1.0, 14);
            const nFrameSideGeo = new THREE.BoxGeometry(0.14, 8.8, 1.7);
            const nFrameTopGeo = new THREE.BoxGeometry(1.75, 0.16, 1.7);
            const nBaseFootGeo = new THREE.BoxGeometry(2.1, 0.28, 2.4);

            const sideMatrices = [];
            const topMatrices = [];
            const footMatrices = [];
            const nPmtMatrices = [];

            const byDepth = new Map();
            for (const wall of spec.neutronWalls) {
                if (!byDepth.has(wall.depth)) byDepth.set(wall.depth, { matrices: [], meta: [] });
                const bucket = byDepth.get(wall.depth);

                for (let c = 0; c < wall.cols.length; c++) {
                    const colPts = wall.cols[c];
                    // Column center in XZ for vertical support rails
                    const midPt = colPts[1].clone().add(colPts[2]).multiplyScalar(0.5);
                    dummyObj.position.set(midPt.x, 0.55, midPt.z);
                    dummyObj.lookAt(0, 0.55, 0);
                    dummyObj.updateMatrix();
                    const colMatrix = dummyObj.matrix.clone();

                    sideMatrices.push(composeChildMatrix(colMatrix, -0.82, 0.0, -0.25));
                    sideMatrices.push(composeChildMatrix(colMatrix,  0.82, 0.0, -0.25));
                    topMatrices.push(composeChildMatrix(colMatrix, 0,  4.45, -0.25));
                    footMatrices.push(composeChildMatrix(colMatrix, 0, -4.55, -0.25));

                    for (let r = 0; r < colPts.length; r++) {
                        const pos = colPts[r];
                        dummyObj.position.copy(pos);
                        dummyObj.lookAt(0, 0, 0);
                        dummyObj.updateMatrix();
                        const uMatrix = dummyObj.matrix.clone();
                        bucket.matrices.push(uMatrix);
                        bucket.meta.push({ pos: pos.clone(), wall: wall.name });

                        _mParent.copy(uMatrix);
                        nPmtMatrices.push(composeChildMatrix(_mParent, 0, 0, -(wall.depth * 0.5 + 0.52), Math.PI / 2, 0, 0));
                    }
                }
            }

            for (const [depth, bucket] of byDepth.entries()) {
                const geo = new THREE.BoxGeometry(1.5, 1.5, depth);
                const inst = buildInstanced(geo, nScintMat, bucket.matrices, 'dark');
                for (let i = 0; i < bucket.meta.length; i++) {
                    neutronUnits.push({
                        inst,
                        idx: i,
                        matrix: bucket.matrices[i],
                        geo,
                        baseMat: nScintMat,
                        emissiveColor: 0x10b981,
                        pos: bucket.meta[i].pos,
                        wall: bucket.meta[i].wall
                    });
                }
            }
            buildInstanced(nFrameSideGeo, nFrameMat, sideMatrices, 'light');
            buildInstanced(nFrameTopGeo, nFrameMat, topMatrices, 'light');
            buildInstanced(nBaseFootGeo, nBaseMat, footMatrices, 'light');
            buildInstanced(nPmtGeo, nPmtMat, nPmtMatrices, 'light');
        }

        // 5. Beam-Left CsI(Tl) Gamma EMC (R = 115 cm -> 11.5 units, az = +110 deg, y = 0; NIMA 1070 / PRC 113)
        //    15 (2024, corner missing) or 16 (2027/2030, full 4x4) 7x7x25 cm^3 CsI(Tl) + 3 PVT veto + Al/Pb shielding
        {
            const emcGroup = new THREE.Group();
            const emcAz = THREE.MathUtils.degToRad(110);
            const R_EMC = 11.5;
            emcGroup.position.set(R_EMC * Math.sin(emcAz), 0.0, R_EMC * Math.cos(emcAz));
            emcGroup.lookAt(0, 0, 0);
            emcGroup.updateMatrix();

            const emcCrystalBodyMat = new THREE.MeshStandardMaterial({
                color: 0xfb923c,
                emissive: 0xea580c,
                emissiveIntensity: 0.08,
                roughness: 0.34,
                metalness: 0.22
            });
            const emcFaceMat = new THREE.MeshStandardMaterial({
                color: 0x60a5fa,
                emissive: 0xf97316,
                emissiveIntensity: 0.0,
                roughness: 0.22,
                metalness: 0.2
            });
            const emcVetoMat = new THREE.MeshPhysicalMaterial({
                color: 0xf87171,
                emissive: 0xdc2626,
                emissiveIntensity: 0.1,
                transparent: true,
                opacity: 0.44,
                roughness: 0.2,
                metalness: 0.08,
                depthWrite: false
            });
            const emcPbMat = new THREE.MeshStandardMaterial({
                color: 0x334155,
                roughness: 0.62,
                metalness: 0.68
            });

            const emcBodyGeo = new THREE.BoxGeometry(0.7, 0.7, 2.5);
            const emcFaceGeo = new THREE.BoxGeometry(0.66, 0.66, 0.08);
            const emcPmtGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.82, 12);
            const emcBodyMatrices = [];
            const emcFaceMatrices = [];
            const emcPmtMatrices = [];
            const emcCellMeta = [];

            for (let r = 0; r < 4; r++) {
                for (let c = 0; c < 4; c++) {
                    if (spec.gammaSkipCorner && r === 3 && c === 0) continue;
                    const px = (c - 1.5) * 0.71;
                    const py = (r - 1.5) * 0.71;
                    emcBodyMatrices.push(composeChildMatrix(emcGroup.matrix, px, py, 0));
                    emcPmtMatrices.push(composeChildMatrix(emcGroup.matrix, px, py, -1.68, Math.PI / 2, 0, 0));
                    emcFaceMatrices.push(composeChildMatrix(emcGroup.matrix, px, py, 1.26));
                    const worldPos = new THREE.Vector3(px, py, 1.26).applyMatrix4(emcGroup.matrix);
                    emcCellMeta.push({ pos: worldPos, row: r, col: c });
                }
            }
            buildInstanced(emcBodyGeo, emcCrystalBodyMat, emcBodyMatrices, 'dark');
            const emcFaceInst = buildInstanced(emcFaceGeo, emcFaceMat, emcFaceMatrices, null);
            buildInstanced(emcPmtGeo, nPmtMat, emcPmtMatrices, 'light');

            for (let i = 0; i < emcCellMeta.length; i++) {
                emcCells.push({
                    inst: emcFaceInst,
                    idx: i,
                    matrix: emcFaceMatrices[i],
                    geo: emcFaceGeo,
                    baseMat: emcFaceMat,
                    emissiveColor: 0xf97316,
                    pos: emcCellMeta[i].pos,
                    row: emcCellMeta[i].row,
                    col: emcCellMeta[i].col
                });
            }

            if (spec.gammaSymmetricVeto) {
                const vetoTopGeo = new THREE.BoxGeometry(3.87, 0.5, 2.5);
                const vetoSideGeo = new THREE.BoxGeometry(0.5, 2.83, 2.5);
                const vTop = addMesh(emcGroup, vetoTopGeo, emcVetoMat, 'light');
                vTop.position.set(0, 1.685, 0);
                const vRight = addMesh(emcGroup, vetoSideGeo, emcVetoMat, 'light');
                vRight.position.set(1.685, 0, 0);
                const vLeft = addMesh(emcGroup, vetoSideGeo, emcVetoMat, 'light');
                vLeft.position.set(-1.685, 0, 0);
            } else {
                const vetoTopGeo = new THREE.BoxGeometry(3.4, 0.5, 2.5);
                const vetoSideGeo = new THREE.BoxGeometry(0.5, 2.1, 2.5);
                const vTop = addMesh(emcGroup, vetoTopGeo, emcVetoMat, 'light');
                vTop.position.set(0.355, 1.685, 0);
                const vRight = addMesh(emcGroup, vetoSideGeo, emcVetoMat, 'light');
                vRight.position.set(1.685, -0.355, 0);
                const vLeft = addMesh(emcGroup, vetoSideGeo, emcVetoMat, 'light');
                vLeft.position.set(-1.685, -0.61, 0);
            }

            if (spec.gammaFrontShield) {
                const emcShieldMat = new THREE.MeshPhysicalMaterial({
                    color: 0xcbd5e1,
                    transparent: true,
                    opacity: 0.28,
                    roughness: 0.3,
                    metalness: 0.5,
                    depthWrite: false
                });
                const shieldShape = new THREE.Shape();
                shieldShape.moveTo(-2.0, -2.0);
                shieldShape.lineTo(2.0, -2.0);
                shieldShape.lineTo(2.0, 2.0);
                shieldShape.lineTo(-2.0, 2.0);
                shieldShape.closePath();
                const shieldHole = new THREE.Path();
                shieldHole.moveTo(-1.05, -1.05);
                shieldHole.lineTo(-1.05, 1.05);
                shieldHole.lineTo(1.05, 1.05);
                shieldHole.lineTo(1.05, -1.05);
                shieldHole.closePath();
                shieldShape.holes.push(shieldHole);
                const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, { depth: 0.15, bevelEnabled: false });
                const frontShield = addMesh(emcGroup, shieldGeo, emcShieldMat, 'light');
                frontShield.position.set(0.355, 0.355, 1.36);
            }

            const rearPb = addMesh(emcGroup, new THREE.BoxGeometry(2.86, 2.86, 1.0), emcPbMat, 'dark');
            rearPb.position.set(0, 0, -2.65);

            eraGroup.add(emcGroup);
        }

        // Bake single-mesh static edges for this era
        eraGroup.updateMatrixWorld(true);
        for (const item of pendingMeshEdges) {
            pushTransformedEdges(item.geo, item.mesh.matrixWorld, item.isLight);
        }
        if (darkEdgeVerts.length) eraGroup.add(buildBatchedEdges(darkEdgeVerts, 0x334155, 0.65));
        if (lightEdgeVerts.length) eraGroup.add(buildBatchedEdges(lightEdgeVerts, 0x64748b, 0.5));

        return key;
    }

    setEra(initialEra);

    return {
        rccUnits,
        ssdtUnits,
        multUnits,
        t0Units,
        neutronUnits,
        emcCells,
        setEra,
        getEra: () => currentEra,
        setUnitHitGlow,
        clearUnitHitGlow,
        resetHighlights
    };
}
