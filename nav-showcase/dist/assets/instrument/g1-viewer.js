/*
 * g1-viewer.js — standalone ring/orbit WebGL renderer for the G1 humanoid instrument view.
 * Classic script (defer). Binary assets are resolved relative to this script's URL.
 *
 *   window.createRoboInstrument(canvas) -> Promise<controller>
 *   controller.focus('body' | 'head' | 'hand')   smooth camera move onto the real model part
 *   controller.reset()                            back to the default view of the current focus
 *   controller.setVisible(bool)                   pause / resume (also auto-pauses offscreen)
 *
 * No external libraries, no CDN. Rendering is on demand: nothing animates unless the
 * camera is moving, and nothing is drawn while the canvas is hidden or offscreen.
 */
(function (global) {
  'use strict';

  var SCRIPT_SRC = (function () {
    var s = document.currentScript;
    if (s && s.src) return s.src;
    var list = document.querySelectorAll('script[src]');
    for (var i = list.length - 1; i >= 0; i--) {
      if (/g1-viewer\.js(\?|$)/.test(list[i].src)) return list[i].src;
    }
    return '';
  })();
  function assetURL(name) {
    if (!SCRIPT_SRC) return name;
    var url = new URL(name, SCRIPT_SRC);
    url.search = new URL(SCRIPT_SRC).search;
    return url.href;
  }

  var PARTS = ['body', 'head', 'hands'];
  var BG_TOP = [0.925, 0.914, 0.890];
  var BG_BOTTOM = [0.886, 0.867, 0.831];

  // ---------------------------------------------------------------- math
  function perspective(o, fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    o[0] = f / aspect; o[1] = 0; o[2] = 0; o[3] = 0;
    o[4] = 0; o[5] = f; o[6] = 0; o[7] = 0;
    o[8] = 0; o[9] = 0; o[10] = (far + near) * nf; o[11] = -1;
    o[12] = 0; o[13] = 0; o[14] = 2 * far * near * nf; o[15] = 0;
    return o;
  }
  function ortho(o, l, r, b, t, n, f) {
    o[0] = 2 / (r - l); o[1] = 0; o[2] = 0; o[3] = 0;
    o[4] = 0; o[5] = 2 / (t - b); o[6] = 0; o[7] = 0;
    o[8] = 0; o[9] = 0; o[10] = -2 / (f - n); o[11] = 0;
    o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1;
    return o;
  }
  function lookAt(o, e, c, up) {
    var zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
    var l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
    var xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
    var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
    o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
    o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
    o[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
    o[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
    o[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
    o[15] = 1;
    return o;
  }
  function mul(o, a, b) {
    for (var c = 0; c < 4; c++) {
      var b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return o;
  }
  function norm3(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  // ---------------------------------------------------------------- shaders
  var VS_MODEL = [
    'attribute vec3 aPos;',
    'attribute vec3 aNrm;',
    'uniform mat4 uVP;',
    'uniform mat4 uLightVP;',
    'uniform vec3 uBMin;',
    'uniform vec3 uBSize;',
    'uniform float uNBias;',
    'varying vec3 vW;',
    'varying vec3 vN;',
    'varying vec4 vL;',
    'void main(){',
    '  vec3 w = uBMin + aPos * uBSize;',
    '  vW = w; vN = aNrm; vL = uLightVP * vec4(w + aNrm * uNBias, 1.0);',
    '  gl_Position = uVP * vec4(w, 1.0);',
    '}'
  ].join('\n');

  var FS_SHADOW = [
    'precision highp float;',
    'void main(){',
    '  float z = gl_FragCoord.z;',
    '  vec4 p = fract(vec4(z, z * 255.0, z * 65025.0, z * 16581375.0));',
    '  p -= p.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);',
    '  gl_FragColor = p;',
    '}'
  ].join('\n');

  var FS_MODEL = [
    'precision highp float;',
    'uniform vec3 uCam;',
    'uniform vec3 uAlbedo;',
    'uniform vec3 uParams;',
    'uniform float uGlassFinish;',
    'uniform vec3 uKeyDir;',
    'uniform vec3 uKeyCol;',
    'uniform vec3 uRimDir;',
    'uniform vec3 uRimCol;',
    'uniform vec3 uFillDir;',
    'uniform vec3 uFillCol;',
    'uniform vec3 uSkyCol;',
    'uniform vec3 uGroundCol;',
    'uniform sampler2D uShadow;',
    'uniform float uShadowOn;',
    'uniform float uShadowTexel;',
    'uniform float uGroundZ;',
    'varying vec3 vW;',
    'varying vec3 vN;',
    'varying vec4 vL;',
    'float unpackDepth(vec4 v){ return dot(v, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }',
    'float shadowTerm(float bias, float spread){',
    '  vec3 p = vL.xyz / vL.w * 0.5 + 0.5;',
    '  if (p.x < 0.002 || p.x > 0.998 || p.y < 0.002 || p.y > 0.998 || p.z > 1.0) return 1.0;',
    '  float s = 0.0;',
    '  for (int i = -1; i <= 1; i++) {',
    '    for (int j = -1; j <= 1; j++) {',
    '      vec2 o = vec2(float(i), float(j)) * uShadowTexel * spread;',
    '      s += step(p.z - bias, unpackDepth(texture2D(uShadow, p.xy + o)));',
    '    }',
    '  }',
    '  return s / 9.0;',
    '}',
    'float softbox(vec3 R, vec3 dir, float size){',
    '  float d = dot(R, dir);',
    '  return smoothstep(size, size + 0.22, d);',
    '}',
    'void main(){',
    '  vec3 N = normalize(vN);',
    '  vec3 V = normalize(uCam - vW);',
    '  if (dot(N, V) < 0.0) N = -N;',
    '  float rough = uParams.x;',
    '  float nv = max(dot(N, V), 0.0);',
    '  float fres = pow(1.0 - nv, 5.0);',
    '  float sh = uShadowOn > 0.5 ? shadowTerm(0.0022 + 0.003 * (1.0 - max(dot(N, uKeyDir), 0.0)), 1.4) : 1.0;',
    '  float ndl = max(dot(N, uKeyDir), 0.0);',
    '  float wrap = max((dot(N, uKeyDir) + 0.22) / 1.22, 0.0);',
    '  float h = clamp((vW.z - uGroundZ) / 0.95, 0.0, 1.0);',
    '  vec3 amb = mix(uGroundCol, uSkyCol, N.z * 0.5 + 0.5) * mix(0.66, 1.0, h);',
    '  vec3 diff = uAlbedo * (amb + uKeyCol * mix(wrap, ndl, 0.72) * sh + uFillCol * max(dot(N, uFillDir), 0.0));',
    '  vec3 R = reflect(-V, N);',
    '  float gloss = 1.0 - rough;',
    '  vec3 env = mix(uGroundCol, uSkyCol, smoothstep(-0.35, 0.55, R.z)) * 0.50;',
    '  env += uKeyCol * softbox(R, uKeyDir, 0.88 - 0.18 * gloss) * 0.42 * sh;',
    '  env += uRimCol * softbox(R, uRimDir, 0.82 - 0.14 * gloss) * 0.24;',
    '  float F = uParams.y + (1.0 - uParams.y) * fres;',
    '  vec3 spec = env * F * mix(0.30, 0.80, gloss);',
    '  vec3 Hk = normalize(uKeyDir + V);',
    '  float ndh = max(dot(N, Hk), 0.0);',
    '  spec += uKeyCol * sh * uParams.y * pow(ndh, mix(26.0, 170.0, gloss * gloss)) * mix(0.5, 2.0, gloss * gloss);',
    '  spec += uParams.z * (pow(ndh, 360.0) * 0.95 * sh + fres * 0.20 * smoothstep(-0.2, 0.6, R.z));',
    '  float rimL = pow(1.0 - nv, 3.5) * max(dot(N, uRimDir) * 0.6 + 0.4, 0.0);',
    '  float card = (R.z - 0.27 + 0.16 * R.y) / 0.15;',
    '  spec += uGlassFinish * exp(-card * card) * smoothstep(-0.4, 0.9, R.x) * vec3(0.085, 0.115, 0.16);',
    '  vec3 col = diff + spec + uRimCol * rimL * 0.09;',
    '  col = col / (1.0 + col * 0.92) * 1.28;',
    '  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var VS_QUAD = [
    'attribute vec2 aP;',
    'varying vec2 vP;',
    'void main(){ vP = aP; gl_Position = vec4(aP, 0.0, 1.0); }'
  ].join('\n');

  var FS_BG = [
    'precision highp float;',
    'uniform vec3 uTop;',
    'uniform vec3 uBottom;',
    'uniform float uVignette;',
    'varying vec2 vP;',
    'void main(){',
    '  float t = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0);',
    '  vec3 c = mix(uBottom, uTop, smoothstep(0.0, 1.0, t));',
    '  float v = 1.0 - uVignette * dot(vP, vP);',
    '  gl_FragColor = vec4(c * v, 1.0);',
    '}'
  ].join('\n');

  var VS_GROUND = [
    'attribute vec2 aP;',
    'uniform mat4 uVP;',
    'uniform mat4 uLightVP;',
    'uniform vec3 uCenter;',
    'uniform float uHalf;',
    'varying vec3 vW;',
    'varying vec4 vL;',
    'void main(){',
    '  vec3 w = vec3(uCenter.x + aP.x * uHalf, uCenter.y + aP.y * uHalf, uCenter.z);',
    '  vW = w; vL = uLightVP * vec4(w, 1.0);',
    '  gl_Position = uVP * vec4(w, 1.0);',
    '}'
  ].join('\n');

  var FS_GROUND = [
    'precision highp float;',
    'uniform sampler2D uShadow;',
    'uniform float uShadowOn;',
    'uniform float uShadowTexel;',
    'uniform vec3 uCenter;',
    'uniform float uFade;',
    'uniform vec3 uFootA;',
    'uniform vec3 uFootB;',
    'varying vec3 vW;',
    'varying vec4 vL;',
    'float unpackDepth(vec4 v){ return dot(v, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }',
    'float shadowSoft(){',
    '  vec3 p = vL.xyz / vL.w * 0.5 + 0.5;',
    '  if (p.x < 0.002 || p.x > 0.998 || p.y < 0.002 || p.y > 0.998) return 1.0;',
    '  float s = 0.0;',
    '  for (int i = -2; i <= 2; i++) {',
    '    for (int j = -2; j <= 2; j++) {',
    '      vec2 o = vec2(float(i), float(j)) * uShadowTexel * 2.4;',
    '      s += step(p.z - 0.004, unpackDepth(texture2D(uShadow, p.xy + o)));',
    '    }',
    '  }',
    '  return s / 25.0;',
    '}',
    'void main(){',
    '  float d = length(vW.xy - uCenter.xy);',
    '  float fade = 1.0 - smoothstep(uFade * 0.35, uFade, d);',
    '  float sh = uShadowOn > 0.5 ? shadowSoft() : 1.0;',
    '  float ao = 0.0;',
    '  vec2 da = vW.xy - uFootA.xy; vec2 db = vW.xy - uFootB.xy;',
    '  ao += exp(-dot(da, da) / 0.0060) * 0.30 + exp(-dot(da, da) / 0.040) * 0.10;',
    '  ao += exp(-dot(db, db) / 0.0060) * 0.30 + exp(-dot(db, db) / 0.040) * 0.10;',
    '  float a = clamp(fade * ((1.0 - sh) * 0.30 + ao), 0.0, 0.75);',
    '  gl_FragColor = vec4(0.10, 0.085, 0.07, a);',
    '}'
  ].join('\n');

  // ---------------------------------------------------------------- gl helpers
  function compile(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
    return s;
  }
  function program(gl, vs, fs, attribs) {
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    for (var i = 0; i < attribs.length; i++) gl.bindAttribLocation(p, i, attribs[i]);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var j = 0; j < n; j++) {
      var info = gl.getActiveUniform(p, j);
      u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
    }
    return { p: p, u: u };
  }

  // ---------------------------------------------------------------- asset parsing
  function parsePart(buf) {
    var dv = new DataView(buf);
    var hl = dv.getUint32(0, true);
    var head = JSON.parse(String.fromCharCode.apply(null, new Uint8Array(buf, 4, hl)));
    var off = 4 + hl;
    var nv = head.vertexCount, ni = head.indexCount;
    var pos = new Uint16Array(buf, off, nv * 3); off += nv * 6;
    var nrm = new Int8Array(buf, off, nv * 3); off += nv * 3;
    var io = (off + 3) & ~3;   // index block is 4-byte aligned in the file
    var idx = head.indexType === 'uint32' ? new Uint32Array(buf, io, ni) : new Uint16Array(buf, io, ni);
    return { head: head, pos: pos, nrm: nrm, idx: idx };
  }

  // ---------------------------------------------------------------- controller
  function createRoboInstrument(canvas) {
    return new Promise(function (resolve, reject) {
      if (!canvas || !canvas.getContext) { reject(new Error('createRoboInstrument: canvas required')); return; }
      var annotated = !!canvas.closest('#hardware-content');
      var backdropTop = annotated ? [0.961, 0.961, 0.969] : BG_TOP;
      var backdropBottom = annotated ? backdropTop : BG_BOTTOM;
      var opts = { antialias: true, alpha: false, depth: true, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' };
      var gl = null, isGL2 = false;
      try { gl = canvas.getContext('webgl2', opts); isGL2 = !!gl; } catch (e) { gl = null; }
      if (!gl) { try { gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts); } catch (e2) { gl = null; } }
      if (!gl) { reject(new Error('WebGL unavailable')); return; }
      if (!isGL2) gl.getExtension('OES_element_index_uint');

      var reduced = false;
      try { reduced = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e3) { reduced = false; }
      var mq = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;
      if (mq && mq.addEventListener) mq.addEventListener('change', function (ev) { reduced = ev.matches; });

      var R = {
        gl: gl, parts: {}, loaded: 0, ready: false,
        visible: true, onScreen: true, dirty: true, raf: 0, lost: false,
        yaw: -0.62, pitch: 0.13, dist: 3.2, target: [0.15, 0, 0.66],
        focus: 'body', anim: null, userMoved: false, pendingFocus: null,
        feet: [[0.02, 0.09, 0], [0.02, -0.09, 0]], groundZ: 0,
        bounds: null, fov: 26 * Math.PI / 180
      };

      var progs = {}, quadBuf = null, shadow = { tex: null, fbo: null, size: 2048, ok: false };
      var M = { vp: new Float32Array(16), proj: new Float32Array(16), view: new Float32Array(16), lightVP: new Float32Array(16), tmp: new Float32Array(16), lproj: new Float32Array(16) };

      var KEY = norm3([0.50, -0.80, 0.60]);
      var RIM = norm3([-0.58, 0.70, 0.42]);
      var FILL = norm3([0.70, 0.45, 0.16]);
      // albedo, [roughness, f0, clearcoat]
      var MATS = [
        { albedo: [0.655, 0.650, 0.638], params: [0.44, 0.040, 0.30] },   // 0 g1_titanium
        { albedo: [0.052, 0.055, 0.062], params: [0.52, 0.050, 0.06] },   // 1 g1_carbon
        { albedo: [0.720, 0.725, 0.735], params: [0.40, 0.045, 0.34] },   // 2 inspire ftp shell
        { albedo: [0.105, 0.112, 0.128], params: [0.78, 0.020, 0.02] },   // 3 inspire ftp tactile pad
        { albedo: [0.030, 0.032, 0.036], params: [0.36, 0.055, 0.10] },   // 4 inspire ftp joint (anodised)
        { albedo: [0.036, 0.038, 0.044], params: [0.38, 0.050, 0.10] },   // 5 d435 bracket
        { albedo: [0.740, 0.750, 0.770], params: [0.30, 0.080, 0.20] },   // 6 d435 silver housing
        { albedo: [0.018, 0.024, 0.032], params: [0.14, 0.075, 0.85] },   // 7 d435 glass
        { albedo: [0.008, 0.022, 0.048], params: [0.12, 0.090, 0.88] },   // 8 d435 lens
        { albedo: [0.620, 0.640, 0.670], params: [0.28, 0.110, 0.16] },   // 9 fastener steel
        { albedo: [0.075, 0.080, 0.090], params: [0.70, 0.030, 0.04] },   // 10 d435 cable
        { albedo: [0.030, 0.032, 0.038], params: [0.42, 0.050, 0.12] },   // 11 d455 chest bracket
        { albedo: [0.008, 0.008, 0.010], params: [0.86, 0.020, 0.00] },   // 12 d455 chest rubber
        { albedo: [0.070, 0.075, 0.085], params: [0.44, 0.050, 0.14] },   // 13 d455 chest housing
        { albedo: [0.012, 0.016, 0.025], params: [0.16, 0.070, 0.84] },   // 14 d455 chest glass
        { albedo: [0.015, 0.068, 0.155], params: [0.14, 0.090, 0.86] }    // 15 d455 chest optics
      ];

      function initGL() {
        progs.model = program(gl, VS_MODEL, FS_MODEL, ['aPos', 'aNrm']);
        progs.shadow = program(gl, VS_MODEL, FS_SHADOW, ['aPos', 'aNrm']);
        progs.bg = program(gl, VS_QUAD, FS_BG, ['aP']);
        progs.ground = program(gl, VS_GROUND, FS_GROUND, ['aP']);
        quadBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        shadow.tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, shadow.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, shadow.size, shadow.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        shadow.fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shadow.tex, 0);
        shadow.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        for (var k in R.parts) uploadPart(k);
      }

      function uploadPart(name) {
        var part = R.parts[name];
        if (!part || part.gl) return;
        part.gl = {
          pos: gl.createBuffer(), nrm: gl.createBuffer(), idx: gl.createBuffer(),
          idxType: part.head.indexType === 'uint32' ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
          idxBytes: part.head.indexType === 'uint32' ? 4 : 2
        };
        gl.bindBuffer(gl.ARRAY_BUFFER, part.gl.pos);
        gl.bufferData(gl.ARRAY_BUFFER, part.pos, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, part.gl.nrm);
        gl.bufferData(gl.ARRAY_BUFFER, part.nrm, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.gl.idx);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, part.idx, gl.STATIC_DRAW);
      }

      function partBox(name) {
        var p = R.parts[name];
        return p ? { min: p.head.bbox.min, max: p.head.bbox.max } : null;
      }
      function groupBox(partName, pred) {
        var p = R.parts[partName];
        if (!p) return null;
        var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], found = false;
        p.head.groups.forEach(function (g) {
          if (!pred(g.name)) return;
          found = true;
          for (var i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], g.min[i]); mx[i] = Math.max(mx[i], g.max[i]); }
        });
        return found ? { min: mn, max: mx } : null;
      }
      function unionBox(boxes) {
        var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
        boxes.forEach(function (b) { if (!b) return; for (var i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], b.min[i]); mx[i] = Math.max(mx[i], b.max[i]); } });
        return { min: mn, max: mx };
      }
      function grow(b, k) {
        var c = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
        var h = [(b.max[0] - b.min[0]) / 2 * k, (b.max[1] - b.min[1]) / 2 * k, (b.max[2] - b.min[2]) / 2 * k];
        return { min: [c[0] - h[0], c[1] - h[1], c[2] - h[2]], max: [c[0] + h[0], c[1] + h[1], c[2] + h[2]] };
      }
      function focusBox(name) {
        if (name === 'head') { var hb = partBox('head'); return hb ? grow(hb, 1.55) : null; }
        if (name === 'chest') {
          var mount = groupBox('body', function (g) { return g === 'd455_chest_bracket' || g === 'd455_chest_housing'; });
          return mount ? grow(mount, 2.25) : null;
        }
        if (name === 'hand') {
          var palm = groupBox('hands', function (name) {
            return name.startsWith('right_') && !name.includes('d435');
          });
          return palm ? grow(palm, 1.19) : null;
        }
        return unionBox([partBox('body'), partBox('head'), partBox('hands')]);
      }
      var PRESET = {
        body: { yaw: -0.62, pitch: 0.13, margin: 1.16 },
        chest: { yaw: -0.43, pitch: 0.10, margin: 1.10 },
        head: { yaw: -0.48, pitch: 0.10, margin: 1.05 },
        hand: { yaw: 1.67, pitch: -0.24, margin: 1.07 }   // palmar side of the right Inspire FTP hand
      };

      function fitDistance(box, yaw, pitch, asp, margin) {
        var c = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
        var dir = [Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch)];
        var right = norm3([-dir[1], dir[0], 0]);
        var up = [right[1] * dir[2] - right[2] * dir[1], right[2] * dir[0] - right[0] * dir[2], right[0] * dir[1] - right[1] * dir[0]];
        var tanV = Math.tan(R.fov / 2), tanH = tanV * asp;
        var dist = 0;
        for (var i = 0; i < 8; i++) {
          var v = [(i & 1 ? box.max[0] : box.min[0]) - c[0], (i & 2 ? box.max[1] : box.min[1]) - c[1], (i & 4 ? box.max[2] : box.min[2]) - c[2]];
          var x = Math.abs(v[0] * right[0] + v[1] * right[1] + v[2] * right[2]);
          var y = Math.abs(v[0] * up[0] + v[1] * up[1] + v[2] * up[2]);
          var z = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2];
          dist = Math.max(dist, x / tanH + z, y / tanV + z);
        }
        return { target: c, dist: Math.max(dist * margin, 0.25) };
      }

      function aspect() { return Math.max(canvas.clientWidth, 1) / Math.max(canvas.clientHeight, 1); }

      function applyFocus(name, instant) {
        var box = focusBox(name);
        if (!box) return false;
        var pr = PRESET[name] || PRESET.body;
        var f = fitDistance(box, pr.yaw, pr.pitch, aspect(), pr.margin);
        var to = { yaw: pr.yaw, pitch: pr.pitch, dist: f.dist, target: f.target };
        R.focus = name; R.userMoved = false;
        if (instant || reduced) {
          R.yaw = to.yaw; R.pitch = to.pitch; R.dist = to.dist; R.target = to.target.slice(); R.anim = null;
          request();
          return true;
        }
        var from = { yaw: R.yaw, pitch: R.pitch, dist: R.dist, target: R.target.slice() };
        var dy = to.yaw - from.yaw;
        while (dy > Math.PI) dy -= 2 * Math.PI;
        while (dy < -Math.PI) dy += 2 * Math.PI;
        R.anim = { t0: performance.now(), dur: name === 'chest' ? 920 : 760, arc: name === 'chest' ? 0.12 : 0, from: from, to: { yaw: from.yaw + dy, pitch: to.pitch, dist: to.dist, target: to.target } };
        request();
        return true;
      }

      function request() {
        R.dirty = true;
        if (!R.raf) R.raf = requestAnimationFrame(frame);
      }
      function frame(now) {
        R.raf = 0;
        if (!R.visible || !R.onScreen || R.lost || document.hidden) return;
        if (R.anim) {
          var k = Math.min(1, (now - R.anim.t0) / R.anim.dur), e = easeInOut(k);
          var a = R.anim.from, b = R.anim.to;
          R.yaw = a.yaw + (b.yaw - a.yaw) * e + R.anim.arc * Math.sin(Math.PI * e);
          R.pitch = a.pitch + (b.pitch - a.pitch) * e;
          R.dist = Math.exp(Math.log(a.dist) + (Math.log(b.dist) - Math.log(a.dist)) * e);
          for (var i = 0; i < 3; i++) R.target[i] = a.target[i] + (b.target[i] - a.target[i]) * e;
          if (k >= 1) R.anim = null; else R.dirty = true;
        }
        if (!R.dirty) return;
        R.dirty = false;
        draw();
        if (R.anim) request();
      }

      function resize() {
        var dpr = Math.min(global.devicePixelRatio || 1, 2);
        var w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      }

      function cameraBasis() {
        var cp = Math.cos(R.pitch), dir = [cp * Math.cos(R.yaw), cp * Math.sin(R.yaw), Math.sin(R.pitch)];
        return { dir: dir, eye: [R.target[0] + dir[0] * R.dist, R.target[1] + dir[1] * R.dist, R.target[2] + dir[2] * R.dist] };
      }

      function updateLight() {
        var b = R.bounds || { min: [-0.2, -0.3, 0], max: [0.6, 0.3, 1.4] };
        var c = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
        var rad = 0.5 * Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) + 0.05;
        var eye = [c[0] + KEY[0] * 4, c[1] + KEY[1] * 4, c[2] + KEY[2] * 4];
        lookAt(M.tmp, eye, c, [0, 0, 1]);
        ortho(M.lproj, -rad, rad, -rad, rad, 0.5, 8);
        mul(M.lightVP, M.lproj, M.tmp);
      }

      function bindPartAttribs(part) {
        gl.bindBuffer(gl.ARRAY_BUFFER, part.gl.pos);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, part.gl.nrm);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.BYTE, true, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.gl.idx);
      }

      function drawParts(prog, withNormals) {
        for (var n = 0; n < PARTS.length; n++) {
          var part = R.parts[PARTS[n]];
          if (!part || !part.gl) continue;
          var hb = part.head.bbox;
          gl.uniform3f(prog.u.uBMin, hb.min[0], hb.min[1], hb.min[2]);
          gl.uniform3f(prog.u.uBSize, hb.max[0] - hb.min[0], hb.max[1] - hb.min[1], hb.max[2] - hb.min[2]);
          bindPartAttribs(part);
          var subs = part.head.submeshes;
          for (var s = 0; s < subs.length; s++) {
            var sm = subs[s];
            // Isolate the installed right-hand assembly for the palm close-up.
            // The whole-body view draws every component in the same pose.
            if (R.focus === 'hand') {
              var handPart = PARTS[n] === 'hands' && sm.group.startsWith('right_');
              if (!handPart && sm.group !== 'right_wrist_yaw_link') continue;
            }
            if (withNormals) {
              var m = MATS[sm.material] || MATS[0];
              var glassFinish = sm.group === 'd455_chest_optics' ? 1 : sm.group === 'd455_chest_glass' ? 0.7 : 0;
              gl.uniform1f(prog.u.uGlassFinish, annotated ? glassFinish : 0);
              gl.uniform3f(prog.u.uAlbedo, m.albedo[0], m.albedo[1], m.albedo[2]);
              gl.uniform3f(prog.u.uParams, m.params[0], m.params[1], m.params[2]);
            }
            gl.drawElements(gl.TRIANGLES, sm.indexCount, part.gl.idxType, sm.indexOffset * part.gl.idxBytes);
          }
        }
      }

      // Use centers from the same exported meshes as the model, in robot coordinates.
      var landmarkGroups = {
        head: ['head', 'head_d435i_rgb_lens'],
        wrist: ['hands', 'right_d435i_rgb_lens'],
        chest: ['body', 'd455_chest_optics'],
        hand: ['hands', 'right_palm_force_sensor']
      };
      var landmarks = {};
      function projectAnchor(key) {
        if (!landmarkGroups[key]) return null;
        var pos = landmarks[key];
        if (!pos) {
          var pair = landmarkGroups[key];
          var box = groupBox(pair[0], function (name) { return name === pair[1]; });
          if (!box) return null;
          pos = landmarks[key] = box.min.map(function (n, i) { return (n + box.max[i]) / 2; });
        }
        var m = M.vp, x = pos[0], y = pos[1], z = pos[2];
        var w = m[3]*x + m[7]*y + m[11]*z + m[15];
        if (w <= 0) return null;
        return [
          0.5 + 0.5*(m[0]*x + m[4]*y + m[8]*z + m[12])/w,
          0.5 - 0.5*(m[1]*x + m[5]*y + m[9]*z + m[13])/w
        ];
      }

      function draw() {
        resize();
        var w = canvas.width, h = canvas.height, asp = w / h;
        updateLight();
        var cam = cameraBasis();
        var near = Math.max(0.02, R.dist * 0.05), far = Math.max(30, R.dist * 8 + 20);
        perspective(M.proj, R.fov, asp, near, far);
        lookAt(M.view, cam.eye, R.target, [0, 0, 1]);
        mul(M.vp, M.proj, M.view);

        gl.disable(gl.BLEND);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);

        if (shadow.ok) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fbo);
          gl.viewport(0, 0, shadow.size, shadow.size);
          gl.clearColor(1, 1, 1, 1);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          gl.useProgram(progs.shadow.p);
          gl.uniformMatrix4fv(progs.shadow.u.uVP, false, M.lightVP);
          gl.uniformMatrix4fv(progs.shadow.u.uLightVP, false, M.lightVP);
          gl.uniform1f(progs.shadow.u.uNBias, 0);
          drawParts(progs.shadow, false);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }

        gl.viewport(0, 0, w, h);
        gl.clearColor(backdropBottom[0], backdropBottom[1], backdropBottom[2], 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.disable(gl.DEPTH_TEST);
        gl.useProgram(progs.bg.p);
        gl.uniform1f(progs.bg.u.uVignette, annotated ? 0 : 0.045);
        gl.uniform3f(progs.bg.u.uTop, backdropTop[0], backdropTop[1], backdropTop[2]);
        gl.uniform3f(progs.bg.u.uBottom, backdropBottom[0], backdropBottom[1], backdropBottom[2]);
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.disableVertexAttribArray(1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(progs.ground.p);
        var gc = R.bounds ? [(R.bounds.min[0] + R.bounds.max[0]) / 2, (R.bounds.min[1] + R.bounds.max[1]) / 2, R.groundZ] : [0, 0, 0];
        gl.uniformMatrix4fv(progs.ground.u.uVP, false, M.vp);
        gl.uniformMatrix4fv(progs.ground.u.uLightVP, false, M.lightVP);
        gl.uniform3f(progs.ground.u.uCenter, gc[0], gc[1], gc[2]);
        gl.uniform1f(progs.ground.u.uHalf, 6);
        gl.uniform1f(progs.ground.u.uFade, 2.4);
        gl.uniform3f(progs.ground.u.uFootA, R.feet[0][0], R.feet[0][1], 0);
        gl.uniform3f(progs.ground.u.uFootB, R.feet[1][0], R.feet[1][1], 0);
        gl.uniform1f(progs.ground.u.uShadowOn, shadow.ok ? 1 : 0);
        gl.uniform1f(progs.ground.u.uShadowTexel, 1 / shadow.size);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, shadow.tex);
        gl.uniform1i(progs.ground.u.uShadow, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.disable(gl.BLEND);

        gl.enable(gl.DEPTH_TEST);
        gl.useProgram(progs.model.p);
        var u = progs.model.u;
        gl.uniformMatrix4fv(u.uVP, false, M.vp);
        gl.uniformMatrix4fv(u.uLightVP, false, M.lightVP);
        gl.uniform3f(u.uCam, cam.eye[0], cam.eye[1], cam.eye[2]);
        gl.uniform3f(u.uKeyDir, KEY[0], KEY[1], KEY[2]);
        gl.uniform3f(u.uKeyCol, 0.76, 0.735, 0.695);
        gl.uniform3f(u.uRimDir, RIM[0], RIM[1], RIM[2]);
        gl.uniform3f(u.uRimCol, 0.72, 0.76, 0.84);
        gl.uniform3f(u.uFillDir, FILL[0], FILL[1], FILL[2]);
        gl.uniform3f(u.uFillCol, 0.10, 0.103, 0.108);
        gl.uniform3f(u.uSkyCol, 0.33, 0.335, 0.345);
        gl.uniform3f(u.uGroundCol, 0.20, 0.192, 0.180);
        gl.uniform1f(u.uGroundZ, R.groundZ);
        gl.uniform1f(u.uNBias, 0.016);
        gl.uniform1f(u.uShadowOn, shadow.ok ? 1 : 0);
        gl.uniform1f(u.uShadowTexel, 1 / shadow.size);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, shadow.tex);
        gl.uniform1i(u.uShadow, 0);
        // winding is now preserved on export, so back faces (inner shell copies that used to
        // z-fight with the outer skin) can be culled instead of being shaded twice.
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        drawParts(progs.model, true);
        gl.disable(gl.CULL_FACE);
        gl.disableVertexAttribArray(1);
        if (annotated && R.ready) {
          var projected = {};
          Object.keys(landmarkGroups).forEach(function (key) { projected[key] = projectAnchor(key); });
          canvas.dispatchEvent(new CustomEvent('robo-projection', {detail: projected}));
        }
      }

      // ------------------------------------------------------------ interaction
      var pointers = {}, pcount = 0, pinch0 = 1, dist0 = 1;
      function zoomBy(k) {
        var box = focusBox(R.focus) || { min: [-1, -1, -1], max: [1, 1, 1] };
        var base = fitDistance(box, R.yaw, R.pitch, aspect(), (PRESET[R.focus] || PRESET.body).margin).dist;
        R.dist = Math.min(Math.max(R.dist * k, base * 0.42), base * 1.9);
        R.userMoved = true; R.anim = null; request();
      }
      function rotateBy(dyaw, dpitch) {
        R.yaw += dyaw;
        R.pitch = Math.min(Math.max(R.pitch + dpitch, -0.22), 0.95);
        R.userMoved = true; R.anim = null; request();
      }
      function onDown(e) {
        pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
        pcount = Object.keys(pointers).length;
        if (pcount === 2) {
          var ids = Object.keys(pointers);
          pinch0 = Math.hypot(pointers[ids[0]].x - pointers[ids[1]].x, pointers[ids[0]].y - pointers[ids[1]].y) || 1;
          dist0 = R.dist;
        }
        if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (e2) {} }
        R.anim = null;
      }
      function onMove(e) {
        var p = pointers[e.pointerId];
        if (!p) return;
        var dx = e.clientX - p.x, dy = e.clientY - p.y;
        p.x = e.clientX; p.y = e.clientY;
        if (pcount === 1) {
          if (dx || dy) rotateBy(-dx * 0.0075, dy * 0.004);
        } else if (pcount === 2) {
          var ids = Object.keys(pointers);
          var d = Math.hypot(pointers[ids[0]].x - pointers[ids[1]].x, pointers[ids[0]].y - pointers[ids[1]].y) || 1;
          R.dist = Math.min(Math.max(dist0 * pinch0 / d, 0.12), 12);
          R.userMoved = true; request();
        }
      }
      function onUp(e) {
        delete pointers[e.pointerId];
        pcount = Object.keys(pointers).length;
      }
      function onWheel(e) {
        e.preventDefault();
        var dy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
        zoomBy(Math.exp(Math.max(-120, Math.min(120, dy)) * 0.0016));
      }
      function onKey(e) {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        var k = e.key, handled = true;
        if (k === 'ArrowLeft') rotateBy(0.085, 0);
        else if (k === 'ArrowRight') rotateBy(-0.085, 0);
        else if (k === 'ArrowUp') rotateBy(0, 0.05);
        else if (k === 'ArrowDown') rotateBy(0, -0.05);
        else if (k === '+' || k === '=' || k === 'Add') zoomBy(0.9);
        else if (k === '-' || k === '_' || k === 'Subtract') zoomBy(1.11);
        else if (k === '0' || k === 'Home' || k === 'r' || k === 'R') applyFocus(R.focus, false);
        else handled = false;
        if (handled) e.preventDefault();
      }

      // ------------------------------------------------------------ wiring
      if (!canvas.hasAttribute('tabindex')) canvas.setAttribute('tabindex', '0');
      if (!canvas.getAttribute('role')) canvas.setAttribute('role', 'img');
      if (!canvas.getAttribute('aria-label')) canvas.setAttribute('aria-label', 'Unitree G1 humanoid, interactive 3D view. Drag or use arrow keys to rotate, plus and minus to zoom.');
      if (!canvas.style.touchAction) canvas.style.touchAction = 'none';
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onUp);
      canvas.addEventListener('pointerleave', onUp);
      canvas.addEventListener('wheel', onWheel, { passive: false });
      canvas.addEventListener('keydown', onKey);
      var hovered = false;
      canvas.addEventListener('pointerenter', function () { hovered = true; });
      canvas.addEventListener('pointerleave', function () { hovered = false; });
      global.addEventListener('keydown', function (e) {
        if (e.target === canvas || (hovered && (e.target === document.body || e.target === document.documentElement))) onKey(e);
      });

      var ro = null;
      if (global.ResizeObserver) { ro = new ResizeObserver(function () { request(); }); ro.observe(canvas); }
      global.addEventListener('resize', request);
      var io = null;
      if (global.IntersectionObserver) {
        io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) { R.onScreen = en.isIntersecting; });
          if (R.onScreen) request();
        }, { threshold: 0.01 });
        io.observe(canvas);
      }
      document.addEventListener('visibilitychange', function () { if (!document.hidden) request(); });
      canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); R.lost = true; });
      canvas.addEventListener('webglcontextrestored', function () {
        R.lost = false;
        for (var k in R.parts) if (R.parts[k]) R.parts[k].gl = null;
        try { initGL(); } catch (err) { R.lost = true; }
        request();
      });

      try { initGL(); } catch (err) { reject(err); return; }

      function onPart() {
        R.loaded++;
        R.bounds = unionBox([partBox('body'), partBox('head'), partBox('hands')]);
        R.groundZ = R.bounds.min[2];
        var fa = groupBox('body', function (n) { return n.indexOf('left_ankle_roll') === 0; });
        var fb = groupBox('body', function (n) { return n.indexOf('right_ankle_roll') === 0; });
        if (fa) R.feet[0] = [(fa.min[0] + fa.max[0]) / 2, (fa.min[1] + fa.max[1]) / 2, 0];
        if (fb) R.feet[1] = [(fb.min[0] + fb.max[0]) / 2, (fb.min[1] + fb.max[1]) / 2, 0];
        if (!R.userMoved) applyFocus(R.focus, true);
        request();
      }

      function loadPart(name) {
        if (global.loadOfflineData) {
          return global.loadOfflineData().then(function (data) {
            const bytes = atob(data.parts[name]);
            const result = new Uint8Array(bytes.length);
            for (let i = 0; i < bytes.length; i++) result[i] = bytes.charCodeAt(i);
            return result.buffer;
          });
        }
        return fetch(assetURL('g1-' + name + '.bin')).then(function (r) {
          if (!r.ok) throw new Error('asset ' + name + ': HTTP ' + r.status);
          return r.arrayBuffer();
        });
      }
      var loads = PARTS.map(function (name) {
        return loadPart(name).then(function (buf) {
          R.parts[name] = parsePart(buf);
          uploadPart(name);
          onPart();
        });
      });

      var controller = {
        projectAnchor: projectAnchor,
        focus: function (what) {
          var name = what === 'head' || what === 'hand' || what === 'chest' ? what : 'body';
          R.focus = name;
          if (!applyFocus(name, false)) R.pendingFocus = name;
          return controller;
        },
        reset: function () { applyFocus(R.focus, false); return controller; },
        setVisible: function (v) { R.visible = !!v; if (R.visible) request(); return controller; },
        get focusName() { return R.focus; },
        get ready() { return R.ready; },
        info: function () {
          return {
            focus: R.focus, yaw: R.yaw, pitch: R.pitch, dist: R.dist, target: R.target.slice(),
            bounds: R.bounds, groundZ: R.groundZ, webgl2: R.isGL2,
            triangles: PARTS.reduce(function (a, n) { var p = R.parts[n]; return a + (p ? p.head.indexCount / 3 : 0); }, 0),
            parts: PARTS.filter(function (n) { return !!R.parts[n]; })
          };
        },
        destroy: function () {
          R.visible = false;
          if (ro) ro.disconnect();
          if (io) io.disconnect();
          global.removeEventListener('resize', request);
        }
      };

      Promise.all(loads).then(function () {
        R.ready = true;
        if (R.pendingFocus) { var pf = R.pendingFocus; R.pendingFocus = null; applyFocus(pf, false); }
        else if (!R.userMoved) applyFocus(R.focus, true);
        request();
        resolve(controller);
      }).catch(function (err) { reject(err); });
    });
  }

  global.createRoboInstrument = createRoboInstrument;
})(window);
