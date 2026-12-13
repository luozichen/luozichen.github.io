/* Collision evolution FX engine for CSHINE+ 3D viewer.
   Beam -> Fireball -> TOF flight -> Latched detector hits.
   Zero per-click GPU allocations: all flying trails batch into 1 LineSegments (RGBA vertex colors),
   all flying heads batch into 2 InstancedMeshes, and hit rings draw from a fixed pool. */
import * as THREE from 'three';

const BEAM_DURATION = 0.48;
const SETTLE_TAIL = 2.6;
const MAX_PARTICLES = 48;
const MAX_RINGS = 24;

const randInt = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

export function createCollisionFX(root, detectors, callbacks) {
    const { isZhLang, onStatusChange, onRunningChange } = callbacks;
    const fxGroup = new THREE.Group();
    root.add(fxGroup);

    // Incoming heavy-ion beam projectile + trail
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
    const projTrail = new THREE.Line(
        projTrailGeo,
        new THREE.LineBasicMaterial({ color: 0xf87171, transparent: true, opacity: 0.9 })
    );
    projTrail.visible = false;
    fxGroup.add(projTrail);

    // Impact fireball, shockwave shell, and transient point light
    const fireballCore = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 20, 20),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
    );
    fxGroup.add(fireballCore);

    const shockShell = new THREE.Mesh(
        new THREE.SphereGeometry(1.0, 24, 24),
        new THREE.MeshBasicMaterial({
            color: 0xf97316,
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide,
            depthWrite: false
        })
    );
    fxGroup.add(shockShell);

    const impactLight = new THREE.PointLight(0xfb923c, 0, 24);
    fxGroup.add(impactLight);

    // Batched particle trails: 1 LineSegments draw call with RGBA per-vertex alpha fade
    const trailPosArr = new Float32Array(MAX_PARTICLES * 6);
    const trailColArr = new Float32Array(MAX_PARTICLES * 8);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPosArr, 3));
    trailGeo.setAttribute('color', new THREE.BufferAttribute(trailColArr, 4));
    trailGeo.setDrawRange(0, 0);
    const trailMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false
    });
    const trailLines = new THREE.LineSegments(trailGeo, trailMat);
    trailLines.frustumCulled = false;
    trailLines.visible = false;
    fxGroup.add(trailLines);

    // Batched flying particle heads: 2 InstancedMeshes (primary particles + sparks)
    const headGeo = new THREE.SphereGeometry(0.18, 12, 12);
    const sparkGeo = new THREE.SphereGeometry(0.11, 8, 8);
    const headMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const headInst = new THREE.InstancedMesh(headGeo, headMat, MAX_PARTICLES);
    const sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_PARTICLES);
    const initColor = new THREE.Color(0xffffff);
    headInst.setColorAt(0, initColor);
    sparkInst.setColorAt(0, initColor);
    headInst.count = 0;
    sparkInst.count = 0;
    headInst.frustumCulled = false;
    sparkInst.frustumCulled = false;
    fxGroup.add(headInst);
    fxGroup.add(sparkInst);

    // Pre-allocated hit-ring pool (shared RingGeometry)
    const hitRingGeo = new THREE.RingGeometry(0.18, 0.34, 24);
    const ringPool = [];
    for (let i = 0; i < MAX_RINGS; i++) {
        const mat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        const mesh = new THREE.Mesh(hitRingGeo, mat);
        mesh.visible = false;
        fxGroup.add(mesh);
        ringPool.push({ mesh, mat });
    }

    // Event state & scratch objects (zero per-frame allocations)
    const particles = [];
    let evtTime = -1;
    let evtSettled = true;
    let maxHitTime = 0;
    let paused = false;
    let currentCentrality = { en: 'Mid-Central', zh: '半中心碰撞' };
    let lastStatus = { kind: 'ready', tNs: '0.0', hitGamma: 0, hitCharged: 0, hitN: 0 };

    const _curPos = new THREE.Vector3();
    const _tailPos = new THREE.Vector3();
    const _tmpColor = new THREE.Color();
    const _tmpMat4 = new THREE.Matrix4();

    function notifyStatus() {
        const zh = isZhLang();
        if (lastStatus.kind === 'ready') {
            onStatusChange(zh ? '事件：' : 'Event:', zh ? '就绪 · 点击场景发射' : 'Ready · click to fire');
        } else if (lastStatus.kind === 'beam') {
            onStatusChange(zh ? '演化阶段：' : 'Stage:', zh ? '重离子束团入射 → 靶心' : 'Heavy-Ion Beam Incoming → Target');
        } else {
            onStatusChange(
                zh ? `${currentCentrality.zh} · t=+${lastStatus.tNs} ns：` : `${currentCentrality.en} · t=+${lastStatus.tNs} ns:`,
                zh
                    ? `γ(${lastStatus.hitGamma}) · 轻带电(${lastStatus.hitCharged}) · 中子(${lastStatus.hitN})`
                    : `γ(${lastStatus.hitGamma}) · Charged(${lastStatus.hitCharged}) · n(${lastStatus.hitN})`
            );
        }
    }

    function clearFx() {
        particles.length = 0;
        maxHitTime = 0;
        trailLines.visible = false;
        trailGeo.setDrawRange(0, 0);
        headInst.count = 0;
        sparkInst.count = 0;
        for (let i = 0; i < ringPool.length; i++) {
            ringPool[i].mesh.visible = false;
            ringPool[i].mat.opacity = 0;
        }
        fireballCore.material.opacity = 0;
        shockShell.material.opacity = 0;
        impactLight.intensity = 0;
        detectors.resetHighlights();
    }

    let nextRingSlot = 0;
    function spawnParticle(targetPos, colorHex, speed, type, hitObj, isSpark = false) {
        if (particles.length >= MAX_PARTICLES) return;
        const dist = targetPos.length();
        const hitTime = dist / speed;
        if (hitTime > maxHitTime) maxHitTime = hitTime;

        _tmpColor.setHex(colorHex);
        let ringSlot = null;
        if (!isSpark && nextRingSlot < ringPool.length) {
            ringSlot = ringPool[nextRingSlot++];
            ringSlot.mat.color.setHex(colorHex);
            ringSlot.mat.opacity = 0;
            ringSlot.mesh.position.copy(targetPos);
            ringSlot.mesh.lookAt(0, 0, 0);
            ringSlot.mesh.scale.setScalar(1);
            ringSlot.mesh.visible = false;
        }

        particles.push({
            targetPos: targetPos.clone(),
            r: _tmpColor.r,
            g: _tmpColor.g,
            b: _tmpColor.b,
            colorHex,
            hitTime,
            hitObj,
            ringSlot,
            type,
            isSpark,
            hitTriggered: false,
            done: false
        });
    }

    function simulateCollision() {
        clearFx();
        nextRingSlot = 0;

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
                const idx = Math.floor(Math.random() * detectors.emcCells.length);
                if (usedEmc.has(idx)) continue;
                usedEmc.add(idx);
                const ec = detectors.emcCells[idx];
                spawnParticle(ec.pos, 0xf97316, 28.0 + Math.random() * 5.0, 'gamma', { unit: ec, base: 0, hold: 1.05, peak: 1.85, hitColor: 0xfb923c });
            }
        }

        const nRcc = randInt(cfg.rcc[0], cfg.rcc[1]);
        const usedRcc = new Set();
        const rccColors = [0x38bdf8, 0x60a5fa, 0x818cf8];
        for (let i = 0; i < nRcc; i++) {
            const idx = Math.floor(Math.random() * detectors.rccUnits.length);
            if (usedRcc.has(idx)) continue;
            usedRcc.add(idx);
            const rc = detectors.rccUnits[idx];
            const col = rccColors[Math.floor(Math.random() * rccColors.length)];
            spawnParticle(rc.pos, col, 8.5 + Math.random() * 5.5, 'rcc', { unit: rc, base: 0.08, hold: 1.15, peak: 1.9, hitColor: col });
        }

        const nSsdt = randInt(cfg.ssdt[0], cfg.ssdt[1]);
        const usedSsdt = new Set();
        const ssdtColors = [0xf43f5e, 0xec4899, 0xe879f9];
        for (let i = 0; i < nSsdt; i++) {
            const idx = Math.floor(Math.random() * detectors.ssdtUnits.length);
            if (usedSsdt.has(idx)) continue;
            usedSsdt.add(idx);
            const su = detectors.ssdtUnits[idx];
            const col = ssdtColors[Math.floor(Math.random() * ssdtColors.length)];
            spawnParticle(su.pos, col, 7.2 + Math.random() * 4.5, 'ssdt', { unit: su, base: 0.06, hold: 0.95, peak: 1.75, hitColor: 0xfb7185 });
        }

        if (Math.random() < cfg.multProb) {
            const nMult = randInt(1, 2);
            const usedMult = new Set();
            for (let i = 0; i < nMult; i++) {
                const idx = Math.floor(Math.random() * detectors.multUnits.length);
                if (usedMult.has(idx)) continue;
                usedMult.add(idx);
                const mu = detectors.multUnits[idx];
                spawnParticle(mu.pos, 0x22d3ee, 6.8 + Math.random() * 3.8, 'mult', { unit: mu, base: 0.06, hold: 1.0, peak: 1.75, hitColor: 0x67e8f9 });
            }
        }

        const nNeutrons = randInt(cfg.neutron[0], cfg.neutron[1]);
        const usedN = new Set();
        for (let i = 0; i < nNeutrons; i++) {
            const idx = Math.floor(Math.random() * detectors.neutronUnits.length);
            if (usedN.has(idx)) continue;
            usedN.add(idx);
            const nu = detectors.neutronUnits[idx];
            spawnParticle(nu.pos, 0x10b981, 4.8 + Math.random() * 4.6, 'neutron', { unit: nu, base: 0, hold: 0.92, peak: 1.7, hitColor: 0x34d399 });
        }

        if (particles.length === 0) {
            const nu = detectors.neutronUnits[Math.floor(Math.random() * detectors.neutronUnits.length)];
            spawnParticle(nu.pos, 0x10b981, 6.5 + Math.random() * 2.5, 'neutron', { unit: nu, base: 0, hold: 0.92, peak: 1.7, hitColor: 0x34d399 });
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

        paused = false;
        evtTime = 0;
        evtSettled = false;
        projMesh.visible = true;
        projTrail.visible = true;
        onRunningChange(true, paused);
    }

    function step(dt) {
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
                notifyStatus();
            }
            return;
        }

        projMesh.visible = false;
        projTrail.visible = false;
        const tPost = evtTime - BEAM_DURATION;

        const fbEnv = Math.exp(-tPost * 4.5);
        fireballCore.scale.setScalar(0.6 + tPost * 3.8);
        fireballCore.material.opacity = fbEnv > 0.004 ? fbEnv * 0.95 : 0;

        const swEnv = Math.exp(-tPost * 2.6);
        shockShell.scale.setScalar(0.25 + tPost * 4.6);
        shockShell.material.opacity = swEnv > 0.004 ? swEnv * 0.42 : 0;
        impactLight.intensity = fbEnv > 0.004 ? fbEnv * 14.0 : 0;

        let hitGamma = 0;
        let hitCharged = 0;
        let hitN = 0;
        let trailSegCount = 0;
        let headCount = 0;
        let sparkCount = 0;
        const settling = tPost >= maxHitTime + SETTLE_TAIL;

        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            const frac = Math.min(1, tPost / p.hitTime);

            if (frac < 1) {
                _curPos.copy(p.targetPos).multiplyScalar(frac);
                const tailFrac = Math.max(0, frac - (p.isSpark ? 0.25 : 0.42));
                _tailPos.copy(p.targetPos).multiplyScalar(tailFrac);

                // Write trail segment
                const pOff = trailSegCount * 6;
                trailPosArr[pOff] = _tailPos.x;
                trailPosArr[pOff + 1] = _tailPos.y;
                trailPosArr[pOff + 2] = _tailPos.z;
                trailPosArr[pOff + 3] = _curPos.x;
                trailPosArr[pOff + 4] = _curPos.y;
                trailPosArr[pOff + 5] = _curPos.z;

                const alpha = p.isSpark ? 0.48 : 0.92;
                const cOff = trailSegCount * 8;
                trailColArr[cOff] = p.r;
                trailColArr[cOff + 1] = p.g;
                trailColArr[cOff + 2] = p.b;
                trailColArr[cOff + 3] = alpha * 0.2;
                trailColArr[cOff + 4] = p.r;
                trailColArr[cOff + 5] = p.g;
                trailColArr[cOff + 6] = p.b;
                trailColArr[cOff + 7] = alpha;
                trailSegCount++;

                // Write flying head instance
                _tmpMat4.makeTranslation(_curPos.x, _curPos.y, _curPos.z);
                _tmpColor.setRGB(p.r, p.g, p.b);
                if (p.isSpark) {
                    sparkInst.setMatrixAt(sparkCount, _tmpMat4);
                    sparkInst.setColorAt(sparkCount, _tmpColor);
                    sparkCount++;
                } else {
                    headInst.setMatrixAt(headCount, _tmpMat4);
                    headInst.setColorAt(headCount, _tmpColor);
                    headCount++;
                }
            } else {
                p.hitTriggered = true;
                const hitElapsed = tPost - p.hitTime;
                const fade = settling ? 0 : Math.exp(-hitElapsed * 2.0);

                if (fade > 0.005) {
                    const tailFrac = Math.max(0, 1 - (p.isSpark ? 0.25 : 0.42));
                    _tailPos.copy(p.targetPos).multiplyScalar(tailFrac);

                    const pOff = trailSegCount * 6;
                    trailPosArr[pOff] = _tailPos.x;
                    trailPosArr[pOff + 1] = _tailPos.y;
                    trailPosArr[pOff + 2] = _tailPos.z;
                    trailPosArr[pOff + 3] = p.targetPos.x;
                    trailPosArr[pOff + 4] = p.targetPos.y;
                    trailPosArr[pOff + 5] = p.targetPos.z;

                    const alpha = (p.isSpark ? 0.35 : 0.72) * fade;
                    const cOff = trailSegCount * 8;
                    trailColArr[cOff] = p.r;
                    trailColArr[cOff + 1] = p.g;
                    trailColArr[cOff + 2] = p.b;
                    trailColArr[cOff + 3] = alpha * 0.2;
                    trailColArr[cOff + 4] = p.r;
                    trailColArr[cOff + 5] = p.g;
                    trailColArr[cOff + 6] = p.b;
                    trailColArr[cOff + 7] = alpha;
                    trailSegCount++;
                }

                if (p.hitObj && (!p.done || settling)) {
                    const burst = settling ? 0 : (p.hitObj.peak - p.hitObj.hold) * Math.exp(-hitElapsed * 2.6);
                    detectors.setUnitHitGlow(p.hitObj.unit, p.hitObj.hitColor, p.hitObj.base + p.hitObj.hold + burst);
                    if (settling) p.done = true;
                }

                if (p.ringSlot) {
                    const showRing = !settling && hitElapsed < 1.2;
                    p.ringSlot.mesh.visible = showRing;
                    if (showRing) {
                        p.ringSlot.mesh.scale.setScalar(1.0 + hitElapsed * 3.4);
                        p.ringSlot.mat.opacity = Math.max(0, 0.9 * Math.exp(-hitElapsed * 2.8));
                    }
                }
            }

            if (p.hitTriggered) {
                if (p.type === 'gamma') hitGamma++;
                else if (p.type === 'ssdt' || p.type === 'rcc' || p.type === 'mult') hitCharged++;
                else if (p.type === 'neutron') hitN++;
            }
        }

        trailLines.visible = trailSegCount > 0;
        if (trailSegCount > 0) {
            trailGeo.setDrawRange(0, trailSegCount * 2);
            trailGeo.attributes.position.needsUpdate = true;
            trailGeo.attributes.color.needsUpdate = true;
        }

        headInst.count = headCount;
        if (headCount > 0) {
            headInst.instanceMatrix.needsUpdate = true;
            if (headInst.instanceColor) headInst.instanceColor.needsUpdate = true;
        }

        sparkInst.count = sparkCount;
        if (sparkCount > 0) {
            sparkInst.instanceMatrix.needsUpdate = true;
            if (sparkInst.instanceColor) sparkInst.instanceColor.needsUpdate = true;
        }

        lastStatus = {
            kind: 'active',
            tNs: (tPost * 18.5).toFixed(1),
            hitGamma,
            hitCharged,
            hitN
        };
        notifyStatus();

        if (settling) {
            fireballCore.material.opacity = 0;
            shockShell.material.opacity = 0;
            impactLight.intensity = 0;
            evtSettled = true;
            onRunningChange(false, paused);
        }
    }

    function isRunning() {
        return evtTime >= 0 && !evtSettled;
    }

    function isAnimating() {
        return isRunning() && !paused;
    }

    function setPaused(nextPaused) {
        paused = nextPaused;
        onRunningChange(isRunning(), paused);
    }

    function togglePaused() {
        setPaused(!paused);
    }

    return {
        simulateCollision,
        step,
        isRunning,
        isAnimating,
        isPaused: () => paused,
        setPaused,
        togglePaused,
        notifyStatus
    };
}
