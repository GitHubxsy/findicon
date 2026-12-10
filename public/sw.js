// 离线缓存：第二次打开时页面和图标数据都直接从本机缓存读取，不用等网络。
// - 带版本号的数据（?v=...）和带哈希的脚本、样式：内容不会变，缓存里有就直接用。
// - 页面本身和其他文件：先用缓存里的，同时在后台取最新的，下次打开生效。
const CACHE = 'findicon';
const MAX_ASSETS = 24;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || request.headers.has('range')) return;

  const fixed = url.searchParams.has('v') || url.pathname.includes('/assets/');
  event.respondWith(fixed ? cacheFirst(request, url) : staleWhileRevalidate(event, request));
});

async function cacheFirst(request, url) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    await prune(cache, url);
  }
  return response;
}

/** 清掉同一个文件的旧版本，以及太久以前的脚本和样式 */
async function prune(cache, url) {
  const keys = await cache.keys();
  if (url.searchParams.has('v')) {
    for (const key of keys) {
      const other = new URL(key.url);
      if (other.pathname === url.pathname && other.search !== url.search) await cache.delete(key);
    }
    return;
  }
  const assets = keys.filter((key) => new URL(key.url).pathname.includes('/assets/'));
  for (const key of assets.slice(0, Math.max(0, assets.length - MAX_ASSETS))) await cache.delete(key);
}

async function staleWhileRevalidate(event, request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);

  const refresh = fetch(request)
    .then(async (response) => {
      if (!response.ok) return response;
      const changed =
        cached && request.mode === 'navigate' && (await cached.clone().text()) !== (await response.clone().text());
      await cache.put(request, response.clone());
      if (changed) {
        for (const client of await self.clients.matchAll()) client.postMessage({ type: 'updated' });
      }
      return response;
    })
    .catch(() => cached);

  if (!cached) return refresh;
  event.waitUntil(refresh);
  return cached;
}
