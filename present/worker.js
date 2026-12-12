// Only the dedicated /present/ path is controlled. Normal visitors use the
// original site, and the local simulation endpoints are never cached.
const base = self.registration.scope;
const shell = base + 'manager';
const manager = ['index.html', 'prepare.js', 'files.json', '../assets/hero/g1.webp', '../assets/mark.svg']
  .map(path => new URL(path, base).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(shell);
    await cache.addAll(manager.map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

// Native <video> uses byte ranges both at startup and after a seek.
async function rangeResponse(response, range) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
  if (!match || (!match[1] && !match[2])) return response;
  const blob = await response.blob();
  const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]));
  const end = !match[1] || !match[2] ? blob.size - 1 : Math.min(blob.size - 1, Number(match[2]));
  if (start > end || start >= blob.size) {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + blob.size } });
  }
  return new Response(blob.slice(start, end + 1, blob.type), {
    status: 206,
    headers: {
      'Content-Type': blob.type,
      'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes'
    }
  });
}

async function show(request, url, version) {
  const cache = await caches.open(base + 'show/' + version);
  const hit = await cache.match(url);
  if (!hit) {
    if (request.mode === 'navigate') return Response.redirect(base + 'index.html');
    return new Response(null, { status: 404 });
  }
  const range = request.headers.get('Range');
  return range && url.endsWith('.mp4') ? rangeResponse(hit, range) : hit;
}

async function managerFile(url) {
  const cache = await caches.open(shell);
  try {
    const reply = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(5000) });
    if (reply.ok) {
      await cache.put(url, reply.clone());
      return reply;
    }
  } catch { /* The setup page is also available without a network. */ }
  return (await cache.match(url)) || Response.error();
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  url.hash = '';
  const href = url.href.endsWith('/') ? url.href + 'index.html' : url.href;
  const match = href.startsWith(base) && /^show\/([a-f0-9]{16})\//.exec(href.slice(base.length));
  if (match) event.respondWith(show(event.request, href, match[1]));
  else if (manager.includes(href)) event.respondWith(managerFile(href));
});
