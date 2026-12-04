/* Cursor-warped graph paper.
 *
 * The page background is a 24 px lattice with a stronger line every 48 px, drawn
 * in CSS (assets/input.css) and masked by the opaque content column. This paints
 * the same lattice on a fixed canvas behind everything, then pulls its points
 * toward the pointer, so the margins bend like a sheet with a mass sitting on it.
 * The middle of the page never shows the effect because the column is opaque.
 *
 * The effect runs for everyone with a fine pointer, including visitors whose
 * system asks for reduced motion: the owner's call, and the bend is faint enough
 * that it is closer to texture than to animation. `?warp=off` turns it off for
 * that visit. No JS or a coarse pointer still leaves the CSS grid exactly as it
 * was.
 */
(function () {
    'use strict';

    var FINE = matchMedia('(pointer: fine)');
    var OFF = /[?&]warp=off/.test(location.search);
    if (OFF || !FINE.matches) return;

    /* Geometry. STEP and INK must match the CSS grid in assets/input.css. */
    var STEP = 24;          // lattice pitch, CSS px
    var RMAX = 900;         // radius at which the pull has decayed to nothing
    var CORE = 280;         // how tight the well is; smaller = sharper dimple
    var PULL = 42;          // peak displacement at the centre, CSS px
    var CAP = 0.62;         // a point never moves further than this share of its radius
    var SAMPLE = 4;         // px between samples close to the well; coarser further out
    var EASE_POS = 0.25;    // how quickly the well follows the pointer
    var EASE_STRENGTH = 0.16;

    var cv = document.createElement('canvas');
    cv.id = 'nb-grid';
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none';

    var ctx = cv.getContext('2d');
    if (!ctx) return;

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0, H = 0;
    var tx = -1e6, ty = -1e6;       // pointer target
    var cx = tx, cy = ty;           // eased centre of the well
    var ts = 0, cs = 0;             // target / eased strength
    var raf = 0;
    var pt = [0, 0];

    function cssVar(name) {
        return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    }

    /* Displacement of a lattice point under the current well. */
    function warp(px, py, out) {
        var dx = px - cx, dy = py - cy;
        var r = Math.sqrt(dx * dx + dy * dy);
        if (cs <= 0.001 || r < 0.5 || r > RMAX) { out[0] = px; out[1] = py; return; }
        var fall = 1 - (r / RMAX) * (r / RMAX);            // 1 at the centre, 0 at RMAX
        var m = PULL * cs * fall / (1 + (r / CORE) * (r / CORE));
        var cap = r * CAP;
        if (m > cap) m = cap;
        out[0] = px - (dx / r) * m;
        out[1] = py - (dy / r) * m;
    }

    /* One lattice line. Only the part that crosses the well is sampled; the rest
       is a straight two-point segment, so the cost stays flat as pages get long. */
    function traceLine(vertical, fixed, colour) {
        var len = vertical ? H : W;
        var across = Math.abs(fixed - (vertical ? cx : cy));
        var along = vertical ? cy : cx;

        ctx.beginPath();

        if (cs <= 0.001 || across >= RMAX) {
            if (vertical) { ctx.moveTo(fixed, 0); ctx.lineTo(fixed, len); }
            else { ctx.moveTo(0, fixed); ctx.lineTo(len, fixed); }
        } else {
            var half = Math.sqrt(RMAX * RMAX - across * across);
            var a = Math.max(0, along - half);
            var b = Math.min(len, along + half);
            var t = a, px, py, r, dx, dy;

            if (vertical) ctx.moveTo(fixed, 0); else ctx.moveTo(0, fixed);
            if (a > 0) {
                if (vertical) ctx.lineTo(fixed, a); else ctx.lineTo(a, fixed);
            }
            /* Adaptive stride: curvature is negligible far from the centre, so
               sample finely near it and coarsely out at the rim. */
            while (t < b) {
                if (vertical) { px = fixed; py = t; } else { px = t; py = fixed; }
                dx = px - cx; dy = py - cy;
                r = Math.sqrt(dx * dx + dy * dy);
                warp(px, py, pt);
                ctx.lineTo(pt[0], pt[1]);
                t += SAMPLE + Math.min(16, r / 55);
            }
            if (vertical) { warp(fixed, b, pt); ctx.lineTo(pt[0], pt[1]); ctx.lineTo(fixed, len); }
            else { warp(b, fixed, pt); ctx.lineTo(pt[0], pt[1]); ctx.lineTo(len, fixed); }
        }

        ctx.strokeStyle = colour;
        ctx.lineWidth = 1;
        ctx.stroke();
    }

    function draw() {
        if (!W || !H) return;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = 'rgb(' + cssVar('--bg') + ')';
        ctx.fillRect(0, 0, W, H);

        var faint = cssVar('--grid-line');
        var strong = cssVar('--grid-strong');
        var i;

        /* background-position: -1px -1px in the CSS grid puts each 1 px rule over
           [24k - 1, 24k); a half-pixel offset here lands on the same pixels. */
        for (i = 0; STEP * i - 1 < W; i++) traceLine(true, STEP * i - 0.5, i % 2 ? faint : strong);
        for (i = 0; STEP * i - 1 < H; i++) traceLine(false, STEP * i - 0.5, i % 2 ? faint : strong);
    }

    function frame() {
        var moved = false;

        if (Math.abs(tx - cx) > 0.15 || Math.abs(ty - cy) > 0.15) {
            cx += (tx - cx) * EASE_POS;
            cy += (ty - cy) * EASE_POS;
            moved = true;
        } else if (cx !== tx || cy !== ty) {
            cx = tx; cy = ty; moved = true;
        }

        if (Math.abs(ts - cs) > 0.002) {
            cs += (ts - cs) * EASE_STRENGTH;
            moved = true;
        } else if (cs !== ts) {
            cs = ts; moved = true;
        }

        if (moved) draw();
        raf = moved ? requestAnimationFrame(frame) : 0;
    }

    function kick() {
        if (!raf) raf = requestAnimationFrame(frame);
    }

    function resize() {
        /* clientWidth/Height are the fixed element's real box: innerWidth counts
           the scrollbar, which would stretch the lattice by ~0.4 % and put the
           canvas out of step with the CSS grid underneath. */
        W = document.documentElement.clientWidth;
        H = document.documentElement.clientHeight;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        cv.width = Math.round(W * dpr);
        cv.height = Math.round(H * dpr);

        /* Size the well to the strip it is actually visible in: on a 1280 window
           the margins are ~105 px and a 900 px well would be hidden almost
           entirely behind the column. */
        var wrap = document.querySelector('.nb-wrap');
        var strip = 260;
        if (wrap) {
            var r = wrap.getBoundingClientRect();
            strip = Math.min(r.left, W - r.right);
        }
        CORE = Math.max(110, Math.min(280, strip * 0.95));
        RMAX = CORE * 3.2;
        PULL = 42 * (CORE / 280);

        draw();
    }

    function onMove(e) {
        if (e.pointerType === 'touch') return;
        tx = e.clientX;
        ty = e.clientY;
        if (cs === 0) { cx = tx; cy = ty; }   // start under the pointer, not across the page
        ts = 1;
        kick();
    }

    function onLeave() {
        ts = 0;
        kick();
    }

    document.body.appendChild(cv);
    resize();

    addEventListener('resize', resize, { passive: true });
    addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave, { passive: true });
    addEventListener('blur', onLeave);

    /* colours come from CSS custom properties, so a theme switch needs a repaint */
    new MutationObserver(draw).observe(document.documentElement, {
        attributes: true, attributeFilter: ['data-theme']
    });
    var scheme = matchMedia('(prefers-color-scheme: dark)');
    if (scheme.addEventListener) scheme.addEventListener('change', draw);
})();
