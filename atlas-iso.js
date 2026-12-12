/* atlas-iso.js — 场地轴测模型（建筑剖切）
 * 几何：environment/base-model.js（window.EnvironmentBaseModel，实测仿真场地，Z 向上，单位米）
 * 路线：assets/live-replays/woman-route.js（由 assets/live-replays/woman.json 的 samples[].robot_xy 离线简化）
 * 坐标：assets/map/objects.js（window.humanoidSiteMap）、assets/map/mission-scene.js（window.MISSION_SCENE）
 * 机位：environment/stations.js（window.SITE_STATIONS）
 * WebGL 只在视角变化时重绘；路线动画只重绘 2D 标注层；不可见时暂停。
 * 录像对照：首次点“录像对照”才加载 assets/live-replays/woman.mp4 与 woman.json，
 *           用 samples[].t / robot_xy / phase 映射 video.currentTime（不是匀速示意）。
 */
(() => {
  'use strict';
  const scriptEl = document.currentScript;
  const assetUrl = (path) => new URL(path, (scriptEl && scriptEl.src) || document.baseURI).href;
  if (scriptEl && scriptEl.src && !document.querySelector('link[data-scene-replay]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = assetUrl('scene-replay.css');
    link.dataset.sceneReplay = '';
    document.head.appendChild(link);
  }
  const figure = document.getElementById('site-model');
  if (!figure) return;
  const stage = figure.querySelector('.site-model-stage');
  const glCanvas = figure.querySelector('.site-model-gl');
  const ink = figure.querySelector('.site-model-ink');
  const status = figure.querySelector('.site-model-status');
  const viewButtons = [...figure.querySelectorAll('[data-iso-view]')];
  const playButton = figure.querySelector('[data-iso-act="play"]');
  const model = window.EnvironmentBaseModel;
  const site = window.humanoidSiteMap;
  const scene = window.MISSION_SCENE;
  const stations = window.SITE_STATIONS || [];
  const replay = window.WOMAN_ROUTE;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const english = () => document.documentElement.lang === 'en';
  const tr = (zh, en) => (english() ? en : zh);

  /* ---------- 视角与剖切 ---------- */
  const HOME = { target: [-5.4, 1.1, 0.5], yaw: 1.16, pitch: 0.65, zoom: 1 };
  const view = { target: [...HOME.target], yaw: HOME.yaw, pitch: HOME.pitch, zoom: HOME.zoom };
  const DISTANCE = 240;
  const CUT = 1.55;                      // 剖切高度（米）：高于此的面不绘制
  const CLIP = [-19.9, 9.4, -7.2, 9.4];   // 任务走廊：xmin, xmax, ymin, ymax
  let cw = 1, ch = 1, dpr = 1, focal = 1, principal = [0, 0], basis = null, eye = [0, 0, 0];
  let dirty = true, visible = false, tween = null;

  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  function updateCamera() {
    const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    const forward = [cp * Math.cos(view.yaw), cp * Math.sin(view.yaw), -sp];
    const right = norm(cross(forward, [0, 0, 1]));
    const down = cross(forward, right);
    eye = view.target.map((v, i) => v - forward[i] * DISTANCE);
    basis = [right[0], down[0], forward[0], right[1], down[1], forward[1], right[2], down[2], forward[2]];
    const span = Math.max(35, 18 * (cw / ch)) / view.zoom;
    focal = (DISTANCE * cw) / span;
    principal = [cw / 2, ch / 2];
  }
  // 与顶点着色器一致：gl_Position = (sx/vw, -sy/vh, clipZ, camera.z)，必须做齐次除法
  function project(p) {
    const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    const c = [0, 1, 2].map((i) => basis[i] * d[0] + basis[3 + i] * d[1] + basis[6 + i] * d[2]);
    if (!(c[2] > 1)) return null;
    const sx = 2 * focal * c[0] + (2 * principal[0] - cw) * c[2];
    const sy = 2 * focal * c[1] + (2 * principal[1] - ch) * c[2];
    return [sx / (2 * c[2]) + cw / 2, ch / 2 + sy / (2 * c[2])];
  }

  /* ---------- WebGL 网格 ---------- */
  let gl = null, program = null, vao = null, indexCount = 0, indexType = 0, meshReady = false;
  const uniforms = {};
  const vertexSource = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aColor;
uniform mat3 uBasis;
uniform vec3 uEye;
uniform vec2 uViewport, uFocal, uPrincipal, uPlanes;
out vec3 vColor;
out vec3 vWorld;
void main() {
  vec3 camera = uBasis * (aPosition - uEye);
  vec2 screen = 2. * uFocal * camera.xy + (2. * uPrincipal - uViewport) * camera.z;
  float near = uPlanes.x, far = uPlanes.y;
  float clipZ = ((far + near) * camera.z - 2. * far * near) / (far - near);
  gl_Position = vec4(screen.x / uViewport.x, -screen.y / uViewport.y, clipZ, camera.z);
  vColor = aColor;
  vWorld = aPosition;
}`;
  const fragmentSource = `#version 300 es
precision highp float;
in vec3 vColor;
in vec3 vWorld;
uniform vec3 uEye;
uniform vec3 uPaper;
uniform vec3 uInk;
uniform vec3 uAccent;
uniform vec4 uClip;
uniform float uCut;
out vec4 result;
void main() {
  if (vWorld.z > uCut) discard;
  if (vWorld.x < uClip.x || vWorld.x > uClip.y || vWorld.y < uClip.z || vWorld.y > uClip.w) discard;
  vec3 normal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(normal, uEye - vWorld) < 0.) normal = -normal;
  float light = clamp(dot(normal, normalize(vec3(-.42, -.55, .72))), 0., 1.);
  float luma = dot(vColor, vec3(.3, .59, .11));
  float chroma = max(vColor.r, max(vColor.g, vColor.b)) - min(vColor.r, min(vColor.g, vColor.b));
  vec3 albedo = mix(uPaper, uPaper * (.55 + .45 * luma), .6);
  albedo = mix(albedo, vColor, .07 + .2 * chroma);
  vec3 tone = albedo * (.58 + .42 * light);
  if (vWorld.z < .09) {
    vec2 cell = abs(fract(vWorld.xy) - .5);
    vec2 width = fwidth(vWorld.xy) * 1.2;
    vec2 line = smoothstep(vec2(.5) - width, vec2(.5), cell);
    tone = mix(tone, uInk, max(line.x, line.y) * .16);
  }
  tone = mix(tone, uAccent, smoothstep(uCut - .16, uCut, vWorld.z) * .6);
  result = vec4(tone, 1.);
}`;
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader) || 'shader');
    return shader;
  }
  function bytes(encoded) {
    const text = atob(encoded);
    const array = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) array[i] = text.charCodeAt(i);
    return array;
  }
  function initMesh() {
    if (!model || !model.vertices || !model.indices) throw Error('base model unavailable');
    gl = glCanvas.getContext('webgl2', { antialias: true, alpha: false, depth: true, powerPreference: 'low-power' });
    if (!gl) throw Error('WebGL2 unavailable');
    const vs = compile(gl.VERTEX_SHADER, vertexSource);
    const fs = compile(gl.FRAGMENT_SHADER, fragmentSource);
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program) || 'link');
    ['uBasis', 'uEye', 'uViewport', 'uFocal', 'uPrincipal', 'uPlanes', 'uPaper', 'uInk', 'uAccent', 'uClip', 'uCut'].forEach((name) => {
      uniforms[name] = gl.getUniformLocation(program, name);
    });
    const raw = bytes(model.vertices);
    const stride = model.stride;
    const count = model.vertexCount;
    const shorts = new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 2));
    const per = stride / 2;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) {
        positions[i * 3 + k] = shorts[i * per + k] * 0.001;
        colors[i * 3 + k] = raw[i * stride + 6 + k] / 255;
      }
    }
    const indexBytes = bytes(model.indices);
    const indices = model.indexBytes === 2
      ? new Uint16Array(indexBytes.buffer, indexBytes.byteOffset, model.indexCount)
      : new Uint32Array(indexBytes.buffer, indexBytes.byteOffset, model.indexCount);
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const colorBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, colors, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    indexCount = model.indexCount;
    indexType = model.indexBytes === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT;
    meshReady = true;
  }
  function drawMesh() {
    if (!meshReady) return;
    const w = Math.round(cw * dpr), h = Math.round(ch * dpr);
    if (glCanvas.width !== w || glCanvas.height !== h) { glCanvas.width = w; glCanvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.clearColor(0.922, 0.906, 0.867, 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniformMatrix3fv(uniforms.uBasis, false, basis);
    gl.uniform3fv(uniforms.uEye, eye);
    gl.uniform2f(uniforms.uViewport, cw, ch);
    gl.uniform2f(uniforms.uFocal, focal, focal);
    gl.uniform2f(uniforms.uPrincipal, principal[0], principal[1]);
    gl.uniform2f(uniforms.uPlanes, DISTANCE - 60, DISTANCE + 60);
    gl.uniform3f(uniforms.uPaper, 0.957, 0.945, 0.918);
    gl.uniform3f(uniforms.uInk, 0.118, 0.114, 0.106);
    gl.uniform3f(uniforms.uAccent, 0.639, 0.157, 0.161);
    gl.uniform4f(uniforms.uClip, CLIP[0], CLIP[1], CLIP[2], CLIP[3]);
    gl.uniform1f(uniforms.uCut, CUT);
    gl.bindVertexArray(vao);
    gl.drawElements(gl.TRIANGLES, indexCount, indexType, 0);
    gl.bindVertexArray(null);
  }

  /* ---------- 任务数据 ---------- */
  const startXY = replay?.start?.xy || scene?.spawn?.xy || [-13.45, 2.2];
  const graspXY = replay?.grasp?.xy || scene?.pickup?.xy || [-14.78, -0.095];
  const handoverXY = replay?.handover?.xy || [3.65, -1.42];
  const route = (replay?.path?.length ? replay.path : [startXY, graspXY, [-6.5, 1.4], handoverXY]).map((p) => [p[0], p[1]]);
  const obstacles = scene?.obstacles || [];
  const sofa = site?.objects?.find((o) => o.name === 'sofa');
  const desk = site?.objects?.find((o) => {
    const b = o.bbox_min, c = o.bbox_max;
    return b && c && graspXY[0] >= b[0] - 0.4 && graspXY[0] <= c[0] + 0.4 && graspXY[1] >= b[1] - 0.4 && graspXY[1] <= c[1] + 0.4 && c[2] > 0.5;
  });
  const legs = [];
  let total = 0;
  for (let i = 1; i < route.length; i++) {
    const d = Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]);
    legs.push(d);
    total += d;
  }
  const nearest = (xy) => {
    let best = 0, bestD = Infinity;
    route.forEach((p, i) => { const d = Math.hypot(p[0] - xy[0], p[1] - xy[1]); if (d < bestD) { bestD = d; best = i; } });
    return best;
  };
  const GRASP_AT = legs.slice(0, nearest(graspXY)).reduce((a, b) => a + b, 0);
  const HANDOVER_AT = legs.slice(0, nearest(handoverXY)).reduce((a, b) => a + b, 0);
  function pointAt(distance) {
    let left = Math.max(0, Math.min(total, distance));
    for (let i = 0; i < legs.length; i++) {
      if (left <= legs[i] || i === legs.length - 1) {
        const k = legs[i] ? Math.min(1, left / legs[i]) : 0;
        const a = route[i], b = route[i + 1];
        return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, heading: Math.atan2(b[1] - a[1], b[0] - a[0]) };
      }
      left -= legs[i];
    }
    return { x: route[0][0], y: route[0][1], heading: 0 };
  }

  /* ---------- 2D 标注层 ---------- */
  const ctx = ink.getContext('2d');
  const INK = '#1e1d1b', MUTED = '#6b675f', RED = '#a32829', PAPER = '#f4f1ea';
  const fontStack = '"DM Sans", Arial, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  const monoStack = 'ui-monospace, "SFMono-Regular", Consolas, monospace';
  function polyline(points, close) {
    ctx.beginPath();
    let started = false;
    for (const p of points) {
      const s = project([p[0], p[1], p[2] ?? 0.02]);
      if (!s) continue;
      if (started) ctx.lineTo(s[0], s[1]); else { ctx.moveTo(s[0], s[1]); started = true; }
    }
    if (close) ctx.closePath();
  }
  function box(min, max) {
    const c = [];
    for (let i = 0; i < 8; i++) c.push([i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? Math.min(max[2], CUT) : min[2]]);
    const edges = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    ctx.beginPath();
    for (const [a, b] of edges) {
      const p = project(c[a]), q = project(c[b]);
      if (!p || !q) continue;
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
    }
    ctx.stroke();
    polyline([c[4], c[5], c[7], c[6]], true);
    ctx.fillStyle = 'rgba(163, 40, 41, .10)';
    ctx.fill();
  }
  // 标签框永远夹在画布内：先量字宽，再夹 left/top，锚点出屏则整条不画。
  function label(anchor, text, dx, dy, align = 'left') {
    const a = project(anchor);
    if (!a || a[0] < 0 || a[0] > cw || a[1] < 0 || a[1] > ch) return;
    ctx.font = `500 13px ${fontStack}`;
    const w = ctx.measureText(text).width;
    const pad = 6, h = 20, bw = w + pad * 2;
    const x0 = a[0] + dx, y0 = a[1] + dy;
    const idealLeft = align === 'right' ? x0 - bw : align === 'center' ? x0 - bw / 2 : x0;
    const left = Math.max(2, Math.min(Math.max(2, cw - bw - 2), idealLeft));
    const top = Math.max(2, Math.min(Math.max(2, ch - h - 2), y0 - h / 2));
    const ex = Math.max(left, Math.min(left + bw, a[0]));
    const ey = Math.max(top, Math.min(top + h, a[1]));
    ctx.strokeStyle = MUTED;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(a[0], a[1], 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(244, 241, 234, .92)';
    ctx.fillRect(left, top, bw, h);
    ctx.fillStyle = INK;
    ctx.fillText(text, left + pad, top + h / 2);
  }
  // 机器人旁的阶段小签（录像对照模式），同样夹在画布内。
  function tag(point, text) {
    if (!point) return;
    ctx.font = `500 12px ${fontStack}`;
    const w = ctx.measureText(text).width;
    const pad = 6, h = 18, bw = w + pad * 2;
    const left = Math.max(2, Math.min(Math.max(2, cw - bw - 2), point[0] - bw / 2));
    const top = Math.max(2, Math.min(Math.max(2, ch - h - 2), point[1] - h - 12));
    ctx.fillStyle = 'rgba(30, 29, 27, .88)';
    ctx.fillRect(left, top, bw, h);
    ctx.fillStyle = PAPER;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, left + pad, top + h / 2);
  }
  function ring(center, radius) {
    const pts = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      pts.push([center[0] + Math.cos(a) * radius, center[1] + Math.sin(a) * radius, 0.02]);
    }
    polyline(pts, true);
  }
  function scaleBar() {
    const base = [CLIP[0] + 1.2, CLIP[2] + 1.0, 0];
    const origin = project(base), end = project([base[0] + 5, base[1], 0]);
    if (!origin || !end) return;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(origin[0], origin[1]);
    ctx.lineTo(end[0], end[1]);
    ctx.moveTo(origin[0], origin[1] - 4);
    ctx.lineTo(origin[0], origin[1] + 4);
    ctx.moveTo(end[0], end[1] - 4);
    ctx.lineTo(end[0], end[1] + 4);
    ctx.stroke();
    ctx.font = `11px ${monoStack}`;
    ctx.fillStyle = MUTED;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('5 m', (origin[0] + end[0]) / 2, (origin[1] + end[1]) / 2 + 7);
  }
  function drawInk() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ink.width, ink.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (!meshReady) {
      ctx.lineWidth = 1;
      for (const [x0, x1, y0, y1] of Object.values(site?.regions || {})) {
        const a = Math.max(x0, CLIP[0]), b = Math.min(x1, CLIP[1]), c = Math.max(y0, CLIP[2]), d = Math.min(y1, CLIP[3]);
        if (a >= b || c >= d) continue;
        ctx.strokeStyle = 'rgba(30, 29, 27, .32)';
        polyline([[a, c], [b, c], [b, d], [a, d]], true);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(30, 29, 27, .58)';
      for (const o of site?.objects || []) {
        const b = o.bbox_min, c = o.bbox_max;
        if (!b || !c || c[0] < CLIP[0] || b[0] > CLIP[1] || c[1] < CLIP[2] || b[1] > CLIP[3]) continue;
        polyline([[b[0], b[1]], [c[0], b[1]], [c[0], c[1]], [b[0], c[1]]], true);
        ctx.stroke();
      }
    }

    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(30, 29, 27, .62)';
    if (sofa?.bbox_min) box(sofa.bbox_min, sofa.bbox_max);
    if (desk?.bbox_min) box(desk.bbox_min, desk.bbox_max);
    for (const o of obstacles) {
      const h = o.size?.[0] ? o.size[0] / 2 : 0.26;
      box([o.xy[0] - h, o.xy[1] - h, 0], [o.xy[0] + h, o.xy[1] + h, 3]);
    }

    const track = currentTrack();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(163, 40, 41, .6)';
    ctx.lineWidth = 1.5;
    polyline(track.full);
    ctx.stroke();
    ctx.setLineDash([]);
    if (track.travelled.length > 1) {
      ctx.strokeStyle = RED;
      ctx.lineWidth = 2.6;
      polyline(track.travelled);
      ctx.stroke();
    }

    const pick = project([graspXY[0], graspXY[1], 0.78]);
    if (pick) {
      ctx.strokeStyle = RED;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(pick[0] - 4, pick[1] - 4, 8, 8);
    }
    const arrived = track.arrived;
    ctx.strokeStyle = RED;
    ctx.lineWidth = arrived ? 2.2 : 1.2;
    ctx.setLineDash(arrived ? [] : [3, 4]);
    ring(handoverXY, 0.62);
    ctx.stroke();
    ctx.setLineDash([]);

    const at = track.at;
    const robot = project([at.x, at.y, 0.03]);
    if (robot) {
      const nose = project([at.x + Math.cos(at.heading) * 0.6, at.y + Math.sin(at.heading) * 0.6, 0.03]);
      if (nose) {
        ctx.strokeStyle = RED;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(robot[0], robot[1]);
        ctx.lineTo(nose[0], nose[1]);
        ctx.stroke();
      }
      ctx.fillStyle = RED;
      ctx.beginPath();
      ctx.arc(robot[0], robot[1], 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = PAPER;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    label([startXY[0], startXY[1], 0.02], tr('起点', 'Start'), -16, -54, 'right');
    label([graspXY[0], graspXY[1], 0.78], tr('取物桌', 'Pickup desk'), -6, 27, 'right');
    if (obstacles[0]) label([obstacles[0].xy[0], obstacles[0].xy[1], CUT], tr('白柱', 'Column'), 0, -26, 'center');
    label([handoverXY[0], handoverXY[1], 0.02], tr('交接站位', 'Handover stance'), 16, 34, 'left');
    scaleBar();
    if (track.tag) tag(robot, track.tag);
  }

  /* ---------- 录像对照：首次选择时才加载 woman.mp4 与 woman.json ---------- */
  const PHASE_TEXT = {
    map: ['建图', 'Mapping'],
    navigate_pickup: ['前往取物', 'Navigate to pickup'],
    align_grasp: ['对齐抓取', 'Align grasp'],
    grasp: ['抓取', 'Grasp'],
    carry: ['运送', 'Carry'],
    approach_recipient: ['靠近接收者', 'Approach recipient'],
    handover: ['交接', 'Handover'],
    verify: ['验证', 'Verify'],
    report: ['汇报', 'Report'],
    complete: ['完成', 'Complete'],
  };
  const phaseName = (key) => (PHASE_TEXT[key] ? tr(PHASE_TEXT[key][0], PHASE_TEXT[key][1]) : (key || '—'));
  const JUMPS = [['grasp', '抓取', 'Grasp'], ['carry', '运送', 'Carry'], ['handover', '交接', 'Handover']];
  const ARRIVED = ['handover', 'verify', 'report', 'complete'];
  const JSON_URL = assetUrl('assets/live-replays/woman.json');
  const VIDEO_URL = assetUrl('assets/live-replays/woman.mp4');
  const replayState = {
    on: false, loading: false, mode: 'none', tl: null, t: 0, video: null, ui: null,
    raf: 0, drag: 0, wasPlaying: false, videoError: false,
  };

  // 时间轴：times/xs/ys/phases 平行数组；at(t) 二分查表并插值，phase 取该时刻所在采样段。
  function buildTimeline(times, xs, ys, phases, duration) {
    const n = times.length;
    const headings = new Array(n);
    let lastHeading = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4);
      const dx = xs[b] - xs[a], dy = ys[b] - ys[a];
      if (Math.hypot(dx, dy) > 0.06) lastHeading = Math.atan2(dy, dx);
      headings[i] = lastHeading;
    }
    const segments = [];
    for (let i = 0; i < n; i++) {
      const seg = segments[segments.length - 1];
      if (seg && seg.phase === phases[i]) seg.t1 = times[i];
      else segments.push({ phase: phases[i], t0: times[i], t1: times[i] });
    }
    const full = [];
    for (let i = 0; i < n; i++) {
      const q = full[full.length - 1];
      if (!q || Math.hypot(q[0] - xs[i], q[1] - ys[i]) > 0.01) full.push([xs[i], ys[i], 0.02]);
    }
    const tMax = times[n - 1];
    const at = (t) => {
      const time = Math.max(0, Math.min(tMax, t));
      let lo = 0, hi = n - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (times[mid] <= time) lo = mid; else hi = mid - 1; }
      const next = Math.min(n - 1, lo + 1);
      const span = times[next] - times[lo];
      const k = span > 0 ? (time - times[lo]) / span : 0;
      let dh = headings[next] - headings[lo];
      if (dh > Math.PI) dh -= Math.PI * 2; else if (dh < -Math.PI) dh += Math.PI * 2;
      return {
        x: xs[lo] + (xs[next] - xs[lo]) * k,
        y: ys[lo] + (ys[next] - ys[lo]) * k,
        heading: headings[lo] + dh * k,
        phase: phases[lo],
        i: lo,
        t: time,
      };
    };
    const firstT = (phase) => { const seg = segments.find((item) => item.phase === phase); return seg ? seg.t0 : null; };
    return { duration: duration || tMax, tMax, at, firstT, segments, full, xs, ys, count: n };
  }

  function timelineFromJson(json) {
    const raw = (json && Array.isArray(json.samples)) ? json.samples : [];
    const samples = raw
      .filter((item) => item && Number.isFinite(item.t) && Array.isArray(item.robot_xy) && item.robot_xy.length >= 2)
      .sort((a, b) => a.t - b.t);
    if (samples.length < 2) return null;
    return buildTimeline(
      samples.map((item) => item.t),
      samples.map((item) => item.robot_xy[0]),
      samples.map((item) => item.robot_xy[1]),
      samples.map((item) => item.phase || 'map'),
      Number(json.duration) || samples[samples.length - 1].t,
    );
  }

  async function loadTimeline() {
    let timeline = null;
    if (location.protocol !== 'file:') {
      try {
        const response = await fetch(JSON_URL);
        if (response.ok) timeline = timelineFromJson(await response.json());
      } catch { /* The bundled clock uses the same recording. */ }
    }
    if (!timeline && replay?.clock) {
      const {samples, phases} = replay.clock;
      timeline = buildTimeline(samples.map(s => s[0]), samples.map(s => s[1]),
        samples.map(s => s[2]), samples.map(s => phases[s[3]]), replay.duration);
    }
    replayState.tl = timeline;
    replayState.mode = timeline ? 'recorded' : 'none';
  }

  // 画布上的轨迹层：录像对照模式用 samples 驱动，否则沿用原有匀速示意。
  function currentTrack() {
    const tl = replayState.tl;
    if (replayState.on && tl) {
      const s = tl.at(replayState.t);
      const travelled = [];
      for (let i = 0; i <= s.i; i++) travelled.push([tl.xs[i], tl.ys[i], 0.02]);
      travelled.push([s.x, s.y, 0.02]);
      return { full: tl.full, travelled, at: s, arrived: ARRIVED.indexOf(s.phase) >= 0, tag: phaseName(s.phase) };
    }
    const progress = progressAt(clock);
    const travelled = [];
    if (progress > 0.01) {
      for (let d = 0; d < progress; d += 0.2) { const p = pointAt(d); travelled.push([p.x, p.y, 0.02]); }
      const end = pointAt(progress);
      travelled.push([end.x, end.y, 0.02]);
    }
    return { full: route, travelled, at: pointAt(progress), arrived: progress >= HANDOVER_AT - 0.02, tag: null };
  }

  function replaySpan() {
    const v = replayState.video;
    if (v && Number.isFinite(v.duration) && v.duration > 0) return v.duration;
    return replayState.tl ? replayState.tl.duration : 0;
  }

  function seekReplay(t) {
    const span = replaySpan();
    const time = Math.max(0, Math.min(span || 0, t));
    const v = replayState.video;
    if (v && v.readyState >= 1) { try { v.currentTime = time; } catch (_) {} }
    replayState.t = time;
    inkDirty = true;
    schedule();
    paintDeck();
  }

  function syncFromVideo() {
    const v = replayState.video;
    if (!v || !replayState.on) return;
    const t = v.currentTime;
    if (Math.abs(t - replayState.t) < 0.004) return;
    replayState.t = t;
    inkDirty = true;
    schedule();
    paintDeck();
  }

  function replayTick() {
    if (replayState.raf) cancelAnimationFrame(replayState.raf);
    replayState.raf = 0;
    if (!replayState.on) return;
    syncFromVideo();
    const v = replayState.video;
    if (v && !v.paused && !v.ended && visible && !document.hidden) replayState.raf = requestAnimationFrame(replayTick);
  }

  function toggleVideo() {
    const v = replayState.video;
    if (!v) return;
    if (v.paused || v.ended) {
      if (v.ended) { try { v.currentTime = 0; } catch (_) {} }
      const started = v.play();
      if (started && started.then) started.then(() => { replayTick(); paintDeck(); }).catch(() => paintDeck());
    } else {
      v.pause();
    }
  }

  function pauseVideoIfPlaying() {
    const v = replayState.video;
    if (v && !v.paused) v.pause();
    if (replayState.raf) { cancelAnimationFrame(replayState.raf); replayState.raf = 0; }
    paintDeck();
  }

  function buildBands() {
    const ui = replayState.ui;
    const tl = replayState.tl;
    if (!ui || !tl) return;
    ui.bands.textContent = '';
    const span = tl.duration || 1;
    tl.segments.forEach((seg) => {
      const el = document.createElement('span');
      el.dataset.phase = seg.phase;
      el.style.flex = '0 0 ' + Math.max(0, ((seg.t1 - seg.t0) / span) * 100).toFixed(3) + '%';
      el.title = phaseName(seg.phase) + ' · ' + seg.t0.toFixed(1) + '–' + seg.t1.toFixed(1) + ' s';
      if ((seg.t1 - seg.t0) / span > 0.15) el.textContent = phaseName(seg.phase);
      ui.bands.appendChild(el);
    });
  }

  function paintDeck() {
    const ui = replayState.ui;
    if (!ui) return;
    const tl = replayState.tl;
    const t = replayState.t;
    const span = replaySpan();
    const phase = tl ? tl.at(t).phase : '';
    const playing = !!(replayState.video && !replayState.video.paused && !replayState.video.ended);
    const key = t.toFixed(2) + '|' + span.toFixed(2) + '|' + phase + '|' + playing + '|' + english() + '|' + replayState.mode + '|' + replayState.loading;
    if (key === ui.lastKey) return;
    ui.lastKey = key;
    ui.phase.textContent = tl ? phaseName(phase)
      : replayState.loading ? tr('载入回放数据…', 'Loading replay data…') : tr('无回放数据', 'No replay data');
    ui.clock.textContent = t.toFixed(1) + ' / ' + span.toFixed(1) + ' s';
    ui.head.style.left = (span ? Math.min(100, (t / span) * 100) : 0) + '%';
    ui.ruler.setAttribute('aria-valuemax', span.toFixed(1));
    ui.ruler.setAttribute('aria-valuenow', t.toFixed(1));
    ui.ruler.setAttribute('aria-valuetext', tl ? t.toFixed(1) + ' s · ' + phaseName(phase) : t.toFixed(1) + ' s');
    ui.toggle.textContent = playing ? tr('暂停', 'Pause') : tr('播放', 'Play');
    ui.toggle.setAttribute('aria-pressed', String(playing));
  }

  function syncReplayUi() {
    if (!entry) return;
    entry.setAttribute('aria-pressed', String(replayState.on));
    entry.textContent = replayState.on ? tr('收起录像', 'Hide recording') : tr('录像对照', 'Compare recording');
    if (playButton) playButton.disabled = replayState.on;
  }

  function refreshReplayText() {
    syncReplayUi();
    const ui = replayState.ui;
    if (!ui) return;
    ui.title.textContent = tr('给沙发旁的女士递水', 'Delivery to the woman by the sofa');
    ui.badge.textContent = tr('仿真录像', 'Simulation');
    ui.close.textContent = tr('收起', 'Close');
    ui.ruler.setAttribute('aria-label', tr('录像进度', 'Recording timeline'));
    JUMPS.forEach((item, i) => { ui.jumpButtons[i].textContent = tr(item[1], item[2]); });
    let note;
    if (replayState.loading) {
      note = tr('正在读取任务轨迹…', 'Loading the recorded path…');
    } else if (replayState.mode === 'recorded') {
      note = tr('拖动时间轴，对照 G1 当时的站位和动作。', 'Scrub to compare the robot’s position and motion.');
    } else {
      note = tr('未找到回放数据：仅显示录像。', 'No replay data found: showing the video only.');
    }
    if (replayState.videoError) note += tr(' 录像无法载入，可拖动时间标尺查看轨迹。', ' The video failed to load; scrub the ruler to inspect the path.');
    ui.note.textContent = note;
    if (replayState.tl) buildBands();
    ui.lastKey = '';
    paintDeck();
  }

  function buildPanel() {
    const el = document.createElement('div');
    el.className = 'site-replay';
    el.hidden = true;
    const screen = document.createElement('div');
    screen.className = 'site-replay-screen';
    const video = document.createElement('video');
    video.className = 'site-replay-video';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'none';
    video.setAttribute('playsinline', '');
    const badge = document.createElement('p');
    badge.className = 'site-replay-badge';
    screen.appendChild(video);
    screen.appendChild(badge);

    const deck = document.createElement('div');
    deck.className = 'site-replay-deck';
    const top = document.createElement('div');
    top.className = 'site-replay-top';
    const title = document.createElement('strong');
    title.className = 'site-replay-title';
    const phase = document.createElement('span');
    phase.className = 'site-replay-phase';
    phase.setAttribute('role', 'status');
    const clockEl = document.createElement('span');
    clockEl.className = 'site-replay-clock';
    top.appendChild(title);
    top.appendChild(phase);
    top.appendChild(clockEl);

    const ruler = document.createElement('div');
    ruler.className = 'site-replay-ruler';
    ruler.tabIndex = 0;
    ruler.setAttribute('role', 'slider');
    ruler.setAttribute('aria-valuemin', '0');
    const bands = document.createElement('div');
    bands.className = 'site-replay-bands';
    const head = document.createElement('i');
    head.className = 'site-replay-head';
    ruler.appendChild(bands);
    ruler.appendChild(head);

    const acts = document.createElement('div');
    acts.className = 'site-replay-acts';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.dataset.role = 'toggle';
    toggle.addEventListener('click', toggleVideo);
    acts.appendChild(toggle);
    const jumpButtons = JUMPS.map((item) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.jump = item[0];
      button.textContent = tr(item[1], item[2]);
      button.addEventListener('click', () => {
        const t = replayState.tl ? replayState.tl.firstT(item[0]) : null;
        if (t === null || t === undefined) return;
        seekReplay(t);
      });
      acts.appendChild(button);
      return button;
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.dataset.role = 'close';
    close.addEventListener('click', closeReplay);
    acts.appendChild(close);

    const note = document.createElement('p');
    note.className = 'site-replay-note';
    deck.appendChild(top);
    deck.appendChild(ruler);
    deck.appendChild(acts);
    deck.appendChild(note);
    el.appendChild(screen);
    el.appendChild(deck);
    const bar = figure.querySelector('.site-model-bar');
    if (bar && bar.parentNode) bar.parentNode.insertBefore(el, bar.nextSibling);
    else figure.appendChild(el);

    video.addEventListener('timeupdate', syncFromVideo);
    video.addEventListener('seeked', syncFromVideo);
    video.addEventListener('play', () => { replayTick(); paintDeck(); });
    video.addEventListener('pause', paintDeck);
    video.addEventListener('ended', paintDeck);
    video.addEventListener('loadedmetadata', paintDeck);
    video.addEventListener('error', () => { replayState.videoError = true; refreshReplayText(); });

    const rulerTime = (event) => {
      const rect = ruler.getBoundingClientRect();
      const k = rect.width ? (event.clientX - rect.left) / rect.width : 0;
      return Math.max(0, Math.min(1, k)) * replaySpan();
    };
    ruler.addEventListener('pointerdown', (event) => {
      if (event.button > 0) return;
      replayState.drag = event.pointerId;
      try { ruler.setPointerCapture(event.pointerId); } catch (_) {}
      seekReplay(rulerTime(event));
      event.preventDefault();
    });
    ruler.addEventListener('pointermove', (event) => { if (replayState.drag === event.pointerId) seekReplay(rulerTime(event)); });
    const endDrag = (event) => { if (replayState.drag === event.pointerId) replayState.drag = 0; };
    ruler.addEventListener('pointerup', endDrag);
    ruler.addEventListener('pointercancel', endDrag);
    ruler.addEventListener('lostpointercapture', () => { replayState.drag = 0; });
    ruler.addEventListener('keydown', (event) => {
      const step = event.shiftKey ? 5 : 1;
      let next = null;
      if (event.key === 'ArrowLeft') next = replayState.t - step;
      else if (event.key === 'ArrowRight') next = replayState.t + step;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = replaySpan();
      else if (event.key === ' ' || event.key === 'Spacebar') { toggleVideo(); event.preventDefault(); return; }
      else return;
      event.preventDefault();
      seekReplay(next);
    });

    replayState.ui = { el, video, badge, title, phase, clock: clockEl, ruler, bands, head, toggle, close, note, jumpButtons, lastKey: '' };
    replayState.video = video;
  }

  async function openReplay() {
    if (replayState.on) return;
    replayState.wasPlaying = playing;
    setPlaying(false);
    replayState.on = true;
    figure.classList.add('is-replay');
    if (!replayState.ui) buildPanel();
    replayState.ui.el.hidden = false;
    refreshReplayText();
    inkDirty = true;
    schedule();
    const v = replayState.video;
    if (v && !v.getAttribute('src')) { v.preload = 'auto'; v.src = VIDEO_URL; }
    if (!replayState.tl && !replayState.loading) {
      replayState.loading = true;
      refreshReplayText();
      await loadTimeline();
      replayState.loading = false;
      if (replayState.tl && replayState.on) {
        buildBands();
        replayState.t = (v && v.readyState >= 1) ? v.currentTime : 0;
      }
      refreshReplayText();
      inkDirty = true;
      schedule();
    }
    if (replayState.on && v && !reduce.matches && !replayState.videoError) {
      const started = v.play();
      if (started && started.then) started.then(() => { replayTick(); paintDeck(); }).catch(() => paintDeck());
    }
  }

  function closeReplay() {
    if (!replayState.on) return;
    replayState.on = false;
    pauseVideoIfPlaying();
    figure.classList.remove('is-replay');
    if (replayState.ui) replayState.ui.el.hidden = true;
    syncReplayUi();
    inkDirty = true;
    schedule();
    setPlaying(replayState.wasPlaying && !reduce.matches);
    entry.focus();
  }

  const tools = figure.querySelector('.site-model-tools');
  const entry = document.createElement('button');
  entry.type = 'button';
  entry.dataset.isoAct = 'replay';
  entry.setAttribute('aria-pressed', 'false');
  entry.addEventListener('click', () => { if (replayState.on) closeReplay(); else openReplay(); });
  if (tools) tools.appendChild(entry);

  /* ---------- 帧循环：只前进，到终点停留 ---------- */
  const LEG = 2600, DWELL = 1500, TRAVEL = 9000;
  const END_AT = LEG + DWELL + TRAVEL;
  let clock = 0, last = 0, raf = 0, playing = !reduce.matches, finished = false, inkDirty = true;
  function progressAt(ms) {
    const t = Math.min(ms, END_AT);
    if (t < LEG) return (t / LEG) * GRASP_AT;
    if (t < LEG + DWELL) return GRASP_AT;
    if (t < END_AT) return GRASP_AT + ((t - LEG - DWELL) / TRAVEL) * (total - GRASP_AT);
    return total;
  }
  function updatePlayButton() {
    if (!playButton) return;
    playButton.setAttribute('aria-pressed', String(playing));
    playButton.textContent = finished ? tr('重新播放', 'Replay route')
      : playing ? tr('暂停路线', 'Pause route') : tr('播放路线', 'Play route');
  }
  function frame(now) {
    raf = 0;
    if (!visible || document.hidden) return;
    if (tween) {
      const k = Math.min(1, (now - tween.start) / tween.duration);
      const e = k * k * (3 - 2 * k);
      for (const key of ['yaw', 'pitch', 'zoom']) view[key] = tween.from[key] + (tween.to[key] - tween.from[key]) * e;
      view.target = tween.from.target.map((v, i) => v + (tween.to.target[i] - v) * e);
      dirty = true;
      if (k >= 1) tween = null;
    }
    if (dirty) {
      updateCamera();
      drawMesh();
      dirty = false;
      inkDirty = true;
    }
    if (playing) {
      if (last) clock = Math.min(END_AT, clock + Math.min(64, now - last));
      last = now;
      if (clock >= END_AT) { finished = true; playing = false; last = 0; updatePlayButton(); }
      inkDirty = true;
    }
    if (inkDirty) { inkDirty = false; drawInk(); }
    if (playing || tween) schedule();
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(frame); }
  function requestDraw() { dirty = true; schedule(); }
  function setPlaying(next) {
    if (replayState.on) next = false;
    if (next && finished) { clock = 0; finished = false; }
    playing = next;
    last = 0;
    updatePlayButton();
    if (playing) schedule(); else requestDraw();
  }

  /* ---------- 交互 ---------- */
  function goTo(next, instant) {
    const to = { target: [...next.target], yaw: next.yaw ?? view.yaw, pitch: next.pitch ?? view.pitch, zoom: next.zoom ?? view.zoom };
    if (instant || reduce.matches) {
      tween = null;
      Object.assign(view, { yaw: to.yaw, pitch: to.pitch, zoom: to.zoom, target: to.target });
      requestDraw();
      return;
    }
    tween = { start: performance.now(), duration: 720, from: { ...view, target: [...view.target] }, to };
    schedule();
  }
  const presets = { overview: { target: HOME.target, yaw: HOME.yaw, pitch: HOME.pitch, zoom: 1 } };
  for (const id of ['west-office', 'column-hall', 'sofa-handover']) {
    const station = stations.find((s) => s.id === id);
    if (station?.target) presets[id] = { target: [...station.target], yaw: HOME.yaw, pitch: 0.5, zoom: 3 };
  }
  function markView(name) {
    viewButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.isoView === name)));
  }
  viewButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const preset = presets[button.dataset.isoView];
      if (!preset) return;
      markView(button.dataset.isoView);
      goTo(preset);
    });
  });
  figure.querySelector('[data-iso-act="reset"]')?.addEventListener('click', () => { markView('overview'); goTo(HOME); });
  figure.querySelector('[data-iso-act="in"]')?.addEventListener('click', () => { view.zoom = Math.min(4.5, view.zoom * 1.25); requestDraw(); });
  figure.querySelector('[data-iso-act="out"]')?.addEventListener('click', () => { view.zoom = Math.max(0.6, view.zoom / 1.25); requestDraw(); });
  playButton?.addEventListener('click', () => setPlaying(!playing));

  let pointer = null;
  ink.addEventListener('pointerdown', (event) => {
    if (pointer || event.button > 0) return;
    pointer = [event.pointerId, event.clientX, event.clientY];
    try { ink.setPointerCapture(event.pointerId); } catch (_) {}
  });
  ink.addEventListener('pointermove', (event) => {
    if (!pointer || pointer[0] !== event.pointerId) return;
    const dx = event.clientX - pointer[1];
    const dy = event.clientY - pointer[2];
    pointer[1] = event.clientX;
    pointer[2] = event.clientY;
    view.yaw -= dx * 0.006;
    view.pitch = Math.max(0.1, Math.min(1.5, view.pitch + dy * 0.004));
    tween = null;
    markView('');
    requestDraw();
  });
  const release = (event) => { if (pointer && pointer[0] === event.pointerId) pointer = null; };
  ink.addEventListener('pointerup', release);
  ink.addEventListener('pointercancel', release);
  ink.addEventListener('lostpointercapture', () => { pointer = null; });
  ink.addEventListener('keydown', (event) => {
    const key = event.key;
    let handled = true;
    if (key === 'ArrowLeft') view.yaw += 0.08;
    else if (key === 'ArrowRight') view.yaw -= 0.08;
    else if (key === 'ArrowUp') view.pitch = Math.min(1.5, view.pitch + 0.06);
    else if (key === 'ArrowDown') view.pitch = Math.max(0.1, view.pitch - 0.06);
    else if (key === '+' || key === '=') view.zoom = Math.min(4.5, view.zoom * 1.15);
    else if (key === '-' || key === '_') view.zoom = Math.max(0.6, view.zoom / 1.15);
    else if (key === '0' || key === 'r' || key === 'R') { markView('overview'); goTo(HOME, true); }
    else if (key === ' ' || key === 'Spacebar') { if (replayState.on) toggleVideo(); else setPlaying(!playing); }
    else handled = false;
    if (handled) { event.preventDefault(); tween = null; requestDraw(); }
  });

  /* ---------- 尺寸与可见性 ---------- */
  function measure() {
    const rect = stage.getBoundingClientRect();
    cw = Math.max(1, Math.round(rect.width));
    ch = Math.max(1, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (ink.width !== Math.round(cw * dpr) || ink.height !== Math.round(ch * dpr)) {
      ink.width = Math.round(cw * dpr);
      ink.height = Math.round(ch * dpr);
    }
    requestDraw();
  }
  new ResizeObserver(measure).observe(stage);
  new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    if (visible) { last = 0; schedule(); } else pauseVideoIfPlaying();
  }, { rootMargin: '120px' }).observe(stage);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = 0; schedule(); } else pauseVideoIfPlaying(); });
  window.addEventListener('languagechange', () => {
    if (!meshReady) status.textContent = tr('实测平面图', 'Measured floor plan');
    updatePlayButton();
    refreshReplayText();
    requestDraw();
  });
  reduce.addEventListener?.('change', () => setPlaying(!reduce.matches));

  /* ---------- 启动 ---------- */
  try {
    initMesh();
    status.hidden = true;
  } catch (error) {
    console.warn('[site-model] 使用平面图回退：', error);
    glCanvas.hidden = true;
    meshReady = false;
    HOME.pitch = 1.46;
    view.pitch = HOME.pitch;
    status.textContent = tr('未检测到 WebGL2，显示实测平面图。', 'WebGL2 unavailable — showing the measured plan.');
  }
  syncReplayUi();
  measure();
  updatePlayButton();
  schedule();
})();
