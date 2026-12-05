/* Cursor-warped graph paper that drifts.
 *
 * The page background is a 24 px lattice with a stronger line every 48 px, drawn
 * in CSS (assets/input.css) and masked by the opaque content column. This paints
 * the same lattice behind everything and bends it toward the pointer, so the
 * margins read as a sheet with a mass sitting on it. It also drifts slowly, so the
 * page looks like it is travelling over that sheet.
 *
 * Two renderers, same look:
 *
 *   WebGL2  the lattice is uploaded once as geometry - one thin quad per segment -
 *           and the vertex shader applies the drift and the bend. Per frame the CPU
 *           sets a few numbers and issues two draw calls, and only pixels under the
 *           rules are rasterised. This is the fast path.
 *
 *   2D      the older painter: paths rebuilt and stroked per frame. Used when
 *           WebGL2 is unavailable or the shader does not compile.
 *
 * Runs for everyone with a fine pointer, including visitors whose system asks for
 * reduced motion: the owner's call. `?warp=off` turns it off for one visit.
 */
(function () {
    'use strict';

    var FINE = matchMedia('(pointer: fine)');
    if (/(^|[?&])warp=off/.test(location.search) || !FINE.matches) return;

    /* Geometry. STEP must match the CSS grid in assets/input.css. */
    var STEP = 24;                      // lattice pitch, CSS px
    var DRIFT_X = 11, DRIFT_Y = 7;      // px/s: a cell every ~2 s on the diagonal
    var TAU_POS = 0.055, TAU_STR = 0.09;    // easing time constants, seconds
    var SNAP = 0.5;                     // closer than this the well sits on the cursor
    var SAMPLE = 4;                     // 2D only: px between samples near the well
    var SEGMENT = 10;                   // WebGL only: px per geometry segment
    var MARGIN = 48;                    // geometry overshoot, covers the drift wrap
    var CAP = 0.62;                     // a point never moves further than this share of r

    var CORE = 280, RMAX = 896, PULL = 42;   // well shape, set by resize()

    var W = 0, H = 0, dpr = 1;
    var ox = 0, oy = 0;                 // lattice offset, unwrapped; only the modulo is drawn
    var tx = -1e6, ty = -1e6;           // pointer
    var cx = tx, cy = ty;               // eased centre of the well
    var ts = 0, cs = 0;                 // target / eased strength
    var raf = 0, lastT = 0, sampleFrom = 0;
    var frameTimes = [], quality = 'high';
    var renderer = null;

    /* Continue the drift across page loads: without this the lattice restarts at the
       same phase on every navigation, which reads as a jump. */
    (function resume() {
        try {
            var s = JSON.parse(sessionStorage.getItem('nb-drift') || 'null');
            if (!s) return;
            var dt = Math.max(0, Math.min(30000, Date.now() - s.t)) / 1000;
            ox = ((s.x + DRIFT_X * dt) % 48 + 48) % 48;
            oy = ((s.y + DRIFT_Y * dt) % 48 + 48) % 48;
        } catch (e) { /* private mode, storage disabled */ }
    })();

    function cssVar(name) {
        return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    }
    /* Custom properties come back serialised however the engine likes - rgb(),
       hsla(), a leading-dot alpha - so let CSS normalise the colour instead of
       parsing the text. A hidden span gives the computed colour back as rgb(). */
    var probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    var probeAttached = false;

    function resolveColour(v) {
        if (!probeAttached && document.body) {
            document.body.appendChild(probe);
            probeAttached = true;
        }
        probe.style.color = '#000';
        probe.style.color = v;
        var s = getComputedStyle(probe).color;
        var n = s.slice(s.indexOf('(') + 1, s.lastIndexOf(')')).split(',').map(parseFloat);
        return { rgb: [n[0] / 255, n[1] / 255, n[2] / 255], alpha: n.length > 3 ? n[3] : 1 };
    }

    /* --------------------------------------------------------------- WebGL2 */

    var VS = `#version 300 es
    in vec2 aPrev;
    in vec2 aPos;
    in vec2 aNext;
    in float aSide;

    uniform vec2  uOffset;
    uniform vec2  uCentre;
    uniform float uStrength;
    uniform float uPull, uCore, uRMax, uCap;
    uniform vec2  uRes;

    out float vDist;

    vec2 warpPoint(vec2 p) {
        vec2 d = p - uCentre;
        float r = length(d);
        if (r < 0.001 || r > uRMax || uStrength < 0.001) return p;
        float fall = 1.0 - (r / uRMax) * (r / uRMax);
        float m = uPull * uStrength * fall / (1.0 + (r / uCore) * (r / uCore));
        m = min(m, r * uCap);
        return p - (d / r) * m;
    }

    void main() {
        vec2 p  = warpPoint(aPos  + uOffset);
        vec2 pv = warpPoint(aPrev + uOffset);
        vec2 pn = warpPoint(aNext + uOffset);

        /* Tangent from the deformed neighbours, so the quad stays 1 px wide across
           the bend and adjacent segments meet without a seam. */
        vec2 t = pn - pv;
        float len = length(t);
        vec2 dir = len > 1e-4 ? t / len : vec2(1.0, 0.0);
        vec2 nrm = vec2(-dir.y, dir.x);

        vec2 pos = p + nrm * aSide;              // quad half-width: 1 CSS px
        vDist = aSide;                           // distance from the rule centre
        gl_Position = vec4(pos.x / uRes.x * 2.0 - 1.0,
                           1.0 - pos.y / uRes.y * 2.0, 0.0, 1.0);
    }`;

    var FS = `#version 300 es
    precision highp float;
    in float vDist;
    uniform vec3  uInk;
    uniform float uAlpha;
    out vec4 outColor;

    void main() {
        /* 1 px rule with an analytic feather: |vDist| is the distance from the rule
           centre in CSS px (0..1 across the quad), fwidth the per-fragment step. */
        float w = max(fwidth(vDist), 1e-4);
        float cov = clamp((0.5 - abs(vDist)) / w + 0.5, 0.0, 1.0);
        if (cov < 0.004) discard;
        outColor = vec4(uInk, uAlpha * cov);
    }`;

    function compile(gl, type, src) {
        var s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    }

    function makeWebGL() {
        var cv = document.createElement('canvas');
        cv.id = 'nb-grid';
        cv.setAttribute('aria-hidden', 'true');
        cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none';

        var gl = null;
        try {
            gl = cv.getContext('webgl2', {
                alpha: false, antialias: false, depth: false, stencil: false,
                powerPreference: 'low-power', preserveDrawingBuffer: false
            });
        } catch (e) { return null; }
        if (!gl) return null;

        var U = {}, A = {}, buffers = null, contextLost = false;
        var counts = { strong: 0, faint: 0 };
        var colours = {
            faint: { rgb: [0.098, 0.086, 0.075], alpha: 0.055 },
            strong: { rgb: [0.098, 0.086, 0.075], alpha: 0.11 },
            bg: [0.980, 0.976, 0.961]
        };

        function initGL() {
            var vs = compile(gl, gl.VERTEX_SHADER, VS);
            var fs = compile(gl, gl.FRAGMENT_SHADER, FS);
            if (!vs || !fs) return false;
            var prog = gl.createProgram();
            gl.attachShader(prog, vs);
            gl.attachShader(prog, fs);
            gl.linkProgram(prog);
            if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
            gl.useProgram(prog);

            U = {};
            A = {};
            ['uOffset', 'uCentre', 'uStrength', 'uPull', 'uCore', 'uRMax', 'uCap',
             'uRes', 'uInk', 'uAlpha'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
            ['aPrev', 'aPos', 'aNext', 'aSide'].forEach(function (n) { A[n] = gl.getAttribLocation(prog, n); });

            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            buffers = { strong: gl.createBuffer(), faint: gl.createBuffer() };
            return true;
        }

        if (!initGL()) return null;

        cv.addEventListener('webglcontextlost', function (e) {
            e.preventDefault();
            contextLost = true;
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
        });
        cv.addEventListener('webglcontextrestored', function () {
            contextLost = false;
            if (initGL()) {
                buildGeometry();
                kick();
            }
        });

        var FLOATS_PER_VERTEX = 7, VERTS_PER_SEGMENT = 6;

        /* One thin quad per segment. Prev/next are per vertex, taken from the
           neighbouring samples, so two segments sharing a sample compute the same
           tangent and their quads meet exactly. */
        function buildGeometry() {
            var x0 = -MARGIN, x1 = W + MARGIN, y0 = -MARGIN, y1 = H + MARGIN;
            var segs = { strong: 0, faint: 0 };
            var i, k;

            var nV = Math.ceil((y1 - y0) / SEGMENT);
            for (k = Math.floor((x0 + 0.5) / STEP) - 1; STEP * k - 0.5 <= x1; k++) {
                segs[(k & 1) ? 'faint' : 'strong'] += nV;
            }
            var nH = Math.ceil((x1 - x0) / SEGMENT);
            for (k = Math.floor((y0 + 0.5) / STEP) - 1; STEP * k - 0.5 <= y1; k++) {
                segs[(k & 1) ? 'faint' : 'strong'] += nH;
            }

            var fill = {
                strong: new Float32Array(segs.strong * VERTS_PER_SEGMENT * FLOATS_PER_VERTEX),
                faint: new Float32Array(segs.faint * VERTS_PER_SEGMENT * FLOATS_PER_VERTEX)
            };
            var at = { strong: 0, faint: 0 };

            function emit(arr, o, ax, ay, bx, by, ux, uy) {
                var apx = ax - ux * SEGMENT, apy = ay - uy * SEGMENT;
                var bnx = bx + ux * SEGMENT, bny = by + uy * SEGMENT;
                /* A vertex, A vertex, B vertex */
                arr[o] = apx; arr[o + 1] = apy; arr[o + 2] = ax; arr[o + 3] = ay;
                arr[o + 4] = bx; arr[o + 5] = by; arr[o + 6] = -1;
                arr[o + 7] = apx; arr[o + 8] = apy; arr[o + 9] = ax; arr[o + 10] = ay;
                arr[o + 11] = bx; arr[o + 12] = by; arr[o + 13] = 1;
                arr[o + 14] = ax; arr[o + 15] = ay; arr[o + 16] = bx; arr[o + 17] = by;
                arr[o + 18] = bnx; arr[o + 19] = bny; arr[o + 20] = 1;
                /* A vertex, B vertex, B vertex */
                arr[o + 21] = apx; arr[o + 22] = apy; arr[o + 23] = ax; arr[o + 24] = ay;
                arr[o + 25] = bx; arr[o + 26] = by; arr[o + 27] = -1;
                arr[o + 28] = ax; arr[o + 29] = ay; arr[o + 30] = bx; arr[o + 31] = by;
                arr[o + 32] = bnx; arr[o + 33] = bny; arr[o + 34] = 1;
                arr[o + 35] = ax; arr[o + 36] = ay; arr[o + 37] = bx; arr[o + 38] = by;
                arr[o + 39] = bnx; arr[o + 40] = bny; arr[o + 41] = -1;
                return o + 42;
            }

            var y, x;
            for (k = Math.floor((x0 + 0.5) / STEP) - 1; (x = STEP * k - 0.5) <= x1; k++) {
                var name = (k & 1) ? 'faint' : 'strong';
                for (y = y0; y < y1; y += SEGMENT) {
                    at[name] = emit(fill[name], at[name], x, Math.max(y, y0), x,
                                    Math.min(y + SEGMENT, y1), 0, 1);
                }
            }
            for (k = Math.floor((y0 + 0.5) / STEP) - 1; (y = STEP * k - 0.5) <= y1; k++) {
                var nm = (k & 1) ? 'faint' : 'strong';
                for (x = x0; x < x1; x += SEGMENT) {
                    at[nm] = emit(fill[nm], at[nm], Math.max(x, x0), y,
                                  Math.min(x + SEGMENT, x1), y, 1, 0);
                }
            }

            ['strong', 'faint'].forEach(function (n) {
                gl.bindBuffer(gl.ARRAY_BUFFER, buffers[n]);
                gl.bufferData(gl.ARRAY_BUFFER, fill[n], gl.STATIC_DRAW);
                counts[n] = fill[n].length / FLOATS_PER_VERTEX;
            });
        }

        function bind(n) {
            gl.bindBuffer(gl.ARRAY_BUFFER, buffers[n]);
            gl.enableVertexAttribArray(A.aPrev);
            gl.vertexAttribPointer(A.aPrev, 2, gl.FLOAT, false, 28, 0);
            gl.enableVertexAttribArray(A.aPos);
            gl.vertexAttribPointer(A.aPos, 2, gl.FLOAT, false, 28, 8);
            gl.enableVertexAttribArray(A.aNext);
            gl.vertexAttribPointer(A.aNext, 2, gl.FLOAT, false, 28, 16);
            gl.enableVertexAttribArray(A.aSide);
            gl.vertexAttribPointer(A.aSide, 1, gl.FLOAT, false, 28, 24);
        }

        return {
            canvas: cv,
            kind: 'webgl',
            theme: function () {
                colours.bg = resolveColour('rgb(' + cssVar('--bg') + ')').rgb;
                colours.faint = resolveColour(cssVar('--grid-line'));
                colours.strong = resolveColour(cssVar('--grid-strong'));
            },
            resize: function () {
                cv.width = Math.round(W * dpr);
                cv.height = Math.round(H * dpr);
                buildGeometry();
            },
            draw: function () {
                if (contextLost || gl.isContextLost()) return;
                gl.viewport(0, 0, cv.width, cv.height);
                gl.clearColor(colours.bg[0], colours.bg[1], colours.bg[2], 1);
                gl.clear(gl.COLOR_BUFFER_BIT);

                gl.uniform2f(U.uRes, W, H);
                gl.uniform2f(U.uOffset, ((ox % 48) + 48) % 48, ((oy % 48) + 48) % 48);
                gl.uniform2f(U.uCentre, cx, cy);
                gl.uniform1f(U.uStrength, cs);
                gl.uniform1f(U.uPull, PULL);
                gl.uniform1f(U.uCore, CORE);
                gl.uniform1f(U.uRMax, RMAX);
                gl.uniform1f(U.uCap, CAP);

                bind('strong');
                gl.uniform3fv(U.uInk, colours.strong.rgb);
                gl.uniform1f(U.uAlpha, colours.strong.alpha);
                gl.drawArrays(gl.TRIANGLES, 0, counts.strong);

                bind('faint');
                gl.uniform3fv(U.uInk, colours.faint.rgb);
                gl.uniform1f(U.uAlpha, colours.faint.alpha);
                gl.drawArrays(gl.TRIANGLES, 0, counts.faint);
            }
        };
    }

    /* ----------------------------------------------------------------- 2D */

    function make2D() {
        var cv = document.createElement('canvas');
        cv.id = 'nb-grid';
        cv.setAttribute('aria-hidden', 'true');
        cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none';
        var ctx = cv.getContext('2d');
        if (!ctx) return null;

        var flat = null;
        var pt = [0, 0];

        function warp(px, py, out) {
            var dx = px - cx, dy = py - cy;
            var r = Math.sqrt(dx * dx + dy * dy);
            if (r < 0.5 || r > RMAX) { out[0] = px; out[1] = py; return; }
            var fall = 1 - (r / RMAX) * (r / RMAX);
            var m = PULL * cs * fall / (1 + (r / CORE) * (r / CORE));
            var cap = r * CAP;
            if (m > cap) m = cap;
            out[0] = px - (dx / r) * m;
            out[1] = py - (dy / r) * m;
        }

        function buildFlat() {
            var strong = new Path2D(), faint = new Path2D();
            var i, x, y, p, q;
            for (i = -3; (x = STEP * i - 0.5) < W + MARGIN; i++) {
                p = (i & 1) ? faint : strong;
                p.moveTo(x, -MARGIN); p.lineTo(x, H + MARGIN);
            }
            for (i = -3; (y = STEP * i - 0.5) < H + MARGIN; i++) {
                q = (i & 1) ? faint : strong;
                q.moveTo(-MARGIN, y); q.lineTo(W + MARGIN, y);
            }
            flat = { strong: strong, faint: faint };
        }

        function traceLine(vertical, fixed) {
            var len = vertical ? H : W;
            var across = Math.abs(fixed - (vertical ? cx : cy));
            var along = vertical ? cy : cx;

            if (across >= RMAX) {
                if (vertical) { ctx.moveTo(fixed, 0); ctx.lineTo(fixed, len); }
                else { ctx.moveTo(0, fixed); ctx.lineTo(len, fixed); }
                return;
            }
            var half = Math.sqrt(RMAX * RMAX - across * across);
            var a = Math.max(0, along - half);
            var b = Math.min(len, along + half);
            var t, px, py, r, dx, dy;

            if (vertical) ctx.moveTo(fixed, 0); else ctx.moveTo(0, fixed);
            if (a > 0) { if (vertical) ctx.lineTo(fixed, a); else ctx.lineTo(a, fixed); }
            for (t = a; t < b; ) {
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

        return {
            canvas: cv,
            kind: 'canvas2d',
            theme: function () { },
            resize: function () {
                cv.width = Math.round(W * dpr);
                cv.height = Math.round(H * dpr);
                flat = null;
            },
            draw: function () {
                var oxm = ((ox % 48) + 48) % 48;
                var oym = ((oy % 48) + 48) % 48;

                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.fillStyle = 'rgb(' + cssVar('--bg') + ')';
                ctx.fillRect(0, 0, W, H);
                ctx.lineWidth = 1;

                if (cs <= 0.002) {
                    if (!flat) buildFlat();
                    ctx.setTransform(dpr, 0, 0, dpr, oxm * dpr, oym * dpr);
                    ctx.strokeStyle = cssVar('--grid-strong');
                    ctx.stroke(flat.strong);
                    ctx.strokeStyle = cssVar('--grid-line');
                    ctx.stroke(flat.faint);
                    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                    return;
                }
                var strongColour = cssVar('--grid-strong');
                var faintColour = cssVar('--grid-line');
                var i, x, y, pass;

                for (pass = 0; pass < 2; pass++) {
                    ctx.beginPath();
                    for (i = -3; (x = STEP * i + oxm - 0.5) < W + 1; i++) {
                        if ((i & 1) === pass) traceLine(true, x);
                    }
                    for (i = -3; (y = STEP * i + oym - 0.5) < H + 1; i++) {
                        if ((i & 1) === pass) traceLine(false, y);
                    }
                    ctx.strokeStyle = pass === 0 ? strongColour : faintColour;
                    ctx.stroke();
                }
            }
        };
    }

    /* ------------------------------------------------------------- driver */

    function adapt() {
        var s = frameTimes.slice().sort(function (a, b) { return a - b; });
        var median = s[s.length >> 1];
        frameTimes = [];
        if (median <= 0.020) return;
        quality = 'low';
        SAMPLE = 7;
        SEGMENT = 16;
        CORE = Math.round(CORE * 0.8);
        RMAX = Math.round(RMAX * 0.8);
        PULL = Math.round(PULL * 0.85);
        resize();
    }

    function resize() {
        /* clientWidth/Height are the fixed element's real box: innerWidth counts
           the scrollbar, which would stretch the lattice by ~0.4 %. */
        W = document.documentElement.clientWidth;
        H = document.documentElement.clientHeight;
        dpr = quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

        if (quality === 'high') {
            /* Size the well to the strip it is visible in: 265 px at 1600 wide,
               105 px at 1280, where a fixed 900 px well would hide behind the
               column. */
            var wrap = document.querySelector('.nb-wrap');
            var strip = 260;
            if (wrap) {
                var r = wrap.getBoundingClientRect();
                strip = Math.min(r.left, W - r.right);
            }
            CORE = Math.max(110, Math.min(280, strip * 0.95));
            RMAX = CORE * 3.2;
            PULL = 42 * (CORE / 280);
        }

        if (!renderer) return;
        renderer.resize();
        renderer.draw();
    }

    function frame(now) {
        raf = 0;
        var dt = lastT ? (now - lastT) / 1000 : 0.016;
        lastT = now;
        if (dt > 0.05) dt = 0.05;

        /* Ignore the first second: page load and image decode make those frames
           slow on every machine, and a false positive would lock the session into
           the low-quality path. */
        if (quality === 'high') {
            if (!sampleFrom) sampleFrom = now;
            else if (now - sampleFrom > 1000) {
                frameTimes.push(dt);
                if (frameTimes.length >= 60) adapt();
            }
        }

        ox += DRIFT_X * dt;
        oy += DRIFT_Y * dt;

        var kp = 1 - Math.exp(-dt / TAU_POS);
        cx += (tx - cx) * kp;
        cy += (ty - cy) * kp;
        var ks = 1 - Math.exp(-dt / TAU_STR);
        cs += (ts - cs) * ks;
        if (Math.abs(tx - cx) < SNAP) cx = tx;
        if (Math.abs(ty - cy) < SNAP) cy = ty;
        if (Math.abs(ts - cs) < 0.01) cs = ts;

        renderer.draw();
        raf = requestAnimationFrame(frame);
    }

    function kick() {
        if (!raf && !document.hidden) { lastT = 0; raf = requestAnimationFrame(frame); }
    }

    function onMove(e) {
        if (e.pointerType === 'touch') return;
        tx = e.clientX;
        ty = e.clientY;
        if (cs === 0) { cx = tx; cy = ty; }   // start under the pointer, not across the page
        ts = 1;
        kick();
    }

    function onLeave() { ts = 0; kick(); }

    renderer = makeWebGL() || make2D();
    if (!renderer) return;
    document.body.appendChild(renderer.canvas);
    renderer.theme();
    resize();
    window.__gridKind = renderer.kind;

    addEventListener('resize', function () { renderer.theme(); resize(); }, { passive: true });
    addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave, { passive: true });
    addEventListener('blur', onLeave);
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
        } else {
            kick();
        }
    });
    addEventListener('pagehide', function () {
        try {
            sessionStorage.setItem('nb-drift', JSON.stringify({
                x: ((ox % 48) + 48) % 48, y: ((oy % 48) + 48) % 48, t: Date.now()
            }));
        } catch (e) { /* private mode */ }
    });

    /* Colours come from CSS custom properties, so a theme switch needs a re-read. */
    new MutationObserver(function () { renderer.theme(); if (!raf) renderer.draw(); })
        .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    var scheme = matchMedia('(prefers-color-scheme: dark)');
    if (scheme.addEventListener) scheme.addEventListener('change', function () {
        renderer.theme(); if (!raf) renderer.draw();
    });

    kick();
})();
