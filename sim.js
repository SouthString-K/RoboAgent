(() => {
const root = document.querySelector("#sim-viewer");
if (!root) return;

const scriptURL = document.currentScript?.src || document.baseURI;
const handoverInstruction = ["把桌上的蓝盖水瓶递给坐在沙发上的医生。", "Bring the blue-cap bottle to the doctor seated on the sofa."];
const disposalInstruction = ["把桌上的蓝盖水瓶投进白柱旁的回收桶。", "Put the blue-cap bottle from the table into the recycling bin by the white pillar."];
const getLanguage = () => document.documentElement.lang.toLowerCase().startsWith("zh") ? 0 : 1;
const connection = navigator.connection;
let compactStream = Boolean(connection?.saveData || ["slow-2g", "2g"].includes(connection?.effectiveType));
let activeTake = root.dataset.takeInitial || "disposal";
let dispose = mountReplay(root, activeTake === "disposal" ? window.humanoidDisposalReplay : null);
window.addEventListener("dispatch-take", ({detail}) => {
  if (activeTake === detail.take) return;
  dispose();
  activeTake = detail.take;
  dispose = mountReplay(root, activeTake === "disposal" ? window.humanoidDisposalReplay : null);
});

function mountReplay(root, disposal) {
  const scope = new AbortController();
  const bindings = {signal: scope.signal};
  const end = disposal?.duration ?? 57.36;
  const cameras = disposal
    ? [["disposal-third", "thirdView"], ["disposal-head", "rgb"], ["disposal-wrist", "wrist"]]
    : [["blender", "blender"], ["three-quarter", "threeQuarter"], ["side", "side"], ["top", "top"], ["see-through", "seeThrough"]];
  const onboard = disposal
    ? [["disposal-head", "rgb", "D435"], ["disposal-wrist", "wrist", "D435"]]
    : [["rgb", "rgb", "D435"], ["depth", "depth", "D455"]];
  const chapters = disposal?.chapters ?? [
    { start: 0, title: ["走向办公桌", "Approach"], detail: ["前往大办公区的取物桌", "Navigate to the pickup desk"], result: ["到达办公桌 · 行走 7.46 m", "Desk reached · 7.46 m walked"] },
    { start: 8.8, title: ["识别与抓取", "Grasp"], detail: ["识别蓝盖瓶，调整站位并抓取", "Identify the bottle, align, and grasp"], result: ["右手抓取 · 触觉确认", "Right-hand grasp · tactile confirmation"] },
    { start: 25.32, title: ["跨区运送", "Carry"], detail: ["持瓶穿过公共通道，前往家具区", "Carry the bottle through the corridor"], result: ["到达家具区 · 行走 26.80 m", "Lounge reached · 26.80 m walked"] },
    { start: 38.52, title: ["递水交接", "Handover"], detail: ["辨认坐姿医生，靠近并递水", "Identify the seated doctor and hand over the bottle"], result: ["交接成功 · 接收人承托", "Handover verified · recipient supports bottle"] }
  ];
  const dictionary = {
    simulation: disposal ? ["MuJoCo 柱旁投放演示", "MuJoCo pillar-side disposal demo"] : ["MuJoCo 仿真记录", "MuJoCo simulation replay"],
    mission: ["任务记录", "Mission log"],
    details: ["任务数据", "Task data"],
    instruction: disposal ? disposalInstruction : handoverInstruction,
    chapters: ["任务章节", "Task chapters"],
    playback: ["仿真回放", "Simulation replay"],
    timeline: ["播放进度", "Playback position"],
    angle: ["相机视角", "Camera angle"],
    blender: ["Blender", "Blender"],
    threeQuarter: ["斜视", "3/4"],
    thirdView: ["外部机位", "Third-person"],
    side: ["侧视", "Side"],
    top: ["俯视", "Top"],
    plan: ["轨迹图", "Path map"],
    seeThrough: ["透视", "See-through"],
    westOffice: ["西侧办公区", "West office"],
    furnitureArea: ["家具区", "Home interior"],
    pillarArea: ["走廊白柱", "Hall pillar"],
    plus: ["放大画面", "Zoom in"],
    minus: ["缩小画面", "Zoom out"],
    reset: ["重置视角", "Reset view"],
    play: ["播放", "Play"],
    pause: ["暂停", "Pause"],
    replay: ["重新播放", "Replay"],
    expand: ["全屏", "Fullscreen"],
    collapse: ["退出全屏", "Exit fullscreen"],
    compact: ["流畅", "Lite"],
    detailed: ["高清 720p", "HD 720p"],
    useCompact: ["切换到流畅画质", "Switch to lower bandwidth"],
    useDetailed: ["切换到清晰画质", "Switch to higher detail"],
    speed: ["调整播放速度", "Change playback speed"],
    source: disposal?.source ?? ["Unitree G1 · 50 Hz 控制轨迹 · 剪辑回放", "Unitree G1 · 50 Hz control trace · edited replay"],
    deliveryConfirmed: disposal?.outcome ?? ["水已递到医生手里。", "The doctor has the bottle."],
    trace: ["记录轨迹", "Recorded path"],
    rgb: ["第一视角 RGB", "Egocentric RGB"],
    depth: ["胸前相机深度", "Chest depth"],
    wrist: ["右腕 RGB", "Right-wrist RGB"],
    error: ["回放无法载入。点击播放重试。", "Replay unavailable. Press Play to retry."],
    keyboard: ["拖动或用方向键换视角，加减键缩放。", "Drag or use the arrow keys to switch views. Plus and minus zoom."]
  };
  const icons = {
    play: '<path d="m8 5 12 7-12 7z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M9 6v12m6-12v12" stroke-width="2.5"/>',
    replay: '<path d="M4 12a8 8 0 1 1 2.4 5.7M4 5v7h7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    reset: '<circle cx="12" cy="12" r="4"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',
    expand: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
    collapse: '<path d="M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5"/>'
  };
  const icon = (name) => `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
  const file = (name, ext) => new URL(`./assets/sim/${name}.${ext}${ext === "mp4" ? "?v=hd720" : ""}`, scriptURL).href;
  const button = (id, graphic) => `<button type="button" data-label="${id}" class="sv-icon sv-${id}">${icon(graphic)}</button>`;

  root.innerHTML = `
    <section class="sv-shell${disposal ? " sv-disposal" : ""}" data-aria="playback">
      <div class="sv-stage" tabindex="0" role="group" data-aria="playback" aria-describedby="sv-keyboard">
        <div class="sv-viewport"><div class="sv-picture">
          <div class="sv-film">
            <video class="sv-main" preload="none" muted playsinline disableremoteplayback aria-hidden="true"></video>
            <img class="sv-poster" src="${file(cameras[0][0], "webp")}" alt="">
          </div>
          <div class="sv-plan" hidden>
            <svg class="sv-plan-map" viewBox="0 0 882 594" role="img" data-aria="plan">
              <image width="882" height="594"></image>
              ${disposal ? '<rect class="sv-plan-bin" x="527.6" y="197.6" width="10.3" height="8.4" rx="1"></rect>' : ""}
              <circle class="sv-plan-start" r="4.5"></circle>
              <polyline class="sv-plan-path" fill="none" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"></polyline>
              <g class="sv-plan-robot">
                <circle r="13"></circle>
                <path d="M0 -12 8 9 0 5 -8 9Z"></path>
              </g>
              <text class="sv-plan-label" x="624" y="511" text-anchor="end" data-text="westOffice"></text>
              ${disposal
                ? '<text class="sv-plan-label" x="571" y="206" data-text="pillarArea"></text>'
                : '<text class="sv-plan-label" x="398" y="92" text-anchor="end" data-text="furnitureArea"></text>'}
              <g class="sv-plan-scale" transform="translate(42 536)">
                <path d="M0 0v7h100v-7"></path>
                <text x="50" y="-8" text-anchor="middle">5 m</text>
              </g>
              <g class="sv-plan-axes" transform="translate(44 70)">
                <path d="M0 -26V0H26M-4 -22 0 -26 4 -22M22 -4 26 0 22 4"></path>
                <text x="0" y="-32" text-anchor="middle">+X</text>
                <text x="32" y="5">+Y</text>
              </g>
            </svg>
          </div>
        </div></div>
        <div class="sv-shade"></div>
        <p id="sv-keyboard" class="sv-visually-hidden" data-text="keyboard"></p>
        <div class="sv-viewbar">
          <button class="sv-details" type="button" aria-pressed="true" data-text="details"></button>
          <div class="sv-views" role="group" data-aria="angle">
            <select class="sv-camera" data-aria="angle">
              ${cameras.map(([, label], index) => `<option value="${index}" data-text="${label}"></option>`).join("")}
              ${!disposal || disposal.poses ? '<option value="plan" data-text="plan"></option>' : ""}
            </select>
            <div class="sv-switch">
              ${cameras.map(([, label], index) => `<button type="button" data-angle="${index}" data-text="${label}" aria-pressed="${index === 0}"></button>`).join("")}
              ${!disposal || disposal.poses ? '<button type="button" class="sv-plan-toggle" data-text="plan" aria-pressed="false"></button>' : ""}
            </div>
            ${button("minus", "minus")}
            ${button("plus", "plus")}
            ${button("reset", "reset")}
          </div>
        </div>
        <aside class="sv-log">
          <h3 data-text="mission"></h3>
          <p class="sv-prompt" data-text="instruction"></p>
          <ol class="sv-stages">${chapters.map((_, index) => `
            <li><button type="button" data-chapter="${index}">
              <span class="sv-state-dot" aria-hidden="true"></span>
              <span class="sv-phase-text"></span>
              <span class="sv-phase-time"></span>
              <span class="sv-phase-detail"></span>
            </button></li>`).join("")}</ol>
          <p class="sv-note"></p>
        </aside>
        <div class="sv-sensors">
          ${onboard.map(([name, label, tag]) => `<div class="sv-sensor${label === "depth" ? " sv-sensor-depth" : ""}">
            <canvas class="sv-${label}" width="192" height="108" style="background-image:url('${file(name, "webp")}')" aria-hidden="true"></canvas>
            <span class="sv-sensor-title" data-text="${label}"></span>
            <span class="sv-sensor-tag">${tag}</span>
            ${label === "depth" ? '<div class="sv-scale"><span>0.2 m</span><span></span><span>3.0 m</span></div>' : ""}
          </div>`).join("")}
        </div>
        <div class="sv-trace" data-text="trace"></div>
        <div class="sv-alert" role="status" hidden></div>
        <div class="sv-transport">
        ${button("play", "play")}
        <div class="sv-seek">
          <div class="sv-chapters" data-aria="chapters">
            ${chapters.map((_, index) => `<button type="button" data-chapter="${index}"></button>`).join("")}
          </div>
          <div class="sv-ruler">
            <div class="sv-rail" aria-hidden="true"><div class="sv-fill"></div>
              ${chapters.slice(1).map(({start}) => `<i style="left:${start / end * 100}%"></i>`).join("")}
            </div>
            <input type="range" min="0" max="${end}" step="0.04" value="0" data-aria="timeline">
          </div>
        </div>
        <span class="sv-clock"></span>
        <button type="button" class="sv-quality"></button>
        <button type="button" class="sv-speed" data-label="speed">1×</button>
        ${button("expand", "expand")}
        </div>
        <div class="sv-caption" data-text="source"></div>
      </div>
    </section>
  `;

  const pick = (selector) => root.querySelector(selector);
  const shell = pick(".sv-shell");
  const stage = pick(".sv-stage");
  const picture = pick(".sv-picture");
  const main = pick(".sv-main");
  const poster = pick(".sv-poster");
  const sensorViews = [...root.querySelectorAll(".sv-sensor canvas")].map(canvas => canvas.getContext("2d"));
  const range = pick("input");
  const timeLabel = pick(".sv-clock");
  const alert = pick(".sv-alert");
  const progress = pick(".sv-fill");
  const play = pick(".sv-play");
  const fullscreen = pick(".sv-expand");
  const speed = pick(".sv-speed");
  const quality = pick(".sv-quality");
  const plan = pick(".sv-plan");
  const planToggle = pick(".sv-plan-toggle");
  const cameraSelect = pick(".sv-camera");
  cameraSelect.addEventListener("change", () => {
    if (cameraSelect.value === "plan") setPlan(true);
    else changeAngle(Number(cameraSelect.value));
  });
  const logNote = pick(".sv-note");
  const traceLegend = pick(".sv-trace");
  const chapterButtons = [...root.querySelectorAll("[data-chapter]")];
  const viewButtons = [...root.querySelectorAll("[data-angle]")];
  let time = 0;
  let clipEnd = null;
  let angle = 0;
  let zoom = 1;
  let offset = [0, 0];
  let rate = 1;
  let playing = false;
  let connected = false;
  let sensorTime = -1;
  let lastPaint = -Infinity;
  let pendingSeek = false;
  let showError = false;
  let frame = 0;
  let pointer = null;
  let route = null;
  let planFrame = -1;

  const language = getLanguage;
  const translate = (key) => dictionary[key][language()];
  const stamp = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  const atEnd = () => time >= end - 0.08;
  const isFullscreen = () => document.fullscreenElement === shell || shell.classList.contains("sv-expanded");

  let previousChapter = "";
  let previousClock = -1;

  function showQuality() {
    quality.textContent = translate(compactStream ? "compact" : "detailed");
    label(quality, compactStream ? "useDetailed" : "useCompact");
  }

  function localize() {
    showQuality();
    const lang = language();
    for (const node of root.querySelectorAll("[data-text]")) node.textContent = translate(node.dataset.text);
    for (const node of root.querySelectorAll("[data-aria]")) node.setAttribute("aria-label", translate(node.dataset.aria));
    for (const node of root.querySelectorAll("[data-label]")) label(node, node.dataset.label);
    for (const node of chapterButtons) {
      const chapter = chapters[Number(node.dataset.chapter)];
      const heading = node.querySelector(".sv-phase-text");
      if (heading) {
        heading.textContent = chapter.title[lang];
        node.querySelector(".sv-phase-time").textContent = stamp(chapter.start);
      } else node.textContent = chapter.title[lang];
    }
    paint();
  }

  function label(node, key) {
    node.setAttribute("aria-label", translate(key));
    node.title = translate(key);
  }

  function paint() {
    const index = chapters.findLastIndex(({start}) => time >= start);
    const complete = time >= (disposal?.completeAt ?? 54.48);
    const lang = language();
    const chapter = chapters[index];
    const chapterState = index + ":" + complete + ":" + lang;
    if (chapterState !== previousChapter) {
      previousChapter = chapterState;
      logNote.textContent = complete ? translate("deliveryConfirmed") : chapter.detail[lang];
      logNote.classList.toggle("sv-complete", complete);
      for (const node of chapterButtons) {
        const id = Number(node.dataset.chapter);
        const done = id < index || complete;
        node.classList.toggle("sv-current", id === index);
        node.classList.toggle("sv-done", done);
        if (id === index) node.setAttribute("aria-current", "step");
        else node.removeAttribute("aria-current");
        const detail = node.querySelector(".sv-phase-detail");
        if (detail) {
          const description = (done ? chapters[id].result : chapters[id].detail)[lang];
          if (detail.textContent !== description) detail.textContent = description;
        }
      }
    }
    range.value = time;
    if (Math.floor(time) !== previousClock) {
      previousClock = Math.floor(time);
      range.setAttribute("aria-valuetext", stamp(time));
      timeLabel.textContent = `${stamp(time)} / ${stamp(end)}`;
    }
    progress.style.width = `${time / end * 100}%`;
    traceLegend.hidden = !plan.hidden ? time < 0.04 : Boolean(disposal) || angle === 0 || index === 1 || time >= 41.32;
    if (!plan.hidden) paintPlan();
    const playback = playing ? "pause" : atEnd() ? "replay" : "play";
    if (play.dataset.icon !== playback) {
      play.innerHTML = icon(playback);
      play.dataset.icon = playback;
    }
    label(play, playback);
    alert.hidden = !showError;
    if (showError) alert.textContent = translate("error");
    const fullMode = isFullscreen() ? "collapse" : "expand";
    if (fullscreen.dataset.icon !== fullMode) {
      fullscreen.innerHTML = icon(fullMode);
      fullscreen.dataset.icon = fullMode;
    }
    label(fullscreen, fullMode);
  }

  function attachMain() {
    pendingSeek = true;
    sensorTime = -1;
    poster.src = file(cameras[angle][0], "webp");
    poster.hidden = false;
    main.src = file((compactStream ? "lite/" : "stream/") + cameras[angle][0], "mp4");
    main.playbackRate = rate;
  }

  function connect() {
    if (connected) return;
    connected = true;
    main.preload = navigator.connection?.saveData ? "metadata" : "auto";
    attachMain();
  }

  function drawSensorViews() {
    if (main.readyState < 2 || main.seeking || pendingSeek || sensorTime === main.currentTime) return;
    sensorTime = main.currentTime;
    poster.hidden = true;
    // The two sensor frames occupy the right fifth of each encoded frame.
    const width = main.videoWidth / 5;
    const height = width * 9 / 16;
    sensorViews.forEach((ctx, i) => {
      if (!ctx) return;
      const canvas = ctx.canvas;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      ctx.drawImage(main, width * 4, i * height, width, height, 0, 0, width, height);
    });
  }

  function nextFrame() {
    if (frame || !playing) return;
    frame = main.requestVideoFrameCallback ? main.requestVideoFrameCallback(loop) : requestAnimationFrame(loop);
  }

  function seek(position) {
    clipEnd = null;
    connect();
    time = Math.max(0, Math.min(end, position));
    if (main.readyState >= 1 && !pendingSeek) main.currentTime = Math.min(time, main.duration);
    paint();
  }

  function loop(now) {
    frame = 0;
    if (!playing) return;
    if (!pendingSeek && !main.seeking) {
      time = main.currentTime;
      if (clipEnd !== null && time >= clipEnd) {
        const stop = clipEnd;
        pause();
        seek(stop);
        return;
      }
      drawSensorViews();
      if (now - lastPaint >= 80) {
        paint();
        lastPaint = now;
      }
    }
    nextFrame();
  }

  function start() {
    if (!playing || !main.paused) return;
    main.play().then(() => {
      if (scope.signal.aborted || !playing) {
        main.pause();
        return;
      }
      nextFrame();
    }).catch((error) => {
      if (scope.signal.aborted || error.name === "AbortError") return;
      pause();
      showError = true;
      paint();
    });
  }

  function pause() {
    if (playing) window.dispatchEvent(new CustomEvent("simulation-playback", { detail: { playing: false } }));
    playing = false;
    main.pause();
    if (frame) {
      if (main.cancelVideoFrameCallback) main.cancelVideoFrameCallback(frame);
      else cancelAnimationFrame(frame);
    }
    frame = 0;
    paint();
  }

  function togglePlayback() {
    if (playing) {
      pause();
      return;
    }
    connect();
    if (atEnd()) seek(0);
    if (showError) {
      showError = false;
      attachMain();
    }
    playing = true;
    window.dispatchEvent(new CustomEvent("simulation-playback", { detail: { playing: true } }));
    paint();
    start();
  }

  function changeAngle(next) {
    if (!plan.hidden) setPlan(false);
    if (next === angle) return;
    angle = next;
    selectCameraControls();
    paint();
    if (!connected) {
      connect();
      return;
    }
    main.pause();
    attachMain();
  }

  function selectCameraControls() {
    cameraSelect.value = plan.hidden ? String(angle) : "plan";
    for (const button of viewButtons) {
      const selected = plan.hidden && Number(button.dataset.angle) === angle;
      button.setAttribute("aria-pressed", String(selected));
      if (selected) revealCameraControl(button);
    }
    if (!plan.hidden) revealCameraControl(planToggle);
  }

  function revealCameraControl(button) {
    const strip = button.parentElement;
    if (strip.scrollWidth <= strip.clientWidth) return;
    const control = button.getBoundingClientRect();
    const bounds = strip.getBoundingClientRect();
    if (control.right > bounds.right) strip.scrollLeft += control.right - bounds.right + 3;
    else if (control.left < bounds.left) strip.scrollLeft += control.left - bounds.left - 3;
  }

  function stepAngle(step) {
    changeAngle((angle + step + cameras.length) % cameras.length);
  }

  function setPlan(open) {
    if (!planToggle) return;
    if (open && !route) {
      const decoded = atob(disposal?.poses ?? recordedReplayPoses());
      const bytes = Uint8Array.from(decoded, (byte) => byte.charCodeAt(0));
      const packed = new DataView(bytes.buffer);
      const poses = [];
      let points = "";
      for (let i = 0; i < packed.byteLength; i += 6) {
        // The occupancy image is 20 pixels per metre, with +X up and +Y right.
        const x = (packed.getInt16(i + 2, true) / 100 + 24.5) * 20;
        const y = (10.2 - packed.getInt16(i, true) / 100) * 20;
        const yaw = packed.getInt16(i + 4, true) / 100;
        points += `${x.toFixed(1)},${y.toFixed(1)} `;
        poses.push({x, y, yaw, end: points.length});
      }
      route = {poses, points};
      const start = pick(".sv-plan-start");
      start.setAttribute("cx", poses[0].x);
      start.setAttribute("cy", poses[0].y);
      plan.querySelector("image").setAttribute("href", new URL("./assets/map/occupancy.png", scriptURL).href);
    }
    plan.hidden = !open;
    stage.classList.toggle("sv-plan-open", open);
    planToggle.setAttribute("aria-pressed", String(open));
    selectCameraControls();
    paint();
  }

  function paintPlan() {
    const index = Math.min(route.poses.length - 1, Math.floor(time * (disposal?.fps ?? 25)));
    if (index === planFrame) return;
    planFrame = index;
    const {x, y, yaw, end} = route.poses[index];
    pick(".sv-plan-path").setAttribute("points", route.points.slice(0, end));
    pick(".sv-plan-robot").setAttribute("transform", `translate(${x} ${y}) rotate(${yaw})`);
  }

  function applyView() {
    picture.style.transform = `translate(${offset[0]}px, ${offset[1]}px) scale(${zoom})`;
    pick(".sv-minus").disabled = zoom <= 1;
    pick(".sv-plus").disabled = zoom >= 1.8;
    stage.classList.toggle("sv-zoomed", zoom > 1);
  }

  function zoomBy(direction) {
    zoom = Math.max(1, Math.min(1.8, Math.round((zoom + direction * 0.2) * 10) / 10));
    clampOffset();
    applyView();
  }

  function clampOffset() {
    const maxX = (zoom - 1) * picture.clientWidth / 2;
    const maxY = (zoom - 1) * picture.clientHeight / 2;
    offset = [Math.max(-maxX, Math.min(maxX, offset[0])), Math.max(-maxY, Math.min(maxY, offset[1]))];
  }

  function resetView() {
    changeAngle(0);
    zoom = 1;
    offset = [0, 0];
    applyView();
  }

  async function toggleFullscreen() {
    if (document.fullscreenElement === shell) {
      await document.exitFullscreen();
    } else if (shell.classList.contains("sv-expanded")) {
      shell.classList.remove("sv-expanded");
    } else {
      try {
        if (!shell.requestFullscreen) throw new Error("Fullscreen unavailable");
        await shell.requestFullscreen();
      } catch {
        shell.classList.add("sv-expanded");
      }
    }
    paint();
  }

  main.addEventListener("loadedmetadata", () => {
    pendingSeek = false;
    main.playbackRate = rate;
    if (time > 0) main.currentTime = Math.min(time, main.duration);
    start();
  }, bindings);
  main.addEventListener("loadeddata", drawSensorViews, bindings);
  main.addEventListener("seeked", () => {
    drawSensorViews();
    paint();
  }, bindings);
  main.addEventListener("ended", () => {
    time = end;
    pause();
  }, bindings);
  main.addEventListener("error", () => {
    pendingSeek = false;
    showError = true;
    pause();
  }, bindings);

  const details = pick(".sv-details");
  details.addEventListener("click", () => {
    const hidden = stage.classList.toggle("sv-clean");
    details.setAttribute("aria-pressed", String(!hidden));
  });
  play.addEventListener("click", togglePlayback);
  for (const button of chapterButtons) button.addEventListener("click", () => seek(chapters[Number(button.dataset.chapter)].start));
  for (const button of viewButtons) button.addEventListener("click", () => changeAngle(Number(button.dataset.angle)));
  planToggle?.addEventListener("click", () => setPlan(plan.hidden));
  pick(".sv-plus").addEventListener("click", () => zoomBy(1));
  pick(".sv-minus").addEventListener("click", () => zoomBy(-1));
  pick(".sv-reset").addEventListener("click", resetView);
  range.addEventListener("input", () => seek(Number(range.value)));
  quality.addEventListener("click", () => {
    compactStream = !compactStream;
    showQuality();
    if (!pendingSeek && main.readyState >= 1) time = main.currentTime;
    main.pause();
    if (connected) attachMain();
    else connect();
  });
  speed.addEventListener("click", () => {
    const rates = [1, 1.5, 2, 0.5];
    rate = rates[(rates.indexOf(rate) + 1) % rates.length];
    main.playbackRate = rate;
    speed.textContent = `${rate}×`;
  });
  fullscreen.addEventListener("click", toggleFullscreen);
  document.addEventListener("fullscreenchange", paint, bindings);
  window.addEventListener("resize", () => {
    clampOffset();
    applyView();
  }, bindings);

  stage.addEventListener("keydown", (event) => {
    if (event.target !== stage) return;
    const commands = {
      ArrowLeft: () => stepAngle(-1),
      ArrowRight: () => stepAngle(1),
      ArrowUp: () => changeAngle(disposal ? 2 : 3),
      ArrowDown: () => changeAngle(0),
      "+": () => zoomBy(1),
      "=": () => zoomBy(1),
      "-": () => zoomBy(-1),
      Home: resetView,
      " ": togglePlayback,
      m: () => setPlan(plan.hidden),
      f: toggleFullscreen
    };
    if (!commands[event.key]) return;
    event.preventDefault();
    commands[event.key]();
  });

  shell.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && shell.classList.contains("sv-expanded")) toggleFullscreen();
  });

  stage.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest(".sv-viewbar, .sv-log, .sv-sensors, .sv-transport")) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, offset };
    stage.setPointerCapture(event.pointerId);
  });

  stage.addEventListener("pointermove", (event) => {
    if (pointer?.id !== event.pointerId || zoom === 1) return;
    offset = [pointer.offset[0] + event.clientX - pointer.x, pointer.offset[1] + event.clientY - pointer.y];
    clampOffset();
    applyView();
  });

  stage.addEventListener("pointerup", (event) => {
    if (pointer?.id !== event.pointerId) return;
    const delta = event.clientX - pointer.x;
    if (zoom === 1 && Math.abs(delta) > 44) stepAngle(delta < 0 ? 1 : -1);
    pointer = null;
  });
  stage.addEventListener("pointercancel", () => { pointer = null; });

  window.addEventListener("languagechange", localize, bindings);
  window.addEventListener("recording-pause", pause, bindings);
  window.addEventListener("dispatch-seek", ({detail}) => {
    pause();
    seek(detail.time);
    clipEnd = detail.end ?? null;
    if (detail.play) togglePlayback();
  }, bindings);
  applyView();
  localize();
  let observer;
  if (location.hash === "#simulation" && !root.closest("details:not([open])")) connect();
  if ("IntersectionObserver" in window) {
    observer = new IntersectionObserver(([entry]) => {
      if (scope.signal.aborted) return;
      if (!entry.isIntersecting) return;
      connect();
      observer.disconnect();
    }, {rootMargin: "520px 0px"});
    observer.observe(root);
  } else connect();
  return () => {
    scope.abort();
    observer?.disconnect();
    pause();
    main.removeAttribute("src");
    main.load();
  };
}

// Source: the seated-handover take's trace.npz and cut.json in Agent_system.
// Poses follow each 25 fps video frame, packed as little-endian signed
// centimetres (X, Y) and hundredths of a degree (yaw).
function recordedReplayPoses() {
  return `
v/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rc
AJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3c
v/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rc
AJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3c
v/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rc
AJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3c
v/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAJ3cv/rcAH7cv/rbAIjcv/rZAKvcvvrXAKTcvvrUAG3cvvrQAPzcwPrLABHewPrGAMfdwPq/
AA/dwPq5ANfcv/qzAD7dv/quAH/dv/qpADHdwPqjANTcwfqcAKPcwfqXAKrcwPqRAKXcwPqMAMjcwPqGAOXcwPqBAOPcwfp6AMbcwfp1AGvc
wfpwAEvcwfpqAEDcwPplAIjcwPpfALDcwPpZAJzcwPpTAH3cwfpOACncwfpJABLcwPpDAAfcv/o+AEXcv/o3AGTcv/oyAGfcwPosAFjcwPon
ABvcwPoiABLcv/obABXcv/oVAFTcvvoQAG7cv/oLAG7cv/oFAFrcwPoAACDcv/r5/x3cv/r0/x7cvvru/1rcvvrp/3Dcvvrk/3Dcv/re/1nc
v/rX/w3cv/rS/xHcvvrN/xPcvfrH/x/cvfrC/6Dbvfq9//favfq2/x3avfqx/xTZvPqt/7zXuvqo/w/WuPqk/+vUtvqh/2bTtfqe/6jRtPqc
//jPtPqb/y/OtPqb/1nMtPqc/9HKtPqd/5XJs/qd/8THsvqc//TFsvqa/0rEr/qY/43DrPqX/6PCpfqV/+XAoPqU//i/m/qT/0bAlvqT/2jA
kfqS/33AjPqS/1nAhvqT/xbAgfqU/zfAfPqW/2nAd/qX/3fAcvqY/zzAbfqY/xvAZ/qY/wbAY/qY/8O/XvqZ/4i/WfqZ/1u/VPqa/za/Ufqa
/1i+TvqZ/4K9S/qY/768SfqY/227R/qZ/zu6Rfqa/7dFQvqb/6ZEQPqb/wNDPvqb/45BPfqZ/0NAO/qZ/zY/OvqY/yw+OfqY/+g8OPqZ/8c7
N/qZ/+E6NfqZ/5w5NPqY/1M4M/qY/3g3M/qX/w02M/qX/wU1NPqY//QzNfqY/wQzNfqZ/+gxNfqZ/50wNPqY/xsvNPqY/zEuM/qY/yAtNPqY
/zIsNfqY/y4rNvqY/x8qNvqY/9goNfqY/+YnNPqY/yInM/qX/8cmM/qX/1YmM/qX/xomNPqX/60lNfqX/1QlNfqX/9AkNPqX/3MkNPqX/4wk
M/qX/5AkM/qX/78kNPqW/90kNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW
/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8Ak
NPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW
/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8Ak
NPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW/8AkNPqW
/8AkNPqW/8AkNPqW/8AkNfqW/6MkM/qW/+MkMvqX/5YkMvqY/5gkMvqZ/4gkMvqZ/3gkM/qa/3gkM/qa/5MkNPqb/48kNfqb/+ojNfqc/98i
NPqc/w0jNfqc/yAjNfqc//siNPqc//QiMvqd/9MiMvqf/8YiM/qg/6siNPqg/+ciNfqh//EiNvqh/xkiNvqi/0QhNvqi/2khNvqi/2khN/qi
/1QhNfqi/2shNPqj/yohNPql/x8hNfqm/wwhNvqm/0IhN/qn/0shOPqn/0EhOPqo/7oiN/qo/wckOPqn/xgkOPqn/wEkNfqn/+IjM/qn/ygk
M/qm/0MkMfqn/yQkL/qr/9YkL/qy/8ckL/q4/xolLfq9/+8kLPrD/0AlLPrJ/3slLPrM/2ElKvrM/1UlKvrM/2QlLPrL/5slLPrL//8kK/rN
/z8lKvrP/wQlKvrQ/8ckKvrQ/9IkKvrR//IkKvrS/54kK/rS/4gjLvrT/wQkL/rT/3YkLvrT/64kL/rS/8ckL/rS/8UkLfrS/+YkLPrT/8sk
LPrU/8UkLfrV/7kkLvrW/+4kL/rX/+0kL/rX/0UkL/rY/2ojMPrY/1EjLvrX/xAkLfrX/9kjLvrV/+QjL/rR//sjLfrN/7YjLfrK/xokL/rG
/00kLvrF/wgkLfrE/04kLfrE/4wkLvrE/2ckLfrE/24kK/rF/z8kK/rH/x4kK/rI/+sjLPrJ/yIkLfrK/yYkLvrL/xokLvrL/w4kLvrL/wYk
LvrL/98jLvrM/+oiL/rL/4AjL/rL/0YkLfrL/54kLvrK/7kkL/rL/wgkLvrM//MjLvrO/8wjLvrP/8EjLvrP/8YjLvrQ/7sjLvrR/4oiL/rR
/wAjMPrR/8UjL/rR/6MjLvrR/30jLvrR/30jLfrR/5MjLfrR/7wjLfrR/9YjLfrR//cjLfrR/wskLfrR/x0kLfrR/zEkLfrR/zskLfrR/0Qk
LfrR/0ckLfrR/0gkLvrR/0UkLvrR/0MkLvrR/0MkLvrR/0ckLvrR/04kLvrQ/1IkLvrQ/1IkLvrQ/0okLvrQ/0IkLvrQ/zwkLvrP/0EkLvrP
/0UkL/rO/zskL/rO/yYkL/rO//wjL/rN/+UjL/rN/9sjL/rN/+UjMPrN/+4jMPrO//AjMPrO/+gjMPrO/9MjMPrO/8YjMPrO/70jMPrP/7sj
MPrP/74jMPrP/8QjMPrP/8gjMPrP/8wjMPrP/88jMPrP/9AjMPrP/9AjMPrP/9AjMPrP/9AjMPrP/9EjMPrP/9IjMPrP/9MjMPrP/9EjMPrP
/9EjMPrP/9UjMPrP/9cjMPrP/94jMPrP/94jMPrP/9wjMPrP/9sjMPrP/9sjMPrP/+QjL/rP/+cjL/rP/+cjL/rP/+YjL/rP/+IjL/rP/94j
L/rP/9kjL/rP/9EjLvrP/8ojLvrP/8UjLvrP/78jLvrP/7cjLvrP/6gjLvrP/6MjLvrP/5sjLvrP/48jLvrP/4kjLvrP/30jLvrP/3kjL/rP
/3cjL/rP/3YjL/rP/3UjL/rO/3YjL/rO/3kjL/rO/38jL/rO/4MjL/rO/4kjL/rO/48jL/rO/5QjL/rO/5sjL/rO/5sjMPrO/54jMPrO/6Ej
MPrO/6QjMPrO/6MjMPrO/6YjMPrO/6cjMPrO/6YjMPrO/6YjMPrO/5sjMPrO/5cjMPrO/5ojMPrO/54jMPrO/6AjMPrO/58jMPrO/54jMPrO
/5cjMPrO/50jMPrO/6gjMPrO/6sjMPrO/64jMPrO/7MjMPrO/7UjMPrO/7cjMPrO/74jMPrO/8IjMPrO/8cjMPrO/8sjMPrO/84jMPrN/9Ej
MPrN/9IjMPrN/9QjMPrN/9cjMPrN/9cjMPrN/9gjMPrN/9ojMPrN/+EjMPrO/+QjMPrO/+AjMPrO/90jMPrO/9sjMPrO/9ojMPrO/9ojMPrO
/94jMPrO/+EjMPrO/+EjMPrO/+IjMPrO/+QjMPrO/+UjMPrO/+gjMPrO/+4jMPrO//EjMPrO//IjMPrO//UjMPrO/wMkMPrO/wgkMPrO/wck
MPrO/wUkMPrO/wIkMPrO//4jMPrO//kjMPrO//cjL/rO//MjL/rO/+4jL/rO/+ojL/rO/+UjL/rO/+AjL/rO/9wjL/rO/9kjL/rO/9YjL/rO
/9QjL/rO/9EjL/rO/8sjL/rO/8YjL/rO/8EjL/rO/7wjL/rO/7gjL/rO/7UjL/rO/7MjL/rO/7AjL/rO/68jL/rO/6gjL/rO/58jL/rO/44j
L/rO/3YjLvrO/1gjLvrO/zgjLvrO/xwjLvrP/wcjLvrP//oiLvrP//wiLvrQ/wsjLvrQ/yUjLvrQ/0UjLvrQ/2kjLvrQ/4sjLvrQ/60jLvrQ
/+kjLfrP/wMkLfrP/00kLfrP/wgkLfrO/8IjLfrN/4MjLfrN/3EjLfrM/3sjLfrL/5UjLfrK/58jLfrK/4IjLfrJ/1cjLvrI/wojLvrI/+si
LfrH/94iLfrH/+kiLfrG//oiLfrG/xgjLfrF/xIjLfrE//4iLfrE/+ciLfrC/7AiLvrB/5MiLvrA/3EiL/q//1ciL/q//zsiL/q+/+IhL/q9
/5YhL/q9/3AhL/q9/1MhL/q9/y0hL/q9/xEhLvq9//kgLvq9//sgLvq9/yghLvq9/28hLvq9/4shLfq9/5EhLfq9/5chLvq9/6QhLvq9/68h
Lvq9/6whLvq9/7IhL/q9/7MhL/q9/68hL/q9/5UhL/q9/2whL/q9/1ohL/q9/1AhL/q9/08hL/q9/34hL/q9/7AhL/q9/+EhL/q9/+EhLvq9
/+QhLfq9//ggLPq9//YfLfq9/90eLfq9/5UdLfq9/5obLfq9/wcaLfq9/1YYLPq8/80WLfq8/40VLfq8/yoULvq7/6kSLvq7//MQLvq7/3MP
Lvq7/6kNLfq8/64LLvq9/0wKMPq9/zcJMvq9/8sHNvq9/3cGOfq+/zgFPvq//4kERPrB/8ADSPrC//sCTPrC/2kCUfrC/+wBVvrC/5QBWvrD
/ysBXvrD/8QAY/rE/3EAZ/rE/0gAbPrE/0kAcPrE/wQAdPrE/8n/ePrE/7P/ffrD/3j/gvrE/3f/h/rF/2z/i/rF/5b/j/rE/4b/lPrE/4P/
mPrE/77/nPrE/6r/oPrE/8j/pfrF/9v/qvrF/xcArvrF/y4As/rF/xUAt/rF/1AAu/rF/zsAwPrF/0wAxPrG/0sAyfrH/4sAzfrH/58A0frG
/28A1vrG/5sA2/rG/48A3/rH/30A5PrI/38A6PrI/7kA7PrI/8sA8PrI/5YA9frI/6cA+frI/6sA/frI/6QAAvvJ/6oAB/vK/7YAC/vL/9EA
EPvK/6YAFPvK/7cAGPvK/8kAHfvK/6IAIfvL/7IAJvvM/6EAKvvN/9AALvvN/8gAMvvM/60AOPvM/8cAPPvM/5gAQPvN/5wARfvO/5AASfvP
/7sATfvP/8AAUvvO/54AVvvO/8QAWvvO/5gAX/vP/4gAZPvQ/4QAafvR/7EAbfvR/8UAcfvQ/58AdfvQ/8wAefvQ/64AfvvR/5QAgvvS/3kA
h/vS/6QAi/vT/8IAkPvS/5IAlPvS/7EAmfvS/5sAnfvT/30AnfvT/30ApfvU/2wArfvU/6AAtvvU/7MAvfvV/38AxfvW/3oAzfvW/6cA1vvW
/78A3fvW/4cA5fvY/5UA7fvY/7kA9vvY/8wA/fvZ/5UABfza/5oADfza/7MAFvza/7gAHfzb/+b/Jvzc/2b/Lfzb/7T+Nvza/1/+Pfza//P9
Rvza/9j9TfzZ/6X9VvzY/7j9XfzX/5H9ZvzY/6f9bvzX/279dvzV/3r9fvzV/1r9hvzV/2X9jvzU/2f9lvzT/5H9nvzT/3L9pvzT/4r9rvzS
/6f9tvzP//X+vvzM/xoAxvzK/9wAz/zF/4kB1/zB//4B3/y+/1AC6Py8/9cC8fy4/4QD+fy1//oDAv2z/2wEC/2y/98EFP2v/54FHf2s/xoG
Jv2r/5cGL/2r/x8HOP2o/zYHQf2n/04HSv2m/8AHVP2m/94HXP2k/+wHZf2i/9gHbv2i/98HeP2h/x4IgP2f/w0Iif2e/+QHkv2e/74HnP2d
/2MIpf2b/1cIrf2a/0UItv2a/xAIwP2Z/0QIyf2X/1AI0v2W/2oI2/2W/08I5P2W/44I7f2U/5QI9f2U/3UI/f2X/z4IBv6b/ykIDf6d/3UH
Ff6f/+QGHP6j/1AGJP6l/+kFLP6m/9kEM/6o//gDPP6q/+MCQ/6r/1cCS/6r/6gBUv6r/wkBXP6t/5UAY/6u/zwAa/6t/67/cv6t/1D/fP6u
/xD/g/6u//j+i/6t/5/+kv6s/3T+nP6t/03+o/6t/1P+q/6r/x/+sv6r//j9vP6r/979w/6r/xP+y/6q//f90v6p/8393P6q/6/94/6p/9T9
6/6o/8r98v6n/4/9/P6n/4j9A/+n/6D9C/+l/6f9E/+l//n9HP+l/1v+I/+l/8/+K/+k/2r/NP+l/3AAPP+n/8ABQ/+o/00DS/+p/2IEU/+r
/4sFW/+v/5sGYv+x/6QHav+z/24Icf+3/wwJef+8/7EJf/+//x0Kh//C/6QKjv/G/9MKlf/L/ygLm//P/xcLov/S/z4Lqv/X/0cLsP/c/3gL
t//f/2ILvv/j/3sLxf/n/1ELzP/s/3oL0v/w/10L2v/0/3gL4f/4/1EL5//9/2EL7v8AAEAL9f8EAFAL/P8JACgL/P8JACgLAQAMABkLBQAP
AFELCQARACELDwAUAFILEwAWACALGAAZAC4LHAAdADcLIAAfAGcLJQAhADwLKwAkAHILLwAmAEALMwAqADcLOAAtAD0LPAAwAG0LQQAyADwL
RgA0AGgLSgA3ADQLTwA6ACsLUwA+ADMLWABAAFwLXQBDACwLYgBFAFoLZgBHACULagBLACcLbwBOAD0LdABRAF0LeABTADQLfQBVAGcLgQBY
ADILhgBbACYLiwBfAEsLjwBhAF4LlABjADQLmABmAGELnQBoADELogBsAB0LpgBvAFYLqwByAGALsAB0ADkLtAB2AFwLuAB5AC0LvgB9ABYL
wgCAAEYLxgCCAFALywCEADEL0ACHAFoL1QCKAC0L2QCNAAgL3gCQAJ0K4gCSAMQJ5wCUAOYI7ACWAH4I8QCYAIMH9gCaAEwG+gCbACoF/gCc
AHoDAgGcAKkBBgGbAIP/CAGbALX9CgGcAFn7DQGbAMP5DwGaAGf4EQGYAJn2EwGXAF31FQGWAGj0FwGWAGnzGQGVAMXyGgGUAFHyGwGSALTx
HQGPANzwHgGNANPvIQGLAC7vIwGKAMDuJQGIALbuJQGHAMfuJgGGAJruJwGFACnuKQGFAAjuKwGFAADuLAGEACPuLQGDADDuLQGCABjuLQGB
AJztLQGBALDtLgGDAJftLgGDAL3tLgGDANbtLgGDANbtLQGDAN7tLgGDAGPtLwGCAAbtMQGCANfsNAGCAKPsNgGCAKfsOAGCALLsOQGBAAjt
OgGBAOnsPAGAAIXsPQGAAK/sQAGBAMLsQgGBAO7sRAGAABLtRAF/AC/tRQF+AC3tRQF9AM3sRgF8AK7sSAF7ALTsSQF7AADtSgF6AC3tSwF5
ACftSwF4ABjtTAF3AMHsTQF2AJHsTgF1AIjsUAF1AMzsUQF0ABztUQFzABXtUQFyAAztUgFxAKnsUwFwAIbsVAFvALLsVgFvANvsVwFuABDt
VwFtABntWAFsACDtWAFrAMPsWAFqAGvsWQFpAG3sWgFoAHTsWwFnAJnsWwFlAKLsWgFkAIvsWgFiAP3rWwFhALzrXAFgAI3rXQFfAEfrXwFf
AIbrXwFeAI7rXwFdAJjrYAFbAE7rYQFaACfrYgFZAGDrYwFZAGXrZQFYALzrZQFXAMvrZQFWAODrZgFVALXrZwFUAFHrZwFTAEjraAFTABPr
aQFUACfraQFUACvraAFUADrrZwFTAB3rZwFTAN7qZwFUALDqaAFUAIfqaAFUAIfqaAFUAKPqaAFVAKrqaAFVAMfqaAFUANzqaAFUAB7raAFU
AEnraAFUAL7raAFTAPzraAFTAGrsaAFSAMrsaAFSAPfsaAFRACvtaAFRACntaAFQACftaAFQACftaAFPADbtaAFOAG7taAFOAJPtaAFNAOHt
aAFNAAjuaQFNAFjuaQFMAIDuaQFMAMHuagFLANruagFLAArvagFLAGHvawFKAIfvawFKANHvawFKAPDvawFJAC7wawFJAE/wawFJAJPwawFI
ANbwawFIAPfwawFHAEPxawFHAGLxawFGAH7xawFGAJbxawFFALHxawFFAL/xawFFAOrxawFFACLyawFFAEDybAFFAHvybAFFAJjybAFFANby
bAFFAPfybQFFADjzbQFFAGDzbQFFAHXzbgFFANjzbgFFAPjzbgFFAEv0bgFFAHz0bwFFANT0bwFFACr1bwFFAFT1bwFEAKD1bwFEAMH1bgFE
APX1bgFEAA/2bgFDAD32bgFDAEj2bgFDAGf2bgFDAGf2bgFDAI32bQFDAML2bQFDAO32bQFDAAP3bQFEAB73bQFFAFP3bgFFALD3bgFFABP4
bgFEAFf4bQFDAH34bQFDAFr4bQFDABn4bQFDAA74bQFDAPn3bQFEANr3bQFEALb3bQFFANj3bQFFAOf3bQFFAAD4bQFFAA/4bAFEABP4bAFE
APD3bAFEANf3bQFEALn3bQFDAJP3bgFCAHX3bgFCAHz3bwFCAJj3bwFCAJf3cAFCAIT3cAFCAHj3cQFCAHr3cQFCAG73cgFDAE33cgFDADH3
cgFDABj3cwFDABH3cwFDAA33cwFDAAr3dAFDAAX3dAFDAAX3dAFDAAv3dAFCABP3cwFCAB73cwFCADv3cgFCAFT3cgFCAGL3cQFCADP3cQFC
ABz3cAFCACT3cAFCAAj3cQFCAK/2cQFCAJH2cQFCAI32cQFCAKD2cQFCAKL2cgFCAJP2cgFDAIL2cgFDAHX2cwFDAHP2cwFDAHn2cwFDAHn2
cwFDAH72cwFDAIH2cwFDAIP2cwFDAIL2cwFDAID2cwFDAH32cwFDAHr2cwFDAHj2cwFDAHb2cwFEAHL2cwFEAHH2cwFEAHD2cwFEAHP2cwFE
AHT2cwFEAHT2cwFEAHX2cwFEAHP2cwFEAHD2cwFEAGz2cwFEAGb2cwFEAGT2cwFEAGL2cwFEAGH2cwFEAGD2cwFEAGL2cwFEAGP2cwFEAGT2
cwFEAGX2cwFEAGP2cwFEAGL2cwFEAGL2cwFEAGL2cwFEAGL2cwFEAGT2cwFEAGb2cwFEAGn2cwFEAG32cwFEAHH2cwFEAHT2cwFEAHj2cwFE
AHn2cwFEAHr2cwFEAHr2cwFEAHn2cwFEAHv2cwFEAHz2cwFEAH/2cwFEAID2cwFEAIH2cwFEAIL2cwFEAIX2cgFEAIT2cgFEAIL2cgFEAIX2
cgFEAIf2cgFEAIf2cgFEAIn2cgFEAIn2cgFEAIn2cgFEAI72cgFEAI/2cgFEAI72cgFEAJH2cgFEAJD2cgFDAI/2cgFDAJP2cgFDAJT2cgFD
AJf2cgFDAJX2cgFDAJP2cgFDAJH2cgFDAI72cgFDAIr2cgFDAIn2cgFDAIr2cgFDAIn2cgFDAIf2cgFDAIj2cgFDAIj2cgFDAIn2cgFDAIn2
cgFDAIj2cgFDAIX2cgFDAIX2cgFDAIP2cgFDAIL2cgFDAIL2cgFDAID2cgFDAIH2cgFDAIH2cgFDAH/2cgFDAID2cgFDAIT2cgFDAIj2cgFD
AI32cgFDAJD2cgFDAIr2cgFDAH32cgFDAH/2cgFDAIP2cwFDAIf2cwFDAIv2cwFDAIj2cwFDAIX2cwFDAHz2cwFDAHf2cwFDAHT2cwFDAHT2
cwFDAHP2cwFDAG32cwFDAGv2cwFDAG72cwFDAG72cwFDAGz2cwFDAGz2cwFDAGz2cwFEAGn2cwFEAGr2cwFEAHH2cwFEAHT2cwFEAHf2cwFE
AHT2cwFEAGr2cwFEAGv2cwFEAG32cwFEAHH2cwFEAHP2cwFEAHX2cwFEAHf2cwFEAHf2cwFEAHb2cwFEAHT2cwFEAHP2dAFEAHP2dAFEAHT2
dAFEAHT2dAFEAHX2dAFEAHX2dAFEAHT2dAFEAHL2dAFEAHT2dAFEAHX2dAFEAHb2dAFEAHT2dAFEAHT2cwFEAHL2cwFEAHP2cwFEAHT2cwFD
AHX2cwFDAHT2cwFDAHj2cwFDAHj2cwFDAHn2cwFDAHj2cwFDAHb2cwFDAHX2cwFDAHP2cwFDAHT2cwFDAHT2cwFDAHX2cwFDAHb2cwFDAHf2
cwFDAHf2cwFDAHb2cwFDAHb2cwFDAHb2cwFDAHb2cwFDAHb2cwFDAHb2cwFDAHb2cwFDAHb2cwFDAHb2cwFDAHb2cwFDAHb2cwFDAHP2cwFD
AG/2cwFDAGr2cwFDAGH2cwFDAFz2cwFDAFX2cwFDAFL2dAFDAFH2dAFDAFP2dAFDAFf2dAFDAIL2dAFDAGj2cwFEAFj2cgFEAGX2cgFEAIf2
cQFFAKH2cQFFAMf2cQFFAOH2cQFFAOr2cQFFANj2cQFFANb2cQFFAPj2cQFFABD3cQFFAB/3cQFGAB33cQFFABL3cQFFAAX3cQFFAAX3cQFF
AAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3
cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFF
AAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3
cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFF
AAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3cQFFAAX3
cQFFAAX3cQFFAAX3cQFFAAX3
  `;
}
})();
