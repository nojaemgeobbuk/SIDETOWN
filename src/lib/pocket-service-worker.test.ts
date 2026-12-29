import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';

it('오프라인 시작 화면이 공유나 알림 주소로 덮어쓰이지 않는다', async () => {
  type FetchEvent = {
    request: { method: string; mode: string; url: string };
    respondWith: (response: Promise<Response>) => void;
  };

  const origin = 'https://sidetown.test';
  const cache = new Map<string, Response>();
  const listeners = new Map<string, (event: FetchEvent) => void>();
  let online = true;

  runInNewContext(readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'), {
    URL,
    caches: { open: async () => ({ match: (key: string) => cache.get(key)?.clone(), put: cache.set.bind(cache) }) },
    self: { location: { origin }, addEventListener: listeners.set.bind(listeners) },
    fetch: async (request: FetchEvent['request']) => {
      if (!online) throw new TypeError('Failed to fetch');
      const { pathname, search } = new URL(request.url);
      return new Response(pathname + search);
    },
  });

  const navigate = (path: string) => new Promise<Response>((resolve) => {
    listeners.get('fetch')!({
      request: { method: 'GET', mode: 'navigate', url: origin + path },
      respondWith: resolve,
    });
  });

  await navigate('/pocket');
  const shared = await navigate('/pocket?share_text=example');
  expect(await shared.text()).toBe('/pocket?share_text=example');
  await navigate('/pocket?view=week');
  online = false;
  expect(await (await navigate('/pocket')).text()).toBe('/pocket');
  expect(await (await navigate('/pocket?add=1')).text()).toBe('/pocket');
});
