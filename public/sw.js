/* SideTown 포켓 서비스 워커: 연결이 없어도 포켓이 열리게, 푸시 알림 표시.
 * 화면(HTML)은 늘 네트워크 먼저. 데이터 요청(Supabase·/api)은 건드리지 않는다. */
const STATIC = 'sidetown-static-v1';
const PAGES = 'sidetown-pages-v2';
const MAX_STATIC = 200;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith('sidetown-') && k !== STATIC && k !== PAGES) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_STATIC))) await cache.delete(k);
}

async function staticFirst(req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    await cache.put(req, res.clone());
    void trim(cache);
  }
  return res;
}

async function pocketPage(req, url) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(req);
    // 공유·알림 주소와 로그인 리다이렉트는 오프라인 시작 화면으로 저장하지 않는다
    if (res.ok && !res.redirected && !url.search) await cache.put('/pocket', res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match('/pocket');
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    if (url.pathname === '/pocket') e.respondWith(pocketPage(req, url));
    return;
  }
  if (/^\/(_next\/static|assets|icons)\//.test(url.pathname)) e.respondWith(staticFirst(req));
});

self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = {};
  }
  e.waitUntil(
    (async () => {
      await self.registration.showNotification(d.title || 'SideTown', {
        body: d.body || '',
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-96.png',
        tag: d.tag,
        data: { url: d.url || '/pocket', id: d.id },
      });
      if (typeof d.badge === 'number' && self.navigator.setAppBadge) await self.navigator.setAppBadge(d.badge).catch(() => undefined);
    })(),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { url, id } = e.notification.data || {};
  const to = new URL(url || '/pocket', self.location.origin);
  if (id) to.searchParams.set('n', id);
  e.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = list.find((c) => new URL(c.url).pathname === '/pocket');
      if (open) {
        await open.focus();
        open.postMessage({ type: 'notification', url: to.pathname + to.search });
        return;
      }
      await self.clients.openWindow(to.href);
    })(),
  );
});
