const CACHE_PREFIX = 'parcelhub-';
const CACHE = `${CACHE_PREFIX}v2`;
const ASSETS = ['./', './index.html', './styles.css', './app.js', './manifest.json', './icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      // Cache Storage 按源共享，不能删除同域其他应用的缓存。
      .then(keys => Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // 只处理同源 GET；第三方物流查询始终直接走网络。
  if (url.origin !== location.origin || e.request.method !== 'GET') return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // 网络优先，避免只更新静态文件时长期沿用旧缓存。
      const response = await fetch(e.request);
      if (response.ok && response.type === 'basic') await cache.put(e.request, response.clone());
      return response;
    } catch (error) {
      const cached = await cache.match(e.request);
      if (cached) return cached;
      if (e.request.mode === 'navigate') {
        const fallback = await cache.match('./index.html');
        if (fallback) return fallback;
      }
      throw error;
    }
  })());
});
