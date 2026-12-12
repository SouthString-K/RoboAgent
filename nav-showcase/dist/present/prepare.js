(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const base = new URL('./', location.href);
  if (location.protocol === 'file:') {
    location.replace('../index.html');
    return;
  }
  let en = false;
  try { en = localStorage.getItem('humanoid-nav-lang') === 'en'; } catch {}
  const t = (zh, eng) => en ? eng : zh;
  const save = el('save'), launch = el('launch');
  let state = 'checking', cache, entries, remaining, token;
  let total = 0, verified = 0, movies = 0;
  const inFlight = new Map();
  const mb = bytes => (bytes / 1e6).toFixed(1);
  const hash = async buffer => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)),
    n => n.toString(16).padStart(2, '0')).join('');

  function progress() {
    const loaded = verified + Array.from(inFlight.values()).reduce((a, b) => a + b, 0);
    const percent = state === 'ready' ? 100 : Math.min(99, Math.floor(loaded * 100 / (total || 1)));
    el('bar').value = percent / 100;
    el('percent').textContent = percent + '%';
    el('size').textContent = total ? mb(loaded) + ' / ' + mb(total) + ' MB' : '—';
  }

  function display(next = state) {
    state = next;
    const ready = state === 'ready', busy = state === 'saving';
    document.documentElement.lang = en ? 'en' : 'zh-CN';
    el('language').textContent = t('EN','中文');
    el('heading').textContent = ready ? t('离线演示已就绪','Ready to present') : t('准备离线演示','Present offline');
    document.title = el('heading').textContent + ' · RoboAgent';
    el('description').textContent = ready
      ? t('所有文件均已保存在当前浏览器。点击「开始演示」，即可从本机播放。','All files are saved in this browser. Start the presentation to play them from this device.')
      : t('提前保存整站和原画质视频。准备完成后，使用这台设备和同一浏览器即可断网演示。','Save the site and original videos in this browser. Once ready, you can present on this device without a connection.');
    const labels = {
      checking: t('正在核对本机文件…','Checking saved files…'),
      idle: t('共 ' + movies + ' 个视频。请保持此页打开，直至显示已就绪。',movies + ' videos. Keep this tab open until it says ready.'),
      saving: t('正在下载并逐个校验文件，暂停后可继续。','Downloading and verifying files. You can pause and resume.'),
      paused: t('已暂停。继续时会跳过已校验的文件。','Paused. Verified files will be reused.'),
      failed: t('部分文件未能下载或校验。检查网络后可继续，已保存的文件会保留。','Some files could not be verified. Check your connection and resume to retry.'),
      space: t('浏览器存储空间不足。请先释放空间，再继续准备。','This browser needs more free storage. Free up space and resume.'),
      unsupported: t('当前浏览器无法保存离线副本。可用 Chrome 或 Edge 正常窗口重试，或下载网站包并解压。','Offline storage is unavailable. Try a regular Chrome or Edge window, or download and unzip the site.'),
      ready: t('可收藏此页。演示前请保留浏览器的站点数据。实时仿真仍需本机服务。','Bookmark this page and keep your site data. Live simulation still requires the local service.')
    };
    el('status').textContent = labels[state];
    save.hidden = ready || state === 'unsupported';
    save.disabled = state === 'checking';
    save.textContent = busy ? t('暂停','Pause') : ['checking','idle'].includes(state)
      ? t('保存到本机','Save on this device') : t('继续准备','Resume');
    launch.hidden = !ready;
    launch.textContent = t('开始演示  ↗','Start presentation  ↗');
    el('back').textContent = t('返回首页','Back to site');
    if (state === 'unsupported') {
      el('back').href = 'https://github.com/SouthString-K/RoboAgent/archive/refs/heads/main.zip';
      el('back').textContent = t('下载项目 ZIP','Download ZIP');
    }
    progress();
  }

  el('language').onclick = () => {
    en = !en;
    try { localStorage.setItem('humanoid-nav-lang',en ? 'en' : 'zh-CN'); } catch {}
    display();
  };

  // A file enters the offline copy only after its size and digest match the
  // deployment manifest. Never keep a partial response after a failed fetch.
  async function download(file, signal, retry) {
    const { address, source, size, digest } = file;
    // On retry, bypass stale responses during a GitHub Pages rollout.
    const url = new URL(source);
    if (retry) url.searchParams.set('rev', digest.slice(0, 16));
    const response = await fetch(url, { signal, cache: 'no-cache' });
    if (response.status !== 200) throw new Error('HTTP ' + response.status);
    const reader = response.body.getReader();
    const buffer = new Uint8Array(size);
    let n = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (n + value.length > size) {
        await reader.cancel();
        throw new Error('Size mismatch');
      }
      buffer.set(value, n);
      n += value.length;
      inFlight.set(address, n);
      progress();
    }
    if (n !== size || await hash(buffer) !== digest) throw new Error('Integrity mismatch');
    const headers = {
      'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream',
      'Content-Length': String(size),
      'X-Content-SHA256': digest
    };
    if (source.endsWith('.mp4')) headers['Accept-Ranges'] = 'bytes';
    await cache.put(address, new Response(buffer, { headers }));
    verified += size;
    inFlight.delete(address);
    progress();
  }

  async function check() {
    const saved = new Set((await cache.keys()).map(key => key.url));
    verified = 0;
    remaining = [];
    for (const file of entries) {
      if (saved.has(file.address)) {
        const response = await cache.match(file.address);
        if (response?.headers.get('X-Content-SHA256') === file.digest &&
            Number(response.headers.get('Content-Length')) === file.size) {
          verified += file.size;
          continue;
        }
      }
      remaining.push(file);
    }
    return remaining.length === 0;
  }

  async function prepare() {
    if (state === 'saving') { token.abort(); display('checking'); return; }
    if (!entries) { await init(); return; }
    display('checking');
    if (await check()) return display('ready');
    token = new AbortController();
    const { signal } = token;
    const queue = remaining.slice();
    let error;
    async function takeNext() {
      while (!signal.aborted && queue.length) {
        const item = queue.shift();
        for (let attempt = 0; attempt < 3 && !signal.aborted; attempt++) {
          try {
            await download(item, signal, attempt > 0);
            break;
          } catch (e) {
            inFlight.delete(item.address);
            if (signal.aborted) return;
            if (e.name === 'QuotaExceededError' || attempt === 2) {
              error = e.name === 'QuotaExceededError' ? 'space' : 'failed';
              token.abort();
              break;
            }
            await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
          }
        }
      }
    }
    display('saving');
    await Promise.all(Array.from({ length: 4 }, takeNext));
    inFlight.clear();
    display('checking');
    const complete = await check();
    display(complete ? 'ready' : error || (signal.aborted ? 'paused' : 'failed'));
  }

  async function init() {
    display('checking');
    if (!window.isSecureContext || !navigator.serviceWorker || !window.caches || !crypto.subtle) return display('unsupported');
    try {
      if (!navigator.serviceWorker.controller) {
        const registration = await navigator.serviceWorker.register('./worker.js');
        if (!registration.active && registration.installing) {
          await new Promise((resolve, reject) => {
            const worker = registration.installing;
            worker.addEventListener('statechange', () => {
              if (worker.state === 'activated') resolve();
              if (worker.state === 'redundant') reject(new Error('Installation failed'));
            });
          });
        }
      }
      await navigator.serviceWorker.ready;
      const reply = await fetch('./files.json', { cache: 'no-cache' });
      const { version, files } = await reply.json();
      const target = new URL('show/' + version + '/', base);
      cache = await caches.open(base.href + 'show/' + version);
      launch.href = new URL('index.html', target);
      entries = files.map(([path, size, digest]) => ({
        source: new URL('../' + path, base).href, address: new URL(path, target).href, size, digest
      })).sort((a, b) => b.size - a.size);
      total = entries.reduce((sum, entry) => sum + entry.size, 0);
      movies = entries.filter(entry => entry.source.endsWith('.mp4')).length;
      display(await check() ? 'ready' : 'idle');
    } catch (e) {
      display(e.name === 'SecurityError' ? 'unsupported' : 'failed');
    }
  }

  save.onclick = () => prepare().catch(() => display('failed'));
  init();
})();
