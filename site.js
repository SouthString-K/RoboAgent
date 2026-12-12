(() => {
  const $ = (id) => document.getElementById(id);
  const getLanguage = () => document.documentElement.lang;
  const en = () => getLanguage() === "en";
  const translations = [...document.querySelectorAll("[data-en]")].map(
    (node) => [node, node.textContent],
  );
  const labels = [...document.querySelectorAll("[data-aria-en]")].map(
    (node) => [node, node.getAttribute("aria-label")],
  );
  const languageButtons = [...document.querySelectorAll(".language button")];
  const regionSelect = $("region");
  const objectSelect = $("instance");
  const regions = {
    large_office_area: ["西侧办公区", "West office"],
    household_furniture_area: ["家具区", "Home interior"],
    office_area: ["东侧办公区", "East office"],
    club_workshop_area: ["工作间", "Workshop"],
    robot_lab_area: ["机器人实验区", "Robotics lab"],
    quadruped_training_area: ["四足训练区", "Quadruped training area"],
    humanoid_operation_area: ["人形机器人操作区", "Humanoid work area"],
    circulation: ["通道", "Circulation"],
  };
  const categories = {
    barrier: "隔挡",
    bed: "床",
    bowl: "碗",
    box: "箱子",
    cabinet: "柜子",
    chair: "椅子",
    climbing_net: "攀爬网",
    clothes_rack: "衣架",
    coffee_table: "茶几",
    dining_table: "餐桌",
    door: "门",
    fence: "围栏",
    fire_extinguisher_box: "灭火器箱",
    lamp: "灯",
    machine: "设备",
    mirror: "镜子",
    nightstand: "床头柜",
    office_chair: "办公椅",
    office_desk: "办公桌",
    pillar: "立柱",
    pillow: "靠垫",
    pipe: "立管",
    rock_bed: "碎石床",
    sand_pit: "沙坑",
    shelf: "置物架",
    sink: "洗手台",
    sofa: "沙发",
    tray: "托盘",
    trophy: "奖杯",
    tv_stand: "电视柜",
    vanity_table: "梳妆台",
    wall: "墙体",
    wardrobe: "衣柜",
    workbench: "工作台",
  };
  const map = window.humanoidSiteMap;
  let currentRegion = "large_office_area";
  let currentObject = "office_desk_o7";
  function categoryName(object) {
    if (!en()) return categories[object.category] ?? object.category;
    const words = object.category.replaceAll("_", " ");
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  function textOption(label, value) {
    return new Option(label, value);
  }
  function positionBox(node, bounds) {
    const [x0, x1, y0, y1] = bounds;
    const [west, east, south, north] = map.bounds;
    Object.assign(node.style, {
      left: (100 * (y0 - south)) / (north - south) + "%",
      top: (100 * (east - x1)) / (east - west) + "%",
      width: (100 * (y1 - y0)) / (north - south) + "%",
      height: (100 * (x1 - x0)) / (east - west) + "%",
    });
  }
  function showObject() {
    const object = map.objects.find((o) => o.name === currentObject);
    if (!object) return;
    const [x, y] = object.anchor;
    const [west, east, south, north] = map.bounds;
    const low = object.bbox_min,
      high = object.bbox_max;
    positionBox($("region-box"), map.regions[object.region]);
    positionBox($("object-box"), [low[0], high[0], low[1], high[1]]);
    $("map-marker").style.left = (100 * (y - south)) / (north - south) + "%";
    $("map-marker").style.top = (100 * (east - x)) / (east - west) + "%";
    $("object-name").textContent = categoryName(object);
    $("object-id").textContent = object.name;
    $("object-xy").textContent =
      [x, y].map((v) => v.toFixed(2)).join(", ") + " m";
    $("object-size").textContent =
      object.size.map((v) => v.toFixed(2)).join(" × ") + " m";
  }
  function showArea() {
    if (!map) return;
    const objects = map.objects.filter((o) => o.region === currentRegion);
    if (!objects.some((o) => o.name === currentObject))
      currentObject = objects[0].name;
    objectSelect.replaceChildren(
      ...objects.map((o) =>
        textOption(
          categoryName(o) + " · " + String(o.instance_id).padStart(3, "0"),
          o.name,
        ),
      ),
    );
    objectSelect.value = currentObject;
    showObject();
  }
  function showRegions() {
    if (!map) return;
    regionSelect.replaceChildren(
      ...Object.entries(regions).map(([key, names]) =>
        textOption(names[en() ? 1 : 0], key),
      ),
    );
    regionSelect.value = currentRegion;
    showArea();
  }
  // Convert the horizontal map image back to the site's +Y-right, +X-up frame.
  $("plot").addEventListener("click", (event) => {
    const box = $("plot").getBoundingClientRect(),
      [xMin, xMax, yMin, yMax] = map.bounds;
    const x = xMax - ((event.clientY - box.top) / box.height) * (xMax - xMin);
    const y = yMin + ((event.clientX - box.left) / box.width) * (yMax - yMin);
    const slack = ((yMax - yMin) * 7) / box.width;
    const distance = (o) =>
      Math.hypot(
        Math.max(o.bbox_min[0] - x, x - o.bbox_max[0], 0),
        Math.max(o.bbox_min[1] - y, y - o.bbox_max[1], 0),
      );
    const nearby = map.objects.filter((o) => distance(o) <= slack);
    nearby.sort(
      (a, b) =>
        distance(a) - distance(b) ||
        Math.hypot(a.anchor[0] - x, a.anchor[1] - y) -
          Math.hypot(b.anchor[0] - x, b.anchor[1] - y),
    );
    if (nearby.length) {
      currentRegion = nearby[0].region;
      currentObject = nearby[0].name;
      showRegions();
    }
  });
  regionSelect.addEventListener("change", () => {
    currentRegion = regionSelect.value;
    showArea();
  });
  objectSelect.addEventListener("change", () => {
    currentObject = objectSelect.value;
    showObject();
  });
  new ResizeObserver(([entry]) => {
    $("plot").parentElement.style.setProperty(
      "--scale-px",
      (entry.contentRect.width * 5) / 44.1 + "px",
    );
  }).observe($("plot"));
  function setLanguage(language) {
    document.documentElement.lang = language;
    $("environment-open").href = "./environment/index.html?project=1&from=method" + (en() ? "&lang=en" : "");
    translations.forEach(([node, zh]) => {
      node.textContent = en() ? node.dataset.en : zh;
    });
    labels.forEach(([node, zh]) => {
      node.setAttribute("aria-label", en() ? node.dataset.ariaEn : zh);
    });
    document.title = en()
      ? "G1 in the lab · RoboAgent"
      : "G1 递水实验 · RoboAgent";
    languageButtons.forEach((button) =>
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.lang === language),
      ),
    );
    showRegions();
    try {
      localStorage.setItem("humanoid-nav-lang", language);
    } catch {}
    window.dispatchEvent(new Event("languagechange"));
  }
  languageButtons.forEach((button) =>
    button.addEventListener("click", () => setLanguage(button.dataset.lang)),
  );
  let firstLanguage = "zh-CN";
  try {
    if (localStorage.getItem("humanoid-nav-lang") === "en")
      firstLanguage = "en";
  } catch {}
  setLanguage(firstLanguage);

  const links = [...$("site-nav").querySelectorAll("a")];
  const observed = links.map((link) => $(link.hash.slice(1)));
  function activeSection() {
    const anchor = Math.min(window.innerHeight * 0.4, 300);
    const active = observed
      .filter((node) => node.getBoundingClientRect().top <= anchor)
      .at(-1);
    for (const link of links) {
      if (active && link.hash === "#" + active.id)
        link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }
  let ticking = false;
  window.addEventListener(
    "scroll",
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(() => {
          activeSection();
          ticking = false;
        });
      }
    },
    { passive: true },
  );
  activeSection();
  const codeDialog = $("code-dialog");
  function openCode() {
    if (!codeDialog.open) codeDialog.showModal();
  }
  $("code-open").addEventListener("click", openCode);
  function handleCodeHash() {
    if (location.hash === "#code") openCode();
  }
  codeDialog.addEventListener("close", () => {
    if (location.hash === "#code") history.replaceState(null, "", location.pathname + location.search);
  });
  window.addEventListener("hashchange", handleCodeHash);
  handleCodeHash();
  $("code-dialog").addEventListener("click", (event) => {
    if (event.target === $("code-dialog")) $("code-dialog").close();
  });
  $("copy-citation").addEventListener("click", async () => {
    const cite = $("copy-citation").previousElementSibling.textContent.trim().replace(/\s+/g, " ");
    try {
      await navigator.clipboard.writeText(cite);
      $("copy-status").textContent = en() ? "Copied" : "已复制";
    } catch {
      const range = document.createRange();
      range.selectNodeContents($("copy-citation").previousElementSibling);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      $("copy-status").textContent = en()
        ? "Selected for copying"
        : "引文已选中，可复制";
    }
  });
  document.addEventListener(
    "play",
    (event) => {
      const player = event.target;
      if (
        !(player instanceof HTMLVideoElement) ||
        player.closest("#sim-viewer,#room-viewer")
      )
        return;
      document.querySelectorAll("video").forEach((other) => {
        if (other !== player && !other.closest("#sim-viewer,#room-viewer"))
          other.pause();
      });
    },
    true,
  );
})();
(() => {
  const english = () => document.documentElement.lang === "en";
  const player = document.getElementById("exploration-player");
  const modes = [...document.querySelectorAll("[data-exp]")];
  let generation = 0,
    desiredTime = 0;
  for (const button of modes) {
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-pressed") === "true") return;
      const id = ++generation,
        wasPlaying = !player.paused;
      if (player.readyState) desiredTime = player.currentTime;
      const next = "./assets/scan/exploration-" + button.dataset.exp;
      modes.forEach((other) =>
        other.setAttribute("aria-pressed", String(other === button)),
      );
      player.poster = next + ".webp";
      player.src = next + ".mp4";
      player.addEventListener(
        "loadedmetadata",
        () => {
          if (id !== generation) return;
          player.currentTime = Math.min(desiredTime, player.duration);
          if (wasPlaying) player.play().catch(() => {});
        },
        { once: true },
      );
      player.load();
    });
  }
  const records = [
    [
      "NAV_ARRIVED",
      "抵达办公桌观察点，终点位置误差 5.5 厘米。",
      "Reached the desk observation waypoint with 5.5 cm position error.",
    ],
    [
      "POSTCHECK_OK",
      "仿真记录到五指与瓶身接触，水瓶最高离桌 8.79 厘米。",
      "The simulator recorded five-finger contact and 8.79 cm of bottle clearance above the table.",
    ],
    [
      "POSTCHECK_OK",
      "松手并退臂后，仿真接收者的掌面仍以 3.33 N 托住水瓶。",
      "After release and arm retraction, the simulated recipient’s palm supported the bottle with 3.33 N.",
    ],
  ];
  const executionClips = {
    1: {
      file: "vla-grasp",
      title: ["SmolVLA 蓝盖瓶抓取仿真", "SmolVLA blue-cap bottle grasp in MuJoCo"],
      context: ["SmolVLA · MuJoCo", "SmolVLA · MuJoCo"],
      note: [
        "MuJoCo 闭环推理。SmolVLA 根据指令、三路 RGB 和右臂状态控制合指与抬升。水瓶最高离桌 8.79 厘米，五指触瓶，未碰桌。",
        "Closed-loop MuJoCo rollout. SmolVLA uses the instruction, three RGB views and right-arm state to close the hand and lift the bottle. The bottle clears the table by 8.79 cm with five-finger contact and no desk contact.",
      ],
    },
    2: {
      file: "vla-handover",
      title: ["SmolVLA 坐姿递水仿真", "SmolVLA seated handover in MuJoCo"],
      context: ["SmolVLA 与脚本控制 · MuJoCo", "SmolVLA and scripted control · MuJoCo"],
      note: [
        "MuJoCo 递交记录。脚本先对位并用逆解补偿末端目标，SmolVLA 输出伸手和松手动作。仿真接收者托稳水瓶后由脚本收臂，最终掌面承托力 3.33 N。",
        "MuJoCo handover. Scripted alignment and inverse-kinematics correction prepare the arm. SmolVLA commands the reach and opening. Scripted retraction follows palm support. Final simulated palm force is 3.33 N.",
      ],
    },
  };
  const languageIndex = () => (english() ? 1 : 0);
  function showClip(video, clip) {
    const source = "./assets/paper/" + clip.file;
    if (video.getAttribute("src") !== source + ".mp4") {
      video.pause();
      video.poster = source + ".webp";
      video.src = source + ".mp4";
      video.load();
    }
    video.setAttribute("aria-label", clip.title[languageIndex()]);
  }
  const skillDialog = document.getElementById("skill-execution-dialog");
  const skillPlayer = document.getElementById("skill-execution-video");
  const skillNote = document.getElementById("skill-execution-note");
  const skillChoices = [...skillDialog.querySelectorAll("[data-skill-choice]")];
  let skillChoice = 1;
  function showSkillChoice() {
    const clip = executionClips[skillChoice];
    showClip(skillPlayer, clip);
    skillNote.textContent = clip.note[languageIndex()];
    for (const button of skillChoices) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.skillChoice) === skillChoice));
    }
  }
  document.getElementById("context-skill-open").addEventListener("click", () => {
    showSkillChoice();
    skillDialog.showModal();
  });
  for (const button of skillChoices) {
    button.addEventListener("click", () => {
      skillChoice = Number(button.dataset.skillChoice);
      showSkillChoice();
    });
  }
  skillDialog.addEventListener("close", () => skillPlayer.pause());
  window.addEventListener("languagechange", () => {
    if (skillDialog.open) showSkillChoice();
  });
  let active = 0;
  const archButtons = [...document.querySelectorAll("[data-arch]")];
  const archAction = document.getElementById("arch-action");
  const archPlayer = document.getElementById("arch-skill-video");
  const archContext = document.getElementById("arch-skill-context");
  function showRecord() {
    const row = records[active];
    document.getElementById("arch-eye").src =
      "./assets/paper/arch-rgb-" + active + ".webp";
    const clip = executionClips[active];
    archAction.hidden = Boolean(clip);
    archPlayer.hidden = !clip;
    if (clip) {
      showClip(archPlayer, clip);
      archContext.textContent = clip.context[languageIndex()];
    } else {
      archPlayer.pause();
      archContext.textContent = english() ? "Navigation simulation" : "导航仿真";
    }
    document.getElementById("arch-result").textContent = row[0];
    document.getElementById("arch-evidence").textContent =
      row[english() ? 2 : 1];
    archButtons.forEach((button, i) =>
      button.setAttribute("aria-pressed", String(i === active)),
    );
  }
  archButtons.forEach((button, i) =>
    button.addEventListener("click", () => {
      active = i;
      showRecord();
    }),
  );
  window.addEventListener("languagechange", showRecord);
  showRecord();
})();
