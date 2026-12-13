// 离线缓存：第二次打开时页面和图标数据都直接从本机缓存读取，不用等网络。
// - 带版本号的数据（?v=...）和带哈希的脚本、样式：内容不会变，缓存里有就直接用。
// - 页面本身和其他文件：先用缓存里的，同时在后台取最新的，下次打开生效。
const CACHE = 'findicon';
const MAX_ASSETS = 24;

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function install() {
  const cache = await caches.open(CACHE);
  if (!(await cache.match('./'))) {
    // 首次访问的请求早于注册，fetch 事件接不到。复用浏览器刚取回的 HTTP 缓存，
    // 整组写入成功后再接管，避免断网时只有页面却缺脚本、图标或手绘索引。
    const response = await fetch('./offline.json', { cache: 'no-cache' });
    const files = await response.json();
    await cache.addAll(files.map((file) => new Request(file, { cache: 'force-cache' })));
  }
  await self.skipWaiting();
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || request.headers.has('range')) return;

  const fixed = url.searchParams.has('v') || url.pathname.includes('/assets/');
  // 页面网址里的参数（搜索词、筛选、打开的图标）只给页面脚本看，内容都是同一份：缓存时去掉
  const target = request.mode === 'navigate' ? url.origin + url.pathname : request;
  event.respondWith(fixed ? cacheFirst(request, url) : staleWhileRevalidate(event, request, target));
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

/** 最近一次打开页面时，后台有没有取到内容不同的新版本 */
let pageChanged = Promise.resolve(false);

async function staleWhileRevalidate(event, request, target) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(target);

  // 缓存里的页面内容要现在就读出来：等它被交给浏览器之后就读不了了
  const before = cached && request.mode === 'navigate' ? cached.clone().text() : null;

  const refresh = fetch(target).then(async (response) => {
    if (!response.ok) return { response, changed: false };
    const changed = before !== null && (await before) !== (await response.clone().text());
    await cache.put(target, response.clone());
    return { response, changed };
  });
  if (request.mode === 'navigate') {
    pageChanged = refresh.then(
      (result) => result.changed,
      () => false,
    );
  }

  if (!cached) return (await refresh).response;
  event.waitUntil(refresh.catch(() => {}));
  return cached;
}

// 页面加载完后来问一声：这次打开用的是不是旧版本。是的话让它提示用户刷新。
// （不能在取到新版本时直接通知页面：那时页面往往还没加载完，收不到。）
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'check-update') return;
  event.waitUntil(
    pageChanged.then((changed) => {
      if (changed) event.source.postMessage({ type: 'updated' });
    }),
  );
});
