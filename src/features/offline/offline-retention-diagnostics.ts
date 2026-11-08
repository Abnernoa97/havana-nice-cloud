import type { OfflineMedia } from './engine';
import {
  CACHE, DATABASE, idFor, isPreparedOfflineReceipt,
  readOfflinePhotoReceiptEvidence, versionFor,
} from './engine';

export interface OfflineRetentionReport {
  checkedAt: string;
  origin: string;
  environment: 'Android WebView' | 'PWA instalada' | 'Navegador';
  photosInCatalog: number;
  indexedDbPresent: boolean | null;
  photoCachePresent: boolean;
  physicalThumbnailKeys: number;
  physicalPreviewKeys: number;
  photoReceipts: number;
  receiptsMissingCacheKeys: number;
  obsoleteVersionReceipts: number;
  cacheKeysWithoutReceipts: number;
  validThumbnails: number;
  validPreviews: number;
  persistence: 'protegido' | 'no-protegido' | 'no-disponible';
  originUsageBytes: number | null;
  originQuotaBytes: number | null;
}

/**
 * One user-triggered, read-only diagnosis of the CURRENT device and origin.
 * Opens an existing photo cache only if caches.keys() proves it exists.
 * Never fetches media, edits receipts, writes a checkpoint, or runs cleanup.
 */
export async function inspectOfflineRetention(
  mediaItems: readonly OfflineMedia[],
): Promise<OfflineRetentionReport> {
  const cacheNames = await caches.keys();
  const photoCachePresent = cacheNames.includes(CACHE);
  let indexedDbPresent: boolean | null = null;
  try {
    if (typeof indexedDB.databases === 'function') {
      indexedDbPresent = (await indexedDB.databases()).some(db => db.name === DATABASE);
    }
  } catch { /* Android WebView may omit database enumeration. */ }

  const storage = navigator.storage;
  const [receipts, requests, persistence, estimate] = await Promise.all([
    indexedDbPresent === false ? Promise.resolve([]) : readOfflinePhotoReceiptEvidence(),
    photoCachePresent
      ? caches.open(CACHE).then(cache => cache.keys())
      : Promise.resolve([] as Request[]),
    (async (): Promise<OfflineRetentionReport['persistence']> => {
      if (typeof storage?.persisted !== 'function') return 'no-disponible';
      try { return await storage.persisted() ? 'protegido' : 'no-protegido'; }
      catch { return 'no-disponible'; }
    })(),
    storage?.estimate?.().catch(() => null) ?? Promise.resolve(null),
  ]);

  const cacheUrls = new Set(requests.map(request => request.url));
  const receiptUrls = new Set<string>();
  const originHref = location.href;
  let photoReceipts = 0;
  let receiptsMissingCacheKeys = 0;
  let obsoleteVersionReceipts = 0;
  let physicalThumbnailKeys = 0;
  let physicalPreviewKeys = 0;
  const currentPhotos = mediaItems.filter(item => item.mimeType.startsWith('image/'));
  const currentById = new Map<string, OfflineMedia>();
  for (const item of currentPhotos) {
    currentById.set(idFor(item, 'thumbnail'), item);
    currentById.set(idFor(item, 'preview'), item);
  }

  for (const request of requests) {
    try {
      const url = new URL(request.url);
      if (!/^\/api\/media\/[^/]+\/(thumbnail|preview)$/.test(url.pathname)) continue;
      if (url.pathname.endsWith('/thumbnail')) physicalThumbnailKeys++;
      else physicalPreviewKeys++;
    } catch { /* An unparseable entry does not authorize any deletion. */ }
  }
  for (const receipt of receipts) {
    if (!/^(thumbnail|preview):/.test(receipt.id)) continue;
    photoReceipts++;
    try {
      const url = new URL(receipt.url, originHref).href;
      receiptUrls.add(url);
      if (!cacheUrls.has(url)) receiptsMissingCacheKeys++;
      const item = currentById.get(receipt.id);
      if (item && receipt.version !== versionFor(item) && cacheUrls.has(url)) {
        obsoleteVersionReceipts++;
      }
    } catch {
      receiptsMissingCacheKeys++;
    }
  }

  let validThumbnails = 0, validPreviews = 0;
  const receiptById = new Map(receipts.map(row => [row.id, row]));
  for (const item of currentPhotos) {
    if (isPreparedOfflineReceipt(item, 'thumbnail',
      receiptById.get(idFor(item, 'thumbnail')), cacheUrls, originHref)) validThumbnails++;
    if (isPreparedOfflineReceipt(item, 'preview',
      receiptById.get(idFor(item, 'preview')), cacheUrls, originHref)) validPreviews++;
  }
  const cacheKeysWithoutReceipts = [...cacheUrls].filter(url => {
    try { return /^\/api\/media\/[^/]+\/(thumbnail|preview)$/.test(new URL(url).pathname); }
    catch { return false; }
  }).filter(url => !receiptUrls.has(url)).length;

  const userAgent = navigator.userAgent || '';
  const environment = /; wv\)/i.test(userAgent) ? 'Android WebView' :
    typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches
      ? 'PWA instalada' : 'Navegador';
  return {
    checkedAt: new Date().toISOString(), origin: location.origin, environment,
    photosInCatalog: currentPhotos.length, indexedDbPresent, photoCachePresent,
    physicalThumbnailKeys, physicalPreviewKeys, photoReceipts,
    receiptsMissingCacheKeys, obsoleteVersionReceipts, cacheKeysWithoutReceipts,
    validThumbnails, validPreviews, persistence,
    originUsageBytes: Number.isFinite(estimate?.usage) ? estimate!.usage! : null,
    originQuotaBytes: Number.isFinite(estimate?.quota) ? estimate!.quota! : null,
  };
}
