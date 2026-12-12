"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const canvas = document.querySelector("canvas"),
    video = document.querySelector("video");
  const stations = window.SITE_STATIONS || [],
    params = new URLSearchParams(location.search);
  if (params.get("from") === "method") {
    $("project-back").href = "../project-demo.html#room";
    $("project-back").textContent = "返回实景对照";
    $("project-back").dataset.en = "Back to comparison";
  }
  let english = params.get("lang") === "en";
  if (!params.has("lang")) {
    try { english = localStorage.getItem("humanoid-nav-lang") === "en"; } catch {}
  }
  let movie = false, available = false;
  const tr = (zh, en) => (english ? en : zh);
  function language() {
    document.documentElement.lang = english ? "en" : "zh-CN";
    document.querySelectorAll("[data-en]").forEach((n) => {
      n.dataset.zh ??= n.textContent;
      n.textContent = english ? n.dataset.en : n.dataset.zh;
    });
    try {localStorage.setItem("humanoid-nav-lang",document.documentElement.lang);} catch {}
    $("lang").textContent = english ? "中文" : "EN";
    $("lang").setAttribute("aria-label", tr("切换至英文", "Switch to Chinese"));
    stations.forEach((s, i) => {
      if ($("station").options[i])
        $("station").options[i].textContent = tr(s.nameZh, s.nameEn);
    });
    $("tour").textContent = movie
      ? tr("返回三维", "Explore in 3D")
      : tr("播放导览", "Play tour");
    $("caption").textContent = movie
      ? tr("Blender 渲染导览 · 从办公区到训练场。", "Blender tour of the office, lounge and training area.")
      : tr("从 Blender 工程导出的轻量模型，材质与光照已简化。", "Interactive Blender export with simplified lighting and materials.");
    document.querySelector(".help").hidden = movie;
  }
  $("lang").onclick = () => {
    english = !english;
    language();
  };
  function setMovie(on) {
    movie = on;
    video.hidden = !on;
    canvas.hidden = on;
    if (on) {
      video.play().catch(() => {});
    } else video.pause();
    for (const id of ["minus", "plus", "reset", "station"])
      $(id).disabled = on || !available;
    $("tour").disabled = on && !available;
    language();
  }
  $("tour").onclick = () => setMovie(!movie);
  stations.forEach((s) => $("station").add(new Option(s.nameZh, s.id)));
  language();
  function init() {
    if (!stations.length) throw Error("No camera stations");
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: true,
      depth: true,
    });
    if (!gl) throw Error("WebGL 2 unavailable");
    const base = window.EnvironmentBase.create(gl);
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
      cross = (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ];
    const add = (a, b, k = 1) => a.map((v, i) => v + k * b[i]),
      norm = (a) => a.map((v) => v / Math.hypot(...a));
    let origin,
      center,
      r0,
      d0,
      f0,
      intr,
      yaw,
      pitch,
      distance,
      radius,
      queued = false;
    function pose() {
      const cy = Math.cos(yaw),
        sy = Math.sin(yaw),
        cp = Math.cos(pitch),
        sp = Math.sin(pitch);
      const planar = f0.map((x, i) => cy * x + sy * r0[i]),
        right = r0.map((x, i) => cy * x - sy * f0[i]);
      const forward = planar.map((x, i) => cp * x + sp * d0[i]),
        down = cross(forward, right);
      return { right, forward, down, eye: add(center, forward, -distance) };
    }
    function station() {
      const s = stations[$("station").selectedIndex] || stations[0],
        m = s.c2w;
      origin = m.slice(0, 3).map((r) => r[3]);
      r0 = norm(m.slice(0, 3).map((r) => r[0]));
      f0 = norm(m.slice(0, 3).map((r) => r[2]));
      d0 = norm(cross(f0, r0));
      intr = s.intrinsics;
      radius = s.target
        ? Math.max(0.9, dot(add(s.target, origin, -1), f0))
        : s.distance || 3.5;
      distance = radius;
      center = add(origin, f0, radius);
      yaw = pitch = 0;
      schedule();
    }
    function draw() {
      queued = false;
      if (movie || !canvas.clientWidth) return;
      const dpr = Math.min(devicePixelRatio || 1, 1.5),
        w = Math.max(1, Math.round(canvas.clientWidth * dpr)),
        h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.depthMask(true);
      gl.clearColor(0.055, 0.061, 0.07, 1);
      gl.clearDepth(1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const cam = pose(),
        { right: r, down: d, forward: f, eye } = cam,
        fit = Math.min(w / intr[4], h / intr[5]);
      const basis = [r[0], d[0], f[0], r[1], d[1], f[1], r[2], d[2], f[2]];
      const focal = [intr[0] * fit, intr[1] * fit],
        principal = [
          w / 2 + (intr[2] - intr[4] / 2) * fit,
          h / 2 + (intr[3] - intr[5] / 2) * fit,
        ];
      base.draw({basis,eye,focal,principal,viewport:[w,h],near:.05,far:140});
      $("status").hidden = true;
    }
    function schedule() {
      if (!queued) {
        queued = true;
        requestAnimationFrame(draw);
      }
    }
    function rotate(dx, dy) {
      yaw += dx;
      pitch = Math.max(-1.32, Math.min(1.32, pitch + dy));
      schedule();
    }
    function zoom(factor) {
      distance = Math.max(0.25, Math.min(50, distance * factor));
      schedule();
    }
    function pan(dx, dy) {
      const c = pose();
      center = add(add(center, c.right, dx), c.down, dy);
      schedule();
    }
    let pointer = null;
    canvas.oncontextmenu = (e) => e.preventDefault();
    canvas.onpointerdown = (e) => {
      if (pointer) return;
      pointer = [e.pointerId, e.clientX, e.clientY, e.button];
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (!pointer || pointer[0] !== e.pointerId) return;
      const dx = pointer[1] - e.clientX,
        dy = pointer[2] - e.clientY;
      if (pointer[3] === 2 || e.shiftKey)
        pan(dx * distance * 0.002, dy * distance * 0.002);
      else rotate(dx * 0.003, dy * 0.003);
      pointer[1] = e.clientX;
      pointer[2] = e.clientY;
    };
    canvas.onlostpointercapture = () => (pointer = null);
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        zoom(Math.exp(Math.max(-1, Math.min(1, e.deltaY * 0.0015))));
      },
      { passive: false },
    );
    canvas.onkeydown = (e) => {
      const c = pose();
      switch (e.key.toLowerCase()) {
        case "arrowleft":
          rotate(-0.05, 0);
          break;
        case "arrowright":
          rotate(0.05, 0);
          break;
        case "arrowup":
          rotate(0, -0.05);
          break;
        case "arrowdown":
          rotate(0, 0.05);
          break;
        case "w":
          center = add(center, c.forward, 0.24);
          break;
        case "s":
          center = add(center, c.forward, -0.24);
          break;
        case "a":
          pan(-0.24, 0);
          break;
        case "d":
          pan(0.24, 0);
          break;
        default:
          return;
      }
      e.preventDefault();
      schedule();
    };
    $("minus").onclick = () => zoom(1.2);
    $("plus").onclick = () => zoom(1 / 1.2);
    $("reset").onclick = station;
    $("station").onchange = station;
    $("tour").onclick = () => {
      setMovie(!movie);
      schedule();
    };
    const selected = stations.findIndex((s) => s.id === params.get("station"));
    if (selected >= 0) $("station").selectedIndex = selected;
    base.ready.then(schedule, schedule);
    available = true;
    language();
    station();
    new ResizeObserver(schedule).observe(canvas);
  }
  try {
    init();
  } catch (error) {
    console.warn(error.message);
    $("status").hidden = true;

    setMovie(true);
  }
})();
