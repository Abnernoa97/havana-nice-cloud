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


// Pass already-delivered verified native JPEG bytes to the requesting tab's
// bounded RAM cache. No second fetch, persistent cache write or offline fallback.
let ramCopiesInFlight=0;
function offerNativeImageToRam(event,response,url) {
  if(event.request.destination!=='image'||!event.clientId||!url.searchParams.has('drimeId')||
    !url.searchParams.has('drimeImage')||response.status!==200||
    response.headers.get('content-type')!=='image/jpeg'||
    !['HIT','MISS','COALESCED'].includes(response.headers.get('x-hn-drime-memory')))return;
  const size=Number(response.headers.get('content-length'));
  if(!Number.isSafeInteger(size)||size<=0||size>1024*1024||ramCopiesInFlight>=4)return;
  let copy;
  try{copy=response.clone();}catch{return;}
  ramCopiesInFlight++;
  const task=(async()=>{
    const bytes=await copy.arrayBuffer();
    const descriptor=JSON.parse(decodeURIComponent(url.searchParams.get('drimeImage')));
    const sha=descriptor[9];
    if(bytes.byteLength!==size||descriptor[8]!==size||!/^[a-f0-9]{64}$/.test(sha))return;
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
    if(digest!==sha)return;
    const client=await self.clients.get(event.clientId);
    client?.postMessage({type:'hn-native-image-ram-v1',url:url.href,sha,bytes},[bytes]);
  })().catch(()=>{}).finally(()=>{ramCopiesInFlight--;});
  try{event.waitUntil(task);}catch{/* Never interrupt native delivery. */}
}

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
        offerNativeImageToRam(event,fresh,url);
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

  // Native HD uses the existing network-only route, with the same optional RAM offer.
  if(req.destination==='image'&&/^\/api\/media\/[^/]+\/display$/.test(url.pathname)&&url.searchParams.has('drimeId')){
    event.respondWith(fetch(req).then(fresh=>{offerNativeImageToRam(event,fresh,url);return fresh;}));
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
