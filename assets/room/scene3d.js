/* Draws the project's Real2Sim site and its registered RGB-D surface in metres. */
(() => {
  const T = window.THREE;
  const DETAIL_TILES = { wood: .6, fabric: .12, metal: .3, plaster: 1, sand: .4, gravel: .5 };
  const PRESETS = {
    overview: { look: [-4.7, -3.5, 0], offset: [-48, 25, 45] },
    perspective: { look: [4.55, -.95, .65], offset: [-6.5, -7, 5.6] },
    top: { look: [-4.6, -2.4, 0], offset: [.001, 0, 49] },
  };

  function placement(spec) {
    const [, x, y, z, a, b, c, d, e, f, g, h, i] = spec;
    return new T.Matrix4().set(a, b, c, x, d, e, f, y, g, h, i, z, 0, 0, 0, 1);
  }

  function buildPart(spec) {
    const [kind, , , , , , , , , , , , , x, y, z, , , , texture] = spec;
    if (kind) {
      const geometry = new T.CylinderGeometry(x, x, y, 14);
      geometry.rotateX(Math.PI / 2);
      return geometry.applyMatrix4(placement(spec));
    }
    const geometry = new T.BoxGeometry(x, y, z);
    if (texture in DETAIL_TILES) {
      const dimensions = [[z, y], [z, y], [x, z], [x, z], [x, y], [x, y]];
      const uv = geometry.attributes.uv;
      const tile = DETAIL_TILES[texture];
      dimensions.forEach(([width, height], face) => {
        for (let vertex = face * 4; vertex < (face + 1) * 4; vertex++) {
          uv.setXY(vertex, uv.getX(vertex) * width / tile, uv.getY(vertex) * height / tile);
        }
      });
    }
    return geometry.applyMatrix4(placement(spec));
  }

  function mergeParts(specs) {
    const geometry = new T.BufferGeometry();
    const list = specs.map(buildPart);
    const attributes = ['position', 'normal', 'uv'];
    const count = list.reduce((sum, part) => sum + part.attributes.position.count, 0);
    for (const name of attributes) {
      const size = list[0].attributes[name].itemSize;
      const values = new Float32Array(count * size);
      let offset = 0;
      for (const part of list) {
        const attribute = part.attributes[name];
        values.set(attribute.array, offset);
        offset += attribute.array.length;
      }
      geometry.setAttribute(name, new T.BufferAttribute(values, size));
    }
    let vertexOffset = 0;
    const indices = [];
    for (const part of list) {
      for (const index of part.index.array) indices.push(index + vertexOffset);
      vertexOffset += part.attributes.position.count;
      part.dispose();
    }
    geometry.setIndex(indices);
    return geometry;
  }

  function meshFromTerrain(terrain) {
    const positions = [];
    const colors = [];
    for (let q = 0; q < terrain.quads.length; q += 4) {
      const [a, b, c, d] = terrain.quads.slice(q, q + 4);
      const rgb = terrain.colors.slice(q * 3 / 4, q * 3 / 4 + 3).map(value => value / 255);
      const tint = new T.Color(...rgb).convertSRGBToLinear();
      for (const vertex of [a, b, c, a, c, d]) {
        positions.push(...terrain.vertices.slice(vertex * 3, vertex * 3 + 3).map(value => value / 1000));
        colors.push(tint.r, tint.g, tint.b);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return new T.Mesh(geometry, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
  }

  async function inflateBase64(source) {
    const bytes = Uint8Array.from(atob(source), value => value.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }

  async function addFurniture(scene, furniture, loader) {
    const [buffer, textures] = await Promise.all([
      inflateBase64(furniture.data),
      Promise.all(Object.entries(furniture.textures).map(async ([name, source]) => {
        const texture = await loader.loadAsync(source);
        texture.encoding = T.sRGBEncoding;
        texture.wrapS = texture.wrapT = T.RepeatWrapping;
        texture.anisotropy = 8;
        return [name, texture];
      })).then(Object.fromEntries),
    ]);
    const materials = furniture.materials.map(([r, g, b, name, repeatX, repeatY]) => {
      const map = textures[name]?.clone() ?? null;
      if (map) {
        map.repeat.set(repeatX, repeatY);
        map.needsUpdate = true;
      }
      return new T.MeshPhongMaterial({
        color: new T.Color(r, g, b).convertSRGBToLinear(),
        map,
        shininess: 12,
        specular: 0x171717,
        side: T.DoubleSide,
      });
    });
    const shapes = furniture.geometries.map(([vertices, indices, positions, normals, uv, index]) => {
      const shape = new T.BufferGeometry();
      shape.setAttribute('position', new T.BufferAttribute(
        Float32Array.from(new Int16Array(buffer, positions, vertices * 3), value => value / 10000), 3));
      shape.setAttribute('normal', new T.BufferAttribute(
        Float32Array.from(new Int8Array(buffer, normals, vertices * 3), value => value / 127), 3));
      shape.setAttribute('uv', new T.BufferAttribute(
        Float32Array.from(new Int16Array(buffer, uv, vertices * 2), value => value / 512), 2));
      shape.setIndex(new T.BufferAttribute(new Uint16Array(buffer, index, indices), 1));
      return shape;
    });
    const unitBox = shapes.push(new T.BoxGeometry(1, 1, 1)) - 1;
    const cylinder = new T.CylinderGeometry(1, 1, 1, 14);
    cylinder.rotateX(Math.PI / 2);
    const unitCylinder = shapes.push(cylinder) - 1;
    const batches = new Map();

    function instance(shape, material, transform) {
      const key = `${shape}/${material}`;
      if (!batches.has(key)) batches.set(key, { shape, material, transforms: [] });
      batches.get(key).transforms.push(transform);
    }
    for (const [shape, material, ...pose] of furniture.placements) instance(shape, material, placement([0, ...pose]));
    for (const [kind, material, ...values] of furniture.primitives) {
      const matrix = placement([0, ...values.slice(0, 12)]);
      const [x, y, z] = values.slice(12);
      if (kind === 5) matrix.scale(new T.Vector3(x, x, y));
      else matrix.scale(new T.Vector3(x, y, z));
      instance(kind === 5 ? unitCylinder : unitBox, material, matrix);
    }
    for (const { shape, material, transforms } of batches.values()) {
      const geometry = new T.InstancedMesh(shapes[shape], materials[material], transforms.length);
      transforms.forEach((transform, index) => geometry.setMatrixAt(index, transform));
      geometry.castShadow = true;
      geometry.receiveShadow = true;
      geometry.frustumCulled = false;
      scene.add(geometry);
    }
  }

  async function buildSimulation(data) {
    const scene = new T.Scene();
    const loader = new T.TextureLoader();
    const textures = {};
    await Promise.all(Object.entries(data.textures).map(async ([name, source]) => {
      const texture = await loader.loadAsync(source);
      if (name === 'floor') texture.encoding = T.sRGBEncoding;
      else texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.anisotropy = 8;
      textures[name] = texture;
    }));

    const materials = new Map();
    function material(spec) {
      const [r, g, b, name] = spec.slice(-4);
      const map = textures[name] ?? null;
      const key = [r, g, b, map ? name : 'plain'].join('/');
      if (!materials.has(key)) {
        const color = new T.Color(r, g, b).convertSRGBToLinear();
        if (map) color.multiplyScalar(2);
        materials.set(key, new T.MeshLambertMaterial({ color, map }));
      }
      return materials.get(key);
    }

    const footprint = new T.Shape(data.outline.map(([x, y]) => new T.Vector2(x, y)));
    const ground = new T.ShapeGeometry(footprint);
    const [left, right, bottom, top] = data.rect;
    const { position, uv } = ground.attributes;
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, (position.getX(i) - left) / (right - left), (position.getY(i) - bottom) / (top - bottom));
    }
    const floor = new T.Mesh(ground, new T.MeshLambertMaterial({ map: textures.floor }));
    floor.receiveShadow = true;
    scene.add(floor);

    const groups = new Map();
    for (const spec of data.parts) {
      const mat = material(spec);
      if (!groups.has(mat)) groups.set(mat, []);
      groups.get(mat).push(spec);
    }
    for (const [mat, parts] of groups) {
      const mesh = new T.Mesh(mergeParts(parts), mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
    for (const terrain of data.meshes) scene.add(meshFromTerrain(terrain));
    if (data.furniture) await addFurniture(scene, data.furniture, loader);

    const walls = [];
    const inside = new T.Vector3(-4.6, -2.4, 0);
    for (const spec of data.walls) {
      const mesh = new T.Mesh(buildPart(spec), material(spec));
      mesh.receiveShadow = true;
      const point = new T.Vector3(...spec.slice(1, 4));
      const normal = new T.Vector3(0, 1, 0).transformDirection(placement(spec));
      if (normal.dot(point.clone().sub(inside)) < 0) normal.negate();
      walls.push({ mesh, point, normal });
      scene.add(mesh);
    }
    const fill = new T.HemisphereLight(0xfff6e8, 0xc3c4d0, .89);
    const key = new T.DirectionalLight(0xfff4d9, .64);
    key.position.set(-8, -13, 24);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -27, right: 27, top: 27, bottom: -27, near: .5, far: 85 });
    key.shadow.bias = -.0004;
    key.shadow.normalBias = .045;
    scene.add(fill, key);
    return { scene, walls };
  }

  // Keep the registered Real2Sim surfaces for the texture reprojection control.
  // The default layer uses the same millimetre mesh as the walk-through.
  async function buildBlenderLab(model) {
    const raw = Uint8Array.from(atob(model.vertices), c => c.charCodeAt(0));
    const coords = new Int16Array(raw.buffer);
    const indices = new Uint32Array(Uint8Array.from(atob(model.indices), c => c.charCodeAt(0)).buffer);
    const position = new Float32Array(model.vertexCount*3);
    const colors = new Float32Array(model.vertexCount*3);
    const uv = new Float32Array(model.vertexCount*2);
    const linear = value => Math.pow(value / 255, 2.2);
    for (let i=0; i<model.vertexCount; i++) {
      for (let j=0; j<3; j++) {
        position[i*3+j] = coords[i*model.stride/2+j]*.001;
        colors[i*3+j] = linear(raw[i*model.stride+6+j]);
      }
      uv[i*2] = (position[i*3]+19.25)/29.2;
      uv[i*2+1] = (position[i*3+1]+24.1)/43.4;
    }
    const floor = [], interior = [];
    for (let i=0; i<indices.length; i+=3) {
      const a=indices[i], b=indices[i+1], c=indices[i+2];
      // Cut away the ceiling, windows and high shell for the overhead camera.
      if (Math.max(position[a*3+2],position[b*3+2],position[c*3+2]) > 2.88) continue;
      const batch = raw[a*model.stride+9] === 1 ? floor : interior;
      batch.push(a,b,c);
    }
    const surface = await new T.TextureLoader().loadAsync(model.floor);
    surface.encoding = T.sRGBEncoding;
    surface.anisotropy = 4;
    const scene = new T.Scene();
    for (const batch of [floor,interior]) {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.BufferAttribute(position,3));
      geometry.setIndex(batch);
      const material = batch === floor
        ? new T.MeshBasicMaterial({map:surface,side:T.DoubleSide})
        : new T.MeshStandardMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide});
      if (batch === floor) geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
      else geometry.setAttribute('color',new T.BufferAttribute(colors,3));
      scene.add(new T.Mesh(geometry,material));
    }
    const sky = new T.HemisphereLight(0xfffdfa,0xc3c8d5,1.55);
    sky.position.set(0,0,1);
    const sun = new T.DirectionalLight(0xfff8ed,2.1);
    sun.position.set(-8,-13,24);
    scene.add(sky,sun);
    return scene;
  }

  async function buildCloud(data) {
    const buffer = await inflateBase64(data.data);
    const storedPositions = new Int16Array(buffer, 0, data.points * 3);
    const storedColors = new Uint8Array(buffer, data.points * 6);
    const positions = Float32Array.from(storedPositions, value => value / 1000);
    const colors = Float32Array.from(storedColors, value => {
      const srgb = value / 255;
      return srgb > .04045 ? ((srgb + .055) / 1.055) ** 2.4 : srgb / 12.92;
    });
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
    const material = new T.ShaderMaterial({
      vertexColors: true,
      uniforms: { pointScale: { value: 1 } },
      vertexShader: `
        varying vec3 tint;
        uniform float pointScale;
        void main() {
          tint = color;
          vec4 p = modelViewMatrix * vec4(position, 1.);
          gl_Position = projectionMatrix * p;
          gl_PointSize = clamp(pointScale / max(1., -p.z), 1.35, 9.);
        }
      `,
      fragmentShader: `
        varying vec3 tint;
        void main() {
          vec2 xy = 2. * gl_PointCoord - 1.;
          if (dot(xy, xy) > 1.) discard;
          gl_FragColor = vec4(tint, 1.);
          #include <encodings_fragment>
        }
      `,
    });
    const scene = new T.Scene();
    scene.add(new T.Points(geometry, material));
    return { scene, material };
  }

  async function taskTexturing(scene, atlas) {
    const enabled = { value: 0 };
    if (!atlas) return enabled;
    const loader = new T.TextureLoader();
    const names = ['desk', 'sofa', 'coffee'];
    const entries = await Promise.all(names.map(async name => {
      const parameters = atlas[name];
      const texture = await loader.loadAsync(parameters.image);
      texture.flipY = false;
      texture.generateMipmaps = false;
      texture.minFilter = T.LinearFilter;
      texture.magFilter = T.LinearFilter;
      texture.needsUpdate = true;
      return { ...parameters, texture };
    }));
    const declarations = names.map((name, i) => `uniform sampler2D atlas${i}; uniform vec3 origin${i}; uniform vec3 dim${i}; uniform vec2 size${i}; uniform float step${i};`).join('\n');
    const samples = names.map((name, i) => `result = taskObservation(result, atlas${i}, origin${i}, dim${i}, size${i}, step${i});`).join('\n');
    const materials = new Set();
    scene.traverse(mesh => { if (mesh.isMesh) materials.add(mesh.material); });
    for (const material of materials) {
      material.onBeforeCompile = shader => {
        shader.uniforms.taskTextureEnabled = enabled;
        entries.forEach((entry, i) => {
          shader.uniforms[`atlas${i}`] = { value: entry.texture };
          shader.uniforms[`origin${i}`] = { value: new T.Vector3(...entry.origin) };
          shader.uniforms[`dim${i}`] = { value: new T.Vector3(...entry.dims) };
          shader.uniforms[`size${i}`] = { value: new T.Vector2(...entry.size) };
          shader.uniforms[`step${i}`] = { value: entry.step };
        });
        shader.vertexShader = 'varying vec3 roomWorld;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', `
          #include <worldpos_vertex>
          vec4 taskVertex = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
            taskVertex = instanceMatrix * taskVertex;
          #endif
          roomWorld = (modelMatrix * taskVertex).xyz;
        `);
        shader.fragmentShader = `
          varying vec3 roomWorld;
          uniform float taskTextureEnabled;
          ${declarations}
          vec4 atlasSample(sampler2D atlas, vec2 xy, float s, vec3 dim, vec2 atlasSize) {
            vec2 cell = vec2(mod(s, 8.), floor(s / 8.));
            return texture2D(atlas, (xy + cell * dim.xy + .5) / atlasSize);
          }
          vec3 taskObservation(vec3 current, sampler2D atlas, vec3 origin, vec3 dim, vec2 atlasSize, float scale) {
            vec3 q = (roomWorld - origin) / scale;
            if (any(lessThan(q, vec3(0.))) || any(greaterThan(q, dim - 1.))) return current;
            float layer = floor(q.z);
            vec4 raw = mix(atlasSample(atlas, q.xy, layer, dim, atlasSize),
                           atlasSample(atlas, q.xy, min(dim.z - 1., layer + 1.), dim, atlasSize), fract(q.z));
            vec3 incoming = pow(raw.rgb, vec3(2.2));
            return mix(current, incoming, .96 * smoothstep(.045, .365, raw.a));
          }
        ` + shader.fragmentShader.replace('#include <encodings_fragment>', `
          if (taskTextureEnabled > .5) {
            vec3 result = gl_FragColor.rgb;
            ${samples}
            gl_FragColor.rgb = result;
          }
          #include <encodings_fragment>
        `);
      };
    }
    return enabled;
  }

  async function create(canvas, simulationData, atlas) {
    const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.setClearColor(0x201e1a, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const camera = new T.PerspectiveCamera(41, 1, .04, 180);
    camera.up.set(0, 0, 1);
    const controls = new T.OrbitControls(camera, canvas);
    controls.minDistance = 1.4;
    controls.maxDistance = 145;
    controls.zoomSpeed = .8;
    const { scene, walls } = await buildSimulation(simulationData);
    const taskTexture = await taskTexturing(scene, atlas);
    const lab = window.EnvironmentBaseModel ? await buildBlenderLab(window.EnvironmentBaseModel) : scene;
    let cloud;
    let blend = 0;
    let pending = false;
    let live = true;
    let calibrated = false;
    let currentPreset = 'overview';
    let modified = false;
    let resizeObserver;

    const first = new T.WebGLRenderTarget(1, 1);
    const second = new T.WebGLRenderTarget(1, 1);
    const blendUniforms = { simulation: { value: first.texture }, surface: { value: second.texture }, weight: { value: 0 } };
    const mixMaterial = new T.ShaderMaterial({
      uniforms: blendUniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 coords; void main() { coords = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        uniform sampler2D simulation;
        uniform sampler2D surface;
        uniform float weight;
        varying vec2 coords;
        void main() {
          vec4 sim = texture2D(simulation, coords);
          vec4 rgbd = texture2D(surface, coords);
          vec4 layered = mix(vec4(sim.rgb * sim.a, sim.a), vec4(rgbd.rgb * rgbd.a, rgbd.a), weight);
          gl_FragColor = vec4(layered.rgb / max(layered.a, .00001), layered.a);
          #include <encodings_fragment>
        }
      `,
    });
    const mixScene = new T.Scene();
    mixScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), mixMaterial));
    const mixCamera = new T.Camera();

    function draw() {
      pending = false;
      if (!live) return;
      for (const { mesh, point, normal } of walls) {
        mesh.visible = calibrated || camera.position.clone().sub(point).dot(normal) < 1.4;
      }
      if (cloud) {
        cloud.material.uniforms.pointScale.value = canvas.height * .108 / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)));
      }
      const model = calibrated || taskTexture.value ? scene : lab;
      if (!cloud || blend === 0) renderer.render(model, camera);
      else if (blend === 1) renderer.render(cloud.scene, camera);
      else {
        renderer.setRenderTarget(first);
        renderer.render(model, camera);
        renderer.setRenderTarget(second);
        renderer.render(cloud.scene, camera);
        renderer.setRenderTarget(null);
        blendUniforms.weight.value = blend;
        renderer.render(mixScene, mixCamera);
      }
    }

    function schedule() {
      if (pending) return;
      pending = true;
      requestAnimationFrame(draw);
    }

    function changePreset(name) {
      currentPreset = name;
      modified = false;
      const preset = PRESETS[name];
      const fitNarrow = Math.max(1, 1.42 / camera.aspect);
      controls.target.set(...preset.look);
      camera.position.copy(controls.target).add(new T.Vector3(...preset.offset).multiplyScalar(fitNarrow));
      controls.update();
      schedule();
    }

    function size(width, height, ratio = 1) {
      if (width < 1 || height < 1) return;
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      first.setSize(canvas.width, canvas.height);
      second.setSize(canvas.width, canvas.height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (!modified) changePreset(currentPreset);
      schedule();
    }

    function attach() {
      controls.addEventListener('change', schedule);
      controls.addEventListener('start', () => { modified = true; });
      resizeObserver = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        size(width, height, Math.min(window.devicePixelRatio || 1, 1.65));
      });
      resizeObserver.observe(canvas);
    }

    return {
      async loadCloud(data) {
        cloud = await buildCloud(data);
        schedule();
      },
      draw,
      size,
      attach,
      preset: changePreset,
      orbit(yaw, pitch, zoom = 1) {
        modified = true;
        const offset = camera.position.clone().sub(controls.target);
        const azimuth = Math.atan2(offset.y, offset.x) + yaw;
        const elevation = Math.min(1.569, Math.max(.12, Math.atan2(offset.z, Math.hypot(offset.x, offset.y)) + pitch));
        const radius = T.MathUtils.clamp(offset.length() * zoom, controls.minDistance, controls.maxDistance);
        offset.set(radius * Math.cos(elevation) * Math.cos(azimuth), radius * Math.cos(elevation) * Math.sin(azimuth), radius * Math.sin(elevation));
        camera.position.copy(controls.target).add(offset);
        controls.update();
        schedule();
      },
      blend(value) { blend = value; schedule(); },
      hybrid(value) { taskTexture.value = Number(value); schedule(); },
      visible(value) { live = value; if (value) schedule(); },
      captureFrame(pose, intrinsics, width, height, scale = 1) {
        calibrated = true;
        size(width * scale, height * scale);
        scene.background = new T.Color(0x878b8b);
        const rows = pose.map(row => [row[0], -row[1], -row[2], row[3]]).flat();
        camera.matrixAutoUpdate = false;
        camera.matrix.set(...rows);
        camera.matrixWorldNeedsUpdate = true;
        const [[fx, , cx], [, fy, cy]] = intrinsics;
        const n = camera.near;
        camera.projectionMatrix.makePerspective(-cx * n / fx, (width - cx) * n / fx, cy * n / fy, -(height - cy) * n / fy, n, camera.far);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        renderer.shadowMap.needsUpdate = true;
        draw();
        return canvas.toDataURL('image/png');
      },
      prepare() {
        renderer.shadowMap.needsUpdate = true;
        draw();
      },
    };
  }
  window.humanoidCreateRoom = create;
})();
