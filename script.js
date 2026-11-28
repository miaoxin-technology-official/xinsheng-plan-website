(function () {
  var btn = document.querySelector(".menu-btn");
  var panel = document.getElementById("mobile-menu");
  if (!btn || !panel) return;

  function setOpen(open) {
    panel.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.setAttribute("aria-label", open ? "关闭菜单" : "打开菜单");
  }

  btn.addEventListener("click", function () {
    setOpen(panel.hidden);
  });

  panel.addEventListener("click", function (e) {
    if (e.target.closest("a")) setOpen(false);
  });

  document.addEventListener("click", function (e) {
    if (panel.hidden) return;
    if (panel.contains(e.target) || btn.contains(e.target)) return;
    setOpen(false);
  });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || panel.hidden) return;
    setOpen(false);
    btn.focus();
  });

  var wide = window.matchMedia("(min-width: 701px)");
  var onChange = function (e) {
    if (e.matches) setOpen(false);
  };
  if (wide.addEventListener) wide.addEventListener("change", onChange);
  else wide.addListener(onChange);
})();

(function () {
  var totalEl = document.getElementById("stat-total");
  var juniorEl = document.getElementById("stat-junior");
  var seniorEl = document.getElementById("stat-senior");
  if (!totalEl || !juniorEl || !seniorEl) return;

  var REPO = "miaoxin-technology-official/physics-demo-xinsheng-plan";
  var FALLBACK = { total: 1, junior: 1, senior: 0 };
  var CACHE_KEY = "pd-catalog-v1";
  var TTL = 10 * 60 * 1000;
  var TIMEOUT = 6000;
  var stamp = new Date().toISOString().slice(0, 10);

  var urls = [
    "https://cdn.jsdelivr.net/gh/" + REPO + "@main/index/catalog.json?d=" + stamp,
    "https://fastly.jsdelivr.net/gh/" + REPO + "@main/index/catalog.json?d=" + stamp,
    "https://gcore.jsdelivr.net/gh/" + REPO + "@main/index/catalog.json?d=" + stamp,
    "https://raw.githubusercontent.com/" + REPO + "/main/index/catalog.json?t=" + Date.now()
  ];

  function render(counts) {
    totalEl.textContent = counts.total;
    juniorEl.textContent = counts.junior;
    seniorEl.textContent = counts.senior;
  }

  function parse(data) {
    var items = Array.isArray(data && data.items) ? data.items : [];
    var junior = 0;
    var senior = 0;
    items.forEach(function (item) {
      if (item.stage === "junior_high") junior += 1;
      else if (item.stage === "senior_high") senior += 1;
    });
    var total = items.length;
    if (!total && data && data.stats && typeof data.stats.total === "number") {
      total = data.stats.total;
    }
    return { total: total, junior: junior, senior: senior };
  }

  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var saved = JSON.parse(raw);
      return saved && saved.counts ? saved : null;
    } catch (e) {
      return null;
    }
  }

  function writeCache(counts) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ counts: counts, at: Date.now() }));
    } catch (e) {}
  }

  function fetchFirst(list, timeout) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var remaining = list.length;
      var controllers = list.map(function () {
        return new AbortController();
      });
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        controllers.forEach(function (c) {
          c.abort();
        });
        reject(new Error("timeout"));
      }, timeout);

      list.forEach(function (url, index) {
        fetch(url, {
          signal: controllers[index].signal,
          cache: "no-store",
          credentials: "omit"
        })
          .then(function (res) {
            if (!res.ok) throw new Error("HTTP " + res.status);
            return res.json();
          })
          .then(function (data) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            controllers.forEach(function (c, i) {
              if (i !== index) c.abort();
            });
            resolve(data);
          })
          .catch(function () {
            remaining -= 1;
            if (remaining === 0 && !done) {
              done = true;
              clearTimeout(timer);
              reject(new Error("all failed"));
            }
          });
      });
    });
  }

  var cached = readCache();
  if (cached) render(cached.counts);
  else render(FALLBACK);

  if (cached && Date.now() - cached.at < TTL) return;

  fetchFirst(urls, TIMEOUT)
    .then(function (data) {
      var counts = parse(data);
      if (!counts.total && !(data && data.stats)) throw new Error("empty catalog");
      render(counts);
      writeCache(counts);
    })
    .catch(function () {
      render(cached ? cached.counts : FALLBACK);
    });
})();

