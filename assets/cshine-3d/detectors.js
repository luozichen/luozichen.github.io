/* Detector geometry builder and instanced hit-highlight manager for CSHINE (2024 / 2027 / 2030+).
   Mirrors CSHINEROOT's versioned eras in geometry/create_cshine_geo.C at 1 scene unit = 10 cm:
     - 2024: 8 SSDT, 1x20 Neutron wall (15 cm), 15 CsI(Tl) + 3 veto + Al/Pb, 4 T0 + 4 Multi
     - 2027: 12 SSDT, 2x20 Neutron walls (15 + 10 cm), 15 CsI(Tl) + 3 veto + Al/Pb, 4 T0 + 4 Multi
     - 2030: 12 SSDT, 3x20 Neutron walls (15 + 10 + 10 cm), 16 CsI(Tl) + 3 veto + Pb, 4 T0 + 4 Multi + 3-ring RCC
   Switches eras in-place without recreating the WebGL context or resetting the camera. */
import * as THREE from 'three';

const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

const ERA_SPECS = {
    '2024': {
        ssdAzDeg: [34, 58, -34, -58],
        neutronWalls: [
            { name: 'Right-Fwd Wall (15 cm)', azCenter: -38, azStep: 10.5, depth: 1.5 }
        ],
        gammaSkipCorner: true,
        gammaSymmetricVeto: false,
        gammaFrontShield: true,
        hasRcc: false
    },
    '2027': {
        ssdAzDeg: [34, 58, 82, -34, -58, -82],
        neutronWalls: [
            { name: 'Left-Fwd Wall (15 cm)', azCenter: 38, azStep: 10.5, depth: 1.5 },
            { name: 'Right-Fwd Wall (10 cm)', azCenter: -38, azStep: 10.5, depth: 1.0 }
        ],
        gammaSkipCorner: true,
        gammaSymmetricVeto: false,
        gammaFrontShield: true,
        hasRcc: false
    },
    '2030': {
        ssdAzDeg: [34, 58, 82, -34, -58, -82],
        neutronWalls: [
            { name: 'Left-Fwd Wall (15 cm)', azCenter: 38, azStep: 10.5, depth: 1.5 },
            { name: 'Right-Fwd Wall (10 cm)', azCenter: -38, azStep: 10.5, depth: 1.0 },
            { name: 'Right-Wing Wall (10 cm)', azCenter: -96, azStep: 10.5, depth: 1.0 }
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

    // ---- Static shared environment (beamline, target, baseplate, vacuum chamber) ----
    const beamLine = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 22, 10),
        new THREE.MeshBasicMaterial({ color: 0x57534e })
    );
    beamLine.rotation.x = Math.PI / 2;
    beamLine.position.z = 1.5;
    root.add(beamLine);

    root.add(
        new THREE.ArrowHelper(
            new THREE.Vector3(0, 0, 1),
            new THREE.Vector3(0, 0, -10.2),
            2.4,
            0xef4444,
            0.65,
            0.32
        )
    );

    root.add(
        new THREE.Mesh(
            new THREE.SphereGeometry(0.24, 18, 18),
            new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.45 })
        )
    );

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
    const basePlate = new THREE.Mesh(basePlateGeo, basePlateMat);
    basePlate.position.y = -2.25;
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
        opacity: 0.22,
        roughness: 0.12,
        metalness: 0.1,
        side: THREE.DoubleSide,
        depthWrite: false
    });
    chamberGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(5.65, 5.65, 5.2, 48, 1, true), chamberCylMat));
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

        // Release any active highlight overlays before tearing down old geometries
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

        // 1. Forward 3-Ring RCC (CSHINE+ 2030 only)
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

        // 2. SSDT Silicon-Strip Telescopes (8 in 2024; 12 in 2027/2030)
        {
            const ssdtBoxGeo = new THREE.BoxGeometry(1.18, 1.18, 1.48);
            const ssdtBodyMat = new THREE.MeshStandardMaterial({
                color: 0xf472b6,
                emissive: 0xdb2777,
                emissiveIntensity: 0.06,
                roughness: 0.38,
                metalness: 0.18
            });
            const ssdtWinGeo = new THREE.BoxGeometry(0.92, 0.92, 0.08);
            const ssdtWinMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.6 });
            const ssdtBodyMatrices = [];
            const ssdtWinMatrices = [];
            const ssdtPositions = [];
            const ssdtElevsDeg = [-13, 18];
            const R_SSDT = 3.55;

            for (const azDeg of spec.ssdAzDeg) {
                for (const elDeg of ssdtElevsDeg) {
                    const az = THREE.MathUtils.degToRad(azDeg);
                    const el = THREE.MathUtils.degToRad(elDeg);
                    const pos = new THREE.Vector3(
                        R_SSDT * Math.cos(el) * Math.sin(az),
                        R_SSDT * Math.sin(el),
                        R_SSDT * Math.cos(el) * Math.cos(az)
                    );
                    dummyObj.position.copy(pos);
                    dummyObj.lookAt(0, 0, 0);
                    dummyObj.updateMatrix();
                    const m = dummyObj.matrix.clone();
                    ssdtBodyMatrices.push(m);
                    ssdtWinMatrices.push(composeChildMatrix(m, 0, 0, 0.75));
                    ssdtPositions.push(pos);
                }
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

        // 3. Upstream Multiplicity Array (4 units) + 4 BaF2 T0 Start Counters (matches CSHINEROOT)
        {
            const multBoxGeo = new THREE.BoxGeometry(0.92, 0.92, 0.96);
            const multBodyMat = new THREE.MeshStandardMaterial({
                color: 0x38bdf8,
                emissive: 0x06b6d4,
                emissiveIntensity: 0.06,
                roughness: 0.32,
                metalness: 0.25
            });
            const multPmtGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.65, 16);
            const multPmtMat = new THREE.MeshStandardMaterial({ color: 0x0891b2, roughness: 0.35, metalness: 0.45 });
            const multBodyMatrices = [];
            const multPmtMatrices = [];
            const multCoords = [
                [-0.96, -0.58, -2.55], [-0.96, 0.46, -2.55],
                [0.96, -0.58, -2.55],  [0.96, 0.46, -2.55]
            ];
            for (const [mx, my, mz] of multCoords) {
                const m = composeMatrix(mx, my, mz);
                multBodyMatrices.push(m);
                multPmtMatrices.push(composeChildMatrix(m, 0, 0, -0.78, Math.PI / 2, 0, 0));
            }
            const multInst = buildInstanced(multBoxGeo, multBodyMat, multBodyMatrices, 'dark');
            buildInstanced(multPmtGeo, multPmtMat, multPmtMatrices, 'light');
            for (let i = 0; i < multCoords.length; i++) {
                const [mx, my, mz] = multCoords[i];
                multUnits.push({
                    inst: multInst,
                    idx: i,
                    matrix: multBodyMatrices[i],
                    geo: multBoxGeo,
                    baseMat: multBodyMat,
                    emissiveColor: 0x06b6d4,
                    pos: new THREE.Vector3(mx, my, mz)
                });
            }

            // 4 BaF2 T0 start counters: R = 22 cm, az = +/-125 deg, el = +/-22 deg
            const t0Geo = new THREE.CylinderGeometry(0.2, 0.2, 0.5, 14);
            const t0Mat = new THREE.MeshStandardMaterial({
                color: 0xfacc15,
                emissive: 0xeab308,
                emissiveIntensity: 0.12,
                roughness: 0.28,
                metalness: 0.2
            });
            const t0Matrices = [];
            const t0Positions = [];
            const R_T0 = 2.2;
            for (const azDeg of [125, -125]) {
                for (const elDeg of [-22, 22]) {
                    const az = THREE.MathUtils.degToRad(azDeg);
                    const el = THREE.MathUtils.degToRad(elDeg);
                    const pos = new THREE.Vector3(
                        R_T0 * Math.cos(el) * Math.sin(az),
                        R_T0 * Math.sin(el),
                        R_T0 * Math.cos(el) * Math.cos(az)
                    );
                    dummyObj.position.copy(pos);
                    dummyObj.lookAt(0, 0, 0);
                    dummyObj.updateMatrix();
                    t0Matrices.push(composeChildMatrix(dummyObj.matrix, 0, 0, 0, Math.PI / 2, 0, 0));
                    t0Positions.push(pos);
                }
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

        // 4. Curved Neutron Detector Walls (15 cm in 2024; 15+10 cm in 2027; 15+10+10 cm in 2030)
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
            const nPmtGeo = new THREE.CylinderGeometry(0.34, 0.34, 1.1, 14);
            const nFrameSideGeo = new THREE.BoxGeometry(0.14, 7.6, 1.7);
            const nFrameTopGeo = new THREE.BoxGeometry(1.75, 0.16, 1.7);
            const nBaseFootGeo = new THREE.BoxGeometry(2.1, 0.28, 2.4);

            const sideMatrices = [];
            const topMatrices = [];
            const footMatrices = [];
            const nPmtMatrices = [];
            const R_NEUTRON = 11.4;
            const nRowYs = [-2.55, -0.85, 0.85, 2.55];

            // Group blocks by depth (1.5 = 15 cm, 1.0 = 10 cm) so each depth gets its own InstancedMesh
            const byDepth = new Map();
            for (const wall of spec.neutronWalls) {
                if (!byDepth.has(wall.depth)) byDepth.set(wall.depth, { matrices: [], meta: [] });
                const bucket = byDepth.get(wall.depth);

                for (let col = -2; col <= 2; col++) {
                    const az = THREE.MathUtils.degToRad(wall.azCenter + col * wall.azStep);
                    const cx = R_NEUTRON * Math.sin(az);
                    const cz = R_NEUTRON * Math.cos(az);
                    dummyObj.position.set(cx, 0, cz);
                    dummyObj.lookAt(0, 0, 0);
                    dummyObj.updateMatrix();
                    const colMatrix = dummyObj.matrix.clone();

                    sideMatrices.push(composeChildMatrix(colMatrix, -0.82, 0.0, -0.2));
                    sideMatrices.push(composeChildMatrix(colMatrix, 0.82, 0.0, -0.2));
                    topMatrices.push(composeChildMatrix(colMatrix, 0, 3.85, -0.2));
                    footMatrices.push(composeChildMatrix(colMatrix, 0, -3.95, -0.2));

                    for (let row = 0; row < 4; row++) {
                        const uy = nRowYs[row];
                        const pitchAngle = Math.atan2(uy, R_NEUTRON);
                        const uMatrix = composeChildMatrix(colMatrix, 0, uy, 0, pitchAngle, 0, 0);
                        bucket.matrices.push(uMatrix);
                        bucket.meta.push({ pos: new THREE.Vector3(cx, uy, cz), wall: wall.name });

                        _mParent.copy(uMatrix);
                        nPmtMatrices.push(composeChildMatrix(_mParent, 0, 0, -(wall.depth * 0.5 + 0.56), Math.PI / 2, 0, 0));
                    }
                }
            }

            for (const [depth, bucket] of byDepth.entries()) {
                const geo = new THREE.BoxGeometry(1.48, 1.48, depth);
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

        // 5. Left-Wing CsI(Tl) Gamma EMC (7x7x25 cm^3 individual crystals so the missing corner in 2024/2027 is visible!)
        //    + 3 PVT plastic-scintillator veto paddles (top, left, right; bottom open) + Al/Pb shielding
        {
            const emcGroup = new THREE.Group();
            const emcAz = THREE.MathUtils.degToRad(108);
            const R_EMC = 10.6;
            emcGroup.position.set(R_EMC * Math.sin(emcAz), -1.65, R_EMC * Math.cos(emcAz));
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

            // 15 (2024/2027, top-left corner r=3,c=0 omitted) or 16 (2030, full 4x4) CsI(Tl) crystals
            const emcBodyGeo = new THREE.BoxGeometry(0.7, 0.7, 2.5);
            const emcFaceGeo = new THREE.BoxGeometry(0.66, 0.66, 0.08);
            const emcPmtGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.82, 12);
            const emcBodyMatrices = [];
            const emcFaceMatrices = [];
            const emcPmtMatrices = [];
            const emcCellMeta = [];

            for (let r = 0; r < 4; r++) {
                for (let c = 0; c < 4; c++) {
                    // Omit top-left corner (r=3, c=0 -> copyNo=12 in Junhuai's gammaSim-veto) in 15-crystal eras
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

            // 3 PVT plastic-scintillator veto paddles (5 cm thick x 25 cm deep; bottom open)
            if (spec.gammaSymmetricVeto) {
                const vetoTopGeo = new THREE.BoxGeometry(3.88, 0.5, 2.5);
                const vetoSideGeo = new THREE.BoxGeometry(0.5, 2.83, 2.5);
                const vTop = addMesh(emcGroup, vetoTopGeo, emcVetoMat, 'light');
                vTop.position.set(0, 1.685, 0);
                const vRight = addMesh(emcGroup, vetoSideGeo, emcVetoMat, 'light');
                vRight.position.set(1.685, 0, 0);
                const vLeft = addMesh(emcGroup, vetoSideGeo, emcVetoMat, 'light');
                vLeft.position.set(-1.685, 0, 0);
            } else {
                // Exact 2024 gammaSim-veto positions (21 cm sides + 34 cm top)
                const vetoTopGeo = new THREE.BoxGeometry(3.4, 0.5, 2.5);
                const vetoSideGeo = new THREE.BoxGeometry(0.5, 2.1, 2.5);
                const vTop = addMesh(emcGroup, vetoTopGeo, emcVetoMat, 'light');
                vTop.position.set(0.355, 1.685, 0);
                const vRight = addMesh(emcGroup, vetoSideGeo, emcVetoMat, 'light');
                vRight.position.set(1.685, -0.355, 0);
                const vLeft = addMesh(emcGroup, vetoSideGeo, emcVetoMat, 'light');
                vLeft.position.set(-1.685, -0.61, 0);
            }

            // Translucent front Al collimator shield (40x40x1.5 cm^3, 21x21 cm^2 window at (+3.55, +3.55) cm)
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

            // Rear 10 cm Pb backing block (28.3x28.3x10 cm^3) behind PMTs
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
