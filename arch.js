/* arch.js — scheduling illustration of the RoboAgent onboard stack.
   Renders into #stack-content. No network calls and no fabricated numbers:
   the timeline is a scripted pacing of the project's own software hierarchy,
   the gait strip in lane B is a recorded pose sequence, and the curves in
   lane C are the recorded joint trace supplied in window.roboStrideTrace. */
(() => {
  "use strict";
  const host = document.getElementById("stack-content");
  if (!host || host.dataset.archReady) return;
  host.dataset.archReady = "1";

  const SVGNS = "http://www.w3.org/2000/svg";
  const XLINK = "http://www.w3.org/1999/xlink";
  const T = 20;            // seconds of timeline per cycle at 1x (illustrative pacing only)
  const SNAP_T = 17.8;     // reduced-motion snapshot: every lane carries substance
  const REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  const TRACE = (() => {
    const d = window.roboStrideTrace;
    if (!d || !Array.isArray(d.series) || !(d.duration > 0)) return null;
    const series = d.series.filter((s) => s && Array.isArray(s.values) && s.values.length > 1);
    return series.length ? { series: series, duration: Number(d.duration) } : null;
  })();
  const POSES = [0, 1, 2, 3, 4, 5].map((i) => "assets/evidence/stride-" + i + ".webp");
  const JOINT_COLORS = ["#2997ff", "#7cc4ff", "#2ee6c8", "#ffb020", "#ff7a9c", "#b79cff"];

  /* ---------- software hierarchy ---------- */
  const LANES = [
    { k: "A", c: "var(--arch-a)", zh: "上层智能体", en: "Upper agent", kzh: "上层", ken: "Upper", p: "Kimi · Planner", nz: "", ne: "" },
    { k: "B", c: "var(--arch-b)", zh: "中层执行", en: "Middle execution", kzh: "中层", ken: "Middle", p: "Map · Navigation · VLA", nz: "", ne: "" },
    { k: "C", c: "var(--arch-c)", zh: "底层控制", en: "Lower control", kzh: "底层", ken: "Lower", p: "SuperLocoV3", nz: "50 Hz · 姿态与指令监控", ne: "50 Hz · safety watchdog" },
  ];
  const STEPS = [
    /* A · Agent_system / upper_agent */
    { l: 0, t0: 0, t1: 2.8, zh: "匹配任务模板", en: "Instruction template", szh: "通用指令 → 任务槽位", sen: "generic prompt → task slots", kzh: "模板", ken: "Template" },
    { l: 0, t0: 2.8, t1: 6.0, zh: "关键词匹配 / Kimi 解析", en: "Keyword fast path / Kimi parse", szh: "识别目标、来源与接收者", sen: "resolve object, source and recipient", kzh: "快路径 | Kimi", ken: "Keyword | Kimi" },
    { l: 0, t0: 6.0, t1: 9.0, zh: "技能派发", en: "Skill dispatch", szh: "skill(args, state) 统一接口", sen: "skill(args, state) uniform API", kzh: "派发", ken: "Dispatch" },
    { l: 0, t0: 9.0, t1: 18.6, zh: "等待执行 · 监听状态", en: "Await execution · monitor", szh: "技能状态与证据回传", sen: "skill status & evidence", kzh: "监听", ken: "Monitor" },
    { l: 0, t0: 18.6, t1: 20, zh: "重试与最终反馈", en: "Retries & final feedback", szh: "证据不足 → 重试，否则完成", sen: "evidence → retry, else done", kzh: "重试 / 反馈", ken: "Retry / feedback" },
    /* B · middle_execution */
    { l: 1, t0: 9.0, t1: 11.2, zh: "语义地图与感知", en: "Semantic map & perception", szh: "检测 · 分割 · 深度", sen: "detection · segmentation · depth", kzh: "语义地图", ken: "Semantic map" },
    { l: 1, t0: 11.2, t1: 13.2, zh: "有效交互位姿", en: "Valid interaction stance", szh: "可达 · 无遮挡 · 朝向", sen: "reachable · clear · facing", kzh: "交互位姿", ken: "Stance" },
    { l: 1, t0: 13.2, t1: 15.6, zh: "Nav2 / 强化学习导航", en: "Nav2 or learned RL nav", szh: "把机器人送到目标附近", sen: "drive the robot near the goal", kzh: "Nav2 | RL", ken: "Nav2 | RL" },
    { l: 1, t0: 15.6, t1: 17.0, zh: "视觉伺服", en: "Visual servo", szh: "掩膜特征闭环修正", sen: "closed loop on mask features", kzh: "视觉伺服", ken: "Visual servo" },
    { l: 1, t0: 17.0, t1: 18.6, zh: "SmolVLA 抓取 / 递送技能", en: "SmolVLA grasp / handover skill", szh: "从机载图像生成手臂与手指动作", sen: "onboard images → arm and finger actions", kzh: "SmolVLA", ken: "SmolVLA" },
    { l: 1, t0: 18.6, t1: 20, zh: "证据回传", en: "Report evidence", szh: "观测与结果交给上层", sen: "observations & result to upper", kzh: "证据", ken: "Evidence" },
    /* C · lower_control */
    { l: 2, t0: 13.2, t1: 17.0, zh: "速度指令接入", en: "Velocity command in", szh: "中层导航 / 伺服速度 → 步态", sen: "middle nav / servo speed → gait", kzh: "速度指令", ken: "Velocity cmd" },
    { l: 2, t0: 17.0, t1: 18.6, zh: "切换手臂控制权", en: "Arm mux", szh: "SmolVLA 技能 → 手臂通道", sen: "SmolVLA skill → arm channel", kzh: "手臂控制权", ken: "Arm mux" },
  ];
  STEPS.forEach((s) => { s.mid = (s.t0 + s.t1) / 2; });
  const IDLE = [null, { zh: "等待技能派发", en: "Awaiting dispatch", szh: "A 派发后开始执行", sen: "starts once A dispatches" }, null];
  const BASE = { zh: "SuperLocoV3 连续步态", en: "SuperLocoV3 continuous gait", szh: "50 Hz · 关节目标输出", sen: "50 Hz · joint targets out" };
  const CONS = [
    { t: 9.0, kind: "down", from: 0, to: 1, c: "var(--arch-b)", zh: "派发", en: "dispatch" },
    { t: 17.0, kind: "down", from: 1, to: 2, c: "var(--arch-c)", zh: "调用", en: "invoke" },
    { t: 18.6, kind: "back", from: 2, to: 0, c: "var(--arch-a)", zh: "证据", en: "evidence" },
  ];
  const PROMPT = { zh: "读取场景，安排下一步", en: "Plan the next step" };

  const isEn = () => (document.documentElement.lang || "").toLowerCase().startsWith("en");
  const el = (tag, cls, attrs) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  };
  const svg = (tag, attrs) => {
    const n = document.createElementNS(SVGNS, tag);
    if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  };
  const bi = (node, zh, en) => { node.dataset.zh = zh; node.dataset.en = en; return node; };
  const estW = (s, fs) => {
    let w = 0;
    for (const ch of s) w += ch.charCodeAt(0) > 0x2e80 ? fs : fs * 0.56;
    return Math.ceil(w);
  };

  /* ---------- markup ---------- */
  const root = el("div", "arch");
  root.innerHTML = [
    '<div class="arch-grid">',
    '  <div class="arch-rail">',
    '    <form class="arch-prompt" novalidate>',
    '      <div class="arch-prompt-row">',
    '        <input class="arch-input" type="text" autocomplete="off" spellcheck="false" maxlength="60">',
    '        <button class="arch-go" type="submit"></button>',
    '      </div>',
    '    </form>',
    '    <p class="arch-note" data-zh="调度示意" data-en="Scheduling example"></p>',
    '    <figure class="arch-tile arch-tile--rgb"><div class="arch-tile-in"><img src="assets/evidence/stack-rgb.webp" alt="" decoding="async"></div><figcaption><i></i><span data-zh="桌面观察 · RGB" data-en="Tabletop observation · RGB"></span></figcaption></figure>',
    '    <figure class="arch-tile arch-tile--depth"><div class="arch-tile-in"><img src="assets/evidence/stack-depth.webp" alt="" decoding="async"></div><figcaption><i></i><span data-zh="桌面观察 · 深度" data-en="Tabletop observation · depth"></span></figcaption></figure>',
    '  </div>',
    '  <div class="arch-main">',
    '    <div class="arch-stage"><svg class="arch-svg" role="img" aria-hidden="true"></svg></div>',
    '    <div class="arch-ctrl">',
    '      <div class="arch-ctrl-g">',
    '        <button class="arch-icon arch-play" type="button" aria-pressed="false"><svg class="i-pause" viewBox="0 0 14 14" aria-hidden="true"><rect x="3" y="2.5" width="2.6" height="9" rx=".8" fill="currentColor"></rect><rect x="8.4" y="2.5" width="2.6" height="9" rx=".8" fill="currentColor"></rect></svg><svg class="i-play" viewBox="0 0 14 14" aria-hidden="true"><path d="M4.2 2.6v8.8a.5.5 0 0 0 .76.43l7-4.4a.5.5 0 0 0 0-.86l-7-4.4a.5.5 0 0 0-.76.43Z" fill="currentColor"></path></svg></button>',
    '        <button class="arch-icon arch-restart" type="button"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.6 7a4.4 4.4 0 1 0 1.5-3.3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"></path><path d="M2.2 1.9v3.3h3.3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></path></svg></button>',
    '        <div class="arch-seg arch-speed" role="group"><button type="button" data-speed="1" aria-pressed="true">1×</button><button type="button" data-speed="0.25" aria-pressed="false">¼×</button></div>',
    '      </div>',
    '      <input class="arch-scrub" type="range" min="0" max="1000" step="1" value="0">',
    '      <ul class="arch-key"><li><i class="arch-sw arch-sw--past"></i><span data-zh="已执行" data-en="Executed"></span></li><li><i class="arch-sw arch-sw--now"></i><span data-zh="当前" data-en="Now"></span></li><li><i class="arch-sw arch-sw--plan"></i><span data-zh="计划" data-en="Planned"></span></li></ul>',
    '    </div>',
    '  </div>',
    '</div>',
    '<p class="arch-sr arch-read" aria-live="polite" aria-atomic="true"></p>',
    '<p class="arch-sr arch-desc"></p>',
  ].join("\n");
  host.appendChild(root);

  const $ = (s) => root.querySelector(s);
  const svgEl = $(".arch-svg");
  const input = $(".arch-input");
  const goBtn = $(".arch-go");
  const playBtn = $(".arch-play");
  const restartBtn = $(".arch-restart");
  const scrub = $(".arch-scrub");
  const speedBtns = Array.from(root.querySelectorAll(".arch-speed button"));
  const tileRgb = $(".arch-tile--rgb"), tileDepth = $(".arch-tile--depth");
  const readEl = $(".arch-read");
  const desc = $(".arch-desc");

  /* ---------- geometry ---------- */
  const GEO = {
    d: { W: 1000, G: 172, NOW: 664, PX: 96, axis: 30, top: [52, 152, 348], h: [96, 190, 160], H: 516, chipH: 24, fsT: 12.5, fsM: 11, poseH: 92, poseStep: 60, plotH: 78 },
    c: { W: 440, G: 96, NOW: 300, PX: 62, axis: 26, top: [42, 148, 338], h: [100, 184, 170], H: 514, chipH: 26, fsT: 14, fsM: 12, poseH: 80, poseStep: 42, plotH: 82 },
  };
  let g = GEO.d, compact = false, m = null;
  const refs = { lanes: [], steps: [], cons: [], ticks: [], poses: [], copies: [], dots: [], present: [], nL: 8, poseOk: false, poseReady: false };

  function metrics() {
    const c = compact;
    const rail = [g.top[0] + (c ? 70 : 62), g.top[1] + (c ? 56 : 52), g.top[2] + (c ? 52 : 46)];
    return {
      rail: rail,
      lab: [rail[0] + (c ? 19 : 16), rail[1] + (c ? 19 : 16), rail[2] + (c ? 19 : 16)],
      aChip: g.top[0] + 8,
      aSub: g.top[0] + (c ? 52 : 46),
      bT: g.top[1] + (c ? 18 : 16), bS: g.top[1] + (c ? 36 : 32),
      cT: g.top[2] + (c ? 18 : 16), cS: g.top[2] + (c ? 36 : 32),
      stripY: rail[1] + 22,
      capY: rail[1] + 22 + g.poseH + (c ? 15 : 14),
      plotY: rail[2] + 9,
      legendY: rail[2] + 9 + g.plotH + (c ? 17 : 16),
    };
  }

  function buildScene() {
    svgEl.textContent = "";
    refs.lanes = []; refs.steps = []; refs.cons = []; refs.ticks = []; refs.poses = []; refs.copies = []; refs.dots = []; refs.present = [];
    m = metrics();
    svgEl.setAttribute("viewBox", "0 0 " + g.W + " " + g.H);
    const defs = svg("defs");
    defs.innerHTML =
      '<linearGradient id="arch-ml" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#000"></stop><stop offset="1" stop-color="#fff"></stop></linearGradient>' +
      '<linearGradient id="arch-mf" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff"></stop><stop offset="1" stop-color="#8f8f8f"></stop></linearGradient>' +
      '<linearGradient id="arch-mr" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#8f8f8f"></stop><stop offset="1" stop-color="#000"></stop></linearGradient>' +
      '<linearGradient id="arch-nowband" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"></stop><stop offset=".5" stop-color="#fff" stop-opacity=".09"></stop><stop offset="1" stop-color="#fff" stop-opacity="0"></stop></linearGradient>' +
      '<filter id="arch-glow" x="-20%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="4" result="b"></feGaussianBlur><feMerge><feMergeNode in="b"></feMergeNode><feMergeNode in="SourceGraphic"></feMergeNode></filter>' +
      /* past bright · future dimmed */
      '<mask id="arch-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="' + g.W + '" height="' + g.H + '">' +
      '<rect x="0" y="0" width="' + g.G + '" height="' + g.H + '" fill="#000"></rect>' +
      '<rect x="' + g.G + '" y="0" width="56" height="' + g.H + '" fill="url(#arch-ml)"></rect>' +
      '<rect x="' + (g.G + 56) + '" y="0" width="' + (g.NOW - g.G - 56) + '" height="' + g.H + '" fill="#fff"></rect>' +
      '<rect x="' + g.NOW + '" y="0" width="' + (g.W - g.NOW) + '" height="' + g.H + '" fill="#8f8f8f"></rect>' +
      '<rect x="' + g.NOW + '" y="0" width="44" height="' + g.H + '" fill="url(#arch-mf)"></rect>' +
      '<rect x="' + (g.W - 26) + '" y="0" width="26" height="' + g.H + '" fill="url(#arch-mr)"></rect></mask>' +
      /* edge fades only — recorded signals are never dimmed into a "prediction" */
      '<mask id="arch-mask-e" maskUnits="userSpaceOnUse" x="0" y="0" width="' + g.W + '" height="' + g.H + '">' +
      '<rect x="0" y="0" width="' + g.G + '" height="' + g.H + '" fill="#000"></rect>' +
      '<rect x="' + g.G + '" y="0" width="56" height="' + g.H + '" fill="url(#arch-ml)"></rect>' +
      '<rect x="' + (g.G + 56) + '" y="0" width="' + (g.W - g.G - 56) + '" height="' + g.H + '" fill="#fff"></rect>' +
      '<rect x="' + (g.W - 26) + '" y="0" width="26" height="' + g.H + '" fill="url(#arch-mr)"></rect></mask>';
    svgEl.appendChild(defs);

    /* gutter: layer labels (never masked, always visible) */
    LANES.forEach((ln, i) => {
      const grp = svg("g", { class: "arch-lane" });
      grp.style.setProperty("--lc", ln.c);
      grp.appendChild(svg("rect", { class: "arch-lane-bg", x: 0, y: g.top[i] + 2, width: g.W, height: g.h[i] - 4 }));
      grp.appendChild(svg("rect", { class: "arch-lane-bar", x: 0, y: g.top[i] + 2, width: 3, height: g.h[i] - 4 }));
      const cx = compact ? 8 : 12;
      grp.appendChild(svg("rect", { class: "arch-lane-chip", x: cx, y: g.top[i] + 10, width: 22, height: 22, rx: 7 }));
      const k = svg("text", { class: "arch-lane-k", x: cx + 11, y: g.top[i] + 25.5, "text-anchor": "middle" });
      k.textContent = ln.k;
      grp.appendChild(k);
      const tx = cx + 30;
      const avail = g.G - tx - 8;
      grp.appendChild(bi(svg("text", { class: "arch-lane-n", x: tx, y: g.top[i] + 25 }), compact ? ln.kzh : ln.zh, compact ? ln.ken : ln.en));
      if (!compact) {
        const p = svg("text", { class: "arch-lane-p", x: tx, y: g.top[i] + 42 });
        p.textContent = ln.p;
        if (estW(ln.p, 9.5) > avail) { p.setAttribute("textLength", avail); p.setAttribute("lengthAdjust", "spacingAndGlyphs"); }
        grp.appendChild(p);
        if (ln.nz) grp.appendChild(bi(svg("text", { class: "arch-lane-z", x: tx, y: g.top[i] + 57 }), ln.nz, ln.ne));
      }
      svgEl.appendChild(grp);
      refs.lanes.push(grp);
    });

    /* time axis */
    svgEl.appendChild(svg("line", { class: "arch-axis", x1: g.G, y1: g.axis, x2: g.W, y2: g.axis }));
    svgEl.appendChild(bi(svg("text", { class: "arch-ax", x: g.G + 8, y: g.axis - 9 }), "已执行", "Executed"));
    svgEl.appendChild(bi(svg("text", { class: "arch-ax", x: g.W - 12, y: g.axis - 9, "text-anchor": "end" }), "计划", "Planned"));
    const nL = Math.ceil((g.NOW - g.G) / g.PX) + 2;
    const nR = Math.ceil((g.W - g.NOW) / g.PX) + 2;
    refs.nL = nL;
    for (let i = 0; i < nL + nR; i++) {
      const tk = svg("line", { class: "arch-tick", x1: 0, x2: 0, y1: g.axis, y2: g.axis + 7 });
      svgEl.appendChild(tk);
      refs.ticks.push(tk);
    }

    /* moving world: persistent rails, steps, handoffs, recorded gait strip */
    const world = svg("g", { mask: "url(#arch-mask)" });
    LANES.forEach((ln, i) => {
      const grp = svg("g", { class: "arch-rail-g" });
      grp.style.setProperty("--lc", ln.c);
      grp.appendChild(svg("line", { class: "arch-rail", x1: g.G - 30, y1: m.rail[i], x2: g.W, y2: m.rail[i] }));
      grp.appendChild(svg("line", { class: "arch-rail-done", x1: g.G - 30, y1: m.rail[i], x2: g.NOW, y2: m.rail[i] }));
      if (i === 2) grp.appendChild(svg("line", { class: "arch-rail-flow", x1: g.G - 30, y1: m.rail[i], x2: g.W, y2: m.rail[i] }));
      world.appendChild(grp);
    });

    STEPS.forEach((s) => {
      const grp = svg("g", { class: "arch-step" });
      grp.style.setProperty("--lc", LANES[s.l].c);
      const w = Math.max(10, (s.t1 - s.t0) * g.PX - 4);
      grp.appendChild(svg("rect", { class: "arch-step-seg", x: 0, y: m.rail[s.l] - 2.5, width: w, height: 5, rx: 2.5 }));
      grp.appendChild(svg("circle", { class: "arch-step-dot", cx: 3, cy: m.rail[s.l], r: 4.5 }));
      const lab = bi(svg("text", { class: "arch-step-t", x: 8, y: m.lab[s.l] }), s.kzh, s.ken);
      grp.appendChild(lab);
      world.appendChild(grp);
      refs.steps.push({ g: grp, s: s, t: lab, state: "" });
    });

    CONS.forEach((c) => {
      const grp = svg("g", { class: "arch-con-g" });
      grp.style.setProperty("--lc", c.c);
      const y1 = m.rail[c.from], y2 = m.rail[c.to];
      let d, head, lx, ly;
      if (c.kind === "down") {
        d = "M0 " + (y1 + 5) + " C26 " + (y1 + 5) + " -26 " + (y2 - 5) + " 0 " + (y2 - 5);
        head = "1," + y2 + " -6," + (y2 - 8) + " -6," + (y2 + 2);
        lx = 8; ly = Math.round((y1 + y2) / 2);
      } else {
        d = "M0 " + (y1 - 5) + " Q44 " + (y1 - 5) + " 44 " + (y1 - 44) + " L44 " + (y2 + 8);
        head = "44," + (y2 + 2) + " 40," + (y2 + 10) + " 48," + (y2 + 10);
        lx = 52; ly = Math.round((y1 + y2) / 2);
      }
      grp.appendChild(svg("path", { class: "arch-con", d: d }));
      grp.appendChild(svg("polygon", { class: "arch-con-head", points: head }));
      const lab = bi(svg("text", { class: "arch-con-lab", x: lx, y: ly }), c.zh, c.en);
      grp.appendChild(lab);
      world.appendChild(grp);
      refs.cons.push({ g: grp, c: c, lab: lab, state: "" });
    });

    POSES.forEach((src, i) => {
      const image = svg("image", { id: "arch-pose-" + i, width: g.poseStep - 6, height: g.poseH, preserveAspectRatio: "xMidYMax meet" });
      if (refs.poseOk) image.setAttribute("href", src);
      defs.appendChild(image);
    });
    const poseG = svg("g", { class: "arch-poses" });
    const nPose = Math.ceil((g.W - g.G) / g.poseStep) + 5;
    for (let i = 0; i < nPose; i++) {
      const im = svg("use", { class: "arch-pose" });
      poseG.appendChild(im);
      refs.poses.push({ n: im, idx: -1, op: -1 });
    }
    poseG.appendChild(svg("line", { class: "arch-strip-base", x1: g.G - 30, y1: m.stripY + g.poseH + 1, x2: g.W, y2: m.stripY + g.poseH + 1 }));
    poseG.appendChild(svg("rect", { class: "arch-pose-now", x: g.NOW - (g.poseStep - 6) / 2, y: m.stripY + g.poseH - 1, width: g.poseStep - 6, height: 2.5, rx: 1.2 }));
    world.appendChild(poseG);
    if (!refs.poseOk) poseG.setAttribute("opacity", "0");

    /* recorded joint curves — real trace only, edge fades only */
    const curveG = svg("g", { mask: "url(#arch-mask-e)" });
    curveG.appendChild(svg("line", { class: "arch-guide", x1: g.G - 30, y1: m.plotY, x2: g.W, y2: m.plotY }));
    curveG.appendChild(svg("line", { class: "arch-guide", x1: g.G - 30, y1: m.plotY + g.plotH, x2: g.W, y2: m.plotY + g.plotH }));
    if (TRACE) {
      let lo = Infinity, hi = -Infinity;
      TRACE.series.forEach((s) => s.values.forEach((v) => { if (v < lo) lo = v; if (v > hi) hi = v; }));
      const span = hi - lo || 1;
      const cyc = TRACE.duration * g.PX;
      const base = svg("g", { id: "arch-c-c0" });
      TRACE.series.forEach((s, i) => {
        const n = s.values.length;
        let d = "";
        for (let k = 0; k < n; k++) {
          const x = (k / (n - 1)) * cyc;
          const y = m.plotY + g.plotH - ((s.values[k] - lo) / span) * g.plotH;
          d += (k ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
        }
        const p = svg("path", { class: "arch-curve", d: d });
        p.style.stroke = JOINT_COLORS[i % JOINT_COLORS.length];
        base.appendChild(p);
      });
      defs.appendChild(base);
      const nCopy = Math.ceil((g.W - g.G) / cyc) + 3;
      for (let i = 0; i < nCopy; i++) {
        const u = svg("use");
        u.setAttribute("href", "#arch-c-c0");
        u.setAttributeNS(XLINK, "xlink:href", "#arch-c-c0");
        curveG.appendChild(u);
        refs.copies.push(u);
      }
      TRACE.series.forEach((s, i) => {
        const c = svg("circle", { class: "arch-pt", cx: g.NOW, cy: m.plotY, r: 3.2 });
        c.style.fill = JOINT_COLORS[i % JOINT_COLORS.length];
        curveG.appendChild(c);
        refs.dots.push({ n: c, s: s, lo: lo, span: span });
      });
    }
    svgEl.appendChild(world);
    svgEl.appendChild(curveG);

    /* strip + legend captions (fixed, unmasked) */
    svgEl.appendChild(bi(svg("text", { class: "arch-cap", x: g.G + 8, y: m.capY }), "步态实录", "Recorded gait"));
    const leg = svg("text", { class: "arch-legend", x: g.G + 8, y: m.legendY });
    if (TRACE) {
      const head = svg("tspan", { class: "arch-legend-k" });
      head.textContent = isEn() ? "Recorded joint curves   " : "关节曲线 · 实录   ";
      leg.appendChild(head);
      const max = compact ? 3 : 6;
      const shown = Math.min(max, TRACE.series.length);
      TRACE.series.slice(0, max).forEach((s, i) => {
        const ts = svg("tspan");
        ts.style.fill = JOINT_COLORS[i % JOINT_COLORS.length];
        ts.textContent = String(s.joint || "joint " + (i + 1)) + (i < shown - 1 ? "   " : "");
        leg.appendChild(ts);
      });
      if (TRACE.series.length > max) {
        const more = svg("tspan", { class: "arch-legend-k" });
        more.textContent = "  +" + (TRACE.series.length - max);
        leg.appendChild(more);
      }
    } else {
      const none = svg("tspan", { class: "arch-legend-k" });
      none.textContent = isEn() ? "Joint curves: no recorded trace loaded" : "关节曲线：未载入实录数据";
      leg.appendChild(none);
    }
    svgEl.appendChild(leg);

    /* present-anchored labels: A chip, B/C titles */
    const nowG = svg("g", { class: "arch-now-g" });
    LANES.forEach((ln, i) => {
      const p = svg("g", { class: "arch-pres" });
      p.style.setProperty("--lc", ln.c);
      let chip = null, t1, t2;
      if (i === 0) {
        chip = svg("rect", { class: "arch-pres-chip", x: g.NOW - 40, y: m.aChip, width: 80, height: g.chipH, rx: g.chipH / 2 });
        p.appendChild(chip);
        t1 = svg("text", { class: "arch-pres-chip-t", x: g.NOW, y: m.aChip + g.chipH / 2 + 4.5, "text-anchor": "middle" });
        t2 = svg("text", { class: "arch-pres-s", x: g.NOW, y: m.aSub, "text-anchor": "middle" });
      } else {
        t1 = svg("text", { class: "arch-pres-t", x: g.NOW, y: i === 1 ? m.bT : m.cT, "text-anchor": "middle" });
        t2 = svg("text", { class: "arch-pres-s", x: g.NOW, y: i === 1 ? m.bS : m.cS, "text-anchor": "middle" });
      }
      p.appendChild(t1); p.appendChild(t2);
      nowG.appendChild(p);
      refs.present.push({ g: p, chip: chip, t1: t1, t2: t2, key: "" });
    });
    nowG.appendChild(svg("rect", { x: g.NOW - 26, y: g.axis, width: 52, height: g.H - g.axis - 8, fill: "url(#arch-nowband)" }));
    nowG.appendChild(svg("line", { class: "arch-now-glow", x1: g.NOW, x2: g.NOW, y1: g.axis, y2: g.H - 8 }));
    nowG.appendChild(svg("line", { class: "arch-now-line", x1: g.NOW, x2: g.NOW, y1: g.axis - 4, y2: g.H - 8 }));
    nowG.appendChild(svg("rect", { class: "arch-now-chip", x: g.NOW - 24, y: 3, width: 48, height: 18, rx: 9 }));
    nowG.appendChild(bi(svg("text", { class: "arch-now-t", x: g.NOW, y: 15.5, "text-anchor": "middle" }), "现在", "NOW"));
    svgEl.appendChild(nowG);
    applyLang(true);
  }

  /* ---------- recorded gait strip: only shown when every pose really loads ---------- */
  let posesRequested = false;
  function loadPoses() {
    if (posesRequested) return;
    posesRequested = true;
    let left = POSES.length, ok = true;
    POSES.forEach((src) => {
      const im = new Image();
      im.onload = () => { if (--left === 0 && ok) showPoses(); };
      im.onerror = () => { ok = false; };
      im.src = src;
    });
  }
  function showPoses() {
    refs.poseOk = true;
    POSES.forEach((src, i) => svgEl.querySelector("#arch-pose-" + i)?.setAttribute("href", src));
    const pg = svgEl.querySelector(".arch-poses");
    if (pg) pg.setAttribute("opacity", "1");
    render();
  }

  /* ---------- state ---------- */
  let t = REDUCED && REDUCED.matches ? SNAP_T : 0;
  let playing = !(REDUCED && REDUCED.matches);
  let speed = 1;
  let onScreen = true;
  let onPage = !document.hidden;
  let scrubbing = false;
  let raf = 0, last = 0;
  let promptText = "";
  let promptDirty = false;
  let lastRead = "";

  function applyLang(skipTranslate) {
    const en = isEn();
    root.querySelectorAll("[data-zh]").forEach((n) => {
      const v = en ? n.dataset.en : n.dataset.zh;
      if (v != null) n.textContent = v;
    });
    if (!promptDirty) {
      promptText = en ? PROMPT.en : PROMPT.zh;
      input.value = promptText;
    }
    input.placeholder = en ? "Type a generic request…" : "输入一条通用指令…";
    input.setAttribute("aria-label", en ? "Generic request" : "通用指令");
    goBtn.textContent = en ? "Replay" : "重放";
    goBtn.setAttribute("aria-label", en ? "Replay the stack timeline" : "重放栈时间线");
    playBtn.setAttribute("aria-label", playing ? (en ? "Pause animation" : "暂停动画") : (en ? "Play animation" : "播放动画"));
    restartBtn.setAttribute("aria-label", en ? "Restart timeline" : "重新开始");
    scrub.setAttribute("aria-label", en ? "Scrub timeline" : "拖动时间线");
    desc.textContent = en
      ? "Scheduling example of the onboard stack. Upper agent: instruction template, keyword fast path or Kimi structured parse, skill dispatch, retries and final feedback. Middle execution: semantic map and perception, valid interaction stance, Nav2 or learned RL navigation, visual servo, SmolVLA grasp and handover skills, evidence report. Lower control: SuperLocoV3 continuous 50 Hz locomotion, arm mux, watchdog and stop, joint output. The gait strip is a recorded pose sequence and the joint curves are a recorded trace."
      : "栈的调度示意。上层智能体：匹配任务模板、关键词快路径或 Kimi 结构化解析、技能派发、重试与最终反馈。中层执行：语义地图与感知、有效交互位姿、Nav2 / 强化学习导航、视觉伺服、SmolVLA 抓取与递送技能、证据回传。底层控制：SuperLocoV3 连续 50 Hz 步态、切换手臂控制权、看门狗与停止、关节输出。步态条为实录姿态序列，关节曲线为实录数据。";
    if (!skipTranslate && typeof window.roboTranslate === "function") {
      try { window.roboTranslate(); } catch (err) { /* page owner helper failed; local labels already applied */ }
    }
    refs.present.forEach((p) => { p.key = ""; });
    refs.steps.forEach((r) => { r.state = ""; });
    refs.cons.forEach((r) => { r.state = ""; });
    lastRead = "";
    render();
  }

  function layout() {
    compact = window.innerWidth < 760;
    g = compact ? GEO.c : GEO.d;
    root.classList.toggle("is-compact", compact);
    buildScene();
    if (refs.poseOk) {
      const pg = svgEl.querySelector(".arch-poses");
      if (pg) pg.setAttribute("opacity", "1");
    }
  }

  function render() {
    if (!m) return;
    const en = isEn();
    const base = Math.floor(t), frac = t - base;
    for (let i = 0; i < refs.ticks.length; i++) {
      const sec = base + (i - refs.nL);
      const x = g.NOW + (i - refs.nL - frac) * g.PX;
      const tk = refs.ticks[i];
      tk.setAttribute("x1", x.toFixed(1));
      tk.setAttribute("x2", x.toFixed(1));
      const major = ((sec % 5) + 5) % 5 === 0;
      tk.setAttribute("y2", g.axis + (major ? 13 : 7));
      tk.setAttribute("class", major ? "arch-tick arch-tick--major" : "arch-tick");
    }

    const active = [null, null, null];
    for (const r of refs.steps) {
      const s = r.s, dur = s.t1 - s.t0;
      const c = Math.round((t - s.mid) / T);
      const te = s.t0 + c * T;
      const x = g.NOW + (te - t) * g.PX;
      r.g.setAttribute("transform", "translate(" + x.toFixed(1) + ",0)");
      const state = t >= te && t < te + dur ? "active" : (te + dur <= t ? "past" : "future");
      if (state !== r.state) { r.state = state; r.g.setAttribute("class", "arch-step is-" + state); }
      const lab = en ? s.ken : s.kzh;
      if (r.t.textContent !== lab) r.t.textContent = lab;
      if (state === "active") active[s.l] = s;
    }
    for (const r of refs.cons) {
      const c = Math.round((t - r.c.t) / T);
      const tc = r.c.t + c * T;
      r.g.setAttribute("transform", "translate(" + (g.NOW + (tc - t) * g.PX).toFixed(1) + ",0)");
      const dt = t - tc;
      const state = Math.abs(dt) < 0.6 ? "active" : (dt >= 0.6 ? "past" : "future");
      if (state !== r.state) { r.state = state; r.g.setAttribute("class", "arch-con-g is-" + state); }
      const lab = en ? r.c.en : r.c.zh;
      if (r.lab.textContent !== lab) r.lab.textContent = lab;
    }
    refs.lanes.forEach((grp, i) => grp.setAttribute("class", "arch-lane" + (active[i] ? " is-active" : "")));

    for (let i = 0; i < 3; i++) {
      const p = refs.present[i];
      const s = active[i] || (i === 2 ? BASE : IDLE[i]);
      const key = s.zh + (en ? "|en" : "|zh");
      if (key === p.key) continue;
      p.key = key;
      p.t1.textContent = en ? s.en : s.zh;
      p.t2.textContent = en ? s.sen : s.szh;
      if (p.chip) {
        const w = estW(p.t1.textContent, g.fsT) + 26;
        p.chip.setAttribute("x", (g.NOW - w / 2).toFixed(1));
        p.chip.setAttribute("width", String(w));
      }
      p.g.setAttribute("class", "arch-pres" + (active[i] ? " is-live" : " is-idle"));
    }
    const lead = active[0] || active[1] || BASE;
    const read = (active[0] ? "A" : active[1] ? "B" : "C") + " · " + (en ? lead.en : lead.zh);
    if (read !== lastRead) { lastRead = read; readEl.textContent = read; }

    /* recorded gait strip: 6 poses per recorded cycle, drifting with the timeline */
    if (refs.poseOk && refs.poses.length) {
      const step = g.poseStep, cyc = step * 6;
      const dur = TRACE ? TRACE.duration : 1.6;
      const u = ((((t % dur) + dur) % dur) / dur) * cyc;
      const jStart = -Math.ceil((g.NOW - g.G + u) / step) - 1;
      const pw = step - 6;
      for (let i = 0; i < refs.poses.length; i++) {
        const r = refs.poses[i];
        const j = jStart + i;
        const x = g.NOW + j * step - u;
        r.n.setAttribute("transform", "translate(" + x.toFixed(1) + "," + m.stripY + ")");
        const idx = ((j % 6) + 6) % 6;
        if (idx !== r.idx) {
          r.idx = idx;
          r.n.setAttribute("href", "#arch-pose-" + idx);
        }
        const dx = x + pw / 2 - g.NOW;
        let op;
        if (Math.abs(dx) < step / 2) op = 1;
        else if (dx < 0) op = 0.4;
        else op = Math.max(0.1, 0.58 - (dx / (step * 4)) * 0.48);
        const q = Math.round(op * 50) / 50;
        if (q !== r.op) { r.op = q; r.n.setAttribute("opacity", String(q)); }
      }
    }

    /* recorded joint curves */
    if (TRACE && refs.copies.length) {
      const dur = TRACE.duration;
      const kMin = Math.floor((t - (g.NOW - g.G) / g.PX) / dur) - 1;
      for (let i = 0; i < refs.copies.length; i++) {
        const x = g.NOW + ((kMin + i) * dur - t) * g.PX;
        refs.copies[i].setAttribute("transform", "translate(" + x.toFixed(1) + ",0)");
      }
      const ph = (((t % dur) + dur) % dur) / dur;
      for (const d of refs.dots) {
        const n = d.s.values.length, f = ph * (n - 1);
        const i0 = Math.min(n - 1, Math.floor(f)), i1 = Math.min(n - 1, i0 + 1);
        const v = d.s.values[i0] + (d.s.values[i1] - d.s.values[i0]) * (f - i0);
        d.n.setAttribute("cy", (m.plotY + g.plotH - ((v - d.lo) / d.span) * g.plotH).toFixed(1));
      }
    }

    const scanning = !!active[1] && active[1].t0 === 9.0;
    tileRgb.classList.toggle("is-scan", scanning);
    tileDepth.classList.toggle("is-scan", scanning);
    if (!scrubbing) scrub.value = String(Math.round((t / T) * 1000));
  }

  /* ---------- transport ---------- */
  function sync() {
    const run = playing && onScreen && onPage && !scrubbing;
    root.classList.toggle("is-idle", !run);
    playBtn.setAttribute("aria-pressed", String(!playing));
    playBtn.setAttribute("aria-label", playing ? (isEn() ? "Pause animation" : "暂停动画") : (isEn() ? "Play animation" : "播放动画"));
    if (run && !raf) { last = 0; raf = requestAnimationFrame(step); }
    if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  function step(ts) {
    raf = 0;
    if (!last) last = ts;
    const dt = Math.min(0.1, (ts - last) / 1000);
    last = ts;
    t = (t + dt * speed) % T;
    render();
    if (playing && onScreen && onPage && !scrubbing) raf = requestAnimationFrame(step);
  }
  function restart() {
    t = 0;
    playing = true;
    sync();
    render();
  }

  playBtn.addEventListener("click", () => { playing = !playing; sync(); });
  restartBtn.addEventListener("click", restart);
  speedBtns.forEach((b) => b.addEventListener("click", () => {
    speed = Number(b.dataset.speed) || 1;
    speedBtns.forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
  }));
  scrub.addEventListener("pointerdown", () => { scrubbing = true; sync(); });
  const endScrub = () => { if (scrubbing) { scrubbing = false; sync(); } };
  scrub.addEventListener("pointerup", endScrub);
  scrub.addEventListener("pointercancel", endScrub);
  scrub.addEventListener("change", endScrub);
  scrub.addEventListener("input", () => { t = (Number(scrub.value) / 1000) * T; render(); });
  scrub.addEventListener("keydown", () => { scrubbing = true; });
  scrub.addEventListener("keyup", endScrub);
  $(".arch-prompt").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const v = input.value.trim();
    promptDirty = true;
    promptText = v || (isEn() ? PROMPT.en : PROMPT.zh);
    restart();
  });
  input.addEventListener("input", () => { promptDirty = true; });

  window.addEventListener("languagechange", () => applyLang());
  document.addEventListener("visibilitychange", () => { onPage = !document.hidden; sync(); });
  let rz = 0;
  window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(layout, 120); });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      entries.forEach((e) => { onScreen = e.isIntersecting; });
      if (onScreen) loadPoses();
      sync();
    }, { threshold: 0.08 }).observe(root);
  } else loadPoses();
  if (REDUCED && REDUCED.addEventListener) {
    REDUCED.addEventListener("change", (e) => { if (e.matches) { playing = false; sync(); } });
  }

  layout();
  applyLang(true);
  sync();
})();
