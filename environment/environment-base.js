/* Static Real2Sim floor, walls and furnishings for the shared WebGL2 viewer.
 * Load base-model.js first. Coordinates are in metres, Z up.
 * Camera basis is column-major world-to-OpenCV camera, with positive depth Z.
 */
(() => {
  'use strict';

  const NEAR = .05;
  const FAR = 140;
  const REGION_LIMIT = 8;

  const vertexSource = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 positionMillimetres;
  layout(location = 1) in vec3 color;
  uniform mat3 basis;
  uniform vec3 eye;
  uniform vec2 viewport, focal, principal;
  uniform vec2 planes;
  out vec3 baseColor;
  out vec3 worldPosition;
  out float cameraDepth;
  void main() {
    vec3 world = positionMillimetres * .001;
    vec3 camera = basis * (world - eye);
    vec2 screen = 2. * focal * camera.xy + (2. * principal - viewport) * camera.z;
    float near = planes.x;
    float far = planes.y;
    float clipZ = ((far + near) * camera.z - 2. * far * near) / (far - near);
    gl_Position = vec4(screen.x / viewport.x, -screen.y / viewport.y, clipZ, camera.z);
    baseColor = color;
    worldPosition = world;
    cameraDepth = camera.z;
  }`;

  const colorSource = `#version 300 es
  precision highp float;
  in vec3 baseColor;
  out vec4 result;
  void main() {
    result = vec4(baseColor, 1.);
  }`;

  const biasedDepthSource = `#version 300 es
  precision highp float;
  precision highp int;
  uniform vec2 planes;
  uniform int regionCount;
  uniform vec4 minima[${REGION_LIMIT}], maxima[${REGION_LIMIT}];
  in vec3 worldPosition;
  in float cameraDepth;
  out vec4 result;
  void main() {
    float offset = 0.;
    for (int i = 0; i < ${REGION_LIMIT}; ++i) {
      if (i >= regionCount) break;
      vec3 edge = min(worldPosition - minima[i].xyz, maxima[i].xyz - worldPosition);
      float distanceInside = min(edge.x, min(edge.y, edge.z));
      float feather = max(.001, maxima[i].w);
      float weight = smoothstep(0., feather, distanceInside);
      offset = max(offset, weight * minima[i].w);
    }
    float near = planes.x;
    float far = planes.y;
    float z = min(cameraDepth + offset, far);
    gl_FragDepth = far / (far - near) - far * near / ((far - near) * z);
    result = vec4(0.);
  }`;

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const reason = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw Error(reason);
    }
    return shader;
  }

  function link(gl, vertexShader, source) {
    const fragment = compile(gl, gl.FRAGMENT_SHADER, source);
    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const reason = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw Error(reason);
    }
    const names = ['basis', 'eye', 'viewport', 'focal', 'principal', 'planes', 'regionCount', 'minima[0]', 'maxima[0]'];
    return {
      handle: program,
      locations: Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)])),
    };
  }

  function bytes(encoded) {
    const decoded = atob(encoded);
    const array = new Uint8Array(decoded.length);
    for (let i = 0; i < decoded.length; i++) array[i] = decoded.charCodeAt(i);
    return array;
  }

  function geometry(gl, model) {
    const savedVAO = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    const savedArray = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    const vao = gl.createVertexArray();
    const vertices = gl.createBuffer();
    const indices = gl.createBuffer();
    try {
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
      gl.bufferData(gl.ARRAY_BUFFER, bytes(model.vertices), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.SHORT, false, model.stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.UNSIGNED_BYTE, true, model.stride, 6);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, bytes(model.indices), gl.STATIC_DRAW);
    } finally {
      gl.bindVertexArray(savedVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, savedArray);
    }
    return { vao, vertices, indices };
  }

  function preserve(gl) {
    const flags = [gl.BLEND, gl.CULL_FACE, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.STENCIL_TEST,
      gl.POLYGON_OFFSET_FILL, gl.RASTERIZER_DISCARD, gl.SAMPLE_ALPHA_TO_COVERAGE];
    const toggles = flags.map(flag => gl.isEnabled(flag));
    const program = gl.getParameter(gl.CURRENT_PROGRAM);
    const vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    const viewport = gl.getParameter(gl.VIEWPORT);
    const scissor = gl.getParameter(gl.SCISSOR_BOX);
    const depthRange = gl.getParameter(gl.DEPTH_RANGE);
    const depthMask = gl.getParameter(gl.DEPTH_WRITEMASK);
    const depthFunc = gl.getParameter(gl.DEPTH_FUNC);
    const frontFace = gl.getParameter(gl.FRONT_FACE);
    const cullFace = gl.getParameter(gl.CULL_FACE_MODE);
    const depthClear = gl.getParameter(gl.DEPTH_CLEAR_VALUE);
    const colorMask = gl.getParameter(gl.COLOR_WRITEMASK);
    const colorClear = gl.getParameter(gl.COLOR_CLEAR_VALUE);
    return () => {
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.viewport(...viewport);
      gl.scissor(...scissor);
      gl.depthRange(...depthRange);
      gl.depthMask(depthMask);
      gl.depthFunc(depthFunc);
      gl.frontFace(frontFace);
      gl.cullFace(cullFace);
      gl.clearDepth(depthClear);
      gl.colorMask(...colorMask);
      gl.clearColor(...colorClear);
      flags.forEach((flag, index) => (toggles[index] ? gl.enable(flag) : gl.disable(flag)));
    };
  }

  function prepareRegions(regions, minima, maxima) {
    let count = 0;
    for (const region of regions ?? []) {
      if (count === REGION_LIMIT) break;
      const bias = region.bias ?? region.depthBias ?? 0;
      if (!(bias > 0)) continue;
      if (region.min?.length !== 3 || region.max?.length !== 3 ||
          !region.min.every((value, index) => Number.isFinite(value) && value < region.max[index]) ||
          !region.max.every(Number.isFinite)) throw Error('Invalid environment task region bounds');
      minima.set([...region.min, bias], count * 4);
      maxima.set([...region.max, region.feather ?? .25], count * 4);
      count++;
    }
    return count;
  }

  function create(gl) {
    const model = window.EnvironmentBaseModel;
    if (!model) throw Error('Load base-model.js before initializing EnvironmentBase');
    if (!gl || typeof gl.createVertexArray !== 'function') throw Error('EnvironmentBase requires WebGL2');

    const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
    const normal = link(gl, vertex, colorSource);
    const bias = link(gl, vertex, biasedDepthSource);
    gl.deleteShader(vertex);
    const { vao, vertices, indices } = geometry(gl, model);
    const indexType = model.indexBytes === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT;
    const minima = new Float32Array(REGION_LIMIT * 4);
    const maxima = new Float32Array(REGION_LIMIT * 4);

    function draw({
      basis, eye, focal, principal, viewport = [gl.drawingBufferWidth, gl.drawingBufferHeight],
      near = NEAR, far = FAR, regions, clear = true, clearColor = [.094, .103, .105, 1],
    }) {
      const [x, y, width, height] = viewport.length === 4 ? viewport : [0, 0, ...viewport];
      if (!(width > 0 && height > 0)) return;
      if (!(near > 0 && far > near)) throw Error('Invalid environment near and far planes');
      const regionCount = prepareRegions(regions, minima, maxima);
      const restore = preserve(gl);

      function camera(program) {
        const u = program.locations;
        gl.useProgram(program.handle);
        gl.uniformMatrix3fv(u.basis, false, basis);
        gl.uniform3fv(u.eye, eye);
        gl.uniform2f(u.viewport, width, height);
        gl.uniform2fv(u.focal, focal);
        gl.uniform2fv(u.principal, principal);
        gl.uniform2f(u.planes, near, far);
      }

      try {
        gl.viewport(x, y, width, height);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(x, y, width, height);
        gl.disable(gl.BLEND);
        // Solids are outward-facing. A recorded camera can pass through an
        // oversized wall proxy without that proxy's back faces filling the view.
        gl.enable(gl.CULL_FACE);
        gl.frontFace(gl.CCW);
        gl.cullFace(gl.BACK);
        gl.disable(gl.STENCIL_TEST);
        gl.disable(gl.POLYGON_OFFSET_FILL);
        gl.disable(gl.RASTERIZER_DISCARD);
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthRange(0, 1);
        gl.depthMask(true);
        gl.colorMask(true, true, true, true);
        gl.clearDepth(1);
        if (clear) {
          gl.clearColor(...clearColor);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        }
        gl.bindVertexArray(vao);
        camera(normal);
        gl.drawElements(gl.TRIANGLES, model.indexCount, indexType, 0);

        // Preserve the correct visible simulation geometry. Only the depth
        // that the following splat pass tests is relaxed inside task regions.
        if (regionCount) {
          gl.clear(gl.DEPTH_BUFFER_BIT);
          gl.colorMask(false, false, false, false);
          camera(bias);
          gl.uniform1i(bias.locations.regionCount, regionCount);
          gl.uniform4fv(bias.locations['minima[0]'], minima);
          gl.uniform4fv(bias.locations['maxima[0]'], maxima);
          gl.drawElements(gl.TRIANGLES, model.indexCount, indexType, 0);
        }
      } finally {
        restore();
      }
    }

    function dispose() {
      gl.deleteBuffer(vertices);
      gl.deleteBuffer(indices);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(normal.handle);
      gl.deleteProgram(bias.handle);
    }

    return Object.freeze({ draw, dispose, bounds: model.bounds, near: NEAR, far: FAR });
  }

  function depth(z, near = NEAR, far = FAR) {
    return far / (far - near) - far * near / ((far - near) * z);
  }

  window.EnvironmentBase = Object.freeze({ create, depth });
})();
