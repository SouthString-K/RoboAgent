(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const stage = $("cover-stage");
  if (!stage) return;

  const en = () => document.documentElement.lang === "en";
  const pick = (pair) => pair[en() ? 1 : 0];
  const reduced = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const canvas = $("g1-canvas");
  const modelBox = $("cover-model");
  const statusNode = $("g1-status");
  const resetButton = $("g1-reset");
  const caption = $("cover-caption");
  const modeButtons = { photo: $("mode-photo"), model: $("mode-model") };
  const viewButtons = [
    ...stage.parentElement.querySelectorAll(".rail-views [data-view]"),
  ].filter((button) => button !== stage);
  const panels = { body: $("rail-body"), head: $("rail-head"), hand: $("rail-hand") };

  const TEXT = {
    loading: ["正在载入 G1 模型…", "Loading the G1 model…"],
    ready: [
      "拖动环视 · 方向键转动 · ＋ / － 缩放",
      "Drag to orbit · arrows rotate · + / − zoom",
    ],
    missing: [
      "3D 观察脚本没有载入，任务画面保持可见，可重试。",
      "The 3D viewer script did not load, so task frames stay visible. Retry to try again.",
    ],
    nogpu: [
      "此设备无法启用 WebGL，任务画面保持可见，可重试。",
      "WebGL is unavailable here, so task frames stay visible. Retry to try again.",
    ],
    failed: [
      "模型没有载入成功，任务画面保持可见，可重试。",
      "The model did not load, so task frames stay visible. Retry to try again.",
    ],
    retry: ["重试载入", "Retry"],
  };
  const CAPTION = {
    photo: ["任务画面 · 递水任务", "Task frames · water delivery"],
    body: ["3D 观察 · 整机", "3D look · whole body"],
    head: ["3D 观察 · 头部", "3D look · head"],
    hand: ["Inspire FTP · 右手", "Inspire FTP · right hand"],
  };

  let mode = "photo";
  let view = "body";
  let state = "idle"; // idle | loading | ready | error
  let errorKey = "failed";
  let instrument = null;
  let creation = null;
  let onScreen = true;

  function hasWebGL() {
    try {
      const probe = document.createElement("canvas");
      const gl =
        probe.getContext("webgl2") || probe.getContext("webgl");
      if (!gl) return false;
      const lose = gl.getExtension("WEBGL_lose_context");
      if (lose) lose.loseContext();
      return true;
    } catch (error) {
      return false;
    }
  }

  function ensureInstrument() {
    if (creation) return creation;
    creation = (async () => {
      if (typeof window.createRoboInstrument !== "function") {
        errorKey = "missing";
        throw new Error("createRoboInstrument is not defined");
      }
      if (!hasWebGL()) {
        errorKey = "nogpu";
        throw new Error("WebGL is unavailable");
      }
      const api = await window.createRoboInstrument(canvas);
      if (
        !api ||
        typeof api.focus !== "function" ||
        typeof api.setVisible !== "function"
      ) {
        errorKey = "failed";
        throw new Error("unexpected viewer API");
      }
      return api;
    })();
    return creation;
  }

  function statusText() {
    if (state === "loading") return pick(TEXT.loading);
    if (state === "ready") return pick(TEXT.ready);
    if (state === "error") return pick(TEXT[errorKey]);
    return "";
  }

  function render() {
    stage.dataset.mode = mode;
    stage.dataset.view = view;
    stage.dataset.show = mode === "model" && state === "ready" ? "model" : "photo";
    modeButtons.photo.setAttribute("aria-pressed", String(mode === "photo"));
    modeButtons.model.setAttribute("aria-pressed", String(mode === "model"));
    for (const button of viewButtons) {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.view === view),
      );
    }
    for (const [key, node] of Object.entries(panels)) {
      if (node) node.hidden = key !== view;
    }
    caption.hidden = mode !== "model";
    caption.textContent = pick(CAPTION[mode === "model" ? view : "photo"]);
    modelBox.dataset.state = state;
    statusNode.textContent = statusText();
    resetButton.textContent = pick(TEXT.retry);
    resetButton.hidden = state !== "error";
  }

  function syncVisibility() {
    if (!instrument) return;
    const visible = mode === "model" && onScreen && !document.hidden;
    if (visible) {
      instrument.setVisible(true);
    } else {
      instrument.setVisible(false);
    }
  }

  async function setMode(next) {
    if (next === mode) return;
    mode = next;
    render();

    if (mode === "photo") {
      modelBox.hidden = true;
      syncVisibility();
      return;
    }

    modelBox.hidden = false;
    if (state === "error") {
      render();
      return;
    }
    if (!instrument) {
      state = "loading";
      render();
      try {
        instrument = await ensureInstrument();
      } catch (error) {
        state = "error";
        creation = null;
        render();
        return;
      }
    }
    state = "ready";
    render();
    if (mode !== "model") return;
    syncVisibility();
    instrument.focus(view);
  }

  function setView(next) {
    view = next;
    render();
    if (mode === "model" && instrument && state === "ready") {
      instrument.focus(view);
    } else if (mode === "photo") {
      setMode("model");
    }
  }

  modeButtons.photo.addEventListener("click", () => setMode("photo"));
  modeButtons.model.addEventListener("click", () => setMode("model"));
  for (const button of viewButtons) {
    button.addEventListener("click", () => setView(button.dataset.view));
  }
  resetButton.addEventListener("click", () => {
    creation = null;
    state = "idle";
    instrument = null;
    mode = "photo";
    render();
    setMode("model");
  });
  $("g1-view-reset")?.addEventListener("click", () => instrument?.reset());

  // 离屏或标签页隐藏时暂停渲染
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      (entries) => {
        for (const entry of entries) onScreen = entry.isIntersecting;
        syncVisibility();
      },
      { threshold: 0.01 },
    ).observe(stage);
  }
  document.addEventListener("visibilitychange", syncVisibility);

  // 有项目意义的动作：复用页面已有的场地模型、语义地图与技能对话框
  $("act-route")?.addEventListener("click", () => {
    document.querySelector('[data-iso-view="overview"]')?.click();
    $("site-model")?.scrollIntoView({
      behavior: reduced() ? "auto" : "smooth",
      block: "start",
    });
  });
  $("act-semantic")?.addEventListener("click", () => {
    document.querySelector("[data-semantic-target-open]")?.click();
  });
  function openSkill(choice) {
    const opener = $("context-skill-open");
    const dialog = $("skill-execution-dialog");
    const player = $("skill-execution-video");
    const button = dialog?.querySelector(
      '[data-skill-choice="' + choice + '"]',
    );
    if (!opener || !dialog || !player || !button) return;
    opener.click();
    button.click();
    // Begin playback while the click still carries a browser user gesture.
    player.play().catch(() => {});
    if (!dialog.dataset.instrumentPause) {
      dialog.dataset.instrumentPause = "1";
      dialog.addEventListener("close", () => player.pause());
    }
  }
  $("act-grasp")?.addEventListener("click", () => openSkill(1));
  $("act-handover")?.addEventListener("click", () => openSkill(2));

  window.addEventListener("languagechange", render);
  render();
  const requestedView = new URLSearchParams(location.search).get("inspect");
  if (Object.hasOwn(panels, requestedView)) setView(requestedView);
})();
