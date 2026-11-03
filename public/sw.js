/* HAVANA CLOUD 2 — private, opt-in offline library support.
 * Only app-shell assets are cached automatically.
 * Photo derivatives enter the private cache ONLY through Smart Offline Sync.
 * Never cache /api/auth, /api/bootstrap, originals or video streams.
 */
const SHELL = 'hn-cloud-shell-v1';
const PHOTOS = 'hn-cloud-private-photos-v1';
const APP_FALLBACK = '/';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(SHELL);
      const response = await fetch(APP_FALLBACK, { cache: 'no-store' });
      if (!response.ok) return;
      await cache.put(APP_FALLBACK, response.clone());
      const html = await response.text();
      // Vite emits hashed ESM and CSS paths in index.html.
      const matches = [...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)];
      const urls = [...new Set(matches.map(x => x[1]))];
      await Promise.all(urls.map(async path => {
        try {
          const asset = await fetch(path);
          if (asset.ok) await cache.put(path, asset);
        } catch { /* A partial precache must not block installation. */ }
      }));
      for (const path of ['/manifest.webmanifest', '/icon.svg']) {
        try {
          const result = await fetch(path);
          if (result.ok) await cache.put(path, result);
        } catch { /* Optional offline icon. */ }
      }
    } catch { /* Online-only remains usable if shell storage is unavailable. */ }
  })());
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('hn-cloud-shell-') && name !== SHELL) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const imageMatch = url.pathname.match(/^\/api\/media\/[^/]+\/(thumbnail|preview)$/);
  if (imageMatch) {
    // A sync job must not mistake a cached image for a fresh Drive version.
    // The regular gallery still has its private offline fallback.
    if (req.headers.get('x-hn-offline-sync') === '1') {
      event.respondWith(fetch(req));
      return;
    }
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        // Authentication/permission failures must never be bypassed by cache.
        if (fresh.ok || fresh.status === 401 || fresh.status === 403 || fresh.status === 404) return fresh;
        const fallback = await offlinePhotoMatch(url, imageMatch[1]);
        return fallback || fresh;
      } catch {
        return await offlinePhotoMatch(url, imageMatch[1]) ||
          new Response(null, { status: 503, statusText: 'Offline photo unavailable' });
      }
    })());
    return;
  }

  // Explicitly exclude every other API, especially originals and POST mutations.
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(req);
        if (response.ok && url.pathname === '/') {
          const cache = await caches.open(SHELL);
          await cache.put(APP_FALLBACK, response.clone());
        }
        return response;
      } catch {
        const cache = await caches.open(SHELL);
        return await cache.match(APP_FALLBACK) ||
          new Response('HAVANA CLOUD necesita una primera apertura con internet.', { status: 503 });
      }
    })());
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname === '/icon.svg' || url.pathname === '/manifest.webmanifest') {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const response = await fetch(req);
        if (response.ok) await cache.put(req, response.clone());
        return response;
      } catch {
        return new Response(null, { status: 503 });
      }
    })());
  }
});

async function offlinePhotoMatch(url, kind) {
  try {
    const cache = await caches.open(PHOTOS);
    // Match the SINGLE canonical URL written by Smart Offline Sync. The
    // thumbnail has a stable key; a preview is bound to its exact Drive
    // version. Diagnostic ?retry / ?ai parameters must not hide a saved
    // preview during airplane mode or make another physical cache entry.
    const key = kind === 'thumbnail'
      ? url.origin + url.pathname
      : url.searchParams.has('v')
        ? url.origin + url.pathname + '?v=' + encodeURIComponent(url.searchParams.get('v') || '')
        : url.href; // Preserve legacy no-version requests without inventing a version.
    return await cache.match(key);
  } catch {
    return undefined;
  }
}
