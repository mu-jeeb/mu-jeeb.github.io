/* Hero figure: one soft body that inches forward, then wraps and lifts an object.
   The body is a planar rod drawn from its curvature profile (a discrete Cosserat-style
   reconstruction), so every pose is a real constant-length curve. */
(function () {
  var svg = document.getElementById("hero-art");
  if (!svg) return;
  var bodyEl = svg.querySelector(".body");
  var chamberEl = svg.querySelector(".chamber");
  var tickEls = svg.querySelectorAll(".tick");
  var diskEl = svg.querySelector(".object");
  var replay = document.getElementById("replay");

  var G = 134;            // ground line (SVG y)
  var L = 240, N = 120, ds = L / N;
  var RHO = 18;           // neck radius (= object radius, so the wrap is concentric)
  var R = 28;             // wrap radius of the body centreline
  var RD = 18;            // object radius
  var HW = 7;             // half body width
  var XC = 560;           // object position
  var THMAX = 1.0;        // peak tangent angle of the inchworm arch
  var AMAX = THMAX * 2 * Math.PI / L;
  var PI = Math.PI;

  function archK(a) {
    var k = new Float64Array(N), w = 2 * PI / L;
    for (var i = 0; i < N; i++) {
      var s0 = i * ds, s1 = s0 + ds;
      k[i] = a * (Math.sin(w * s1) - Math.sin(w * s0)) / (w * ds);
    }
    return k;
  }
  function segK(segs) {
    var k = new Float64Array(N), b = [], acc = 0, i, j;
    for (j = 0; j < segs.length; j++) { b.push([acc, acc + segs[j][0], segs[j][1]]); acc += segs[j][0]; }
    for (i = 0; i < N; i++) {
      var s0 = i * ds, s1 = s0 + ds, sum = 0;
      for (j = 0; j < b.length; j++) {
        var o = Math.min(s1, b[j][1]) - Math.max(s0, b[j][0]);
        if (o > 0) sum += o * b[j][2];
      }
      k[i] = sum / ds;
    }
    return k;
  }
  function lerpK(a, b, t) {
    var k = new Float64Array(N);
    for (var i = 0; i < N; i++) k[i] = a[i] + (b[i] - a[i]) * t;
    return k;
  }
  // Integrate curvature into a curve (y measured upward from the ground).
  function shape(k, x0, y0) {
    var xs = new Float64Array(N + 1), ys = new Float64Array(N + 1), th = new Float64Array(N + 1);
    xs[0] = x0; ys[0] = y0; th[0] = 0;
    for (var i = 0; i < N; i++) {
      var d = k[i] * ds, m = th[i] + d / 2;
      var c = Math.abs(d) > 1e-9 ? Math.sin(d / 2) / (d / 2) : 1;
      xs[i + 1] = xs[i] + Math.cos(m) * ds * c;
      ys[i + 1] = ys[i] + Math.sin(m) * ds * c;
      th[i + 1] = th[i] + d;
    }
    return { x: xs, y: ys, t: th };
  }
  function span(a) { return shape(archK(a), 0, 0).x[N]; }

  // Grasp-family profile: flat, quarter-turn neck, straight riser h, clockwise wrap.
  function wrapLen(deg) { return deg * PI / 180 * R; }
  function s1Of(h, deg) { return L - RHO * PI / 2 - h - wrapLen(deg); }
  function graspK(h, deg) {
    return segK([[s1Of(h, deg), 0], [RHO * PI / 2, 1 / RHO], [h, 0], [wrapLen(deg), -1 / R]]);
  }
  function centre(tail, h, deg) { return [tail + s1Of(h, deg) + RHO + R, RHO + h]; }

  var ZERO = new Float64Array(N);
  var H0 = 40, W0 = 170, W1 = 210, HL = 50;
  var STEP = L - span(AMAX);
  var CYCLES = 3;
  var TF = XC - 272;                       // tail when the last stride ends flat
  var X0 = TF - CYCLES * STEP;             // tail at t = 0
  var T_HOVER = XC - (s1Of(H0, W0) + RHO + R);
  var T_CLOSE = XC - (s1Of(0, W1) + RHO + R);
  var HOVER = graspK(H0, W0);

  function sine(u) { return 0.5 - 0.5 * Math.cos(PI * u); }
  function cubic(u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }

  var phases = [];
  (function build() {
    var tail = X0, c;
    for (c = 0; c <= CYCLES; c++) {
      (function (t) {
        phases.push({ d: 720, f: function (u) {          // tail anchored, arch flattens
          return { k: archK(AMAX * (1 - sine(u))), tail: t };
        } });
      })(tail);
      if (c === CYCLES) break;
      (function (hx) {
        phases.push({ d: 720, f: function (u) {          // head anchored, arch rises
          var a = AMAX * sine(u);
          return { k: archK(a), head: hx };
        } });
      })(tail + L);
      tail = tail + STEP;
    }
    phases.push({ d: 260, f: function () { return { k: ZERO, tail: TF }; } });
    phases.push({ d: 950, f: function (u) { return { k: lerpK(ZERO, HOVER, cubic(u)), tail: TF }; } });
    phases.push({ d: 1150, f: function (u) { return { k: HOVER, tail: TF + (T_HOVER - TF) * cubic(u) }; } });
    phases.push({ d: 850, f: function (u) {
      var h = H0 * (1 - cubic(u));
      return { k: graspK(h, W0), tail: XC - (s1Of(h, W0) + RHO + R) };
    } });
    phases.push({ d: 520, f: function (u) {
      var w = W0 + (W1 - W0) * cubic(u);
      return { k: graspK(0, w), tail: XC - (s1Of(0, w) + RHO + R) };
    } });
    phases.push({ d: 280, f: function () { return { k: graspK(0, W1), tail: T_CLOSE }; } });
    phases.push({ d: 1050, f: function (u) {
      var h = HL * cubic(u);
      return { k: graspK(h, W1), tail: T_CLOSE, carry: centre(T_CLOSE, h, W1) };
    } });
  })();
  var TOTAL = phases.reduce(function (s, p) { return s + p.d; }, 0);

  function stateAt(ms) {
    var t = 0;
    for (var i = 0; i < phases.length; i++) {
      if (ms < t + phases[i].d || i === phases.length - 1) {
        var u = Math.min(1, Math.max(0, (ms - t) / phases[i].d));
        return phases[i].f(u);
      }
      t += phases[i].d;
    }
  }

  function P(x, y) { return x.toFixed(1) + " " + (G - y).toFixed(1); }
  function draw(st) {
    var sh = shape(st.k, 0, 0), dx;
    dx = st.head !== undefined ? st.head - sh.x[N] : st.tail;
    var d = "M" + P(sh.x[0] + dx, sh.y[0]), dc = "";
    for (var i = 1; i <= N; i++) d += " L" + P(sh.x[i] + dx, sh.y[i]);
    for (i = 3; i <= N - 3; i++) dc += (i === 3 ? "M" : " L") + P(sh.x[i] + dx, sh.y[i]);
    bodyEl.setAttribute("d", d);
    chamberEl.setAttribute("d", dc);
    [N / 3, 2 * N / 3].forEach(function (idx, j) {
      var x = sh.x[idx] + dx, y = sh.y[idx], th = sh.t[idx];
      var nx = -Math.sin(th) * (HW + 0.5), ny = Math.cos(th) * (HW + 0.5);
      tickEls[j].setAttribute("d", "M" + P(x + nx, y + ny) + " L" + P(x - nx, y - ny));
    });
    var c = st.carry || [XC, RD];
    diskEl.setAttribute("cx", c[0].toFixed(1));
    diskEl.setAttribute("cy", (G - c[1]).toFixed(1));
  }

  function fit() {
    var narrow = svg.getBoundingClientRect().width < 560;
    svg.setAttribute("viewBox", narrow ? "250 0 400 150" : "0 0 960 150");
  }
  fit();
  window.addEventListener("resize", fit);

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var start = null, raf = null, frozen = false;
  function frame(now) {
    if (start === null) start = now;
    var ms = now - start;
    draw(stateAt(ms));
    if (ms < TOTAL) raf = requestAnimationFrame(frame);
    else raf = null;
  }
  function play() {
    if (frozen) return;
    if (raf) cancelAnimationFrame(raf);
    start = null;
    raf = requestAnimationFrame(frame);
  }

  if (reduce) {
    draw(stateAt(TOTAL));
  } else {
    draw(stateAt(0));
    setTimeout(play, 450);
  }
  if (replay) replay.addEventListener("click", play);

  // Hook for screenshots and tests.
  window.__hero = { draw: function (ms) { frozen = true; if (raf) cancelAnimationFrame(raf); raf = null; draw(stateAt(ms)); }, total: TOTAL };
})();