(function () {
  var canvas = document.getElementById("pendulum");
  if (!canvas || !canvas.getContext) return;

  var ctx = canvas.getContext("2d");
  var lengthInput = document.getElementById("p-length");
  var angleInput = document.getElementById("p-angle");
  var lengthOut = document.getElementById("p-length-out");
  var angleOut = document.getElementById("p-angle-out");
  var periodOut = document.getElementById("p-period");
  var toggle = document.getElementById("p-toggle");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var G = 9.8;
  var VIOLET = "#4c1d95";
  var ARC = "#c9bce9";
  var LABEL = "#8b83a3";

  var state = {
    L: 1,
    amp: (28 * Math.PI) / 180,
    theta: (28 * Math.PI) / 180,
    omega: 0,
    running: !reduce,
    visible: true,
    w: 0,
    h: 0
  };

  var raf = 0;
  var last = 0;

  function resize() {
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.w = Math.max(1, Math.round(rect.width));
    state.h = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(state.w * dpr);
    canvas.height = Math.round(state.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function geometry() {
    var k = (state.h * 0.72) / 1.2;
    return { x: state.w / 2, y: state.h * 0.14, len: state.L * k };
  }

  function draw() {
    if (!state.w || !state.h) return;
    var w = state.w;
    var h = state.h;
    ctx.clearRect(0, 0, w, h);

    var g = geometry();
    var bx = g.x + Math.sin(state.theta) * g.len;
    var by = g.y + Math.cos(state.theta) * g.len;

    ctx.save();

    ctx.strokeStyle = ARC;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 6]);

    ctx.beginPath();
    ctx.arc(g.x, g.y, g.len, Math.PI / 2 - state.amp, Math.PI / 2 + state.amp);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(g.x, g.y);
    ctx.lineTo(g.x, g.y + g.len * 1.12);
    ctx.stroke();
    ctx.setLineDash([]);

    if (Math.abs(state.theta) > 0.03) {
      var r = Math.min(46, g.len * 0.45);
      ctx.strokeStyle = VIOLET;
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(g.x, g.y, r, Math.PI / 2 - state.theta, Math.PI / 2, state.theta < 0);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = LABEL;
      ctx.font = "11px 'JetBrains Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      var mid = Math.PI / 2 - state.theta / 2;
      ctx.fillText("θ", g.x + Math.cos(mid) * (r + 12), g.y + Math.sin(mid) * (r + 12));
    }

    ctx.strokeStyle = VIOLET;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(g.x, g.y);
    ctx.lineTo(bx, by);
    ctx.stroke();

    ctx.fillStyle = "#fff";
    ctx.strokeStyle = VIOLET;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(g.x, g.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = VIOLET;
    ctx.beginPath();
    ctx.arc(bx, by, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function step(dt) {
    var sub = 4;
    var h = dt / sub;
    for (var i = 0; i < sub; i++) {
      state.omega += -(G / state.L) * Math.sin(state.theta) * h;
      state.theta += state.omega * h;
    }
  }

  function tick(ts) {
    if (!last) last = ts;
    var dt = Math.min((ts - last) / 1000, 0.04);
    last = ts;
    step(dt);
    draw();
    raf = window.requestAnimationFrame(tick);
  }

  function start() {
    if (raf || !state.running || !state.visible) return;
    last = 0;
    raf = window.requestAnimationFrame(tick);
  }

  function stop() {
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  }

  function updateReadout() {
    if (periodOut) periodOut.textContent = (2 * Math.PI * Math.sqrt(state.L / G)).toFixed(2) + " s";
    if (lengthOut) lengthOut.textContent = state.L.toFixed(2) + " m";
  }

  function setRunning(run) {
    state.running = run;
    if (toggle) {
      toggle.textContent = run ? "暂停" : "继续";
      toggle.setAttribute("aria-pressed", run ? "false" : "true");
    }
    if (run) start();
    else {
      stop();
      draw();
    }
  }

  if (toggle) {
    toggle.addEventListener("click", function () {
      setRunning(!state.running);
    });
  }

  if (lengthInput) {
    lengthInput.addEventListener("input", function () {
      var v = parseFloat(lengthInput.value);
      if (isFinite(v)) state.L = Math.max(0.4, Math.min(1.2, v));
      updateReadout();
      draw();
    });
  }

  if (angleInput) {
    angleInput.addEventListener("input", function () {
      var deg = parseFloat(angleInput.value);
      if (!isFinite(deg)) return;
      state.amp = (deg * Math.PI) / 180;
      state.theta = state.amp;
      state.omega = 0;
      if (angleOut) angleOut.textContent = Math.round(deg) + "°";
      draw();
    });
  }

  if ("ResizeObserver" in window) {
    new ResizeObserver(resize).observe(canvas);
  } else {
    window.addEventListener("resize", resize);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stop();
    else start();
  });

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      function (entries) {
        state.visible = entries[0].isIntersecting;
        if (state.visible) start();
        else stop();
      },
      { threshold: 0 }
    ).observe(canvas);
  }

  updateReadout();
  resize();
  if (toggle) {
    toggle.textContent = state.running ? "暂停" : "继续";
    toggle.setAttribute("aria-pressed", state.running ? "false" : "true");
  }
  if (state.running) start();
})();
