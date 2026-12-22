/* Collision evolution FX engine for CSHINE+ 3D viewer.
   Beam -> Fireball -> TOF flight -> Fading detector hits.
   Supports concurrent multi-click events with zero per-frame GPU allocations:
   all incoming beams batch into 2 InstancedMeshes, all beam & particle trails batch into
   1 LineSegments (RGBA vertex colors), all flying heads batch into 2 InstancedMeshes,
   and fireballs / hit rings draw from fixed reusable pools. */
import * as THREE from 'three';

const BEAM_DURATION = 0.48;
const MAX_BEAMS = 12;
const MAX_FIREBALLS = 8;
const MAX_PARTICLES = 240;
const MAX_TRAIL_SEGS = MAX_PARTICLES + MAX_BEAMS;
const MAX_RINGS = 48;
const RING_DURATION = 1.2;
const TRAIL_MAX_POST = 2.65;
const GLOW_HOLD = 2.2;
const GLOW_FADE = 1.4;
const GLOW_TOTAL = GLOW_HOLD + GLOW_FADE;

const BEAM_TRAIL_R = 0xf8 / 255;
const BEAM_TRAIL_G = 0x71 / 255;
const BEAM_TRAIL_B = 0x71 / 255;

const randInt = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

export function createCollisionFX(root, detectors, callbacks) {
    const { isZhLang, onStatusChange, onRunningChange } = callbacks;
    const fxGroup = new THREE.Group();
    root.add(fxGroup);

    // Batched incoming heavy-ion beam projectiles (2 InstancedMeshes)
    const projCoreGeo = new THREE.SphereGeometry(0.32, 16, 16);
    const projGlowGeo = new THREE.SphereGeometry(0.55, 14, 14);
    const projCoreMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const projGlowMat = new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.55,
        depthWrite: false
    });
    const projCoreInst = new THREE.InstancedMesh(projCoreGeo, projCoreMat, MAX_BEAMS);
    const projGlowInst = new THREE.InstancedMesh(projGlowGeo, projGlowMat, MAX_BEAMS);
    projCoreInst.count = 0;
    projGlowInst.count = 0;
    projCoreInst.frustumCulled = false;
    projGlowInst.frustumCulled = false;
    fxGroup.add(projCoreInst);
    fxGroup.add(projGlowInst);

    // Pre-allocated impact fireball & shockwave pool + single shared transient point light
    const fbCoreGeo = new THREE.SphereGeometry(0.42, 18, 18);
    const swGeo = new THREE.SphereGeometry(1.0, 20, 20);
    const fireballPool = [];
    for (let i = 0; i < MAX_FIREBALLS; i++) {
        const coreMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0,
            depthWrite: false
        });
        const coreMesh = new THREE.Mesh(fbCoreGeo, coreMat);
        coreMesh.visible = false;
        fxGroup.add(coreMesh);

        const shockMat = new THREE.MeshBasicMaterial({
            color: 0xf97316,
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        const shockMesh = new THREE.Mesh(swGeo, shockMat);
        shockMesh.visible = false;
        fxGroup.add(shockMesh);

        fireballPool.push({ coreMesh, coreMat, shockMesh, shockMat, inUse: false, impactTime: 0 });
    }

    const impactLight = new THREE.PointLight(0xfb923c, 0, 24);
    fxGroup.add(impactLight);

    // Batched beam + particle trails: 1 LineSegments draw call with RGBA per-vertex alpha fade
    const trailPosArr = new Float32Array(MAX_TRAIL_SEGS * 6);
    const trailColArr = new Float32Array(MAX_TRAIL_SEGS * 8);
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

    // Pre-allocated hit-ring pool (shared RingGeometry, acquired on impact & released on fade)
    const hitRingGeo = new THREE.RingGeometry(0.18, 0.34, 20);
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
        ringPool.push({ mesh, mat, inUse: false });
    }
    let ringCursor = 0;

    function acquireRing(tx, ty, tz, colorHex) {
        for (let n = 0; n < MAX_RINGS; n++) {
            const idx = (ringCursor + n) % MAX_RINGS;
            const slot = ringPool[idx];
            if (!slot.inUse) {
                ringCursor = (idx + 1) % MAX_RINGS;
                slot.inUse = true;
                slot.mat.color.setHex(colorHex);
                slot.mat.opacity = 0.9;
                slot.mesh.position.set(tx, ty, tz);
                slot.mesh.lookAt(0, 0, 0);
                slot.mesh.scale.setScalar(1);
                slot.mesh.visible = true;
                return slot;
            }
        }
        return null;
    }

    function releaseRing(slot) {
        if (!slot) return;
        slot.inUse = false;
        slot.mesh.visible = false;
        slot.mat.opacity = 0;
    }

    function acquireFireball(impactTime) {
        let oldest = fireballPool[0];
        for (let i = 0; i < MAX_FIREBALLS; i++) {
            const slot = fireballPool[i];
            if (!slot.inUse) {
                slot.inUse = true;
                slot.impactTime = impactTime;
                return slot;
            }
            if (slot.impactTime < oldest.impactTime) oldest = slot;
        }
        oldest.inUse = true;
        oldest.impactTime = impactTime;
        return oldest;
    }

    // Event state & scratch objects (zero per-frame allocations)
    const activeBeams = [];
    const particles = [];
    const activeUnitGlows = new Map(); // unit -> { hitTime, hitColor, base, hold, peak }

    let simTime = 0;
    let running = false;
    let paused = false;
    let totalEvents = 0;
    let totalGamma = 0;
    let totalCharged = 0;
    let totalN = 0;
    let latestImpactTime = 0;
    let latestCentrality = { en: 'Mid-Central', zh: '半中心碰撞' };
    let lastStatus = { kind: 'ready', events: 0, tNs: '0.0', hitGamma: 0, hitCharged: 0, hitN: 0 };

    const _tmpColor = new THREE.Color();
    const _tmpMat4 = new THREE.Matrix4();

    function notifyStatus() {
        const zh = isZhLang();
        if (lastStatus.kind === 'ready') {
            onStatusChange(zh ? '事件：' : 'Event:', zh ? '就绪 · 点击场景发射' : 'Ready · click to fire');
        } else if (lastStatus.kind === 'beam') {
            onStatusChange(zh ? '演化阶段：' : 'Stage:', zh ? '重离子束团入射 → 靶心' : 'Heavy-Ion Beam Incoming → Target');
        } else if (lastStatus.events > 1) {
            onStatusChange(
                zh ? `${lastStatus.events} 次碰撞：` : `${lastStatus.events} events:`,
                zh
                    ? `γ(${lastStatus.hitGamma}) · 轻带电(${lastStatus.hitCharged}) · 中子(${lastStatus.hitN})`
                    : `γ(${lastStatus.hitGamma}) · Charged(${lastStatus.hitCharged}) · n(${lastStatus.hitN})`
            );
        } else {
            onStatusChange(
                zh ? `${latestCentrality.zh} · t=+${lastStatus.tNs} ns：` : `${latestCentrality.en} · t=+${lastStatus.tNs} ns:`,
                zh
                    ? `γ(${lastStatus.hitGamma}) · 轻带电(${lastStatus.hitCharged}) · 中子(${lastStatus.hitN})`
                    : `γ(${lastStatus.hitGamma}) · Charged(${lastStatus.hitCharged}) · n(${lastStatus.hitN})`
            );
        }
    }

    function evictOneParticle() {
        let bestIdx = -1;
        let bestScore = -1;
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            let score = 0;
            if (p.hitTriggered) score += 100 + (simTime - p.launchTime - p.hitTime);
            if (p.isSpark) score += 50;
            if (score > bestScore) {
                bestScore = score;
                bestIdx = i;
            }
        }
        if (bestIdx < 0) return false;
        const evicted = particles[bestIdx];
        releaseRing(evicted.ringSlot);
        evicted.ringSlot = null;
        particles[bestIdx] = particles[particles.length - 1];
        particles.pop();
        return true;
    }

    function spawnParticle(tx, ty, tz, colorHex, speed, type, hitObj, launchTime, isSpark = false) {
        if (particles.length >= MAX_PARTICLES) {
            if (isSpark || !evictOneParticle()) return;
        }
        const dist = Math.hypot(tx, ty, tz);
        const hitTime = dist / speed;
        _tmpColor.setHex(colorHex);

        particles.push({
            tx,
            ty,
            tz,
            r: _tmpColor.r,
            g: _tmpColor.g,
            b: _tmpColor.b,
            colorHex,
            launchTime,
            hitTime,
            hitObj,
            ringSlot: null,
            type,
            isSpark,
            hitTriggered: false
        });
    }

    function triggerImpact(cfg, impactTime) {
        acquireFireball(impactTime);
        let spawnedPrimary = 0;

        if (Math.random() < cfg.gammaProb) {
            const nGamma = randInt(1, cfg.maxGamma);
            const usedEmc = new Set();
            for (let i = 0; i < nGamma; i++) {
                const idx = Math.floor(Math.random() * detectors.emcCells.length);
                if (usedEmc.has(idx)) continue;
                usedEmc.add(idx);
                const ec = detectors.emcCells[idx];
                spawnParticle(ec.pos.x, ec.pos.y, ec.pos.z, 0xf97316, 28.0 + Math.random() * 5.0, 'gamma', { unit: ec, base: 0, hold: 1.05, peak: 1.85, hitColor: 0xfb923c }, impactTime);
                spawnedPrimary++;
            }
        }

        if (detectors.rccUnits.length > 0) {
            const nRcc = randInt(cfg.rcc[0], cfg.rcc[1]);
            const usedRcc = new Set();
            const rccColors = [0x38bdf8, 0x60a5fa, 0x818cf8];
            for (let i = 0; i < nRcc; i++) {
                const idx = Math.floor(Math.random() * detectors.rccUnits.length);
                if (usedRcc.has(idx)) continue;
                usedRcc.add(idx);
                const rc = detectors.rccUnits[idx];
                const col = rccColors[Math.floor(Math.random() * rccColors.length)];
                spawnParticle(rc.pos.x, rc.pos.y, rc.pos.z, col, 8.5 + Math.random() * 5.5, 'rcc', { unit: rc, base: 0.08, hold: 1.15, peak: 1.9, hitColor: col }, impactTime);
                spawnedPrimary++;
            }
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
            spawnParticle(su.pos.x, su.pos.y, su.pos.z, col, 7.2 + Math.random() * 4.5, 'ssdt', { unit: su, base: 0.06, hold: 0.95, peak: 1.75, hitColor: 0xfb7185 }, impactTime);
            spawnedPrimary++;
        }

        if (Math.random() < cfg.multProb) {
            const nMult = randInt(1, 2);
            const usedMult = new Set();
            for (let i = 0; i < nMult; i++) {
                const idx = Math.floor(Math.random() * detectors.multUnits.length);
                if (usedMult.has(idx)) continue;
                usedMult.add(idx);
                const mu = detectors.multUnits[idx];
                spawnParticle(mu.pos.x, mu.pos.y, mu.pos.z, 0x22d3ee, 6.8 + Math.random() * 3.8, 'mult', { unit: mu, base: 0.06, hold: 1.0, peak: 1.75, hitColor: 0x67e8f9 }, impactTime);
                spawnedPrimary++;
            }
        }

        const nNeutrons = randInt(cfg.neutron[0], cfg.neutron[1]);
        const usedN = new Set();
        for (let i = 0; i < nNeutrons; i++) {
            const idx = Math.floor(Math.random() * detectors.neutronUnits.length);
            if (usedN.has(idx)) continue;
            usedN.add(idx);
            const nu = detectors.neutronUnits[idx];
            spawnParticle(nu.pos.x, nu.pos.y, nu.pos.z, 0x10b981, 4.8 + Math.random() * 4.6, 'neutron', { unit: nu, base: 0, hold: 0.92, peak: 1.7, hitColor: 0x34d399 }, impactTime);
            spawnedPrimary++;
        }

        if (spawnedPrimary === 0) {
            const nu = detectors.neutronUnits[Math.floor(Math.random() * detectors.neutronUnits.length)];
            spawnParticle(nu.pos.x, nu.pos.y, nu.pos.z, 0x10b981, 6.5 + Math.random() * 2.5, 'neutron', { unit: nu, base: 0, hold: 0.92, peak: 1.7, hitColor: 0x34d399 }, impactTime);
        }

        // Throttle decorative sparks under heavy multi-click load so primary tracks stay smooth
        const load = particles.length / MAX_PARTICLES;
        let nSparks = randInt(cfg.sparks[0], cfg.sparks[1]);
        if (load > 0.78) nSparks = 0;
        else if (load > 0.52) nSparks = Math.ceil(nSparks * 0.4);

        const sparkPalette = [0xfde047, 0x93c5fd, 0xfda4af, 0x86efac];
        for (let i = 0; i < nSparks; i++) {
            const theta = Math.acos(2 * Math.random() - 1);
            const phi = Math.random() * Math.PI * 2;
            const r = 5.5 + Math.random() * 7.5;
            const sinT = Math.sin(theta);
            const col = sparkPalette[Math.floor(Math.random() * sparkPalette.length)];
            spawnParticle(
                r * sinT * Math.cos(phi),
                r * sinT * Math.sin(phi),
                r * Math.cos(theta),
                col,
                5.5 + Math.random() * 7.0,
                'spark',
                null,
                impactTime,
                true
            );
        }
    }

    function simulateCollision() {
        if (!running) {
            simTime = 0;
            totalEvents = 0;
            totalGamma = 0;
            totalCharged = 0;
            totalN = 0;
        }

        const rCent = Math.random();
        let centrality;
        let cfg;
        if (rCent < 0.36) {
            centrality = { en: 'Central', zh: '中心碰撞' };
            cfg = { gammaProb: 0.72, maxGamma: 2, rcc: [2, 6], ssdt: [2, 5], neutron: [3, 6], multProb: 0.65, sparks: [10, 18] };
        } else if (rCent < 0.76) {
            centrality = { en: 'Mid-Central', zh: '半中心碰撞' };
            cfg = { gammaProb: 0.48, maxGamma: 1, rcc: [1, 4], ssdt: [1, 3], neutron: [1, 4], multProb: 0.42, sparks: [6, 12] };
        } else {
            centrality = { en: 'Peripheral', zh: '擦边碰撞' };
            cfg = { gammaProb: 0.26, maxGamma: 1, rcc: [0, 2], ssdt: [0, 2], neutron: [0, 2], multProb: 0.25, sparks: [3, 7] };
        }

        if (activeBeams.length >= MAX_BEAMS) {
            const oldest = activeBeams.shift();
            triggerImpact(oldest.cfg, simTime);
        }

        totalEvents++;
        latestCentrality = centrality;
        latestImpactTime = simTime + BEAM_DURATION;
        activeBeams.push({ startTime: simTime, cfg });

        paused = false;
        running = true;

        if (totalEvents === 1 && particles.length === 0 && activeUnitGlows.size === 0) {
            lastStatus = { kind: 'beam', events: 1, tNs: '0.0', hitGamma: 0, hitCharged: 0, hitN: 0 };
            notifyStatus();
        }
        onRunningChange(true, paused);
    }

    function registerUnitGlow(hitObj, now) {
        const existing = activeUnitGlows.get(hitObj.unit);
        if (existing) {
            existing.hitTime = now;
            existing.hitColor = hitObj.hitColor;
            existing.base = hitObj.base;
            existing.hold = hitObj.hold;
            existing.peak = hitObj.peak;
        } else {
            activeUnitGlows.set(hitObj.unit, {
                hitTime: now,
                hitColor: hitObj.hitColor,
                base: hitObj.base,
                hold: hitObj.hold,
                peak: hitObj.peak
            });
        }
    }

    function step(dt) {
        simTime += dt;

        let trailSegCount = 0;
        let beamCount = 0;
        let headCount = 0;
        let sparkCount = 0;

        // 1. Advance incoming beam projectiles
        for (let i = activeBeams.length - 1; i >= 0; i--) {
            const b = activeBeams[i];
            const elapsed = simTime - b.startTime;
            if (elapsed >= BEAM_DURATION) {
                const cfg = b.cfg;
                activeBeams[i] = activeBeams[activeBeams.length - 1];
                activeBeams.pop();
                triggerImpact(cfg, simTime);
                continue;
            }

            const u = elapsed / BEAM_DURATION;
            const zCur = -11.5 * (1 - u);
            const zTail = Math.max(-11.5, zCur - 3.6);

            _tmpMat4.makeTranslation(0, 0, zCur);
            projCoreInst.setMatrixAt(beamCount, _tmpMat4);
            projGlowInst.setMatrixAt(beamCount, _tmpMat4);
            beamCount++;

            const pOff = trailSegCount * 6;
            trailPosArr[pOff] = 0;
            trailPosArr[pOff + 1] = 0;
            trailPosArr[pOff + 2] = zTail;
            trailPosArr[pOff + 3] = 0;
            trailPosArr[pOff + 4] = 0;
            trailPosArr[pOff + 5] = zCur;

            const cOff = trailSegCount * 8;
            trailColArr[cOff] = BEAM_TRAIL_R;
            trailColArr[cOff + 1] = BEAM_TRAIL_G;
            trailColArr[cOff + 2] = BEAM_TRAIL_B;
            trailColArr[cOff + 3] = 0.16;
            trailColArr[cOff + 4] = BEAM_TRAIL_R;
            trailColArr[cOff + 5] = BEAM_TRAIL_G;
            trailColArr[cOff + 6] = BEAM_TRAIL_B;
            trailColArr[cOff + 7] = 0.92;
            trailSegCount++;
        }

        // 2. Advance active impact fireballs & shockwaves
        let activeFireballs = 0;
        let lightSum = 0;
        for (let i = 0; i < MAX_FIREBALLS; i++) {
            const fb = fireballPool[i];
            if (!fb.inUse) continue;
            const tPost = simTime - fb.impactTime;
            const fbEnv = Math.exp(-tPost * 4.5);
            const swEnv = Math.exp(-tPost * 2.6);

            if (fbEnv > 0.004) {
                fb.coreMesh.visible = true;
                fb.coreMesh.scale.setScalar(0.6 + tPost * 3.8);
                fb.coreMat.opacity = fbEnv * 0.95;
                lightSum += fbEnv;
            } else {
                fb.coreMesh.visible = false;
                fb.coreMat.opacity = 0;
            }

            if (swEnv > 0.004) {
                fb.shockMesh.visible = true;
                fb.shockMesh.scale.setScalar(0.25 + tPost * 4.6);
                fb.shockMat.opacity = swEnv * 0.42;
                activeFireballs++;
            } else {
                fb.shockMesh.visible = false;
                fb.shockMat.opacity = 0;
                fb.inUse = false;
            }
        }
        impactLight.intensity = lightSum > 0.004 ? Math.min(22.0, lightSum * 14.0) : 0;

        // 3. Advance flying and fading particles (backwards for O(1) swap-remove)
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            const elapsed = simTime - p.launchTime;
            const frac = elapsed / p.hitTime;

            if (frac < 1) {
                const cx = p.tx * frac;
                const cy = p.ty * frac;
                const cz = p.tz * frac;
                const tailFrac = Math.max(0, frac - (p.isSpark ? 0.25 : 0.42));

                const pOff = trailSegCount * 6;
                trailPosArr[pOff] = p.tx * tailFrac;
                trailPosArr[pOff + 1] = p.ty * tailFrac;
                trailPosArr[pOff + 2] = p.tz * tailFrac;
                trailPosArr[pOff + 3] = cx;
                trailPosArr[pOff + 4] = cy;
                trailPosArr[pOff + 5] = cz;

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

                _tmpMat4.makeTranslation(cx, cy, cz);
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
                if (!p.hitTriggered) {
                    p.hitTriggered = true;
                    if (p.type === 'gamma') totalGamma++;
                    else if (p.type === 'ssdt' || p.type === 'rcc' || p.type === 'mult') totalCharged++;
                    else if (p.type === 'neutron') totalN++;

                    if (p.hitObj) registerUnitGlow(p.hitObj, simTime);
                    if (!p.isSpark) p.ringSlot = acquireRing(p.tx, p.ty, p.tz, p.colorHex);
                }

                const hitElapsed = elapsed - p.hitTime;
                if (hitElapsed < TRAIL_MAX_POST) {
                    const fade = Math.exp(-hitElapsed * 2.0);
                    if (fade > 0.005) {
                        const tailFrac = Math.max(0, 1 - (p.isSpark ? 0.25 : 0.42));
                        const pOff = trailSegCount * 6;
                        trailPosArr[pOff] = p.tx * tailFrac;
                        trailPosArr[pOff + 1] = p.ty * tailFrac;
                        trailPosArr[pOff + 2] = p.tz * tailFrac;
                        trailPosArr[pOff + 3] = p.tx;
                        trailPosArr[pOff + 4] = p.ty;
                        trailPosArr[pOff + 5] = p.tz;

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
                }

                if (p.ringSlot) {
                    if (hitElapsed < RING_DURATION) {
                        p.ringSlot.mesh.scale.setScalar(1.0 + hitElapsed * 3.4);
                        p.ringSlot.mat.opacity = Math.max(0, 0.9 * Math.exp(-hitElapsed * 2.8));
                    } else {
                        releaseRing(p.ringSlot);
                        p.ringSlot = null;
                    }
                }

                if (hitElapsed >= TRAIL_MAX_POST) {
                    releaseRing(p.ringSlot);
                    p.ringSlot = null;
                    particles[i] = particles[particles.length - 1];
                    particles.pop();
                }
            }
        }

        // 4. Advance detector hit glows (burst -> hold -> smooth fade back to idle)
        for (const [unit, g] of activeUnitGlows.entries()) {
            const age = simTime - g.hitTime;
            if (age >= GLOW_TOTAL) {
                detectors.clearUnitHitGlow(unit);
                activeUnitGlows.delete(unit);
            } else if (age <= GLOW_HOLD) {
                const burst = (g.peak - g.hold) * Math.exp(-age * 2.6);
                detectors.setUnitHitGlow(unit, g.hitColor, g.base + g.hold + burst);
            } else {
                const u = (age - GLOW_HOLD) / GLOW_FADE;
                const fade = (1 - u) * (1 - u);
                detectors.setUnitHitGlow(unit, g.hitColor, g.base + g.hold * fade);
            }
        }

        // 5. Flush batched GPU buffers
        projCoreInst.count = beamCount;
        projGlowInst.count = beamCount;
        if (beamCount > 0) {
            projCoreInst.instanceMatrix.needsUpdate = true;
            projGlowInst.instanceMatrix.needsUpdate = true;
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

        // 6. Update status readout
        if (totalEvents === 1 && simTime < latestImpactTime) {
            if (lastStatus.kind !== 'beam') {
                lastStatus = { kind: 'beam', events: 1, tNs: '0.0', hitGamma: 0, hitCharged: 0, hitN: 0 };
                notifyStatus();
            }
        } else {
            const tPost = Math.max(0, simTime - latestImpactTime);
            lastStatus = {
                kind: 'active',
                events: totalEvents,
                tNs: (tPost * 18.5).toFixed(1),
                hitGamma: totalGamma,
                hitCharged: totalCharged,
                hitN: totalN
            };
            notifyStatus();
        }

        // 7. Stop render loop cleanly when all beams, fireballs, particles & glows finish
        if (
            activeBeams.length === 0 &&
            activeFireballs === 0 &&
            particles.length === 0 &&
            activeUnitGlows.size === 0
        ) {
            impactLight.intensity = 0;
            running = false;
            onRunningChange(false, paused);
        }
    }

    function isRunning() {
        return running;
    }

    function isAnimating() {
        return running && !paused;
    }

    function setPaused(nextPaused) {
        paused = nextPaused;
        onRunningChange(running, paused);
    }

    function togglePaused() {
        setPaused(!paused);
    }

    function reset() {
        activeBeams.length = 0;
        for (let i = 0; i < particles.length; i++) releaseRing(particles[i].ringSlot);
        particles.length = 0;
        for (let i = 0; i < ringPool.length; i++) releaseRing(ringPool[i]);
        activeUnitGlows.clear();
        for (let i = 0; i < fireballPool.length; i++) {
            const fb = fireballPool[i];
            fb.inUse = false;
            fb.coreMesh.visible = false;
            fb.coreMat.opacity = 0;
            fb.shockMesh.visible = false;
            fb.shockMat.opacity = 0;
        }
        projCoreInst.count = 0;
        projGlowInst.count = 0;
        trailLines.visible = false;
        headInst.count = 0;
        sparkInst.count = 0;
        impactLight.intensity = 0;
        detectors.resetHighlights();
        simTime = 0;
        running = false;
        paused = false;
        totalEvents = 0;
        totalGamma = 0;
        totalCharged = 0;
        totalN = 0;
        lastStatus = { kind: 'ready', events: 0, tNs: '0.0', hitGamma: 0, hitCharged: 0, hitN: 0 };
        notifyStatus();
        onRunningChange(false, false);
    }

    return {
        simulateCollision,
        step,
        reset,
        isRunning,
        isAnimating,
        isPaused: () => paused,
        setPaused,
        togglePaused,
        notifyStatus
    };
}
