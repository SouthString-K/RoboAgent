/* Blender laboratory, simplified for interactive viewing for the shared WebGL2 viewer.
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
  layout(location = 2) in float surface;
  flat out int kind;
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
    kind = int(surface);
    worldPosition = world;
    cameraDepth = camera.z;
  }`;

  const colorSource = `#version 300 es
  precision highp float;
  in vec3 baseColor;
  in vec3 worldPosition;
  in float cameraDepth;
  flat in int kind;
  uniform vec3 eye;
  uniform sampler2D floorMap;
  out vec4 result;
  void main() {
    vec3 p = worldPosition;
    if (eye.z > 3.1 && p.z > 3.035) discard;
    vec3 normal = normalize(cross(dFdx(p), dFdy(p)));
    vec3 view = normalize(eye - p);
    if (dot(normal, view) < 0.) normal = -normal;
    vec3 light = normalize(vec3(-.44, -.4, .78));
    float key = dot(normal, light);
    float exposure = .83 + .19*key + .09*normal.z;
    vec3 color = baseColor*exposure;
    if (kind == 1) {
      vec2 uv = (p.xy + vec2(19.25,24.1))/vec2(29.2,43.4);
      color = texture(floorMap,uv).rgb;
      color *= .93+.08*pow(1.-abs(view.z),2.);
    } else if (kind == 2) {
      vec2 cell = vec2(abs(normal.x) > .5 ? p.y : p.x,p.z)/.045;
      if (length(fract(cell)-.5)<.235 && cameraDepth<13.) discard;
      color *= 1.05;
    } else if (kind == 3) {
      color = vec3(1.);
    } else if (kind == 4) {
      color += vec3(.18,.23,.25)*pow(1.-max(0.,dot(view, normal)),3.);
    } else if (kind == 5) {
      color += .34*pow(max(dot(normal,normalize(view+light)),0.),28.);
    }
    if (kind != 1) color *= .72+.28*smoothstep(0.,.24,p.z);
    result = vec4(mix(color, vec3(.63,.69,.75), .12*smoothstep(6.,40.,cameraDepth)),1.);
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
    const names = ['floorMap','basis', 'eye', 'viewport', 'focal', 'principal', 'planes', 'regionCount', 'minima[0]', 'maxima[0]'];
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
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, false, model.stride, 9);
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

    const texture = gl.createTexture();
    const image = new Image();
    const textureUnit = gl.getParameter(gl.ACTIVE_TEXTURE);
    gl.activeTexture(gl.TEXTURE0);
    const savedTexture = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([147,146,144,255]));
    gl.bindTexture(gl.TEXTURE_2D,savedTexture);
    gl.activeTexture(textureUnit);
    const ready = image.decode ? (async () => {
      image.src = model.floor;
      await image.decode();
      const prev = gl.getParameter(gl.TEXTURE_BINDING_2D);
      const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
      gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,flip);
      gl.bindTexture(gl.TEXTURE_2D,prev);
    })() : Promise.resolve();

    function draw({
      basis, eye, focal, principal, viewport = [gl.drawingBufferWidth, gl.drawingBufferHeight],
      near = NEAR, far = FAR, regions, clear = true, clearColor = [.094, .103, .105, 1],
    }) {
      const [x, y, width, height] = viewport.length === 4 ? viewport : [0, 0, ...viewport];
      if (!(width > 0 && height > 0)) return;
      if (!(near > 0 && far > near)) throw Error('Invalid environment near and far planes');
      const regionCount = prepareRegions(regions, minima, maxima);
      const restore = preserve(gl);
      const unit = gl.getParameter(gl.ACTIVE_TEXTURE);
      gl.activeTexture(gl.TEXTURE0);
      const previousTexture = gl.getParameter(gl.TEXTURE_BINDING_2D);
      gl.bindTexture(gl.TEXTURE_2D,texture);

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
        // The Blender scene includes two-sided sheets and upholstery.
        gl.disable(gl.CULL_FACE);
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
        gl.bindTexture(gl.TEXTURE_2D,previousTexture);
        gl.activeTexture(unit);
        restore();
      }
    }

    function dispose() {
      gl.deleteTexture(texture);
      gl.deleteBuffer(vertices);
      gl.deleteBuffer(indices);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(normal.handle);
      gl.deleteProgram(bias.handle);
    }

    return Object.freeze({ draw, ready, dispose, bounds: model.bounds, near: NEAR, far: FAR });
  }

  function depth(z, near = NEAR, far = FAR) {
    return far / (far - near) - far * near / ((far - near) * z);
  }

  window.EnvironmentBase = Object.freeze({ create, depth });
})();
