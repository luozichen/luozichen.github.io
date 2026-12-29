/* Cursor-warped graph paper that drifts.
 *
 * The page background is a 24 px lattice with a stronger line every 48 px, drawn
 * in CSS (assets/input.css) and masked by the opaque content column. This paints
 * the same lattice behind everything and bends it toward the pointer (or pushes
 * it away when clicking or holding on the background), so the margins read as a
 * sheet with a mass or charge sitting on it. It also drifts slowly, so the page
 * looks like it is travelling over that sheet.
 *
 * Two renderers, same look:
 *
 *   WebGL2  single fullscreen triangle (3 vertices, zero VBOs) whose fragment
 *           shader inverts the radial warp analytically and draws both strong
 *           and faint rules with screen-space fwidth() AA. Scissor-clipped to
 *           only the visible gutters (and bottom strip on short pages).
 *
 *   2D      canvas fallback when WebGL2 is unavailable, with cached theme
 *           colours, gutter clipping, and Path2D caching when idle.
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
    var TAU_POS = 0.055, TAU_STR = 0.09, TAU_STR_REPEL = 0.022, TAU_STR_REBOUND = 0.05; // easing time constants, seconds
    var SNAP = 0.5;                     // closer than this the well sits on the cursor
    var SAMPLE = 4;                     // 2D only: px between samples near the well
    var MARGIN = 48;                    // 2D flat Path2D overshoot for drift wrap
    var CAP = 0.62;                     // attractive cap: a point never pulls closer than (1-CAP)*r
    var ONE_MINUS_CAP = 1 - CAP;
    var INV_ONE_MINUS_CAP = 1 / ONE_MINUS_CAP;
    var REP_CAP = CAP * INV_ONE_MINUS_CAP; // exact reciprocal expansion cap for repulsion
    var REPEL_STRENGTH = -1.35;         // outward push multiplier while clicking/holding
    var IDLE_FRAME_MS = 1000 / 30;      // 30 fps while only drifting (full Hz while warping)

    var CORE = 280, RMAX = 896, PULL = 42;   // well shape, set by resize()

    var W = 0, H = 0, dpr = 1;
    var ox = 0, oy = 0;                 // lattice offset, unwrapped; only the modulo is drawn
    var tx = -1e6, ty = -1e6;           // pointer
    var cx = tx, cy = ty;               // eased centre of the well
    var ts = 0, cs = 0;                 // target / eased strength (+ attract, - repel)
    var pointerIn = false, pressing = false, bgDrag = false;
    var raf = 0, lastT = 0, lastDraw = 0, activeUntil = 0, sampleFrom = 0;
    var frameTimes = [], quality = 'high';
    var visibleRects = [];              // CSS-px rects [x, y, w, h] not occluded by .nb-wrap
    var hasVisible = true;
    var modalOpen = false;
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

    /* Compute the unoccluded viewport regions around the opaque .nb-wrap column(s):
       left gutter, right gutter, and (on short pages) the bottom strip below the column. */
    function computeVisibleRects() {
        var wraps = document.querySelectorAll('.nb-wrap');
        if (!wraps.length) {
            visibleRects = W > 0 && H > 0 ? [[0, 0, W, H]] : [];
            hasVisible = visibleRects.length > 0;
            return 260;
        }

        var firstRect = wraps[0].getBoundingClientRect();
        var colLeft = firstRect.left;
        var colRight = firstRect.right;
        var maxBottom = firstRect.bottom;
        for (var i = 1; i < wraps.length; i++) {
            var b = wraps[i].getBoundingClientRect().bottom;
            if (b > maxBottom) maxBottom = b;
        }

        var rects = [];
        var leftW = Math.min(W, Math.ceil(colLeft) + 1);
        var rightX = Math.max(0, Math.floor(colRight) - 1);
        var rightW = W - rightX;

        if (colLeft > 0.5 && leftW > 0) rects.push([0, 0, leftW, H]);
        if (W - colRight > 0.5 && rightW > 0) rects.push([rightX, 0, rightW, H]);

        /* Only pages shorter than the viewport expose a bottom band below the column. */
        if (maxBottom < H - 0.5 && document.documentElement.scrollHeight <= H + 1) {
            var botY = Math.max(0, Math.floor(maxBottom) - 1);
            var midX = colLeft > 0.5 ? leftW : 0;
            var midRight = W - colRight > 0.5 ? rightX : W;
            if (midRight > midX && H > botY) {
                rects.push([midX, botY, midRight - midX, H - botY]);
            }
        }

        visibleRects = rects;
        hasVisible = rects.length > 0;
        return Math.max(0, Math.min(colLeft, W - colRight));
    }

    /* --------------------------------------------------------------- WebGL2 */

    var VS = `#version 300 es
    out vec2 vPos;
    uniform vec2 uRes;
    void main() {
        vec2 uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        gl_Position = vec4(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0);
        vPos = uv * uRes;
    }`;

    var FS = `#version 300 es
    precision highp float;

    in vec2 vPos;
    uniform vec2  uOffset;
    uniform vec2  uCentre;
    uniform float uStrength;
    uniform float uPull, uRMax, uRMax2, uInvCore2, uInvRMax2, uSumInv2, uOneMinusCap, uInvOneMinusCap;
    uniform float uDpr;
    uniform vec3  uBg, uStrongInk, uFaintInk;
    uniform float uStrongAlpha, uFaintAlpha;
    out vec4 outColor;

    /* Exact inverse of the radial warp:
       - Attractive (a > 0): f(r) = max(r - g(r), (1 - CAP) * r)
         -> f^{-1}(r') = min(h^{-1}(r'), r' / (1 - CAP))
       - Repulsive  (a < 0): f(r) = min(r - g(r), r / (1 - CAP))
         -> f^{-1}(r') = max(h^{-1}(r'), r' * (1 - CAP))
       Newton steps on h(r) = r - g(r) = r' reach float machine precision. */
    vec2 unwarp(vec2 q) {
        if (abs(uStrength) < 0.001) return q;
        vec2 d = q - uCentre;
        float rp2 = dot(d, d);
        if (rp2 >= uRMax2) return q;
        float rp = sqrt(rp2);
        float a = uPull * uStrength;

        if (a > 0.0) {
            if (rp < 0.001) return uCentre + d * uInvOneMinusCap;
            float r = min(rp + a * (1.0 - rp2 * uInvRMax2) / (1.0 + rp2 * uInvCore2), uRMax);
            for (int i = 0; i < 3; i++) {
                float r2 = r * r;
                float denom = 1.0 + r2 * uInvCore2;
                float g = a * (1.0 - r2 * uInvRMax2) / denom;
                float dh = 1.0 + 2.0 * a * r * uSumInv2 / (denom * denom);
                r -= (r - g - rp) / dh;
            }
            r = min(r, rp * uInvOneMinusCap);
            return uCentre + d * (r / rp);
        } else {
            if (rp < 0.001) return uCentre + d * uOneMinusCap;
            float r = max(0.0, rp + a * (1.0 - rp2 * uInvRMax2) / (1.0 + rp2 * uInvCore2));
            for (int i = 0; i < 4; i++) {
                float r2 = r * r;
                float denom = 1.0 + r2 * uInvCore2;
                float g = a * (1.0 - r2 * uInvRMax2) / denom;
                float dh = 1.0 + 2.0 * a * r * uSumInv2 / (denom * denom);
                r = max(0.0, r - (r - g - rp) / dh);
            }
            r = max(r, rp * uOneMinusCap);
            return uCentre + d * (r / rp);
        }
    }

    void main() {
        vec2 p;
        vec2 pxStep;
        if (abs(uStrength) < 0.001) {
            p = vPos;
            pxStep = vec2(1.0 / uDpr);
        } else {
            p = unwarp(vPos);
            /* Screen-space Jacobian magnitude converts unwarped grid distances to
               framebuffer pixels so every line holds an exact 1 CSS px width across bends. */
            pxStep = vec2(
                max(length(vec2(dFdx(p.x), dFdy(p.x))), 1e-4),
                max(length(vec2(dFdx(p.y), dFdy(p.y))), 1e-4)
            );
        }
        float halfW = 0.5 * uDpr;

        vec2 g = (p - uOffset + 0.5) / 24.0;
        vec2 ds = abs(fract(g * 0.5 + 0.5) - 0.5) * 48.0 / pxStep;
        vec2 df = abs(fract((g - 1.0) * 0.5 + 0.5) - 0.5) * 48.0 / pxStep;

        vec2 covS = clamp(halfW - ds + 0.5, 0.0, 1.0);
        vec2 covF = clamp(halfW - df + 0.5, 0.0, 1.0);

        vec3 col = uBg;
        col = mix(col, uStrongInk, uStrongAlpha * covS.x);
        col = mix(col, uStrongInk, uStrongAlpha * covS.y);
        col = mix(col, uFaintInk,  uFaintAlpha  * covF.x);
        col = mix(col, uFaintInk,  uFaintAlpha  * covF.y);
        outColor = vec4(col, 1.0);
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
                failIfMajorPerformanceCaveat: true,
                powerPreference: 'low-power', preserveDrawingBuffer: false
            });
        } catch (e) { return null; }
        if (!gl) return null;

        var U = {}, vao = null, contextLost = false;
        var colours = {
            faint: { rgb: [0.098, 0.086, 0.075], alpha: 0.055 },
            strong: { rgb: [0.098, 0.086, 0.075], alpha: 0.11 },
            bg: [0.980, 0.976, 0.961]
        };

        function uploadThemeUniforms() {
            if (contextLost || gl.isContextLost()) return;
            gl.clearColor(colours.bg[0], colours.bg[1], colours.bg[2], 1);
            gl.uniform3fv(U.uBg, colours.bg);
            gl.uniform3fv(U.uStrongInk, colours.strong.rgb);
            gl.uniform1f(U.uStrongAlpha, colours.strong.alpha);
            gl.uniform3fv(U.uFaintInk, colours.faint.rgb);
            gl.uniform1f(U.uFaintAlpha, colours.faint.alpha);
        }

        function uploadResizeUniforms() {
            if (contextLost || gl.isContextLost()) return;
            var invCore2 = 1 / (CORE * CORE);
            var invRMax2 = 1 / (RMAX * RMAX);
            gl.uniform2f(U.uRes, W, H);
            gl.uniform1f(U.uDpr, dpr);
            gl.uniform1f(U.uPull, PULL);
            gl.uniform1f(U.uRMax, RMAX);
            gl.uniform1f(U.uRMax2, RMAX * RMAX);
            gl.uniform1f(U.uInvCore2, invCore2);
            gl.uniform1f(U.uInvRMax2, invRMax2);
            gl.uniform1f(U.uSumInv2, invCore2 + invRMax2);
            gl.uniform1f(U.uOneMinusCap, ONE_MINUS_CAP);
            gl.uniform1f(U.uInvOneMinusCap, INV_ONE_MINUS_CAP);
        }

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
            ['uRes', 'uOffset', 'uCentre', 'uStrength', 'uPull', 'uRMax', 'uRMax2',
             'uInvCore2', 'uInvRMax2', 'uSumInv2', 'uOneMinusCap', 'uInvOneMinusCap', 'uDpr',
             'uBg', 'uStrongInk', 'uFaintInk', 'uStrongAlpha', 'uFaintAlpha'
            ].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });

            vao = gl.createVertexArray();
            gl.bindVertexArray(vao);
            gl.disable(gl.BLEND);
            return true;
        }

        if (!initGL()) return null;

        cv.addEventListener('webglcontextlost', function (e) {
            e.preventDefault();
            contextLost = true;
            document.documentElement.classList.remove('nb-grid-on');
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
        });
        cv.addEventListener('webglcontextrestored', function () {
            contextLost = false;
            if (initGL()) {
                document.documentElement.classList.add('nb-grid-on');
                gl.viewport(0, 0, cv.width, cv.height);
                uploadThemeUniforms();
                uploadResizeUniforms();
                kick();
            }
        });

        return {
            canvas: cv,
            kind: 'webgl',
            theme: function () {
                colours.bg = resolveColour('rgb(' + cssVar('--bg') + ')').rgb;
                colours.faint = resolveColour(cssVar('--grid-line'));
                colours.strong = resolveColour(cssVar('--grid-strong'));
                uploadThemeUniforms();
            },
            resize: function () {
                var nextW = Math.round(W * dpr);
                var nextH = Math.round(H * dpr);
                if (cv.width !== nextW) cv.width = nextW;
                if (cv.height !== nextH) cv.height = nextH;
                if (!contextLost && !gl.isContextLost()) {
                    gl.viewport(0, 0, cv.width, cv.height);
                    uploadResizeUniforms();
                }
            },
            draw: function () {
                if (contextLost || gl.isContextLost() || !hasVisible) return;

                gl.disable(gl.SCISSOR_TEST);
                gl.clear(gl.COLOR_BUFFER_BIT);

                gl.uniform2f(U.uOffset, ((ox % 48) + 48) % 48, ((oy % 48) + 48) % 48);
                gl.uniform2f(U.uCentre, cx, cy);
                gl.uniform1f(U.uStrength, cs);

                gl.enable(gl.SCISSOR_TEST);
                for (var i = 0; i < visibleRects.length; i++) {
                    var rc = visibleRects[i];
                    var sx = Math.floor(rc[0] * dpr);
                    var sw = Math.min(cv.width - sx, Math.ceil(rc[2] * dpr));
                    var sh = Math.min(cv.height, Math.ceil(rc[3] * dpr));
                    var sy = Math.max(0, cv.height - Math.ceil((rc[1] + rc[3]) * dpr));
                    if (sw <= 0 || sh <= 0) continue;
                    gl.scissor(sx, sy, sw, sh);
                    gl.drawArrays(gl.TRIANGLES, 0, 3);
                }
                gl.disable(gl.SCISSOR_TEST);
            }
        };
    }

    /* ----------------------------------------------------------------- 2D */

    function make2D() {
        var cv = document.createElement('canvas');
        cv.id = 'nb-grid';
        cv.setAttribute('aria-hidden', 'true');
        cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none';
        var ctx = cv.getContext('2d', { alpha: false });
        if (!ctx) return null;

        var flat = null;
        var pt = [0, 0];
        var colours = {
            bg: 'rgb(250 249 245)',
            strong: 'rgb(25 22 19 / 0.11)',
            faint: 'rgb(25 22 19 / 0.055)'
        };

        function warp(px, py, dx, dy, r, out) {
            if (r < 0.5 || r > RMAX) { out[0] = px; out[1] = py; return; }
            var fall = 1 - (r / RMAX) * (r / RMAX);
            var m = PULL * cs * fall / (1 + (r / CORE) * (r / CORE));
            if (m >= 0) {
                var cap = r * CAP;
                if (m > cap) m = cap;
            } else {
                var rcap = r * REP_CAP;
                if (m < -rcap) m = -rcap;
            }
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
                warp(px, py, dx, dy, r, pt);
                ctx.lineTo(pt[0], pt[1]);
                t += SAMPLE + Math.min(16, r / 55);
            }
            if (vertical) {
                dx = fixed - cx; dy = b - cy; r = Math.sqrt(dx * dx + dy * dy);
                warp(fixed, b, dx, dy, r, pt);
                ctx.lineTo(pt[0], pt[1]); ctx.lineTo(fixed, len);
            } else {
                dx = b - cx; dy = fixed - cy; r = Math.sqrt(dx * dx + dy * dy);
                warp(b, fixed, dx, dy, r, pt);
                ctx.lineTo(pt[0], pt[1]); ctx.lineTo(len, fixed);
            }
        }

        var bgDirty = true;

        return {
            canvas: cv,
            kind: 'canvas2d',
            theme: function () {
                colours.bg = 'rgb(' + cssVar('--bg') + ')';
                colours.strong = cssVar('--grid-strong');
                colours.faint = cssVar('--grid-line');
                bgDirty = true;
            },
            resize: function () {
                var nextW = Math.round(W * dpr);
                var nextH = Math.round(H * dpr);
                if (cv.width !== nextW || cv.height !== nextH) {
                    cv.width = nextW;
                    cv.height = nextH;
                    flat = null;
                }
                bgDirty = true;
            },
            draw: function () {
                if (!hasVisible) return;
                var oxm = ((ox % 48) + 48) % 48;
                var oym = ((oy % 48) + 48) % 48;

                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.fillStyle = colours.bg;
                if (bgDirty) {
                    ctx.fillRect(0, 0, W, H);
                    bgDirty = false;
                }
                ctx.lineWidth = 1;

                ctx.save();
                ctx.beginPath();
                for (var rIdx = 0; rIdx < visibleRects.length; rIdx++) {
                    var rc = visibleRects[rIdx];
                    ctx.fillRect(rc[0], rc[1], rc[2], rc[3]);
                    ctx.rect(rc[0], rc[1], rc[2], rc[3]);
                }
                ctx.clip();

                if (Math.abs(cs) <= 0.002) {
                    if (!flat) buildFlat();
                    ctx.setTransform(dpr, 0, 0, dpr, oxm * dpr, oym * dpr);
                    ctx.strokeStyle = colours.strong;
                    ctx.stroke(flat.strong);
                    ctx.strokeStyle = colours.faint;
                    ctx.stroke(flat.faint);
                    ctx.restore();
                    return;
                }

                var i, x, y, pass;
                for (pass = 0; pass < 2; pass++) {
                    ctx.beginPath();
                    for (i = -3; (x = STEP * i + oxm - 0.5) < W + 1; i++) {
                        if ((i & 1) === pass) traceLine(true, x);
                    }
                    for (i = -3; (y = STEP * i + oym - 0.5) < H + 1; i++) {
                        if ((i & 1) === pass) traceLine(false, y);
                    }
                    ctx.strokeStyle = pass === 0 ? colours.strong : colours.faint;
                    ctx.stroke();
                }
                ctx.restore();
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
        resize();
    }

    function resize() {
        /* clientWidth/Height are the fixed element's real box: innerWidth counts
           the scrollbar, which would stretch the lattice by ~0.4 %. */
        W = document.documentElement.clientWidth;
        H = document.documentElement.clientHeight;
        dpr = quality === 'high' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

        var strip = computeVisibleRects();

        /* Size the well to the strip it is visible in: 265 px at 1600 wide,
           105 px at 1280, where a fixed 900 px well would hide behind the
           column. Low quality trims radius and pull proportionally on resize too. */
        var baseCore = Math.max(110, Math.min(280, strip * 0.95));
        var scale = quality === 'low' ? 0.8 : 1;
        var pullScale = quality === 'low' ? 0.85 : 1;
        CORE = baseCore * scale;
        RMAX = CORE * 3.2;
        PULL = 42 * (baseCore / 280) * pullScale;

        if (!renderer) return;
        renderer.canvas.style.display = hasVisible ? '' : 'none';
        if (!hasVisible) {
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
            return;
        }
        renderer.resize();
        renderer.draw();
        kick();
    }

    function isActivelyWarping(now) {
        if (pressing || now < activeUntil) return true;
        if (Math.abs(ts - cs) > 0.005) return true;
        if (Math.abs(cs) > 0.002 && (Math.abs(tx - cx) > SNAP || Math.abs(ty - cy) > SNAP)) return true;
        return false;
    }

    function frame(now) {
        raf = 0;
        if (!hasVisible || document.hidden || modalOpen) return;

        var active = isActivelyWarping(now);
        if (!active && lastDraw && (now - lastDraw) < IDLE_FRAME_MS) {
            raf = requestAnimationFrame(frame);
            return;
        }

        var dt = lastT ? (now - lastT) / 1000 : 0.016;
        lastT = now;
        lastDraw = now;
        if (dt > 0.1) dt = 0.1;

        /* Only benchmark unthrottled active frames (after the first second) so
           the 30 fps idle throttle never triggers a false low-quality downgrade. */
        if (quality === 'high' && active) {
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
        var tauStr = ts < 0 ? TAU_STR_REPEL : (cs < 0 ? TAU_STR_REBOUND : TAU_STR);
        var ks = 1 - Math.exp(-dt / tauStr);
        cs += (ts - cs) * ks;
        if (Math.abs(tx - cx) < SNAP) cx = tx;
        if (Math.abs(ty - cy) < SNAP) cy = ty;
        if (Math.abs(ts - cs) < 0.005) cs = ts;

        renderer.draw();
        raf = requestAnimationFrame(frame);
    }

    function kick() {
        if (!raf && hasVisible && !document.hidden && !modalOpen) {
            lastT = 0;
            lastDraw = 0;
            raf = requestAnimationFrame(frame);
        }
    }

    function onMove(e) {
        if (e.pointerType === 'touch' || modalOpen) return;
        pointerIn = true;
        tx = e.clientX;
        ty = e.clientY;
        if (cs === 0) { cx = tx; cy = ty; }   // start under the pointer, not across the page
        ts = pressing ? REPEL_STRENGTH : 1;
        activeUntil = performance.now() + 250;
        kick();
    }

    function onDown(e) {
        if (e.pointerType === 'touch' || e.button !== 0 || modalOpen) return;
        if (e.target && e.target.closest && e.target.closest('a, button, input, textarea, select, summary, label, [role="button"]')) return;
        pointerIn = true;
        pressing = true;
        tx = e.clientX;
        ty = e.clientY;
        if (cs === 0) { cx = tx; cy = ty; }
        ts = REPEL_STRENGTH;
        activeUntil = performance.now() + 250;
        lastDraw = 0;
        kick();
    }

    function onUp() {
        bgDrag = false;
        if (!pressing) return;
        pressing = false;
        ts = pointerIn ? 1 : 0;
        activeUntil = performance.now() + 250;
        lastDraw = 0;
        kick();
    }

    function onLeave() {
        pointerIn = false;
        pressing = false;
        bgDrag = false;
        ts = 0;
        activeUntil = performance.now() + 250;
        kick();
    }

    /* Prevent text-selection drag when pressing/holding on the background grid
       outside .nb-wrap, while keeping normal selection inside the page column and modals. */
    function onMouseDown(e) {
        if (e.button !== 0) return;
        if (e.target && e.target.closest && e.target.closest('.nb-wrap, [role="dialog"], input, textarea, select, button, a')) return;
        bgDrag = true;
        var sel = window.getSelection && window.getSelection();
        if (sel && sel.rangeCount) sel.removeAllRanges();
        e.preventDefault();
    }

    function onSelectStart(e) {
        if (bgDrag) e.preventDefault();
    }

    renderer = makeWebGL() || make2D();
    if (!renderer) return;
    document.body.appendChild(renderer.canvas);
    document.documentElement.classList.add('nb-grid-on');
    renderer.theme();
    resize();
    window.__gridKind = renderer.kind;

    var resizeQueued = false;
    function scheduleResize() {
        if (resizeQueued) return;
        resizeQueued = true;
        requestAnimationFrame(function () {
            resizeQueued = false;
            resize();
        });
    }

    addEventListener('resize', scheduleResize, { passive: true });
    if ('ResizeObserver' in window) {
        new ResizeObserver(scheduleResize).observe(document.body);
    }
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerdown', onDown, { passive: true });
    addEventListener('pointerup', onUp, { passive: true });
    addEventListener('pointercancel', onUp, { passive: true });
    addEventListener('mousedown', onMouseDown);
    addEventListener('mouseup', onUp, { passive: true });
    document.addEventListener('selectstart', onSelectStart);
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
    function refreshTheme() {
        renderer.theme();
        if (hasVisible) {
            renderer.draw();
            lastDraw = performance.now();
        }
    }
    new MutationObserver(refreshTheme)
        .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    var scheme = matchMedia('(prefers-color-scheme: dark)');
    if (scheme.addEventListener) scheme.addEventListener('change', refreshTheme);

    /* Pause the grid while a full-screen blurred modal backdrop is open so the
       compositor can cache the backdrop blur instead of re-blurring 30-60 fps. */
    var MODAL_SEL = '.nb-search-backdrop, .nb-fb-backdrop, .nb-pdf-overlay, .nb-priv-backdrop';
    var MODAL_OPEN_SEL = '.nb-search-backdrop.is-open, .nb-fb-backdrop.is-open, .nb-pdf-overlay.is-open, .nb-priv-backdrop.is-open';
    var watchedModals = new WeakSet();

    function syncModalState() {
        var open = !!document.querySelector(MODAL_OPEN_SEL);
        if (open === modalOpen) return;
        modalOpen = open;
        if (modalOpen) {
            pressing = false;
            bgDrag = false;
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
        } else {
            kick();
        }
    }

    var modalAttrObs = new MutationObserver(syncModalState);
    function watchModalNode(node) {
        if (!node || node.nodeType !== 1 || !node.matches || !node.matches(MODAL_SEL)) return;
        if (watchedModals.has(node)) return;
        watchedModals.add(node);
        modalAttrObs.observe(node, { attributes: true, attributeFilter: ['class'] });
    }
    document.querySelectorAll(MODAL_SEL).forEach(watchModalNode);
    new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
            var added = records[i].addedNodes;
            for (var j = 0; j < added.length; j++) watchModalNode(added[j]);
        }
        syncModalState();
    }).observe(document.body, { childList: true });
    syncModalState();

    kick();
})();
