/* evidence.js — #gallery-content (dark), #perception-content (light), #hardware-content (light).
 * Owns only the bodies of those three containers; outer headings/nav come from the page owner.
 * All media is local and real project output (see assets/evidence/sources.json).
 *
 * Language: halo.js owns window.roboTranslate() and dispatches "languagechange" from it.
 * This file therefore NEVER calls window.roboTranslate() — neither from translate() nor from a
 * languagechange listener — that would recurse forever. It only re-renders its own nodes.
 */
(() => {
  "use strict";

  const doc = document;
  const EV = "assets/evidence/";
  const SVGNS = "http://www.w3.org/2000/svg";
  const lang = () => {
    try { if (typeof window.roboLang === "function") { const v = window.roboLang(); if (v === "en" || v === "zh") return v; } } catch (e) {}
    return doc.documentElement.lang === "en" ? "en" : "zh";
  };
  const pick = (zh, en) => (lang() === "en" ? en : zh);
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const el = (tag, cls, attrs) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  };
  const svgEl = (tag, attrs) => {
    const n = doc.createElementNS(SVGNS, tag);
    if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  };
  const bilingual = (node, zh, en) => { node.dataset.zh = zh; node.dataset.en = en; node.textContent = pick(zh, en); return node; };
  /* Local re-render only. No roboTranslate() call, no event dispatch. */
  const translate = (root) => {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll("[data-zh][data-en]").forEach((n) => {
      if (n.firstElementChild) return; // never clobber markup
      n.textContent = lang() === "en" ? n.dataset.en : n.dataset.zh;
    });
  };
  const inView = (node, cb, margin) => {
    if (!("IntersectionObserver" in window)) { cb(true); return null; }
    const io = new IntersectionObserver((es) => { for (const e of es) cb(e.isIntersecting); }, { rootMargin: margin || "0px", threshold: 0.01 });
    io.observe(node);
    return io;
  };
  const play = (v) => { try { const p = v.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {} };
  const pause = (v) => { try { v.pause(); } catch (e) {} };
  const seek = (v, t) => { try { v.currentTime = t; } catch (e) {} };
  const softPlay = (v) => { if (reduced()) return; play(v); };

  /* =====================================================================
   * 1. GALLERY — six cinematic 16:9 tiles, one small label pill, dialog
   * ===================================================================== */
  const CARDS = [
    { id: "nav", src: EV + "nav-policy.mp4", poster: EV + "nav-policy.webp",
      zh: "导航策略评估", en: "Navigation policy evaluation",
      czh: "按模拟雷达回波绕开横穿的圆柱，走到目标点。",
      cen: "The trained policy steers G1 past a crossing obstacle using simulated LiDAR." },
    { id: "avoid", src: EV + "obstacle-crossing.mp4", poster: EV + "obstacle-crossing.webp",
      zh: "动态避障", en: "Dynamic obstacle avoidance",
      czh: "三根圆柱从不同方向横穿，机身与圆柱最近相距 0.85 m。",
      cen: "G1 navigates around three cylinders crossing its path." },
    { id: "loco", src: EV + "locomotion.mp4", poster: EV + "locomotion.webp",
      zh: "行走 · 航向保持", en: "Walking with heading hold",
      czh: "13 自由度步态策略，直行并保持航向。",
      cen: "A 13-DoF gait policy maintains heading in MuJoCo." },
    { id: "vla", src: EV + "vla-grasp.mp4", poster: EV + "vla-grasp.webp",
      zh: "VLA 训练与抓取", en: "VLA training and grasp",
      czh: "SmolVLA 的训练曲线，和训练后的一次闭环抓取。",
      cen: "Grasp training log and grasp rollout of the vision-language-action model." },
    { id: "semantic", src: EV + "semantic-map.mp4", poster: EV + "semantic-map.webp",
      zh: "语义地图构建", en: "Semantic map construction",
      czh: "家具区 RGB-D 关键帧逐帧累积成点云，按物体实例着色。",
      cen: "Point cloud accumulated from RGB-D keyframes in the furniture area, coloured per object instance." },
    { id: "room", src: "./environment/simulation-tour.mp4", preview: EV + "room-tour-preview.mp4", poster: "assets/lab/hall.webp",
      zh: "实验室导览", en: "Lab tour",
      czh: "从取物桌到交接区，通过八个 Blender 机位观察实验室布局。",
      cen: "Explore the simulated lab from eight Blender camera positions, including the pickup desk and handover area." }
  ];

  /* ---------- VLA training trace (real log, supplied by assets/evidence/training-trace.js) ---------- */
  const readTrace = () => {
    const src = window.roboTrainingTrace;
    const raw = src && Array.isArray(src.points) ? src.points : [];
    const out = [];
    for (const p of raw) {
      const step = Array.isArray(p) ? p[0] : p && p.step;
      const loss = Array.isArray(p) ? p[1] : p && p.loss;
      if (Number.isFinite(step) && Number.isFinite(loss)) out.push([step, loss]);
    }
    out.sort((a, b) => a[0] - b[0]);
    return out;
  };
  const fmtLoss = (v) => {
    const a = Math.abs(v);
    if (a >= 100) return v.toFixed(1);
    if (a >= 1) return v.toFixed(3);
    return v.toPrecision(3);
  };
  const fmtStep = (v) => Math.round(v).toLocaleString("en-US");

  function buildChart(host) {
    const pts = readTrace();
    const W = 640, H = 260, PL = 52, PR = 16, PT = 16, PB = 30;
    const wrap = el("div", "ev-chart");
    host.append(wrap);
    if (pts.length < 2) {
      wrap.append(bilingual(el("p", "ev-chart-empty"),
        "未载入训练轨迹（assets/evidence/training-trace.js）。此处不显示推测数值。",
        "No training trace is loaded (assets/evidence/training-trace.js). No speculative numbers are shown here."));
      return { empty: true, stop() {}, refresh() {} };
    }
    const x0 = pts[0][0], x1 = pts[pts.length - 1][0];
    let lo = Infinity, hi = -Infinity;
    for (const p of pts) { if (p[1] < lo) lo = p[1]; if (p[1] > hi) hi = p[1]; }
    if (hi === lo) { hi = lo + 1; }
    const padY = (hi - lo) * 0.08;
    const yLo = lo - padY, yHi = hi + padY;
    const sx = (s) => PL + ((s - x0) / (x1 - x0 || 1)) * (W - PL - PR);
    const sy = (v) => H - PB - ((v - yLo) / (yHi - yLo)) * (H - PT - PB);
    const px = pts.map((p) => [sx(p[0]), sy(p[1])]);
    const d = (() => {
      let s = "M" + px[0][0].toFixed(2) + " " + px[0][1].toFixed(2);
      for (let i = 1; i < px.length; i++) {
        const p = px[i - 1], c = px[i];
        const mx = ((p[0] + c[0]) / 2).toFixed(2), my = ((p[1] + c[1]) / 2).toFixed(2);
        s += " Q" + p[0].toFixed(2) + " " + p[1].toFixed(2) + " " + mx + " " + my;
      }
      const last = px[px.length - 1];
      return s + " L" + last[0].toFixed(2) + " " + last[1].toFixed(2);
    })();

    const svg = svgEl("svg", { class: "ev-chart-svg", viewBox: "0 0 " + W + " " + H, role: "img" });
    const clipId = "ev-clip-" + Math.random().toString(36).slice(2, 8);
    const defs = svgEl("defs");
    const clip = svgEl("clipPath", { id: clipId });
    const clipRect = svgEl("rect", { x: 0, y: 0, width: 0, height: H });
    clip.append(clipRect);
    defs.append(clip);
    svg.append(defs);
    svg.append(svgEl("line", { class: "ev-chart-axis", x1: PL, y1: H - PB, x2: W - PR, y2: H - PB }));
    svg.append(svgEl("line", { class: "ev-chart-axis", x1: PL, y1: PT, x2: PL, y2: H - PB }));
    const tick = (x, y, text, anchor) => {
      const t = svgEl("text", { class: "ev-chart-tick", x: x, y: y, "text-anchor": anchor || "start" });
      t.textContent = text;
      svg.append(t);
    };
    tick(PL - 6, sy(lo) + 4, fmtLoss(lo), "end");
    tick(PL - 6, sy((lo + hi) / 2) + 4, fmtLoss((lo + hi) / 2), "end");
    tick(PL - 6, sy(hi) + 4, fmtLoss(hi), "end");
    tick(PL, H - PB + 16, fmtStep(x0), "start");
    tick((PL + W - PR) / 2, H - PB + 16, fmtStep((x0 + x1) / 2), "middle");
    tick(W - PR, H - PB + 16, fmtStep(x1), "end");
    svg.append(svgEl("path", { class: "ev-chart-line ev-chart-line--ghost", d: d }));
    const live = svgEl("path", { class: "ev-chart-line", d: d, "clip-path": "url(#" + clipId + ")" });
    svg.append(live);
    const dot = svgEl("circle", { class: "ev-chart-dot", r: 4, cx: px[0][0], cy: px[0][1] });
    svg.append(dot);
    wrap.append(svg);

    const read = el("div", "ev-chart-read");
    const readStep = el("span", "ev-chart-read-step");
    const readLoss = el("span", "ev-chart-read-loss");
    read.append(readStep, readLoss);
    const ctrl = el("div", "ev-chart-ctrl");
    const bPlay = bilingual(el("button", "ev-btn", { type: "button", "aria-pressed": "false" }), "播放", "Play");
    const range = el("input", "ev-chart-range", { type: "range", min: "0", max: String(pts.length - 1), step: "1", value: "0", "aria-label": "training step" });
    ctrl.append(bPlay, range);
    wrap.append(read, ctrl);

    let idx = 0, raf = 0, last = 0, playing = false;
    const paint = () => {
      const p = pts[idx];
      const x = px[idx][0];
      clipRect.setAttribute("width", String(Math.max(0, x)));
      dot.setAttribute("cx", x.toFixed(2));
      dot.setAttribute("cy", px[idx][1].toFixed(2));
      readStep.textContent = "step " + fmtStep(p[0]);
      readLoss.textContent = "loss " + fmtLoss(p[1]);
      range.value = String(idx);
    };
    const stop = () => {
      playing = false;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      bPlay.setAttribute("aria-pressed", "false");
      bPlay.textContent = pick("播放", "Play");
    };
    const frame = (t) => {
      if (!playing) return;
      if (!last) last = t;
      const per = Math.max(1, Math.round(pts.length / 420)); // ~7 s for a full sweep
      if (t - last >= 16) {
        last = t;
        idx = Math.min(pts.length - 1, idx + per);
        paint();
        if (idx >= pts.length - 1) { stop(); return; }
      }
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (playing) return;
      if (idx >= pts.length - 1) idx = 0;
      playing = true; last = 0;
      bPlay.setAttribute("aria-pressed", "true");
      bPlay.textContent = pick("暂停", "Pause");
      raf = requestAnimationFrame(frame);
    };
    bPlay.addEventListener("click", () => { if (playing) stop(); else start(); });
    range.addEventListener("input", () => { stop(); idx = Math.max(0, Math.min(pts.length - 1, Number(range.value) || 0)); paint(); });
    paint();
    return {
      empty: false,
      stop,
      refresh() { readStep.textContent = "step " + fmtStep(pts[idx][0]); readLoss.textContent = "loss " + fmtLoss(pts[idx][1]); bPlay.textContent = playing ? pick("暂停", "Pause") : pick("播放", "Play"); }
    };
  }

  function mountGallery(root) {
    const grid = el("div", "ev-gal ev-root");
    const tiles = [];
    CARDS.forEach((card) => {
      const tile = el("button", "ev-tile", { type: "button", "aria-haspopup": "dialog", "data-card": card.id });
      const media = el("span", "ev-tile-media");
      const video = el("video", null, { muted: "", loop: "", playsinline: "", preload: "none", tabindex: "-1", "aria-hidden": "true" });
      video.muted = true;
      const veil = el("span", "ev-tile-veil");
      media.append(video, veil);
      const pill = el("span", "ev-tile-pill");
      pill.append(bilingual(el("span", "ev-tile-label"), card.zh, card.en));
      tile.append(media, pill);
      tile.setAttribute("aria-label", pick(card.zh, card.en));
      grid.append(tile);
      tiles.push({ tile, video, card });
    });

    /* shared expanded dialog */
    const dialog = el("dialog", "ev-dialog ev-root", { "aria-label": "gallery player" });
    const bar = el("div", "ev-dialog-bar");
    const dTitle = el("h3", "ev-dialog-title");
    const close = bilingual(el("button", "ev-dialog-close", { type: "button" }), "关闭", "Close");
    bar.append(dTitle, close);
    const tabs = el("div", "ev-dialog-tabs");
    const bLog = bilingual(el("button", "ev-btn", { type: "button", "aria-pressed": "true" }), "训练日志", "Training log");
    const bRoll = bilingual(el("button", "ev-btn", { type: "button", "aria-pressed": "false" }), "抓取回放", "Grasp rollout");
    tabs.append(bLog, bRoll);
    const stage = el("div", "ev-dialog-stage");
    const dVideo = el("video", "ev-dialog-video", { controls: "", playsinline: "", preload: "metadata" });
    const videoTag = el("div", "ev-dialog-tag");
    const trainBox = el("div", "ev-dialog-train");
    const trainTag = bilingual(el("div", "ev-dialog-tag"), "抓取训练 · SmolVLA v1", "Grasp training · SmolVLA v1");
    const chartHost = el("div", "ev-dialog-chart");
    trainBox.append(trainTag, chartHost);
    const dCap = el("p", "ev-dialog-cap");
    const dNote = el("p", "ev-dialog-note");
    stage.append(dVideo, videoTag, trainBox);
    dialog.append(bar, tabs, stage, dCap, dNote);
    root.append(grid, dialog);

    let chart = null;
    let current = null;
    let mode = "log";
    const isVla = () => !!current && current.id === "vla";
    const paintMode = () => {
      const vla = isVla();
      tabs.hidden = !vla;
      stage.dataset.mode = vla ? mode : "video";
      bLog.setAttribute("aria-pressed", String(mode === "log"));
      bRoll.setAttribute("aria-pressed", String(mode === "rollout"));
      if (vla && mode === "log") {
        pause(dVideo);
        videoTag.hidden = true;
        trainBox.hidden = false;
        if (!chart) chart = buildChart(chartHost);
        else if (chart.empty && readTrace().length >= 2) { chartHost.textContent = ""; chart = buildChart(chartHost); } // trace script may land later
        else chart.refresh();
        dNote.textContent = pick(
          "损失曲线来自 SmolVLA v1 抓取训练日志的逐步记录。",
          "The loss curve is the step-by-step log of the SmolVLA v1 grasp training run.");
      } else {
        trainBox.hidden = true;
        videoTag.hidden = false;
        videoTag.textContent = vla ? pick("联合策略 · 抓取回放", "Joint policy · grasp rollout") : pick(current.zh, current.en);
        if (vla) {
          dNote.textContent = pick(
            "该回放来自联合策略检查点，与训练日志不是同一次运行。",
            "Grasp rollout from the joint-policy checkpoint.");
        } else {
          dNote.textContent = "";
        }
        softPlay(dVideo);
      }
    };

    let opener = null;
    let replayPlaying = false;
    const syncPreview = (t) => {
      clearTimeout(t.previewTimer);
      if (!t.visible || doc.hidden || dialog.open || reduced() || replayPlaying) {
        if (t.video.hasAttribute("src")) {
          t.video.removeAttribute("src");
          t.video.load();
        }
        return;
      }
      t.previewTimer = setTimeout(() => {
        if (!t.video.hasAttribute("src")) t.video.src = t.card.preview || t.card.src.replace(".mp4", "-preview.mp4");
        play(t.video);
      }, 240);
    };
    const syncPreviews = () => tiles.forEach(syncPreview);
    const field = doc.getElementById("field-video");
    const syncField = () => {
      replayPlaying = !field.paused;
      syncPreviews();
    };
    field.addEventListener("play", syncField);
    field.addEventListener("pause", syncField);
    tiles.forEach((t) => {
      t.visible = false;
      inView(t.tile, (visible) => {
        t.visible = visible;
        if (visible && !t.video.poster) t.video.poster = t.card.poster;
        syncPreview(t);
      });
      t.tile.addEventListener("click", () => {
        field.pause();
        opener = t.tile;
        current = t.card;
        mode = "log";
        dTitle.textContent = pick(t.card.zh, t.card.en);
        dCap.textContent = pick(t.card.czh, t.card.cen);
        dVideo.poster = t.card.poster;
        if (dVideo.getAttribute("src") !== t.card.src) { dVideo.src = t.card.src; }
        if (chart) { chart.stop(); }
        paintMode();
        if (typeof dialog.showModal === "function") dialog.showModal();
        else dialog.setAttribute("open", "");
        syncPreviews();
      });
    });

    bLog.addEventListener("click", () => { mode = "log"; paintMode(); });
    bRoll.addEventListener("click", () => { mode = "rollout"; paintMode(); });

    const closeDialog = () => {
      pause(dVideo);
      if (chart) chart.stop();
      if (dialog.open && typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
    };
    close.addEventListener("click", closeDialog);
    dialog.addEventListener("click", (e) => { if (e.target === dialog) closeDialog(); });
    dialog.addEventListener("close", () => {
      pause(dVideo);
      if (chart) chart.stop();
      if (opener) opener.focus();
      syncPreviews();
    });
    doc.addEventListener("visibilitychange", () => {
      syncPreviews();
      if (doc.hidden) pause(dVideo);
    });

    window.addEventListener("languagechange", () => {
      translate(grid);
      translate(dialog);
      tiles.forEach((t) => t.tile.setAttribute("aria-label", pick(t.card.zh, t.card.en)));
      if (current) {
        dTitle.textContent = pick(current.zh, current.en);
        dCap.textContent = pick(current.czh, current.cen);
        if (dialog.open) paintMode();
      }
    });
    return grid;
  }

  /* =====================================================================
   * 2. PERCEPTION — three side-by-side media panels, clip plays in the active one
   * ===================================================================== */
  const PERCEPTION = {
    clip: EV + "refine.mp4",
    duration: 16.52,
    stages: [
      { start: 0, end: 2.6, poster: EV + "refine-0.webp",
        zh: "锁定蓝盖水瓶", en: "Lock on the blue-cap bottle",
        czh: "近景相机里找到蓝盖瓶。", cen: "The close-up camera finds the blue-cap bottle." },
      { start: 2.6, end: 7.0, poster: EV + "refine-1.webp",
        zh: "微调桌边站位", en: "Refine the stance at the table",
        czh: "贴近桌边，对正水瓶。", cen: "Step in and square up to the bottle." },
      { start: 7.0, end: 16.52, poster: EV + "refine-2.webp",
        zh: "五指握住提起", en: "Five fingers close and lift",
        czh: "五指合拢，提起。", cen: "Fingers close. Lift." }
    ]
  };

  function mountPerception(root) {
    const wrap = el("div", "ev-per ev-root");
    const row = el("div", "ev-per-row");
    const panels = PERCEPTION.stages.map((st, i) => {
      const p = el("button", "ev-panel", { type: "button", "data-active": "false", "aria-pressed": "false" });
      const media = el("span", "ev-panel-media");
      const video = el("video", null, { muted: "", playsinline: "", preload: "none", tabindex: "-1", "aria-hidden": "true" });
      video.muted = true;
      video.src = PERCEPTION.clip;
      const bar = el("span", "ev-panel-bar");
      const fill = el("i");
      bar.append(fill);
      media.append(video, bar);
      const pill = el("span", "ev-panel-pill");
      pill.append(bilingual(el("span", "ev-panel-label"), st.zh, st.en));
      p.append(media, pill);
      p.setAttribute("aria-label", pick(st.zh, st.en));
      row.append(p);
      return { node: p, video, fill, st, i };
    });
    const connector = el("div", "ev-per-connector", { "aria-hidden": "true" });
    const marks = PERCEPTION.stages.map(() => { const m = el("span"); connector.append(m); return m; });

    const ctrl = el("div", "ev-per-ctrl");
    const mkBtn = (zh, en) => bilingual(el("button", "ev-btn", { type: "button" }), zh, en);
    const bToggle = mkBtn("暂停", "Pause");
    const bNext = mkBtn("下一段", "Next");
    const bRestart = mkBtn("重新开始", "Restart");
    ctrl.append(bToggle, bNext, bRestart);

    const cap = el("p", "ev-per-cap");
    const note = bilingual(el("p", "ev-per-note"),
      "这次递水，桌边前向站位误差从 6.3 cm 降到 0.2 cm，抓取时五根手指都有接触。",
      "Same seated handover run, one continuous excerpt. Forward stance error at the table drops from 6.3 cm to 0.2 cm; all five fingers make contact.");
    wrap.append(row, connector, ctrl, cap, note);
    root.append(wrap);

    let index = 0;
    let wantsPlayback = !reduced();
    let visible = false;
    const sync = () => {
      const playing = visible && !doc.hidden && wantsPlayback;
      panels.forEach((panel, i) => {
        const active = index === i;
        panel.node.dataset.active = String(active);
        panel.node.setAttribute("aria-pressed", String(active));
        marks[i].dataset.active = String(active);
        if (active && playing) {
          panel.video.preload = "auto";
          play(panel.video);
        } else {
          pause(panel.video);
        }
        if (!active) panel.fill.style.transform = "scaleX(0)";
      });
      cap.textContent = pick(panels[index].st.czh, panels[index].st.cen);
      bToggle.dataset.zh = wantsPlayback ? "暂停" : "播放";
      bToggle.dataset.en = wantsPlayback ? "Pause" : "Play";
      bToggle.textContent = pick(bToggle.dataset.zh, bToggle.dataset.en);
    };
    const select = (newIndex) => {
      index = newIndex % panels.length;
      const p = panels[index];
      if (p.video.readyState >= 1) seek(p.video, p.st.start);
      else p.video.addEventListener("loadedmetadata", () => seek(p.video, p.st.start), { once: true });
      sync();
    };
    panels.forEach((p) => {
      p.node.addEventListener("click", () => { wantsPlayback = true; select(p.i); });
      const update = () => {
        if (p.i !== index || p.video.seeking) return;
        const span = p.st.end - p.st.start;
        const k = Math.max(0, Math.min(1, (p.video.currentTime - p.st.start) / span));
        p.fill.style.transform = "scaleX(" + k.toFixed(4) + ")";
        if (visible && wantsPlayback && (p.video.ended || p.video.currentTime >= p.st.end - 0.025)) select(index + 1);
      };
      p.video.addEventListener("timeupdate", update);
      p.video.addEventListener("ended", update);
    });
    bToggle.addEventListener("click", () => { wantsPlayback = !wantsPlayback; sync(); });
    bNext.addEventListener("click", () => select(index + 1));
    bRestart.addEventListener("click", () => { wantsPlayback = true; select(0); });
    inView(wrap, (on) => {
      visible = on;
      if (on) panels.forEach(p => { if (!p.video.poster) p.video.poster = p.st.poster; });
      sync();
    });
    doc.addEventListener("visibilitychange", sync);
    window.addEventListener("languagechange", () => {
      panels.forEach((p) => p.node.setAttribute("aria-label", pick(p.st.zh, p.st.en)));
      sync();
    });
    sync();
    return wrap;
  }

  /* =====================================================================
   * 3. HARDWARE — feeds left, real G1 + Inspire FTP model centre, slim labels right
   * ===================================================================== */
  const SENSORS = [
    { id: "head", anchor: "head", focus: "head", feed: EV + "feed-head.mp4", poster: EV + "feed-head.webp",
      zh: "头部 D435i", en: "Head D435i", fzh: "机载彩色画面 · 头部", fen: "Onboard RGB · head" },
    { id: "wrist", anchor: "wrist", focus: "hand", feed: EV + "feed-wrist.mp4", poster: EV + "feed-wrist.webp",
      zh: "腕部 D435i", en: "Wrist D435i", fzh: "机载彩色画面 · 腕部", fen: "Onboard RGB · wrist" },
    { id: "chest", anchor: "chest", focus: "chest", feed: EV + "feed-depth.mp4", poster: EV + "feed-depth.webp",
      zh: "胸部 D455", en: "Chest D455", fzh: "深度画面 · 胸部", fen: "Depth · chest" }
  ];
  const FTP = { id: "ftp", anchor: "hand", focus: "hand", zh: "Inspire FTP 手", en: "Inspire FTP hand", fzh: "五指 · 触觉阵列", fen: "Five fingers · tactile array" };
  const LABELS = [SENSORS[0], SENSORS[2], SENSORS[1], FTP];
  /* Calibrated static fallback, only used before any projected anchor is available and never after a manual move. */
  const CALIBRATED = {
    body: { head: [50, 14], chest: [47, 31], wrist: [63, 47], hand: [66, 53] },
    chest: { chest: [50, 50] },
    head: { head: [50, 52], chest: [48, 92] },
    hand: { wrist: [42, 62], hand: [55, 44] }
  };

  function mountHardware(root) {
    const wrap = el("div", "ev-hw ev-root");

    /* left: two small input feeds */
    const feeds = el("div", "ev-hw-feeds");
    const mkFeed = () => {
      const box = el("figure", "ev-feed");
      const video = el("video", null, { muted: "", loop: "", playsinline: "", preload: "none" });
      video.muted = true;
      const cap = el("figcaption", "ev-feed-cap");
      box.append(video, cap);
      return { box, video, cap };
    };
    const slotA = mkFeed();
    const slotB = mkFeed();
    feeds.append(slotA.box, slotB.box);

    /* centre: real model */
    const view = el("div", "ev-hw-view", { "data-state": "idle" });
    const canvas = el("canvas", null, { tabindex: "0", "aria-label": "G1 model, drag to orbit" });
    const fallback = el("img", "ev-hw-fallback", { alt: "G1 humanoid with Inspire FTP hands", loading: "lazy", decoding: "async" });
    const status = el("div", "ev-hw-status");
    view.append(fallback, canvas, status);

    /* right: slim focus + sensor labels */
    const right = el("div", "ev-hw-right");
    const tourButton = el("button", "ev-btn ev-hw-tour", {type:"button"});
    const gFocus = el("div", "ev-hw-group");
    const focusBtns = [["body", "整机", "Whole body"], ["head", "头部", "Head"], ["hand", "右手", "Right hand"]].map(([k, zh, en]) => {
      const b = bilingual(el("button", "ev-btn", { type: "button", "aria-pressed": "false" }), zh, en);
      b.dataset.focus = k;
      gFocus.append(b);
      return b;
    });
    const list = el("div", "ev-hw-labels");
    const labelBtns = LABELS.map((s) => {
      const b = el("button", "ev-hw-label", { type: "button", "aria-pressed": "false" });
      b.dataset.sensor = s.id;
      b.append(bilingual(el("b"), s.zh, s.en));
      const sub = el("span");
      sub.dataset.zh = s.fzh; sub.dataset.en = s.fen;
      sub.textContent = pick(s.fzh, s.fen);
      b.append(sub);
      list.append(b);
      return b;
    });
    const bReset = bilingual(el("button", "ev-btn ev-hw-reset", { type: "button" }), "重置视角", "Reset view");
    right.append(gFocus, list, bReset, tourButton);

    /* leaders: one SVG over the whole block, attributes only (no DOM rebuild per frame) */
    const overlay = svgEl("svg", { class: "ev-hw-overlay", "aria-hidden": "true" });
    const leads = LABELS.map((s) => {
      const path = svgEl("path", { class: "ev-hw-lead" });
      const ring = svgEl("circle", { class: "ev-hw-dot-ring", r: 5 });
      const dot = svgEl("circle", { class: "ev-hw-dot", r: 2.2 });
      overlay.append(path, ring, dot);
      return { s, path, ring, dot, shown: false };
    });
    wrap.append(feeds, view, right, overlay);
    root.append(wrap);

    let focusName = "body";
    let sensorId = "head";   // which input feed is primary
    let labelId = "head";    // which model label is highlighted
    let api = null;
    let loading = null;
    let visible = false;
    let userMoved = false;
    let dragging = false;
    let wheelTimer = 0;
    let proj = null;      // latest projected anchors from the viewer, normalised [x,y]
    let liveProj = false; // true once real geometry projection is available
    let raf = 0;
    const setStatus = (zh, en) => { status.dataset.zh = zh; status.dataset.en = en; status.textContent = pick(zh, en); };

    const readProjected = () => {
      if (!api || typeof api.projectAnchor !== "function") return false;
      let any = false;
      const next = {};
      for (const s of LABELS) {
        try {
          const v = api.projectAnchor(s.anchor);
          if (v && Number.isFinite(v[0]) && Number.isFinite(v[1])) { next[s.anchor] = [v[0] * 100, v[1] * 100]; any = true; }
        } catch (e) {}
      }
      if (any) { proj = Object.assign(proj || {}, next); liveProj = true; }
      return any;
    };
    const anchorFor = (s) => {
      if (liveProj && proj && proj[s.anchor]) return proj[s.anchor];
      const set = CALIBRATED[focusName] || CALIBRATED.body;
      return set[s.anchor] || null;
    };
    const paintLeads = () => {
      raf = 0;
      if (!overlay.isConnected) return;
      const wRect = wrap.getBoundingClientRect();
      const vRect = view.getBoundingClientRect();
      const hide = dragging || (userMoved && !liveProj);
      overlay.dataset.hidden = String(hide);
      leads.forEach((L, i) => {
        const a = anchorFor(L.s);
        const lab = labelBtns[i];
        L.path.classList.toggle("ev-hw-current", L.s.id === labelId);
        L.dot.classList.toggle("ev-hw-current", L.s.id === labelId);
        L.ring.classList.toggle("ev-hw-current", L.s.id === labelId);
        if (!a || !lab || a.some(n => n < 0 || n > 100) || (focusName === "hand" && L.s.anchor !== "hand" && L.s.anchor !== "wrist")) { L.path.setAttribute("d", ""); L.ring.setAttribute("r", "0"); L.dot.setAttribute("r", "0"); return; }
        const ax = vRect.left - wRect.left + (a[0] / 100) * vRect.width;
        const ay = vRect.top - wRect.top + (a[1] / 100) * vRect.height;
        const r = lab.getBoundingClientRect();
        const tx = r.left - wRect.left;
        const ty = r.top - wRect.top + r.height / 2;
        L.path.setAttribute("d", "M" + tx.toFixed(1) + " " + ty.toFixed(1) + " C " + (tx - 24).toFixed(1) + " " + ty.toFixed(1) + ", " + (ax + 22).toFixed(1) + " " + ay.toFixed(1) + ", " + ax.toFixed(1) + " " + ay.toFixed(1));
        L.ring.setAttribute("cx", ax.toFixed(1)); L.ring.setAttribute("cy", ay.toFixed(1)); L.ring.setAttribute("r", "5");
        L.dot.setAttribute("cx", ax.toFixed(1)); L.dot.setAttribute("cy", ay.toFixed(1)); L.dot.setAttribute("r", "2.2");
      });
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(paintLeads); };

    /* real geometry projection from the renderer */
    canvas.addEventListener("robo-projection", (e) => {
      const d = e && e.detail;
      if (!d) return;
      const next = {};
      for (const s of LABELS) {
        const v = d[s.anchor];
        if (v && Number.isFinite(v[0]) && Number.isFinite(v[1])) next[s.anchor] = [v[0] * 100, v[1] * 100];
      }
      if (!Object.keys(next).length) return;
      proj = Object.assign(proj || {}, next);
      liveProj = true;
      if (!dragging) queue();
    });

    /* manual orbit: hide leaders while the camera is being moved by hand */
    const moved = () => { userMoved = true; queue(); };
    canvas.addEventListener("pointerdown", () => { dragging = true; moved(); });
    const release = () => { dragging = false; queue(); };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("pointerleave", () => { if (dragging) release(); });
    canvas.addEventListener("wheel", () => { moved(); clearTimeout(wheelTimer); wheelTimer = setTimeout(queue, 260); }, { passive: true });
    canvas.addEventListener("keydown", (e) => { if (/^(Arrow|Page|Home|End)/.test(e.key) || e.key === "+" || e.key === "-") moved(); });
    window.addEventListener("resize", queue);

    const paintFeeds = () => {
      if (!visible && !slotA.video.getAttribute("src")) return;
      const a = SENSORS.find((x) => x.id === sensorId) || SENSORS[0];
      const b = sensorId === "chest" ? SENSORS[0] : SENSORS[2];
      [[slotA, a], [slotB, b]].forEach(([slot, s]) => {
        if (slot.video.getAttribute("src") !== s.feed) { slot.video.src = s.feed; slot.video.poster = s.poster; try { slot.video.load(); } catch (e) {} }
        slot.cap.dataset.zh = s.fzh; slot.cap.dataset.en = s.fen;
        slot.cap.textContent = pick(s.fzh, s.fen);
        slot.box.dataset.active = String(s.id === sensorId);
        if (visible && !doc.hidden) softPlay(slot.video); else pause(slot.video);
      });
      labelBtns.forEach((b2) => b2.setAttribute("aria-pressed", String(b2.dataset.sensor === labelId)));
      focusBtns.forEach((b2) => b2.setAttribute("aria-pressed", String(b2.dataset.focus === focusName)));
    };

    const syncVisible = () => { if (api) api.setVisible(visible && !doc.hidden); };

    const loadViewer = () => {
      if (loading) return loading;
      loading = new Promise((resolve, reject) => {
        if (!canvas.isConnected) { reject(new Error("fallback")); return; }
        const probe = doc.createElement("canvas");
        let gl = null;
        try { gl = probe.getContext("webgl2") || probe.getContext("webgl"); } catch (e) { gl = null; }
        if (!gl) { reject(new Error("webgl")); return; }
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        const boot = () => {
          if (typeof window.createRoboInstrument !== "function") { reject(new Error("api")); return; }
          window.createRoboInstrument(canvas).then(resolve, reject);
        };
        if (typeof window.createRoboInstrument === "function") { boot(); return; }
        const s = el("script", null, { src: "assets/instrument/g1-viewer.js?v=d455-mount", defer: "" });
        s.onload = boot;
        s.onerror = () => reject(new Error("script"));
        doc.head.append(s);
      });
      return loading;
    };

    const settle = () => { readProjected(); queue(); setTimeout(() => { readProjected(); queue(); }, 420); setTimeout(() => { readProjected(); queue(); }, 900); };

    const activate = async (wantFocus) => {
      if (wantFocus) focusName = wantFocus;
      const still = focusName === "chest" ? "assets/instrument/d455-mount.webp" : "assets/instrument/g1-poster.png";
      if (fallback.getAttribute("src") !== still) fallback.src = still;
      fallback.alt = focusName === "chest" ? "RealSense D455 · G1" : "G1 · Inspire FTP";
      paintFeeds();
      if (view.dataset.state === "fallback") return;
      if (api) { userMoved = false; api.focus(focusName); settle(); return; }
      if (view.dataset.state === "loading" || view.dataset.state === "ready") return;
      view.dataset.state = "loading";
      setStatus("正在载入 G1 模型…", "Loading the G1 model…");
      try {
        api = await loadViewer();
        view.dataset.state = "ready";
        setStatus("拖动环视 · 方向键转动 · 滚轮缩放", "Drag to orbit · arrow keys rotate · scroll to zoom");
        userMoved = false;
        api.focus(focusName);
        syncVisible();
        settle();
      } catch (err) {
        api = null; loading = null;
        view.dataset.state = "fallback";
        canvas.remove();
        overlay.remove();
        setStatus("此设备无法启用 WebGL，显示静态渲染图。", "WebGL is unavailable here, so a static render is shown.");
      }
    };

    const pickSensor = (id) => {
      const s = LABELS.find((x) => x.id === id);
      if (!s) return;
      labelId = id;
      if (SENSORS.some((x) => x.id === id)) sensorId = id;
      activate(s.focus);
    };
    let tour = !reduced();
    let tourTimer = 0;
    function scheduleTour() {
      clearTimeout(tourTimer);
      tourButton.textContent = tour ? pick("暂停轮播", "Pause tour") : pick("轮播部件", "Tour components");
      tourButton.setAttribute("aria-pressed", String(tour));
      if (!tour || !visible || doc.hidden || view.dataset.state === "fallback") return;
      tourTimer = setTimeout(() => {
        const at = LABELS.findIndex(x => x.id === labelId);
        labelId = LABELS[(at + 1) % LABELS.length].id;
        sensorId = labelId === "ftp" ? "wrist" : labelId;
        paintFeeds(); queue(); scheduleTour();
      }, 3600);
    }
    function stopTour() { tour = false; scheduleTour(); }
    tourButton.addEventListener("click", () => {
      tour = !tour;
      if (tour) activate("body");
      scheduleTour();
    });
    wrap.addEventListener("pointerdown", event => {
      if (!tourButton.contains(event.target)) stopTour();
    });
    canvas.addEventListener("wheel", stopTour, {passive:true});
    canvas.addEventListener("keydown", stopTour);
    const FOCUS_LABEL = { body: "chest", head: "head", hand: "ftp" };
    focusBtns.forEach((b) => b.addEventListener("click", () => {
      focusName = b.dataset.focus;
      labelId = FOCUS_LABEL[focusName] || labelId;
      if (SENSORS.some((x) => x.id === labelId)) sensorId = labelId;
      activate(focusName);
    }));
    labelBtns.forEach((b) => b.addEventListener("click", () => pickSensor(b.dataset.sensor)));
    bReset.addEventListener("click", () => { userMoved = false; if (api) { api.reset(); settle(); } else queue(); });

    const focusHand = () => {
      stopTour();
      labelId = "ftp";
      sensorId = "wrist";
      activate("hand");
      view.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "center" });
    };
    window.addEventListener("robo-focus-hand", focusHand);
    try {
      const q = new URLSearchParams(window.location.search);
      if (q.get("inspect") === "hand") focusHand();
      if (q.get("inspect") === "chest") {
        stopTour();
        pickSensor("chest");
        view.scrollIntoView({ behavior: "instant", block: "center" });
      }
    } catch (e) {}

    /* offscreen stays idle: nothing loads or plays until the block is on screen */
    inView(wrap, (on) => {
      visible = on;
      scheduleTour();
      syncVisible();
      if (on) { if (view.dataset.state === "idle") activate(null); else queue(); }
      paintFeeds();
    }, "0px");
    doc.addEventListener("visibilitychange", () => { syncVisible(); paintFeeds(); scheduleTour(); });
    window.addEventListener("languagechange", () => { translate(wrap); paintFeeds(); queue(); scheduleTour(); });
    paintFeeds();
    queue();
    return wrap;
  }

  /* ---------- boot ---------- */
  function boot() {
    const g = doc.getElementById("gallery-content");
    const p = doc.getElementById("perception-content");
    const h = doc.getElementById("hardware-content");
    if (g && !g.querySelector(".ev-gal")) mountGallery(g);
    if (p && !p.querySelector(".ev-per")) mountPerception(p);
    if (h && !h.querySelector(".ev-hw")) mountHardware(h);
    translate(doc.body || doc); // local re-render only; never calls roboTranslate()
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
