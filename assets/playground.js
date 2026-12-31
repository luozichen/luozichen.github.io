/* Nuclear Electronics Visual Rack Playground (drag & drop + click-to-place) */
(function () {
    const PANEL_BASE = "../../assets/panels/";
    let manifestCache = null;

    function initPlayground() {
        const palVme = document.getElementById("pgPalVme");
        const palNim = document.getElementById("pgPalNim");
        const rackVme8011 = document.getElementById("pgRackVme8011");
        const rackNim = document.getElementById("pgRackNim");
        const rackVme8002 = document.getElementById("pgRackVme8002");
        const presetBtn = document.getElementById("pgPresetBtn");
        const clearBtn = document.getElementById("pgClearBtn");

        if (!palVme || !palNim || !rackVme8011 || !rackNim || !rackVme8002) return;

    const RACKS = {
        vme8011: { el: rackVme8011, standard: "vme", slots: 21, horizontal: false },
        nimbin:  { el: rackNim,     standard: "nim", slots: 12, horizontal: false },
        vme8002: { el: rackVme8002, standard: "vme", slots: 9,  horizontal: true  },
    };

    const state = {
        vme8011: Array(21).fill(null),
        nimbin:  Array(12).fill(null),
        vme8002: Array(9).fill(null),
    };

    let modulesById = {};
    let selectedModId = null;
    let dragPayload = null;

    function clearHighlights() {
        document.querySelectorAll(".pg-slot, .pg-hslot").forEach((s) => {
            s.classList.remove("is-compatible", "is-over");
        });
    }

    function highlightCompatible(standard) {
        clearHighlights();
        if (!standard) return;
        Object.values(RACKS).forEach((r) => {
            if (r.standard !== standard) return;
            r.el.querySelectorAll(".pg-slot, .pg-hslot").forEach((s) => {
                if (!s.classList.contains("is-occupied")) s.classList.add("is-compatible");
            });
        });
    }

    function selectPaletteItem(modId) {
        selectedModId = selectedModId === modId ? null : modId;
        document.querySelectorAll(".pg-pal-item").forEach((el) => {
            el.classList.toggle("is-selected", el.dataset.modId === selectedModId);
        });
        const mod = selectedModId ? modulesById[selectedModId] : null;
        highlightCompatible(mod ? mod.standard : null);
    }

    function renderRack(rackId) {
        const cfg = RACKS[rackId];
        const slots = state[rackId];
        cfg.el.innerHTML = "";

        for (let i = 0; i < cfg.slots; i++) {
            const slotEl = document.createElement("div");
            slotEl.className = cfg.horizontal ? "pg-hslot" : "pg-slot";
            slotEl.dataset.rack = rackId;
            slotEl.dataset.slot = String(i);

            const num = document.createElement("span");
            num.className = "pg-slot-num";
            num.textContent = String(i + 1).padStart(2, "0");
            slotEl.appendChild(num);

            const modId = slots[i];
            if (modId && modulesById[modId]) {
                const mod = modulesById[modId];
                slotEl.classList.add("is-occupied");
                const wrap = document.createElement("div");
                wrap.className = "pg-mod-wrap";
                wrap.draggable = true;
                wrap.title = `${mod.name} — ${mod.role} (Slot ${i + 1})`;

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
                    state[rackId][i] = null;
                    renderRack(rackId);
                });
                wrap.appendChild(rm);

                wrap.addEventListener("dragstart", (e) => {
                    dragPayload = { modId, fromRack: rackId, fromSlot: i };
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", modId);
                    highlightCompatible(mod.standard);
                });
                wrap.addEventListener("dragend", () => {
                    dragPayload = null;
                    clearHighlights();
                });

                slotEl.appendChild(wrap);
            }

            slotEl.addEventListener("dragover", (e) => {
                if (!dragPayload) return;
                const mod = modulesById[dragPayload.modId];
                if (!mod || mod.standard !== cfg.standard) return;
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
                const mod = modulesById[dragPayload.modId];
                if (!mod || mod.standard !== cfg.standard) return;

                const prevInTarget = state[rackId][i];
                state[rackId][i] = dragPayload.modId;
                if (dragPayload.fromRack) {
                    if (dragPayload.fromRack === rackId && dragPayload.fromSlot === i) return;
                    state[dragPayload.fromRack][dragPayload.fromSlot] = prevInTarget;
                    renderRack(dragPayload.fromRack);
                }
                renderRack(rackId);
                dragPayload = null;
                clearHighlights();
            });

            slotEl.addEventListener("click", () => {
                if (!selectedModId) return;
                const mod = modulesById[selectedModId];
                if (!mod || mod.standard !== cfg.standard) return;
                state[rackId][i] = selectedModId;
                renderRack(rackId);
                highlightCompatible(mod.standard);
            });

            cfg.el.appendChild(slotEl);
        }
    }

    function renderAllRacks() {
        Object.keys(RACKS).forEach(renderRack);
    }

    function loadCshinePreset() {
        state.vme8011.fill(null);
        state.vme8011[0] = "v3718";
        state.vme8011[2] = "v775";
        state.vme8011[3] = "v785";
        state.vme8011[7] = "v785";
        state.vme8011[9] = "v785";

        state.nimbin.fill(null);
        state.nimbin[0] = "n625";
        state.nimbin[1] = "n914";
        state.nimbin[2] = "n405";
        state.nimbin[3] = "n568e";
        state.nimbin[5] = "cf8000";
        state.nimbin[6] = "gg8020";

        state.vme8002.fill(null);
        state.vme8002[0] = "v2718";
        state.vme8002[2] = "v775";
        state.vme8002[4] = "v785";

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
            name.textContent = mod.name;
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
                highlightCompatible(mod.standard);
            });
            item.addEventListener("dragend", () => {
                dragPayload = null;
                if (selectedModId && modulesById[selectedModId]) {
                    highlightCompatible(modulesById[selectedModId].standard);
                } else {
                    clearHighlights();
                }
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
