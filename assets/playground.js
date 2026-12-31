/* Nuclear Electronics Visual Rack Playground (dynamic crates, 1U & 2U drag-and-drop) */
(function () {
    const PANEL_BASE = "../../assets/panels/";
    let manifestCache = null;

    const CRATE_SPECS = {
        vme8011: {
            type: "vme8011",
            title: "CAEN VME8011 · 21-Slot 7U VME64 Crate",
            sub: "VME64",
            standard: "vme",
            slots: 21,
            horizontal: false,
        },
        nim8303: {
            type: "nim8303",
            title: "CAEN NIM8303 · 12-Slot 5U NIM Crate",
            sub: "NIM (1U / 2U)",
            standard: "nim",
            slots: 12,
            horizontal: false,
        },
        vme8002: {
            type: "vme8002",
            title: "CAEN VME8002 · 9-Slot 5U Horizontal Mini Crate",
            sub: "VME64 (horiz.)",
            standard: "vme",
            slots: 9,
            horizontal: true,
        },
    };

    function initPlayground() {
        const palVme = document.getElementById("pgPalVme");
        const palNim = document.getElementById("pgPalNim");
        const rackList = document.getElementById("pgRackList");
        const addVme8011Btn = document.getElementById("pgAddVme8011");
        const addNim8303Btn = document.getElementById("pgAddNim8303");
        const addVme8002Btn = document.getElementById("pgAddVme8002");
        const presetBtn = document.getElementById("pgPresetBtn");
        const clearBtn = document.getElementById("pgClearBtn");

        if (!palVme || !palNim || !rackList) return;

        let nextCrateUid = 1;
        let crates = []; // [{ id, type, slots: [...] }]
        let modulesById = {};
        let selectedModId = null;
        let dragPayload = null;

        function widthOf(modId) {
            return (modulesById[modId] && modulesById[modId].width_units) || 1;
        }

        function findCrate(crateId) {
            return crates.find((c) => c.id === crateId) || null;
        }

        function addCrate(type, initialPlacements) {
            const spec = CRATE_SPECS[type];
            if (!spec) return null;
            const crate = {
                id: `crate-${nextCrateUid++}`,
                type,
                slots: Array(spec.slots).fill(null),
            };
            crates.push(crate);
            if (initialPlacements) {
                Object.entries(initialPlacements).forEach(([slotIdx, modId]) => {
                    if (modulesById[modId]) placeModule(crate, Number(slotIdx), modId);
                });
            }
            return crate;
        }

        function clearModuleAt(crate, anchorIdx) {
            const modId = crate.slots[anchorIdx];
            if (!modId || modId === "__cont__") return;
            const w = widthOf(modId);
            for (let k = 0; k < w; k++) {
                if (anchorIdx + k < crate.slots.length) crate.slots[anchorIdx + k] = null;
            }
        }

        function canPlace(crate, idx, modId, ignoreCrateId, ignoreIdx) {
            const spec = CRATE_SPECS[crate.type];
            const mod = modulesById[modId];
            if (!spec || !mod || mod.standard !== spec.standard) return false;
            const w = widthOf(modId);
            if (idx < 0 || idx + w > spec.slots) return false;
            for (let k = 0; k < w; k++) {
                const pos = idx + k;
                const occ = crate.slots[pos];
                if (!occ) continue;
                if (ignoreCrateId === crate.id && ignoreIdx != null) {
                    const iw = widthOf(crate.slots[ignoreIdx]);
                    if (pos >= ignoreIdx && pos < ignoreIdx + iw) continue;
                }
                return false;
            }
            return true;
        }

        function placeModule(crate, idx, modId) {
            const w = widthOf(modId);
            crate.slots[idx] = modId;
            for (let k = 1; k < w; k++) crate.slots[idx + k] = "__cont__";
        }

        function clearHighlights() {
            rackList.querySelectorAll(".pg-slot, .pg-hslot").forEach((s) => {
                s.classList.remove("is-compatible", "is-over");
            });
        }

        function highlightCompatible(modId, ignoreCrateId, ignoreIdx) {
            clearHighlights();
            if (!modId || !modulesById[modId]) return;
            rackList.querySelectorAll(".pg-slot, .pg-hslot").forEach((s) => {
                const crate = findCrate(s.dataset.crate);
                const idx = Number(s.dataset.slot);
                if (crate && canPlace(crate, idx, modId, ignoreCrateId, ignoreIdx)) {
                    s.classList.add("is-compatible");
                }
            });
        }

        function selectPaletteItem(modId) {
            selectedModId = selectedModId === modId ? null : modId;
            document.querySelectorAll(".pg-pal-item").forEach((el) => {
                el.classList.toggle("is-selected", el.dataset.modId === selectedModId);
            });
            highlightCompatible(selectedModId, null, null);
        }

        function rerenderCrateSlots(crateId) {
            const crate = findCrate(crateId);
            if (!crate) return;
            const el = rackList.querySelector(`[data-crate-slots="${crateId}"]`);
            if (el) buildSlotElements(crate, el);
        }

        function buildSlotElements(crate, container) {
            const spec = CRATE_SPECS[crate.type];
            container.innerHTML = "";
            for (let i = 0; i < spec.slots; i++) {
                if (crate.slots[i] === "__cont__") continue;
                const modId = crate.slots[i];
                const w = modId ? widthOf(modId) : 1;
                const slotEl = document.createElement("div");
                slotEl.className = (spec.horizontal ? "pg-hslot" : "pg-slot") + (!spec.horizontal && w === 2 ? " is-span-2" : "");
                slotEl.dataset.crate = crate.id;
                slotEl.dataset.slot = String(i);

                const num = document.createElement("span");
                num.className = "pg-slot-num";
                num.textContent = String(i + 1).padStart(2, "0");
                slotEl.appendChild(num);

                if (modId && modulesById[modId]) {
                    const mod = modulesById[modId];
                    slotEl.classList.add("is-occupied");
                    const wrap = document.createElement("div");
                    wrap.className = "pg-mod-wrap";
                    wrap.draggable = true;
                    const slotLabel = w > 1 ? `Slots ${i + 1}–${i + w}` : `Slot ${i + 1}`;
                    wrap.title = `${mod.name} — ${mod.role} (${slotLabel})`;

                    const img = document.createElement("img");
                    img.src = PANEL_BASE + mod.file;
                    img.alt = mod.name;
                    wrap.appendChild(img);

                    const rm = document.createElement("button");
                    rm.type = "button";
                    rm.className = "pg-mod-rm";
                    rm.textContent = "×";
                    rm.setAttribute("aria-label", `Remove ${mod.name}`);
                    rm.addEventListener("click", (e) => {
                        e.stopPropagation();
                        clearModuleAt(crate, i);
                        rerenderCrateSlots(crate.id);
                    });
                    wrap.appendChild(rm);

                    wrap.addEventListener("dragstart", (e) => {
                        dragPayload = { modId, fromCrateId: crate.id, fromSlot: i };
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", modId);
                        highlightCompatible(modId, crate.id, i);
                    });
                    wrap.addEventListener("dragend", () => {
                        dragPayload = null;
                        clearHighlights();
                    });
                    slotEl.appendChild(wrap);
                }

                slotEl.addEventListener("dragover", (e) => {
                    if (!dragPayload) return;
                    if (!canPlace(crate, i, dragPayload.modId, dragPayload.fromCrateId, dragPayload.fromSlot)) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = dragPayload.fromCrateId ? "move" : "copy";
                    slotEl.classList.add("is-over");
                });
                slotEl.addEventListener("dragleave", () => {
                    slotEl.classList.remove("is-over");
                });
                slotEl.addEventListener("drop", (e) => {
                    e.preventDefault();
                    slotEl.classList.remove("is-over");
                    if (!dragPayload) return;
                    const { modId: mId, fromCrateId, fromSlot } = dragPayload;
                    if (!canPlace(crate, i, mId, fromCrateId, fromSlot)) return;
                    if (fromCrateId) {
                        const src = findCrate(fromCrateId);
                        if (src) clearModuleAt(src, fromSlot);
                    }
                    placeModule(crate, i, mId);
                    dragPayload = null;
                    if (fromCrateId && fromCrateId !== crate.id) rerenderCrateSlots(fromCrateId);
                    rerenderCrateSlots(crate.id);
                    clearHighlights();
                });

                slotEl.addEventListener("click", () => {
                    if (!selectedModId) return;
                    if (!canPlace(crate, i, selectedModId, null, null)) return;
                    placeModule(crate, i, selectedModId);
                    rerenderCrateSlots(crate.id);
                    highlightCompatible(selectedModId, null, null);
                });

                container.appendChild(slotEl);
            }
        }

        function renderAllCrates() {
            rackList.innerHTML = "";
            crates.forEach((crate, idx) => {
                const spec = CRATE_SPECS[crate.type];
                const card = document.createElement("div");
                card.className = "pg-crate-card";

                const head = document.createElement("div");
                head.className = "pg-crate-head";
                const title = document.createElement("span");
                title.className = "pg-crate-title";
                title.textContent = `#${idx + 1} · ${spec.title}`;

                const right = document.createElement("div");
                right.style.display = "flex";
                right.style.alignItems = "center";
                right.style.gap = "0.55rem";
                const sub = document.createElement("span");
                sub.className = "pg-crate-sub";
                sub.textContent = spec.sub;
                right.appendChild(sub);

                if (crates.length > 1) {
                    const rmBtn = document.createElement("button");
                    rmBtn.type = "button";
                    rmBtn.className = "pg-crate-rm";
                    rmBtn.textContent = "× Remove";
                    rmBtn.addEventListener("click", () => {
                        crates = crates.filter((c) => c.id !== crate.id);
                        renderAllCrates();
                    });
                    right.appendChild(rmBtn);
                }
                head.appendChild(title);
                head.appendChild(right);
                card.appendChild(head);

                if (crate.type === "vme8011") {
                    const chassis = document.createElement("div");
                    chassis.className = "pg-vme8011";
                    const slotsEl = document.createElement("div");
                    slotsEl.className = "pg-vme8011-slots";
                    slotsEl.dataset.crateSlots = crate.id;
                    buildSlotElements(crate, slotsEl);
                    const bezel = document.createElement("div");
                    bezel.className = "pg-vme8011-bezel";
                    bezel.innerHTML = '<span><strong>CAEN</strong> <span style="opacity:0.8">Tools for discovery</span></span><span>VME 8011 <span class="pg-power-sw" aria-hidden="true"></span></span>';
                    chassis.appendChild(slotsEl);
                    chassis.appendChild(bezel);
                    card.appendChild(chassis);
                } else if (crate.type === "nim8303") {
                    const chassis = document.createElement("div");
                    chassis.className = "pg-nimbin";
                    const slotsEl = document.createElement("div");
                    slotsEl.className = "pg-nimbin-slots";
                    slotsEl.dataset.crateSlots = crate.id;
                    buildSlotElements(crate, slotsEl);
                    const bezel = document.createElement("div");
                    bezel.className = "pg-nimbin-bezel";
                    bezel.innerHTML = "<span><strong>CAEN NIM8303</strong> · ±6 V / ±12 V / ±24 V (300/600 W)</span><span>12 slots</span>";
                    chassis.appendChild(slotsEl);
                    chassis.appendChild(bezel);
                    card.appendChild(chassis);
                } else if (crate.type === "vme8002") {
                    const chassis = document.createElement("div");
                    chassis.className = "pg-vme8002";
                    const slotsEl = document.createElement("div");
                    slotsEl.className = "pg-vme8002-slots";
                    slotsEl.dataset.crateSlots = crate.id;
                    buildSlotElements(crate, slotsEl);
                    const panel = document.createElement("div");
                    panel.className = "pg-vme8002-panel";
                    panel.innerHTML =
                        '<div style="display:flex;justify-content:space-between;align-items:center"><span>On ●</span><span>Stby ●</span><span>Power [I/O]</span></div>' +
                        '<div style="opacity:0.85">CANBUS [DB-9]</div>' +
                        '<div><div style="font-size:16px;font-weight:800;letter-spacing:0.04em">CAEN</div><div style="font-size:10px;opacity:0.85">VME 8002 · 350 W</div></div>';
                    chassis.appendChild(slotsEl);
                    chassis.appendChild(panel);
                    card.appendChild(chassis);
                }

                rackList.appendChild(card);
            });
            if (selectedModId) highlightCompatible(selectedModId, null, null);
        }

        function loadCshinePreset() {
            crates = [];
            nextCrateUid = 1;
            addCrate("vme8011", { 0: "v3718", 2: "v775", 3: "v785", 7: "v785", 9: "v785" });
            addCrate("nim8303", { 0: "n625", 1: "n914", 2: "n405", 3: "n568e", 5: "cf8000", 6: "gg8020", 9: "ndt1471" });
            renderAllCrates();
        }

        function buildPalette(modules) {
            palVme.innerHTML = "";
            palNim.innerHTML = "";
            modules.forEach((mod) => {
                modulesById[mod.id] = mod;
                const item = document.createElement("div");
                item.className = "pg-pal-item";
                item.draggable = true;
                item.dataset.modId = mod.id;

                const img = document.createElement("img");
                img.src = PANEL_BASE + mod.file;
                img.alt = mod.name;
                item.appendChild(img);

                const meta = document.createElement("div");
                const name = document.createElement("div");
                name.className = "pg-pal-name";
                name.textContent = mod.name + (mod.width_units === 2 ? " (2U)" : "");
                const role = document.createElement("div");
                role.className = "pg-pal-role";
                role.textContent = mod.role;
                meta.appendChild(name);
                meta.appendChild(role);
                item.appendChild(meta);

                item.addEventListener("dragstart", (e) => {
                    dragPayload = { modId: mod.id, fromCrateId: null, fromSlot: null };
                    e.dataTransfer.effectAllowed = "copy";
                    e.dataTransfer.setData("text/plain", mod.id);
                    highlightCompatible(mod.id, null, null);
                });
                item.addEventListener("dragend", () => {
                    dragPayload = null;
                    highlightCompatible(selectedModId, null, null);
                });
                item.addEventListener("click", () => selectPaletteItem(mod.id));

                (mod.standard === "vme" ? palVme : palNim).appendChild(item);
            });
        }

        if (addVme8011Btn) addVme8011Btn.addEventListener("click", () => { addCrate("vme8011"); renderAllCrates(); });
        if (addNim8303Btn) addNim8303Btn.addEventListener("click", () => { addCrate("nim8303"); renderAllCrates(); });
        if (addVme8002Btn) addVme8002Btn.addEventListener("click", () => { addCrate("vme8002"); renderAllCrates(); });
        if (presetBtn) presetBtn.addEventListener("click", loadCshinePreset);
        if (clearBtn) clearBtn.addEventListener("click", () => {
            crates.forEach((c) => c.slots.fill(null));
            renderAllCrates();
        });

        const load = manifestCache
            ? Promise.resolve(manifestCache)
            : fetch(PANEL_BASE + "manifest.json").then((r) => r.json()).then((d) => (manifestCache = d));

        load
            .then((data) => {
                buildPalette(data.modules || []);
                loadCshinePreset();
            })
            .catch(() => {
                loadCshinePreset();
            });
    }

    window.nbInitPlayground = initPlayground;
    initPlayground();
})();
