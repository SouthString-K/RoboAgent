(() => {
  const occupancy = new URL("./assets/map/mission-occupancy.png", document.currentScript.src).href;
  const svgNS = "http://www.w3.org/2000/svg";
  // The image is a 5 cm crop of site_occ_5cm.npz with world X right and Y up.
  const map = { left: -19.5, top: 7.5, cellsPerMetre: 20, width: 560, height: 260 };
  const strings = {
    title: ["任务路线图", "Mission map"],
    office: ["西侧办公区", "West office"],
    corridor: ["通道", "Corridor"],
    furniture: ["家具区", "Furniture area"],
    pickup: ["取物桌", "Pickup desk"],
    start: ["G1 起点", "G1 start"],
    doctor: ["医生", "Doctor"],
    woman: ["女士", "Woman"],
    worker: ["工人", "Worker"],
    selected: ["接收者", "Recipient"],
    robot: ["G1 位置", "G1 position"],
    overview: ["计划全程", "Full plan"],
    planned: ["当前路段", "Current leg"],
    travelled: ["已走", "Travelled"],
    open: ["未占用区", "Unoccupied space"],
    occupied: ["占用区", "Occupied space"],
    ready: ["场地就绪", "Scene ready"],
    waiting: ["等待机器人定位", "Waiting for G1"],
    live: ["实时遥测", "Live telemetry"],
    replay: ["录像回放", "Recorded replay"],
    success: ["任务完成", "Run complete"],
    failed: ["任务未完成", "Run incomplete"],
    cancelled: ["任务已停止", "Run stopped"],
    description: [
      "从左到右依次为西侧办公区、通道和家具区。向右为 X 正向，向上为 Y 正向。",
      "Top-down view showing the west office, corridor and furniture area from left to right, with positive X to the right and positive Y up.",
    ],
  };
  let mounted;
  let runId;
  let trace = [];
  let robot;

  function point(value) {
    return Array.isArray(value) && Number.isFinite(value[0]) && Number.isFinite(value[1])
      ? value.slice(0, 2) : null;
  }

  function project(xy) {
    return [
      (xy[0] - map.left) * map.cellsPerMetre,
      (map.top - xy[1]) * map.cellsPerMetre,
    ].map(value => Math.round(value * 10) / 10);
  }

  function attribute(el, name, value) {
    const next = String(value);
    if (el.getAttribute(name) !== next) el.setAttribute(name, next);
  }

  function text(el, value) {
    if (el.textContent !== value) el.textContent = value;
  }

  function move(el, xy) {
    el.classList.toggle("is-visible", Boolean(xy));
    if (xy) attribute(el, "transform", `translate(${project(xy).join(" ")})`);
  }

  function drawPath(el, points) {
    const pixels = Array.isArray(points) ? points.map(point).filter(Boolean).map(project) : [];
    const visible = pixels.length > 1;
    attribute(el, "points", visible ? pixels.map(xy => xy.join(",")).join(" ") : "");
    return visible;
  }

  function mount(host) {
    const heading = document.getElementById("mission-map-title");
    host.setAttribute("role", "region");
    host.setAttribute("aria-labelledby", "mission-map-title");
    host.innerHTML = `
      <div class="mission-map-header">
        ${!heading || host.contains(heading) ? '<h4 id="mission-map-title" data-map-text="title"></h4>' : ""}
        <span class="mission-map-status" role="status"><i aria-hidden="true"></i><span data-map-status></span></span>
      </div>
      <svg class="mission-map-plot" viewBox="0 0 ${map.width} ${map.height}" role="img" aria-labelledby="mission-map-description">
        <title id="mission-map-description"></title>
        <defs>
          <pattern id="mission-map-grid" x="10" y="10" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M0 0H20 M0 0V20" />
          </pattern>
        </defs>
        <image href="${occupancy}" width="${map.width}" height="${map.height}"></image>
        <rect width="${map.width}" height="${map.height}" fill="url(#mission-map-grid)" aria-hidden="true"></rect>
        <g data-map-obstacles class="mission-map-obstacles"></g>
        <g class="mission-map-zones">
          <text x="16" y="23" data-map-text="office"></text>
          <text x="280" y="23" text-anchor="middle" data-map-text="corridor"></text>
          <text x="438" y="23" data-map-text="furniture"></text>
        </g>
        <polyline class="mission-map-path mission-map-overview" data-map-overview></polyline>
        <polyline class="mission-map-path mission-map-plan-halo" data-map-plan-halo></polyline>
        <polyline class="mission-map-path mission-map-plan" data-map-plan></polyline>
        <polyline class="mission-map-path mission-map-travel" data-map-travel></polyline>
        <g class="mission-map-place mission-map-pickup" data-map-pickup>
          <path class="mission-map-leader" d="M0 5l9 13h7"></path>
          <rect class="mission-map-pin" x="-4.6" y="-4.6" width="9.2" height="9.2" rx="1.1"></rect>
          <text class="mission-map-label" x="20" y="22" data-map-text="pickup"></text>
        </g>
        <g class="mission-map-place mission-map-start" data-map-start>
          <circle class="mission-map-pin" r="4.6"></circle>
          <text class="mission-map-label" x="10" y="-7" data-map-text="start"></text>
        </g>
        ${["doctor", "woman"].map(key => `
          <g class="mission-map-place mission-map-person" data-map-person="${key}">
            <path class="mission-map-leader"></path>
            <circle class="mission-map-target-ring" r="8"></circle>
            <circle class="mission-map-pin" r="4.5"></circle>
            <text class="mission-map-label" x="17" data-map-text="${key}"></text>
          </g>`).join("")}
        <g class="mission-map-place mission-map-worker" data-map-worker>
          <circle class="mission-map-pin" r="3.5"></circle>
          <text class="mission-map-label" x="-7" y="4" text-anchor="end" data-map-text="worker"></text>
        </g>
        <g class="mission-map-place mission-map-robot" data-map-robot>
          <circle class="mission-map-robot-ring" r="8.6"></circle>
          <circle class="mission-map-pin" r="5.1"></circle>
          <text class="mission-map-label" x="0" y="-12" text-anchor="middle">G1</text>
        </g>
        <g class="mission-map-scale" transform="translate(271 238)">
          <text x="20" y="-6" text-anchor="middle">2 m</text>
          <path d="M0-2v4h40v-4"></path>
        </g>
      </svg>
      <div class="mission-map-caption">
        <ul class="mission-map-legend">
          ${["robot", "overview", "planned", "travelled", "open", "occupied"].map(key => `
            <li class="mission-map-key mission-map-key-${key}"${key === "overview" ? " hidden" : ""}>
              <i aria-hidden="true"></i><span data-map-text="${key}"></span>
            </li>`).join("")}
        </ul>
        <div class="mission-map-current-target" data-map-target hidden>
          <i aria-hidden="true"></i><span></span>
        </div>
      </div>`;
    const get = query => host.querySelector(query);
    return {
      host, textItems: host.querySelectorAll("[data-map-text]"),
      status: get("[data-map-status]"), description: get("#mission-map-description"),
      start: get("[data-map-start]"), pickup: get("[data-map-pickup]"),
      obstacles: get("[data-map-obstacles]"), robot: get("[data-map-robot]"), worker: get("[data-map-worker]"),
      travel: get("[data-map-travel]"), plan: get("[data-map-plan]"), planHalo: get("[data-map-plan-halo]"),
      overview: get("[data-map-overview]"), overviewKey: get(".mission-map-key-overview"),
      target: get("[data-map-target]"),
      people: Object.fromEntries(["doctor", "woman"].map(key => [key, get(`[data-map-person="${key}"]`)])),
    };
  }

  function mergeScene(scene, override) {
    if (!override) return scene;
    const people = new Map((scene?.people || []).map(person => [person.recipient || person.id, person]));
    for (const person of override.people || []) {
      const key = person.recipient || person.id;
      people.set(key, { ...people.get(key), ...person });
    }
    return { ...scene, ...override, people: Array.from(people.values()) };
  }

  function drawObstacles(el, obstacles) {
    const rectangles = (obstacles || []).flatMap(obstacle => {
      const xy = point(obstacle.xy);
      const size = point(obstacle.size);
      if (!xy || !size || size.some(extent => extent <= 0)) return [];
      const [x, y] = project(xy);
      const [width, height] = size.map(extent => extent * map.cellsPerMetre);
      return [[x - width / 2, y - height / 2, width, height]];
    });
    const key = rectangles.join(";");
    if (el.dataset.rectangles === key) return;
    el.dataset.rectangles = key;
    el.replaceChildren(...rectangles.map(([x, y, width, height]) => {
      const rect = document.createElementNS(svgNS, "rect");
      for (const [name, value] of Object.entries({ x, y, width, height })) attribute(rect, name, value);
      return rect;
    }));
  }

  function updateTrace(snapshot) {
    const id = snapshot?.id || snapshot?.recipient;
    if (id !== runId) {
      runId = id;
      trace = [];
      robot = null;
    }
    const published = snapshot?.trace || snapshot?.update?.trace;
    if (Array.isArray(published) && (published.length || snapshot?.mode === "replay")) {
      trace = published.map(point).filter(Boolean);
    }
    const latest = point(snapshot?.update?.robot_xy) || trace.at(-1);
    if (!latest) {
      if (snapshot?.mode === "replay") robot = null;
      return;
    }
    robot = latest;
    const previous = trace.at(-1);
    if (!previous || Math.hypot(latest[0] - previous[0], latest[1] - previous[1]) >= 0.04) {
      trace.push(latest);
    }
  }

  window.renderMissionMap = (scene, snapshot, lang) => {
    const host = document.getElementById("mission-map");
    if (!host) return;
    const currentScene = mergeScene(scene, snapshot?.scene);
    host.hidden = !currentScene;
    if (!currentScene) return;
    if (mounted?.host !== host) mounted = mount(host);
    const view = mounted;
    const language = typeof lang === "string" && lang.startsWith("en") ? 1 : 0;
    const t = key => strings[key][language];
    const selected = snapshot?.recipient;
    const people = Object.fromEntries((currentScene.people || []).map(person => [person.recipient, person]));
    if (selected && snapshot?.target?.recipient === selected) {
      people[selected] = { ...people[selected], ...snapshot.target };
    }

    for (const el of view.textItems) text(el, t(el.dataset.mapText));
    drawObstacles(view.obstacles, currentScene.obstacles);
    move(view.pickup, point(currentScene.pickup?.xy));
    move(view.worker, point((currentScene.people || []).find(person => person.id === "per_office_standing")?.xy));
    updateTrace(snapshot);
    move(view.start, robot ? null : point(currentScene.spawn?.xy));
    move(view.robot, robot);
    drawPath(view.travel, trace);
    view.overviewKey.hidden = !drawPath(view.overview, snapshot?.route?.overview);
    const activeNavigation = snapshot?.state === "running"
      && ["navigate_pickup", "carry"].includes(snapshot?.update?.phase);
    drawPath(view.plan, activeNavigation ? snapshot.route?.path : []);
    attribute(view.planHalo, "points", view.plan.getAttribute("points"));

    for (const [key, group] of Object.entries(view.people)) {
      const xy = point(people[key]?.xy);
      const other = point(people[key === "doctor" ? "woman" : "doctor"]?.xy);
      const above = xy && other ? xy[1] > other[1] : key === "woman";
      move(group, xy);
      group.classList.toggle("is-selected", selected === key);
      attribute(group.querySelector("path"), "d", above ? "M4-4l5-9h5" : "M4 4l5 9h5");
      attribute(group.querySelector("text"), "y", above ? -9 : 17);
    }

    const recipient = people[selected];
    const recipientName = recipient?.label?.[language ? "en" : "zh"] || (recipient && strings[selected] && t(selected));
    view.target.hidden = !recipientName;
    const xy = point(recipient?.xy);
    const coordinates = xy?.map(value => value.toFixed(2).replace("-", "−")).join(", ");
    const region = recipient?.region === "household_furniture_area" ? t("furniture") : t("selected");
    const targetText = recipientName ? `${region} · ${recipientName}${coordinates ? `  (${coordinates}) m` : ""}` : "";
    text(view.target.querySelector("span"), targetText);
    const state = snapshot?.state;
    const status = snapshot?.mode === "replay" ? "replay"
      : state === "running" ? (robot ? "live" : "waiting") : (strings[state] ? state : "ready");
    view.host.dataset.mapState = status;
    text(view.status, t(status));
    text(view.description, [t("description"), targetText, t(status)].filter(Boolean).join(" "));
  };
})();
