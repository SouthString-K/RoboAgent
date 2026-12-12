(() => {
  'use strict';

  const script = document.currentScript;
  const assets = new URL('./assets/room/', script?.src || document.baseURI);
  const asset = name => new URL(name, assets).href;
  const icons = {
    cube: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
    camera: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M7 6l1-2h8l1 2"/>',
    play: '<path d="m9 5 11 7-11 7V5Z"/>',
    expand: '<path d="M9 4H4v5m11-5h5v5m0 6v5h-5m-6 0H4v-5"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    left: '<path d="m14 6-6 6 6 6"/>',
    right: '<path d="m10 6 6 6-6 6"/>',
    split: '<path d="m8 8-4 4 4 4m8-8 4 4-4 4"/>',
    orbit: '<circle cx="12" cy="12" r="5.4"/><ellipse cx="12" cy="12" rx="11" ry="3.15" transform="rotate(-27 12 12)"/>',
  };
  function icon(name, size = 17) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${icons[name]}</svg>`;
  }

  const views = [
    { id: 'furniture', zh: '家具区', en: 'Furniture area', region: 'ARENA 03' },
    { id: 'office', zh: '西侧办公区', en: 'West office', region: 'ARENA 06' },
    { id: 'lab', zh: '机器人实验室', en: 'Robot lab', region: 'ARENA 04' },
    { id: 'terrain', zh: '地形训练区', en: 'Terrain course', region: 'ARENA 04' },
    { id: 'storage', zh: '走廊储物区', en: 'Corridor storage', region: 'ARENA 02' },
  ];

  const copy = {
    en: {
      tabs: 'Room views', tab3d: 'Blender lab · 3D', tabCamera: 'Matched camera views',
      sim: 'Blender model', cloud: 'RGB-D point cloud', real: 'D455 RGB capture', area: 'Arena 02–07',
      overview: 'Overview', perspective: 'Furniture area', top: 'Top-down',
      orbit: 'Drag to orbit · Scroll or pinch to zoom · Right-drag to pan',
      keyboard: 'Press F to fade', blend: 'Blend simulation and RGB-D point cloud',
      hybrid: 'Textured task areas', reconstruction: 'Full RGB-D reconstruction', geometry: 'Simulation geometry', renderMode: 'Reconstruction type',
      split: 'Compare the rendered view and recorded RGB', full: 'Full screen', exit: 'Exit full screen',
      loading: 'Loading 3D…', still: 'Preset images', canvas: 'Interactive room model',
      watch: 'Watch the video', explore: 'Explore in 3D', tour: 'Simulation environment tour',
      visual: 'The left view uses neighboring RGB-D frames and projects their colors into the held-out camera pose. Gaps use the simulation geometry.',
      visualGeometry: 'Both images use the D455 camera pose and intrinsics. The left view displays the underlying simulation model.',
      visualHybrid: 'Registered RGB colors the task desk and the sofa area. The rest of the model uses simulation materials. Both sides use the D455 camera pose and intrinsics.',
      source: 'Orbit the Blender lab or compare the original registered geometry with D455 frames.',
      previous: 'Previous viewpoint', next: 'Next viewpoint',
    },
    zh: {
      tabs: '场景视图', tab3d: 'Blender 场地 · 3D', tabCamera: '同位姿相机对比',
      sim: 'Blender 模型', cloud: 'RGB-D 实测点云', real: 'D455 实拍', area: 'Arena 02–07',
      overview: '总览', perspective: '家具区', top: '俯视',
      orbit: '拖动旋转 · 滚动或双指缩放 · 右键拖动平移',
      keyboard: '按 F 键切换图层', blend: '混合仿真与 RGB-D 实测点云',
      hybrid: '任务区实景纹理', reconstruction: '全场 RGB-D 重建', geometry: '仿真几何', renderMode: '重建类型',
      split: '对比重建与实拍画面', full: '全屏', exit: '退出全屏',
      loading: '正在加载 3D…', still: '预设视图', canvas: '交互式场景模型',
      watch: '观看视频', explore: '返回 3D 探索', tour: 'Blender 场地导览',
      visual: '左侧将邻近 RGB-D 帧的观测投影到右侧实拍的相机位姿。缺少观测的区域由仿真几何补齐。',
      visualGeometry: '两个画面使用相同的 D455 相机位姿与内参。左侧显示数字孪生的仿真几何。',
      visualHybrid: '采集的 RGB 纹理配准到任务桌和沙发区，其余表面使用仿真材质。左右使用相同的 D455 相机位姿与内参。',
      source: '拖动查看 Blender 场地。实景纹理与同位姿对照沿用采集时的配准几何。',
      previous: '上一视点', next: '下一视点',
    },
  };

  const scripts = new Map();
  function loadScript(file) {
    if (!scripts.has(file)) {
      const job = new Promise((resolve, reject) => {
        const tag = document.createElement('script');
        tag.src = asset(file);
        tag.onload = resolve;
        tag.onerror = () => {
          tag.remove();
          reject(new Error(`Room viewer could not load ${file}`));
        };
        document.head.append(tag);
      });
      scripts.set(file, job);
      job.catch(() => scripts.delete(file));
    }
    return scripts.get(file);
  }

  // The room viewer and the atlas share the large Blender mesh. Load it
  // once when either view is needed, without blocking the video controls.
  const geometry = () => loadScript('../../environment/base-model.js');
  function setupAtlas() {
    const figure = document.querySelector('#site-model');
    if (!figure) return;
    let observer;
    async function load() {
      observer?.disconnect();
      try {
        await geometry();
        await loadScript('../../atlas-iso.js');
      } catch {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = document.documentElement.lang === 'en' ? 'Reload 3D model' : '重新加载三维模型';
        retry.onclick = () => { retry.disabled = true; load(); };
        figure.querySelector('.site-model-status').replaceChildren(retry);
      }
    }
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) load();
      }, { rootMargin: '560px 0px' });
      observer.observe(figure);
    } else load();
  }

  function start() {
    setupAtlas();
    const host = document.querySelector('#room-viewer');
    if (!host || host.dataset.roomMounted) return;
    host.dataset.roomMounted = 'true';
    host.classList.add('room-component');

    host.innerHTML = `
      <div class="room-view-tabs" role="tablist">
        <button type="button" role="tab" id="room-tab-3d" data-room-tab="3d" aria-controls="room-panel-3d" class="room-tab">${icon('cube')} <span data-room-text="tab3d"></span></button>
        <button type="button" role="tab" id="room-tab-camera" data-room-tab="camera" aria-controls="room-panel-camera" class="room-tab">${icon('camera')} <span data-room-text="tabCamera"></span></button>
      </div>

      <div class="room-panel room-overview-panel" id="room-panel-3d" role="tabpanel" aria-labelledby="room-tab-3d">
        <div class="room-stage" tabindex="0" aria-describedby="room-orbit-hint">
          <div class="room-grid" aria-hidden="true"></div>
          <div class="room-room-posters" aria-hidden="true">
            <img class="room-static-sim" src="${asset('../lab/overview.webp')}" alt="" decoding="async">
            <img class="room-static-cloud" alt="" decoding="async">
          </div>
          <canvas class="room-canvas" aria-hidden="true"></canvas>
          <video class="room-tour" preload="none" playsinline muted hidden></video>
          <div class="room-stage-head">
            <span class="room-stage-tag"><span class="room-dot"></span><span data-room-text="area"></span></span>
            <div class="room-stage-tools">
              <button type="button" class="room-tour-button" aria-pressed="false"></button>
              <button type="button" class="room-icon-button room-fullscreen" data-room-title="full">${icon('expand')}</button>
            </div>
          </div>
          <div class="room-stage-foot" aria-hidden="true">
            <span class="room-stage-mode"><span class="room-mono room-stage-axis">${icon('orbit', 15)}</span><span data-room-preset-label></span></span>
            <span class="room-view-status" hidden></span>
          </div>
        </div>
        <div class="room-toolbar">
          <button type="button" class="room-hybrid-button" data-room-text="hybrid"></button>
          <div class="room-layer-control">
            <button type="button" class="room-layer-name" data-room-layer="0"><span class="room-dot"></span><span data-room-text="sim"></span></button>
            <input type="range" min="0" max="100" value="0" step="1" class="room-blend" data-room-title="blend">
            <button type="button" class="room-layer-name" data-room-layer="100"><span class="room-dot room-dot-cloud"></span><span data-room-text="cloud"></span></button>
          </div>
          <div class="room-presets" role="group">
            <button type="button" data-room-preset="overview" data-room-text="overview"></button>
            <button type="button" data-room-preset="perspective" data-room-text="perspective"></button>
            <button type="button" data-room-preset="top" data-room-text="top"></button>
          </div>
        </div>
        <div class="room-caption room-orbit-caption">
          <span id="room-orbit-hint"><span data-room-text="orbit"></span> · <span data-room-text="keyboard"></span></span>
          <span data-room-text="source"></span>
        </div>
      </div>

      <div class="room-panel room-camera-panel" id="room-panel-camera" role="tabpanel" aria-labelledby="room-tab-camera" hidden>
        <div class="room-camera-nav">
          <div class="room-camera-modes" role="group">
            <button type="button" data-room-mode="hybrid" data-room-text="hybrid"></button>
            <button type="button" data-room-mode="reconstruction" data-room-text="reconstruction"></button>
            <button type="button" data-room-mode="geometry" data-room-text="geometry"></button>
          </div>
          <div class="room-nav-actions">
            <button type="button" class="room-icon-button" data-room-move="-1" data-room-title="previous">${icon('left', 16)}</button>
            <span class="room-view-count room-mono" aria-live="polite"></span>
            <button type="button" class="room-icon-button" data-room-move="1" data-room-title="next">${icon('right', 16)}</button>
          </div>
        </div>
        <div class="room-comparison">
            <img class="room-camera-image room-camera-real" width="640" height="480" alt="" decoding="async">
            <img class="room-camera-image room-camera-sim" width="640" height="480" alt="" decoding="async">
            <div class="room-camera-shade" aria-hidden="true"></div>
            <div class="room-divider" aria-hidden="true"><span>${icon('split', 20)}</span></div>
            <input type="range" min="0" max="100" value="51" step="1" class="room-wipe" data-room-title="split">
            <div class="room-camera-badges" aria-hidden="true">
              <span class="room-stage-tag"><span class="room-dot room-dot-reconstruction"></span><span data-room-selected-mode></span></span>
              <span class="room-stage-tag"><span class="room-dot room-dot-cloud"></span><span data-room-text="real"></span></span>
            </div>
            <button type="button" class="room-icon-button room-fullscreen" data-room-title="full">${icon('expand')}</button>
        </div>
        <div class="room-camera-list">
          ${views.map((view, index) => `<button type="button" data-room-view="${index}"><img src="${asset(view.id + '-thumb.webp')}" alt="" width="72" height="54" decoding="async"><span><strong></strong><small class="room-mono">${view.region}</small></span></button>`).join('')}
        </div>
        <p class="room-caption"><span data-room-caption></span></p>
      </div>`;

    const $ = selector => host.querySelector(selector);
    const all = selector => [...host.querySelectorAll(selector)];
    const stage = $('.room-stage');
    const canvas = $('.room-canvas');
    const posters = $('.room-room-posters');
    const staticSim = $('.room-static-sim');
    const staticCloud = $('.room-static-cloud');
    const video = $('.room-tour');
    const tourButton = $('.room-tour-button');
    const comparison = $('.room-comparison');
    const cameraSim = $('.room-camera-sim');
    const cameraReal = $('.room-camera-real');
    const status = $('.room-view-status');
    const swipe = $('.room-wipe');
    const blendInput = $('.room-blend');
    const tabList = $('.room-view-tabs');

    let language;
    let labels;
    let tab = '3d';
    let preset = 'overview';
    let currentView = 0;
    let cameraMode = 'geometry';
    let hybridEnabled = false;
    let blend = 0;
    let renderer;
    let cloudReady = false;
    let cloudLoading;
    let renderingAvailable = 'pending';
    let animate = 0;
    let fallbackFullscreen = false;
    let triggeredFullscreen;
    let showingTour = false;

    function translate() {
      language = document.documentElement.lang.toLowerCase().startsWith('zh') ? 'zh' : 'en';
      labels = copy[language];
      all('[data-room-text]').forEach(element => { element.textContent = labels[element.dataset.roomText]; });
      all('[data-room-title]').forEach(element => {
        element.setAttribute('aria-label', labels[element.dataset.roomTitle]);
        element.title = labels[element.dataset.roomTitle];
      });
      all('[data-room-view]').forEach((button, index) => {
        button.querySelector('strong').textContent = views[index][language];
      });
      tabList.setAttribute('aria-label', labels.tabs);
      $('.room-camera-modes').setAttribute('aria-label', labels.renderMode);
      stage.setAttribute('aria-label', labels.canvas);
      video.setAttribute('aria-label', labels.tour);
      $('[data-room-preset-label]').textContent = labels[preset];
      showView(currentView);
      updateTourButton();
      refreshFullscreen();
      refreshLayers();
    }

    function showTab(name, focus = false) {
      tab = name;
      all('[data-room-tab]').forEach(button => {
        const selected = button.dataset.roomTab === name;
        button.setAttribute('aria-selected', selected);
        button.tabIndex = selected ? 0 : -1;
        if (selected && focus) button.focus();
      });
      $('#room-panel-3d').hidden = name !== '3d';
      $('#room-panel-camera').hidden = name !== 'camera';
      renderer?.visible(name === '3d' && !showingTour);
      if (name === '3d') {
        if (blend) loadCloud();
      } else if (showingTour) setTour(false);
    }

    function refreshLayers() {
      const ready = renderingAvailable === 'live' && (!blend || cloudReady);
      stage.classList.toggle('room-live', ready);
      posters.style.setProperty('--room-cloud', blend / 100);
      blendInput.value = blend;
      blendInput.style.setProperty('--room-blend', `${blend}%`);
      if (labels) {
        blendInput.setAttribute('aria-valuetext', blend ? `${Math.round(blend)}% ${labels.cloud}` : labels[hybridEnabled ? 'hybrid' : 'sim']);
        status.textContent = labels[renderingAvailable === 'failed' ? 'still' : 'loading'];
      }
      status.hidden = ready || (renderingAvailable === 'pending' && !blend);
      all('[data-room-layer]').forEach(button => {
        button.setAttribute('aria-pressed', !hybridEnabled && Number(button.dataset.roomLayer) === blend);
      });
      $('.room-hybrid-button').setAttribute('aria-pressed', hybridEnabled);
    }

    function showPreset(name) {
      preset = name;
      all('[data-room-preset]').forEach(button => {
        button.setAttribute('aria-pressed', name === button.dataset.roomPreset);
      });
      $('[data-room-preset-label]').textContent = labels[preset];
      usePoster(staticSim, `${preset}-${hybridEnabled ? 'hybrid' : 'sim'}.webp`);
      if (blend) usePoster(staticCloud, `${preset}-cloud.webp`);
      renderer?.preset(name);
    }

    function usePoster(image, filename, layerBlend = blend) {
      // The registered cloud can be overlaid only on the original matched camera.
      const overview = filename === 'overview-sim.webp' && !layerBlend;
      const url = asset(overview ? '../lab/overview.webp' : filename);
      if (image.src !== url) image.src = url;
    }

    async function loadCloud() {
      if (cloudReady || renderingAvailable !== 'live') return;
      if (!cloudLoading) {
        cloudLoading = (async () => {
          try {
            await loadScript('humanoidRoomCloud.js');
            await renderer.loadCloud(window.humanoidRoomCloud);
            delete window.humanoidRoomCloud;
            cloudReady = true;
            renderer.blend(blend / 100);
          } catch {
            renderingAvailable = 'failed';
          }
          refreshLayers();
        })();
      }
      await cloudLoading;
    }

    function setBlend(value, transition = false, useHybrid = false) {
      hybridEnabled = useHybrid;
      renderer?.hybrid(useHybrid);
      usePoster(staticSim, `${preset}-${useHybrid ? 'hybrid' : 'sim'}.webp`, value);
      if (value) usePoster(staticCloud, `${preset}-cloud.webp`);
      if (value) loadCloud();
      cancelAnimationFrame(animate);
      const set = amount => {
        blend = amount;
        renderer?.blend(amount / 100);
        refreshLayers();
      };
      if (!transition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        set(value);
        return;
      }
      const from = blend;
      const startAt = performance.now();
      function step(now) {
        const progress = Math.min((now - startAt) / 380, 1);
        const eased = progress * progress * (3 - 2 * progress);
        set(from + (value - from) * eased);
        if (progress < 1) animate = requestAnimationFrame(step);
      }
      animate = requestAnimationFrame(step);
    }

    function showView(index) {
      currentView = (index + views.length) % views.length;
      const view = views[currentView];
      const material = { hybrid: 'hybrid', geometry: 'sim', reconstruction: 'scan' }[cameraMode];
      usePoster(cameraSim, `${view.id}-${material}.webp`);
      usePoster(cameraReal, `${view.id}-real.webp`);
      cameraSim.alt = `${labels[cameraMode]} · ${view[language]}`;
      cameraReal.alt = `${labels.real} · ${view[language]}`;
      $('[data-room-selected-mode]').textContent = labels[cameraMode];
      const caption = { reconstruction: 'visual', geometry: 'visualGeometry', hybrid: 'visualHybrid' }[cameraMode];
      $('[data-room-caption]').textContent = labels[caption];
      all('[data-room-mode]').forEach(button => button.setAttribute('aria-pressed', button.dataset.roomMode === cameraMode));
      $('.room-view-count').textContent = `${String(currentView + 1).padStart(2, '0')} / ${String(views.length).padStart(2, '0')}`;
      all('[data-room-view]').forEach((button, n) => button.setAttribute('aria-current', n === currentView));
      setWipe(Number(swipe.value));
    }

    function setWipe(value) {
      comparison.style.setProperty('--room-wipe', `${value}%`);
      swipe.setAttribute('aria-valuetext', `${value}% ${labels[cameraMode]}`);
    }

    function updateTourButton() {
      tourButton.innerHTML = `${icon(showingTour ? 'orbit' : 'play', 15)} <span>${labels[showingTour ? 'explore' : 'watch']}</span>`;
      tourButton.setAttribute('aria-pressed', showingTour);
    }

    function setTour(show) {
      showingTour = show;
      video.hidden = !show;
      stage.classList.toggle('room-tour-active', show);
      renderer?.visible(tab === '3d' && !show);
      updateTourButton();
      if (!show) {
        video.pause();
        return;
      }
      showPreset('overview');
      setBlend(0, false, false);
      if (!video.src) video.src = asset('../../environment/simulation-tour.mp4');
      video.currentTime = 0;
      video.play().catch(() => setTour(false));
    }

    function refreshFullscreen() {
      const active = document.fullscreenElement === host || fallbackFullscreen;
      all('.room-fullscreen').forEach(button => {
        button.innerHTML = icon(active ? 'close' : 'expand');
        button.title = labels[active ? 'exit' : 'full'];
        button.setAttribute('aria-label', button.title);
      });
    }

    async function fullscreen(button) {
      if (document.fullscreenElement === host) {
        await document.exitFullscreen();
      } else if (fallbackFullscreen) {
        fallbackFullscreen = false;
      } else {
        triggeredFullscreen = button;
        try {
          if (!host.requestFullscreen) throw new Error('Fullscreen unavailable');
          await host.requestFullscreen();
        } catch {
          fallbackFullscreen = true;
        }
      }
      host.classList.toggle('room-fullscreen-fallback', fallbackFullscreen);
      refreshFullscreen();
      if (!document.fullscreenElement && !fallbackFullscreen) triggeredFullscreen?.focus();
    }

    async function load3d() {
      if (renderingAvailable !== 'pending') return;
      renderingAvailable = 'loading';
      refreshLayers();
      try {
        await Promise.all([
          loadScript('three.js'), loadScript('humanoidRoomScene.js'), loadScript('humanoidRoomTexture.js'),
          geometry().catch(() => {}) // The viewer can still draw its measured room on failure.
        ]);
        await Promise.all([loadScript('orbit-controls.js'), loadScript('scene3d.js')]);
        renderer = await window.humanoidCreateRoom(canvas, window.humanoidRoomScene, window.humanoidRoomTexture);
        delete window.humanoidRoomScene;
        renderer.attach();
        renderer.size(stage.clientWidth, stage.clientHeight, Math.min(devicePixelRatio || 1, 1.65));
        renderer.preset(preset);
        renderer.hybrid(hybridEnabled);
        renderer.prepare();
        renderer.visible(tab === '3d' && !showingTour);
        renderingAvailable = 'live';
        canvas.addEventListener('webglcontextlost', event => {
          event.preventDefault();
          renderingAvailable = 'failed';
          renderer.visible(false);
          refreshLayers();
        });
        if (blend) loadCloud();
      } catch {
        renderingAvailable = 'failed';
      }
      refreshLayers();
    }

    all('[data-room-tab]').forEach(button => button.addEventListener('click', () => showTab(button.dataset.roomTab)));
    tabList.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      showTab(event.key === 'Home' ? '3d' : event.key === 'End' ? 'camera' : tab === '3d' ? 'camera' : '3d', true);
    });
    all('[data-room-preset]').forEach(button => button.addEventListener('click', () => showPreset(button.dataset.roomPreset)));
    all('[data-room-layer]').forEach(button => button.addEventListener('click', () => setBlend(Number(button.dataset.roomLayer), true)));
    $('.room-hybrid-button').addEventListener('click', () => setBlend(0, false, true));
    all('[data-room-mode]').forEach(button => button.addEventListener('click', () => {
      cameraMode = button.dataset.roomMode;
      showView(currentView);
    }));
    all('[data-room-view]').forEach(button => button.addEventListener('click', () => showView(Number(button.dataset.roomView))));
    all('[data-room-move]').forEach(button => button.addEventListener('click', () => showView(currentView + Number(button.dataset.roomMove))));
    all('.room-fullscreen').forEach(button => button.addEventListener('click', () => fullscreen(button)));
    tourButton.addEventListener('click', () => setTour(!showingTour));
    video.addEventListener('ended', () => setTour(false));
    blendInput.addEventListener('input', () => setBlend(Number(blendInput.value)));
    swipe.addEventListener('input', () => setWipe(Number(swipe.value)));
    stage.addEventListener('pointerdown', event => {
      if (event.target === canvas) stage.focus({ preventScroll: true });
    });
    stage.addEventListener('keydown', event => {
      if (event.target !== stage || showingTour) return;
      const actions = {
        ArrowLeft: () => renderer?.orbit(.11, 0),
        ArrowRight: () => renderer?.orbit(-.11, 0),
        ArrowUp: () => renderer?.orbit(0, .08),
        ArrowDown: () => renderer?.orbit(0, -.08),
        '+': () => renderer?.orbit(0, 0, .88),
        '=': () => renderer?.orbit(0, 0, .88),
        '-': () => renderer?.orbit(0, 0, 1.14),
        Home: () => showPreset('overview'),
        f: () => setBlend(blend < 50 ? 100 : 0, true),
        F: () => setBlend(blend < 50 ? 100 : 0, true),
      };
      if (actions[event.key]) {
        actions[event.key]();
        event.preventDefault();
      }
    });
    $('#room-panel-camera').addEventListener('keydown', event => {
      if (event.target === swipe || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      showView(currentView + (event.key === 'ArrowRight' ? 1 : -1));
      event.preventDefault();
    });
    document.addEventListener('fullscreenchange', refreshFullscreen);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && fallbackFullscreen) fullscreen();
    });
    window.addEventListener('languagechange', translate);

    translate();
    showPreset(preset);
    showTab('3d');
    if ('IntersectionObserver' in window) {
      let visibleTimer;
      const observe = new IntersectionObserver(([entry]) => {
        clearTimeout(visibleTimer);
        if (entry.isIntersecting) {
          visibleTimer = setTimeout(() => {
            observe.disconnect();
            load3d();
          }, 200);
        }
      }, { threshold: .1 });
      observe.observe(stage);
    } else load3d();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
