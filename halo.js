(() => {
  "use strict";
  const doc = document;
  const root = doc.documentElement;
  root.classList.add("js");

  /* ------------------------------------------------------------------ *
   * language: window.roboLang() / window.roboTranslate() / languagechange
   * ------------------------------------------------------------------ */
  const readLang = () => ((root.lang || "").toLowerCase().startsWith("zh") ? "zh" : "en");
  const saved = (() => {
    try { return localStorage.getItem("humanoid-nav-lang") || localStorage.getItem("robo-lang"); } catch { return null; }
  })();
  if (saved === "zh" || saved === "en") root.lang = saved === "zh" ? "zh-CN" : "en";

  window.roboLang = () => readLang();

  window.roboTranslate = (lang) => {
    const next = lang === "zh" || lang === "en" ? lang : readLang();
    root.lang = next === "zh" ? "zh-CN" : "en";
    root.dataset.lang = next;
    try { localStorage.setItem("humanoid-nav-lang", next === "zh" ? "zh-CN" : "en"); } catch { /* private mode */ }

    for (const node of doc.querySelectorAll("[data-zh][data-en]")) {
      if (node.firstElementChild) continue; // never clobber markup
      node.textContent = next === "zh" ? node.dataset.zh : node.dataset.en;
    }
    for (const node of doc.querySelectorAll("[data-aria-zh][data-aria-en]")) {
      node.setAttribute("aria-label", next === "zh" ? node.dataset.ariaZh : node.dataset.ariaEn);
    }
    for (const node of doc.querySelectorAll("[data-lang-set]")) {
      node.setAttribute("aria-pressed", String(node.dataset.langSet === next));
    }
    const title = doc.querySelector("title[data-zh][data-en]");
    if (title) title.textContent = next === "zh" ? title.dataset.zh : title.dataset.en;

    if (lang === "en" || lang === "zh") {
      window.dispatchEvent(new CustomEvent("languagechange", { detail: { lang: next } }));
    }
    return next;
  };

  for (const button of doc.querySelectorAll("[data-lang-set]")) {
    button.addEventListener("click", () => window.roboTranslate(button.dataset.langSet));
  }

  /* ------------------------------------------------------------------ *
   * hero: full-viewport photo docks into an inset frame while scrolling
   * ------------------------------------------------------------------ */
  const hero = doc.getElementById("top");
  const stage = doc.getElementById("hero-stage");
  const frame = doc.getElementById("hero-frame");
  const photo = doc.getElementById("hero-photo");
  const copy = doc.getElementById("top-content");
  const scrim = doc.getElementById("hero-scrim");
  const cue = doc.getElementById("hero-cue");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  const clamp = (value) => (value < 0 ? 0 : value > 1 ? 1 : value);
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  let metrics = null;
  let lastProgress = -1;
  let lastTheme = "";
  let lastCurrent = "";

  function measure() {
    if (!hero || !stage || !frame || !photo) return;
    const vw = stage.clientWidth || window.innerWidth;
    const vh = stage.clientHeight || window.innerHeight;
    const iw = photo.naturalWidth || 1152;
    const ih = photo.naturalHeight || 648;
    const aspect = iw / ih;
    const cover = Math.max(vw / iw, vh / ih);
    const renderedW = iw * cover;
    const renderedH = ih * cover;

    let insetW = Math.min(vw * 0.86, 1120);
    let insetH = insetW / aspect;
    const maxH = vh * 0.74;
    if (insetH > maxH) { insetH = maxH; insetW = insetH * aspect; }
    const insetX = (vw - insetW) / 2;
    const insetY = Math.max((vh - insetH) / 2, 72);

    metrics = {
      vw, vh, renderedW, renderedH, insetW, insetH, insetX, insetY,
      radius: vw < 720 ? 18 : 28,
      runway: Math.max(1, hero.offsetHeight - vh),
      top: hero.getBoundingClientRect().top + window.scrollY,
    };
    lastProgress = -1;
  }

  function paintHero(scrollY) {
    if (!metrics) return;
    const progress = reduced.matches ? 0 : clamp((scrollY - metrics.top) / metrics.runway);
    if (progress === lastProgress) return;
    lastProgress = progress;
    if (reduced.matches) {
      photo.style.width = "";
      photo.style.height = "";
      return;
    }
    const e = ease(progress);
    const { vw, vh, renderedW, insetW, insetH, insetX, insetY, radius } = metrics;

    const x = insetX * e;
    const y = insetY * e;
    const w = vw + (insetW - vw) * e;
    const h = vh + (insetH - vh) * e;
    frame.style.clipPath =
      "inset(" + y.toFixed(1) + "px " + (vw - x - w).toFixed(1) + "px " +
      (vh - y - h).toFixed(1) + "px " + x.toFixed(1) + "px round " + (radius * e).toFixed(1) + "px)";

    // Move the whole photograph so a portrait crop opens into the complete frame.
    const focusX = vw < 860 ? 0.74 : 0.78;
    const startX = (vw - renderedW) * focusX;
    const startY = (vh - metrics.renderedH) / 2;
    const scale = 1 + (insetW / renderedW - 1) * e;
    const tx = startX + (insetX - startX) * e;
    const ty = startY + (insetY - startY) * e;
    photo.style.width = renderedW + "px";
    photo.style.height = metrics.renderedH + "px";
    photo.style.transformOrigin = "top left";
    photo.style.transform = "translate3d(" + tx.toFixed(1) + "px," + ty.toFixed(1) + "px,0) scale(" + scale.toFixed(4) + ")";

    const fade = clamp(1 - e * 1.5);
    if (copy) {
      copy.style.opacity = fade.toFixed(3);
      copy.style.transform = "translate3d(0," + (-36 * e).toFixed(1) + "px,0)";
      copy.style.pointerEvents = fade < 0.05 ? "none" : "";
    }
    if (scrim) scrim.style.opacity = (1 - e * 0.85).toFixed(3);
    if (cue) cue.style.opacity = clamp(1 - progress * 4).toFixed(3);
    hero.dataset.docked = progress > 0.98 ? "true" : "false";
  }

  /* nav theme + current section, computed in the same frame as the hero */
  const sections = [...doc.querySelectorAll(".section[id]")];
  const navLinks = [...doc.querySelectorAll("[data-nav-link]")];
  const nav = doc.getElementById("nav");

  function paintChrome(scrollY) {
    if (!nav || !sections.length) return;
    const line = scrollY + nav.offsetHeight + 8;
    let current = sections[0];
    for (const section of sections) {
      if (section.offsetTop <= line) current = section;
    }
    const theme = current?.dataset.theme === "light" ? "light" : "dark";
    if (theme !== lastTheme) {
      lastTheme = theme;
      nav.classList.toggle("nav--light", theme === "light");
    }
    const id = current?.id || "";
    if (id !== lastCurrent) {
      lastCurrent = id;
      for (const link of navLinks) {
        if (link.dataset.navLink === id) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      }
    }
  }

  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(() => {
      ticking = false;
      const y = window.scrollY;
      paintHero(y);
      paintChrome(y);
    });
  }

  measure();
  paintHero(window.scrollY);
  paintChrome(window.scrollY);
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", () => { measure(); onScroll(); }, { passive: true });
  window.addEventListener("orientationchange", () => { measure(); onScroll(); });
  if (photo && !photo.complete) photo.addEventListener("load", () => { measure(); onScroll(); }, { once: true });
  if (reduced.addEventListener) reduced.addEventListener("change", () => { measure(); onScroll(); });

  /* ------------------------------------------------------------------ *
   * compact nav sheet
   * ------------------------------------------------------------------ */
  const menuButton = doc.querySelector("[data-nav-menu]");
  const sheet = doc.getElementById("nav-sheet");
  const setSheet = (open) => {
    if (!menuButton || !sheet) return;
    sheet.hidden = !open;
    menuButton.setAttribute("aria-expanded", String(open));
  };
  if (menuButton && sheet) {
    menuButton.addEventListener("click", () => setSheet(sheet.hidden));
    sheet.addEventListener("click", (event) => {
      if (event.target.closest("a")) setSheet(false);
    });
    doc.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !sheet.hidden) { setSheet(false); menuButton.focus(); }
    });
  }

  /* ------------------------------------------------------------------ *
   * simulation replay: lazy mount of the original sim.js + take pills
   * ------------------------------------------------------------------ */
  const viewer = doc.getElementById("sim-viewer");
  const takeButtons = [...doc.querySelectorAll("[data-take]")];
  let take = "handover";
  let simReady = false;
  let simLoading = false;

  const syncTakes = () => {
    for (const button of takeButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.take === take));
    }
  };

  const fireTake = () => {
    window.dispatchEvent(new CustomEvent("dispatch-take", { detail: { take } }));
  };

  const loadScript = (src) => new Promise((resolve, reject) => {
    const script = doc.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => resolve(script);
    script.onerror = () => reject(new Error("failed: " + src));
    doc.body.appendChild(script);
  });

  async function mountSim() {
    if (simReady || simLoading || !viewer) return;
    simLoading = true;
    viewer.dataset.state = "loading";
    try {
      await loadScript("./assets/sim/disposal-data.js");
      await loadScript("./sim.js");
      simReady = true;
      viewer.dataset.state = "ready";
      fireTake();
    } catch (error) {
      viewer.dataset.state = "error";
      console.error(error);
    } finally {
      simLoading = false;
    }
  }

  for (const button of takeButtons) {
    button.addEventListener("click", () => {
      take = button.dataset.take;
      syncTakes();
      if (simReady) fireTake();
      else mountSim();
    });
  }
  syncTakes();

  if (viewer) {
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          mountSim();
        }
      }, { rootMargin: "600px 0px" });
      observer.observe(viewer);
    } else {
      mountSim();
    }
  }

  /* ------------------------------------------------------------------ *
   * legacy deep link: ?inspect=hand -> #hardware + robo-focus-hand
   * ------------------------------------------------------------------ */
  let inspectHand = false;
  try { inspectHand = new URLSearchParams(window.location.search).get("inspect") === "hand"; } catch { /* ignore */ }
  if (inspectHand) {
    const hardware = doc.getElementById("hardware");
    const focusHand = () => window.dispatchEvent(new CustomEvent("robo-focus-hand", { detail: { source: "deep-link" } }));
    if (hardware) {
      try { history.replaceState(null, "", "#hardware"); } catch { /* ignore */ }
      hardware.scrollIntoView({ block: "start" });
    }
    focusHand();
    window.addEventListener("load", focusHand, { once: true });
    const evidence = doc.querySelector('script[src="./evidence.js"]');
    if (evidence) evidence.addEventListener("load", focusHand, { once: true });
  }

  /* apply the stored / default language once everything is parsed */
  window.roboTranslate(readLang());
})();
