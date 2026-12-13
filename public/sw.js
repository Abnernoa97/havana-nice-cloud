/* HAVANA CLOUD 2 — private, opt-in offline library support.
 * Only app-shell assets are cached automatically.
 * Photo derivatives enter the private cache ONLY through Smart Offline Sync.
 * Never cache /api/auth, /api/bootstrap, originals or video streams.
 */
// New shell namespace revalidates the HTML and its hashed assets without touching OPFS or photos.
const SHELL = 'hn-cloud-shell-v2';
const PHOTOS = 'hn-cloud-private-photos-v1';
const APP_FALLBACK = '/';

/**
 * The ONE shell publishing rule for both install and online navigation.
 * Never replace the working offline HTML until its entrypoint assets have
 * been downloaded and stored. The previous shell stays usable on a partial
 * update. This function NEVER reads or deletes the private photo cache.
 */
async function cacheVerifiedShell(response) {
  if (!response.ok) return false;
  const html = await response.clone().text();
  const matches = [...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)];
  const urls = [...new Set(matches.map(x => x[1]))];
  const assets = await Promise.all(urls.map(async path => {
    try {
      const result = await fetch(path, { cache: 'no-store' });
      return result.ok ? { path, response: result } : null;
    } catch {
      return null;
    }
  }));
  if (assets.some(asset => !asset)) return false;
  const cache = await caches.open(SHELL);
  // Already cached assets remain available for older open tabs.
  // Put the new HTML LAST, only after every referenced entrypoint exists.
  for (const asset of assets) await cache.put(asset.path, asset.response);
  await cache.put(APP_FALLBACK, response);
  return true;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // Reject incomplete installations. Otherwise an activated replacement SW
    // could remove the previous versioned shell after a failed asset fetch.
    // A rejected install keeps the existing, working SW and photo cache intact.
    const response = await fetch(APP_FALLBACK, { cache: 'no-store' });
    if (!await cacheVerifiedShell(response)) {
      throw Error('offline_shell_install_incomplete');
    }
    const cache = await caches.open(SHELL);
    for (const path of ['/manifest.webmanifest', '/icon.svg']) {
      try {
        const result = await fetch(path);
        if (result.ok) await cache.put(path, result);
      } catch { /* Optional offline icon. */ }
    }
    // Only take control once the complete shell HTML and entrypoints exist.
    await self.skipWaiting();
  })());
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
        // The exact authenticated descriptor is not the canonical offline
        // cache key. Never substitute a different revision on an online miss.
        if (url.searchParams.has('drimeId')) {
          if (imageMatch[1] === 'thumbnail' && req.destination === 'image' &&
              url.searchParams.get('hnRetain') === '1' && event.clientId &&
              url.searchParams.has('drimeImage') && fresh.status === 200 &&
              fresh.headers.get('content-type') === 'image/jpeg' &&
              ['HIT','MISS'].includes(fresh.headers.get('x-hn-drime-edge')) &&
              /^\d+$/.test(fresh.headers.get('content-length') || '') &&
              Number(fresh.headers.get('content-length')) >= 4 &&
              Number(fresh.headers.get('content-length')) <= 131072) {
            // Reuse this very response. No second HTTP request or SW write.
            event.waitUntil(offerDrimeImage(event.clientId, req.url, fresh.clone()).catch(() => {}));
          }
          return fresh;
        }
        // A normal Google photo request can offer the same provider-versioned
        // JPEG to its requesting page. Older unproven hits stay display-only.
        const googleProof = fresh.headers.get('x-hn-google-thumb');
        if (imageMatch[1] === 'thumbnail' && req.destination === 'image' &&
            url.searchParams.get('hnRetain') === '1' && event.clientId &&
            url.searchParams.has('v') && googleProof && googleProof.length <= 2048 &&
            fresh.status === 200 && fresh.headers.get('content-type') === 'image/jpeg' &&
            ['HIT','MISS'].includes(fresh.headers.get('x-hn-thumbnail-cache')) &&
            /^\d+$/.test(fresh.headers.get('content-length') || '') &&
            Number(fresh.headers.get('content-length')) >= 4 &&
            Number(fresh.headers.get('content-length')) <= 131072) {
          event.waitUntil(offerDrimeImage(event.clientId, req.url, fresh.clone(), googleProof).catch(() => {}));
        }
        // Authentication/permission failures must never be bypassed by cache.
        if (fresh.ok || fresh.status === 401 || fresh.status === 403 || fresh.status === 404) return fresh;
        const fallback = await offlinePhotoMatch(url, imageMatch[1]);
        return fallback || fresh;
      } catch {
        if (url.searchParams.has('drimeId')) return new Response(null, { status: 503 });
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
        // Never show a stale PWA document while online. The verified shell below
        // remains the only offline fallback if this network navigation fails.
        const response = await fetch(req, { cache: 'no-store' });
        if (response.ok && url.pathname === '/') {
          // Do not delay visible navigation; prepare its offline shell in the
          // existing SW lifecycle. A failed asset fetch preserves old HTML.
          event.waitUntil(cacheVerifiedShell(response.clone()).catch(() => false));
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


// Send at most 128 KiB to the originating page, never other tabs. The page
// independently rechecks live authorization, identity, SHA and offline opt-in.
async function offerDrimeImage(clientId, url, response, googleProof) {
  const size = Number(response.headers.get('content-length'));
  const reader = response.body?.getReader();
  if (!reader) return;
  let offset = 0;
  const bytes = new Uint8Array(size);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > bytes.length) return;
      bytes.set(value, offset);
      offset += value.length;
    }
  } finally { await reader.cancel().catch(() => {}); }
  if (offset !== size || bytes[0] !== 255 || bytes[1] !== 216 ||
      bytes[size - 2] !== 255 || bytes[size - 1] !== 217) return;
  const client = await self.clients.get(clientId);
  if (client) client.postMessage({ type: googleProof ? 'hn-google-thumbnail' : 'hn-drime-image', url, ...(googleProof ? {proof:googleProof} : {}), blob: new Blob([bytes], {type:'image/jpeg'}) });
}
