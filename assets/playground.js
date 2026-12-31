/* Nuclear Electronics Visual Rack Playground (drag & drop + click-to-place, 1U & 2U support) */
(function () {
    const PANEL_BASE = "../../assets/panels/";
    let manifestCache = null;

    function initPlayground() {
        const palVme = document.getElementById("pgPalVme");
        const palNim = document.getElementById("pgPalNim");
        const rackVme8011 = document.getElementById("pgRackVme8011");
        const rackNim = document.getElementById("pgRackNim");
        const presetBtn = document.getElementById("pgPresetBtn");
        const clearBtn = document.getElementById("pgClearBtn");

        if (!palVme || !palNim || !rackVme8011 || !rackNim) return;

        const RACKS = {
            vme8011: { el: rackVme8011, standard: "vme", slots: 21 },
            nimbin:  { el: rackNim,     standard: "nim", slots: 12 },
        };

        // Each slot holds null, a module id (anchor slot), or "__cont__" (occupied by a 2-unit module starting at i-1)
        const state = {
            vme8011: Array(21).fill(null),
            nimbin:  Array(12).fill(null),
        };

        let modulesById = {};
        let selectedModId = null;
        let dragPayload = null;

        function widthOf(modId) {
            return (modulesById[modId] && modulesById[modId].width_units) || 1;
        }

        function clearModuleAt(rackId, anchorIdx) {
            const modId = state[rackId][anchorIdx];
            if (!modId || modId === "__cont__") return;
            const w = widthOf(modId);
            for (let k = 0; k < w; k++) {
                if (anchorIdx + k < state[rackId].length) state[rackId][anchorIdx + k] = null;
            }
        }

        function canPlace(rackId, idx, modId, ignoreRack, ignoreIdx) {
            const cfg = RACKS[rackId];
            const mod = modulesById[modId];
            if (!cfg || !mod || mod.standard !== cfg.standard) return false;
            const w = widthOf(modId);
            if (idx < 0 || idx + w > cfg.slots) return false;
            for (let k = 0; k < w; k++) {
                const pos = idx + k;
                const occ = state[rackId][pos];
                if (!occ) continue;
                if (ignoreRack === rackId && ignoreIdx != null) {
                    const iw = widthOf(state[ignoreRack][ignoreIdx]);
                    if (pos >= ignoreIdx && pos < ignoreIdx + iw) continue;
                }
                return false;
            }
            return true;
        }

        function placeModule(rackId, idx, modId) {
            const w = widthOf(modId);
            state[rackId][idx] = modId;
            for (let k = 1; k < w; k++) state[rackId][idx + k] = "__cont__";
        }

        function clearHighlights() {
            document.querySelectorAll(".pg-slot").forEach((s) => {
                s.classList.remove("is-compatible", "is-over");
            });
        }

        function highlightCompatible(modId, ignoreRack, ignoreIdx) {
            clearHighlights();
            if (!modId || !modulesById[modId]) return;
            Object.keys(RACKS).forEach((rackId) => {
                const cfg = RACKS[rackId];
                cfg.el.querySelectorAll(".pg-slot").forEach((s) => {
                    const idx = Number(s.dataset.slot);
                    if (canPlace(rackId, idx, modId, ignoreRack, ignoreIdx)) {
                        s.classList.add("is-compatible");
                    }
                });
            });
        }

        function selectPaletteItem(modId) {
            selectedModId = selectedModId === modId ? null : modId;
            document.querySelectorAll(".pg-pal-item").forEach((el) => {
                el.classList.toggle("is-selected", el.dataset.modId === selectedModId);
            });
            highlightCompatible(selectedModId, null, null);
        }

        function renderRack(rackId) {
            const cfg = RACKS[rackId];
            const slots = state[rackId];
            cfg.el.innerHTML = "";

            for (let i = 0; i < cfg.slots; i++) {
                if (slots[i] === "__cont__") continue;

                const modId = slots[i];
                const w = modId ? widthOf(modId) : 1;
                const slotEl = document.createElement("div");
                slotEl.className = "pg-slot" + (w === 2 ? " is-span-2" : "");
                slotEl.dataset.rack = rackId;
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
                        clearModuleAt(rackId, i);
                        renderRack(rackId);
                    });
                    wrap.appendChild(rm);

                    wrap.addEventListener("dragstart", (e) => {
                        dragPayload = { modId, fromRack: rackId, fromSlot: i };
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", modId);
                        highlightCompatible(modId, rackId, i);
                    });
                    wrap.addEventListener("dragend", () => {
                        dragPayload = null;
                        clearHighlights();
                    });

                    slotEl.appendChild(wrap);
                }

                slotEl.addEventListener("dragover", (e) => {
                    if (!dragPayload) return;
                    if (!canPlace(rackId, i, dragPayload.modId, dragPayload.fromRack, dragPayload.fromSlot)) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = dragPayload.fromRack ? "move" : "copy";
                    slotEl.classList.add("is-over");
                });
                slotEl.addEventListener("dragleave", () => {
                    slotEl.classList.remove("is-over");
                });
                slotEl.addEventListener("drop", (e) => {
                    e.preventDefault();
                    slotEl.classList.remove("is-over");
                    if (!dragPayload) return;
                    const { modId: mId, fromRack, fromSlot } = dragPayload;
                    if (!canPlace(rackId, i, mId, fromRack, fromSlot)) return;
                    if (fromRack) {
                        clearModuleAt(fromRack, fromSlot);
                        if (fromRack !== rackId) renderRack(fromRack);
                    }
                    placeModule(rackId, i, mId);
                    renderRack(rackId);
                    dragPayload = null;
                    clearHighlights();
                });

                slotEl.addEventListener("click", () => {
                    if (!selectedModId) return;
                    if (!canPlace(rackId, i, selectedModId, null, null)) return;
                    placeModule(rackId, i, selectedModId);
                    renderRack(rackId);
                    highlightCompatible(selectedModId, null, null);
                });

                cfg.el.appendChild(slotEl);
            }
        }

        function renderAllRacks() {
            Object.keys(RACKS).forEach(renderRack);
        }

        function loadCshinePreset() {
            state.vme8011.fill(null);
            placeModule("vme8011", 0, "v3718");
            placeModule("vme8011", 2, "v775");
            placeModule("vme8011", 3, "v785");
            placeModule("vme8011", 7, "v785");
            placeModule("vme8011", 9, "v785");

            state.nimbin.fill(null);
            placeModule("nimbin", 0, "n625");
            placeModule("nimbin", 1, "n914");
            placeModule("nimbin", 2, "n405");
            placeModule("nimbin", 3, "n568e");
            placeModule("nimbin", 5, "cf8000");
            placeModule("nimbin", 6, "gg8020");
            if (modulesById["ndt1471"]) placeModule("nimbin", 9, "ndt1471");

            renderAllRacks();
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
                    dragPayload = { modId: mod.id, fromRack: null, fromSlot: null };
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

        presetBtn.addEventListener("click", loadCshinePreset);
        clearBtn.addEventListener("click", () => {
            Object.keys(state).forEach((k) => state[k].fill(null));
            renderAllRacks();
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
                renderAllRacks();
            });
    }

    window.nbInitPlayground = initPlayground;
    initPlayground();
})();
