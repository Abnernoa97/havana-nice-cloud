import { subscribeRetentionHandoff, type RetentionMemory, type RetentionMemoryProof } from './thumbnail-retention-handoff';
import { createThumbnailRetentionQueue, RETENTION_BATCH, type QueuedRetentionCandidate } from './thumbnail-retention-queue';
import { hasConfirmedPhotoWriter, getOriginWriteCapacity } from '../../services/offline-origin-capacity';
import { MAX_RESPONSE, offlinePhotoUrl as receiptPhotoUrl, idFor as receiptIdFor, versionFor as receiptVersionFor, accountedOfflineReceiptBytes as receiptAccountedBytes, isPreparedOfflineReceipt as receiptIsPrepared, offlineCatalogSignature as receiptCatalogSignature, planOfflineReconciliation as receiptReconciliationPlan, drimeGridReceipt, gridRetentionIdentity, nativeGridThumbnailRecord, type OfflineMedia, type ConfirmedDeletedOfflineMedia, type StoredEntry } from './receipt-policy';
import { verifyPhotoSource, readBoundedImageBlob, verifiedPreparedPhotoResponse } from './photo-source-validation';
import { nativePhotoKey } from './native-photo-identity';

/**
 * HAVANA CLOUD 2 — opt-in offline photo library.
 * IndexedDB holds a single private catalog, settings and verified file receipts.
 * Android owns confirmed photo bodies; the PWA retains browser receipts and bodies.
 * Original images and videos remain separate.
 */
export type { OfflineMedia, ConfirmedDeletedOfflineMedia } from './receipt-policy';
export interface OfflineSnapshot<F = unknown, M = OfflineMedia, A = unknown, G = unknown> {
  folders: F[];
  items: M[];
  accounts: A[];
  google: G;
}
/** Live verified counts from the active offline download. */
export interface OfflineSyncProgress {
  done: number;
  total: number;
  kind: string;
  errorCount: number;
  photoCount: number;
  thumbnailsReady: number;
  previewsReady: number;
  storedBytes: number;
}
export interface OfflineSettings {
  enabled: boolean;
  autoWifi: boolean;
  maxBytes: number;
}
export interface OfflineProgress {
  photoCount: number;
  thumbnailsReady: number;
  previewsReady: number;
  storedBytes: number;
  maxBytes: number;
  enabled: boolean;
  autoWifi: boolean;
  lastSyncedAt: string | null;
}
// Transfer-only proof; existing receipt schema stays unchanged.
export type OfflinePhotoSource = {url:string;hint?:string;expected?:{size:number;sha256:string};preferDisplay?:boolean;fallback?:OfflinePhotoSource};

export async function verifyOfflinePhotoSource(blob:Blob,expected:OfflinePhotoSource['expected']):Promise<boolean>{ return verifyPhotoSource(blob,expected); }
type StoredSnapshot = { id: 'catalog'; data: OfflineSnapshot; savedAt: string; etag?: string };
type StoredSettings = OfflineSettings & { id: 'settings'; lastSyncedAt: string | null };
export const DATABASE = 'hn-cloud-private-offline-v1';
export const CACHE = 'hn-cloud-private-photos-v1';
const DEFAULT_BYTES = 2 * 1024 * 1024 * 1024;
export { MAX_RESPONSE } from './receipt-policy';
const DB_VERSION = 1;

// Serialize photo writes and retention across tabs.
let writes = 0, copyEpoch = 0, inventoryGeneration = 0;
export const offlineCopyEpoch=()=>copyEpoch;
let writeTail: Promise<unknown> = Promise.resolve();
const writeLock = 'hn-cloud-private-photo-writer';
function serializeOfflineWrite<T>(operation: () => Promise<T>): Promise<T> {
  writes++;
  const run = writeTail.then(() => navigator.locks
    ? navigator.locks.request(writeLock, operation) : operation());
  writeTail = run.catch(() => {});
  return run.finally(() => { writes--; });
}


function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? Error('offline_db_error'));
  });
}
function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? Error('offline_transaction_aborted'));
    tx.onerror = () => reject(tx.error ?? Error('offline_transaction_failed'));
  });
}
async function openDb(): Promise<IDBDatabase> {
  if (!('indexedDB' in window)) throw Error('IndexedDB no disponible');
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DATABASE, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? Error('offline_open_failed'));
    req.onblocked = () => reject(Error('offline_db_blocked'));
  });
}
async function getRecord<T>(store: 'meta' | 'files', key: string): Promise<T | undefined> {
  const db = await openDb();
  try { return await requestValue(db.transaction(store, 'readonly').objectStore(store).get(key)) as T | undefined; }
  finally { db.close(); }
}
async function setRecord(store: 'meta' | 'files', data: unknown): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(store, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(store).put(data);
    await done;
  } finally { db.close(); }
}
async function removeRecord(store: 'meta' | 'files', key: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(store, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(store).delete(key);
    await done;
  } finally { db.close(); }
}
async function allEntries(): Promise<StoredEntry[]> {
  const db = await openDb();
  try { return await requestValue(db.transaction('files', 'readonly').objectStore('files').getAll()) as StoredEntry[]; }
  finally { db.close(); }
}
export async function offlineSettings(): Promise<OfflineSettings & { lastSyncedAt: string | null }> {
  const stored = await getRecord<StoredSettings>('meta', 'settings').catch(error => {
    if (typeof window === 'undefined' || !('HavanaNativePhotos' in window)) throw error;
    return undefined;
  });
  const native = !stored && typeof window !== 'undefined' && 'HavanaNativePhotos' in window
    ? await import('./native-photo-port').then(async port => {
      if (!await port.hasNativePhotoCatalog()) return null;
      return {quota:(await port.readNativePhotoQuota().catch(()=>null))?.quota};
    }).catch(()=>null) : null;
  return {
    enabled: stored?.enabled === true || native !== null,
    autoWifi: stored?.autoWifi === true,
    maxBytes: [512 * 1024 ** 2, 2 * 1024 ** 3, 5 * 1024 ** 3, 10 * 1024 ** 3].includes(stored?.maxBytes || 0)
      ? stored!.maxBytes : native?.quota ?? DEFAULT_BYTES,
    lastSyncedAt: stored?.lastSyncedAt ?? null,
  };
}
export async function changeOfflineSettings(partial: Partial<OfflineSettings>): Promise<void> {
  if (partial.enabled === false) copyEpoch++;
  return serializeOfflineWrite(async () => {
  const current = await offlineSettings();
  await setRecord('meta', { id: 'settings', ...current, ...partial });
  });
}
export async function saveOfflineCatalog(snapshot: OfflineSnapshot, etag?: string, onCommitted?: () => void, nativeRevision?: string): Promise<void> {
  return serializeOfflineWrite(async () => {
  if (!(await offlineSettings()).enabled) return;
  const nativeEtag = nativeRevision ?? etag;
  if (nativeEtag?.startsWith('"hn-catalog-') && typeof window !== 'undefined' && 'HavanaNativePhotos' in window) {
    // A local revision derived from an authenticated attestation is not an
    // HTTP ETag. Preserve provenance inside the atomic native snapshot.
    const nativeSnapshot = nativeEtag === etag ? snapshot : {...snapshot, nativeCatalogHttpEtag:etag??null};
    const saved = await (await import('./native-photo-port')).saveNativePhotoCatalog(nativeSnapshot, nativeEtag);
    if (!saved) throw Error('native_catalog_unconfirmed');
  }
  // Store the catalog and its version atomically.
  await setRecord('meta', {
    id: 'catalog', data: snapshot, savedAt: new Date().toISOString(),
    etag: etag?.startsWith('"hn-catalog-') ? etag : undefined,
  } satisfies StoredSnapshot);
  // Publish metadata only after IndexedDB commits the authoritative snapshot.
  onCommitted?.();
  });
}
export async function loadOfflineCatalogVersion<T extends OfflineSnapshot>():
  Promise<{ data: T; etag: string | null } | null> {
  const settings = await offlineSettings();
  if (!settings.enabled) return null;
  const snapshot = await getRecord<StoredSnapshot>('meta', 'catalog').catch(error => {
    if (typeof window === 'undefined' || !('HavanaNativePhotos' in window)) throw error;
    return undefined;
  });
  if (snapshot && Array.isArray(snapshot.data?.items)) return { data: snapshot.data as T, etag: snapshot.etag ?? null };
  if (typeof window !== 'undefined' && 'HavanaNativePhotos' in window)
    return import('./native-photo-port').then(async port => {
      const native = await port.loadNativePhotoCatalog<T & {nativeCatalogHttpEtag?:string|null}>();
      if (!native || !('nativeCatalogHttpEtag' in native.data)) return native;
      // Only a real received HTTP validator may authorize conditional reads.
      // Old native snapshots containing a real strong ETag retain their path.
      const data={...native.data};
      const httpEtag=data.nativeCatalogHttpEtag===`W/${native.etag}`?data.nativeCatalogHttpEtag:null;
      delete data.nativeCatalogHttpEtag;
      return {data,etag:httpEtag};
    }).catch(() => null);
  return null;
}
export async function loadOfflineCatalog<T extends OfflineSnapshot>(): Promise<T | null> {
  return (await loadOfflineCatalogVersion<T>())?.data ?? null;
}

// Online launch index: metadata only, separate from the opt-in Offline catalog.
// Callers may expose this index only after a successful live session check.
// This record does not authorize offline reads, persist media, or change sync.
const ONLINE_STARTUP_CATALOG_KEY = 'online-startup-catalog-v1';
type OnlineStartupCatalog = { id: typeof ONLINE_STARTUP_CATALOG_KEY; data: OfflineSnapshot; etag: string | null; snapshotProof?: string };
// Only restart-safe signed certificates, bound to the exact metadata record.
function startupCatalogProof(proof:unknown,etag:string|null):string|undefined {
  return etag&&typeof proof==='string'&&proof.length===67&&/^c1\.[a-f0-9]{64}$/.test(proof)?proof:undefined;
}
export async function saveOnlineStartupCatalog(snapshot: OfflineSnapshot, etag: string | null, proof?:string): Promise<void> {
  await setRecord('meta', { id: ONLINE_STARTUP_CATALOG_KEY, data: snapshot, etag, snapshotProof:startupCatalogProof(proof,etag) } satisfies OnlineStartupCatalog);
}
export async function loadOnlineStartupCatalog<T extends OfflineSnapshot>(): Promise<{data:T;etag:string|null;snapshotProof?:string}|null> {
  const saved = await getRecord<OnlineStartupCatalog>('meta', ONLINE_STARTUP_CATALOG_KEY);
  return saved ? {data:saved.data as T,etag:saved.etag,snapshotProof:startupCatalogProof(saved.snapshotProof,saved.etag)} : null;
}
export async function clearOnlineStartupCatalog(): Promise<void> {
  await removeRecord('meta', ONLINE_STARTUP_CATALOG_KEY);
}


/** Last genuinely verified device inventory (NOT a live/authoritative count).
 * Saved in the existing private IndexedDB meta store for instant cold-open UI.
 * Displayed only as "última comprobación" until a fresh physical scan finishes.
 * Never consulted for sync, quota enforcement, permissions or media access.
 */
export interface LastVerifiedOfflineOverview {
  verifiedAt: string;
  progress: Pick<OfflineProgress, 'photoCount' | 'thumbnailsReady' | 'previewsReady' | 'storedBytes'>;
}
const VERIFIED_OVERVIEW_KEY = 'last-verified-overview-v1';
type StoredVerifiedOverview = LastVerifiedOfflineOverview & {
  id: typeof VERIFIED_OVERVIEW_KEY;
  catalogSignature: string;
};

export function offlineCatalogSignature(items: readonly OfflineMedia[]): string { return receiptCatalogSignature(items); }
export async function loadLastVerifiedOfflineOverview(
  items: readonly OfflineMedia[],
): Promise<LastVerifiedOfflineOverview | null> {
  try {
    const saved = await getRecord<StoredVerifiedOverview>('meta', VERIFIED_OVERVIEW_KEY);
    if (!saved || saved.id !== VERIFIED_OVERVIEW_KEY ||
        saved.catalogSignature !== offlineCatalogSignature(items)) return null;
    const {photoCount, thumbnailsReady, previewsReady, storedBytes} = saved.progress ?? {};
    const timestamp = Date.parse(saved.verifiedAt);
    if (!Number.isFinite(timestamp) || timestamp > Date.now() + 60_000 ||
        Date.now() - timestamp > 7 * 24 * 60 * 60_000 ||
        ![photoCount,thumbnailsReady,previewsReady,storedBytes].every(Number.isSafeInteger) ||
        photoCount !== items.filter(x => x.mimeType.startsWith('image/')).length ||
        thumbnailsReady < 0 || previewsReady < 0 || storedBytes < 0 ||
        thumbnailsReady > photoCount || previewsReady > photoCount) return null;
    return {verifiedAt: saved.verifiedAt, progress: saved.progress};
  } catch {
    return null;
  }
}
export async function saveLastVerifiedOfflineOverview(
  items: readonly OfflineMedia[], progress: OfflineProgress,
  verifiedAt: string,
): Promise<void> {
  if (!progress.enabled || progress.photoCount !== items.filter(x=>x.mimeType.startsWith('image/')).length) return;
  const checkpoint: StoredVerifiedOverview = {
    id: VERIFIED_OVERVIEW_KEY,
    catalogSignature: offlineCatalogSignature(items),
    verifiedAt,
    progress: {
      photoCount: progress.photoCount, thumbnailsReady: progress.thumbnailsReady,
      previewsReady: progress.previewsReady, storedBytes: progress.storedBytes,
    },
  };
  try { await setRecord('meta', checkpoint); }
  catch { /* Last display checkpoint is optional; never block a verified scan. */ }
}

export function offlinePhotoUrl(item: OfflineMedia, kind: 'thumbnail' | 'preview') { return receiptPhotoUrl(item,kind); }
export function idFor(item: OfflineMedia, kind: 'thumbnail' | 'preview') { return receiptIdFor(item,kind); }
export function versionFor(item: OfflineMedia) { return receiptVersionFor(item); }
export function accountedOfflineReceiptBytes(receipt: Pick<StoredEntry, 'url' | 'bytes'> | undefined,cachedUrls: ReadonlySet<string>,baseHref: string):number { return receiptAccountedBytes(receipt,cachedUrls,baseHref); }
export function isPreparedOfflineReceipt(item: OfflineMedia,kind: 'thumbnail' | 'preview',receipt: StoredEntry | undefined,cachedUrls: ReadonlySet<string>,baseHref: string):boolean { return receiptIsPrepared(item,kind,receipt,cachedUrls,baseHref); }
function networkPolicyAllowsAuto() {
  const nav = navigator as Navigator & { connection?: { type?: string; saveData?: boolean } };
  // Unknown connection type is NOT proof of Wi-Fi. User can always start manually.
  // navigator.onLine can remain false in Android WebViews with live Wi-Fi.
  return !nav.connection?.saveData && nav.connection?.type === 'wifi';
}
export const canAutoSyncOnWifi = networkPolicyAllowsAuto;

/** Physical receipts and cache keys actually read from this device.
 * Can be projected onto a newly hydrated catalog without re-scanning keys.
 */
export interface OfflineCopyInventory {
  all: StoredEntry[];
  cachedUrls: ReadonlySet<string>;
  native?: ReadonlyMap<string,number> | null;
  generation?: number;
}

/** Read-only receipts for offline retention diagnosis. Does not prune, clear or
 * reconcile cached files. The caller checks whether the DB exists first. */
export async function readOfflinePhotoReceiptEvidence(): Promise<readonly {
  id: string; url: string; version: string; bytes: number; verifiedAt: string;
}[]> {
  return allEntries();
}

async function readBrowserPhotoInventory(): Promise<Pick<OfflineCopyInventory,'all'|'cachedUrls'>> {
  const native = typeof window !== 'undefined' && 'HavanaNativePhotos' in window;
  const fallback = <T>(value:T) => (error:unknown):T => { if (!native) throw error; return value; };
  const [all, cachedUrls] = await Promise.all([
    allEntries().catch(fallback([] as StoredEntry[])),
    (async()=>{
      const cache=await caches.open(CACHE);
      const cachedUrls = new Set((await cache.keys()).map(request=>request.url));
      return cachedUrls;
    })().catch(fallback(new Set<string>())),
  ]);
  return {all, cachedUrls};
}

export async function readOfflineCopyInventory(): Promise<OfflineCopyInventory> {
  const generation = inventoryGeneration;
  const [browser, native] = await Promise.all([
    readBrowserPhotoInventory(),
    typeof window !== 'undefined' && 'HavanaNativePhotos' in window
      ? import('./native-photo-port').then(port=>port.loadNativePhotoInventory()) : Promise.resolve(null),
  ]);
  if(hasConfirmedPhotoWriter()&&!native&&(await offlineSettings()).enabled)throw Error('native_inventory_unconfirmed');
  return {...browser, native, generation};
}

export async function recoverNativeOfflineMetadata(inventory:OfflineCopyInventory,current:()=>boolean,maxBytes:number):Promise<number>{
  if (!inventory.native) return 0;
  const epoch=copyEpoch;
  return serializeOfflineWrite(async()=>{
    if(epoch!==copyEpoch||!current())return 0;
    const db=await openDb();
    try { return await (await import('./native-index-recovery')).recoverNativeOfflineIndex(db,inventory.native!,()=>epoch===copyEpoch&&current(),maxBytes); }
    finally { db.close(); }
  });
}

/** Restore exact missing Drime receipts under the existing writer/clear lock.
 * No network, media writes, deletes, or inferred Google/generated receipts. */
export async function recoverMissingOfflinePhotoReceipts(current:()=>boolean):Promise<number> {
  const epoch=copyEpoch;
  return serializeOfflineWrite(async()=>{
    const valid=()=>epoch===copyEpoch&&current();
    if(!valid())return 0;
    const snapshot=await loadOfflineCatalogVersion<OfflineSnapshot<unknown,RetainedDrimePhoto>>();
    if(!valid()||!snapshot?.etag?.startsWith('"hn-catalog-'))return 0;
    const inventory=await readBrowserPhotoInventory();
    const {recoverOrphanPhotoReceipts}=await import('./orphan-receipts');
    return recoverOrphanPhotoReceipts({items:snapshot.data.items,receipts:inventory.all,
      cachedUrls:inventory.cachedUrls,cache:await caches.open(CACHE),baseHref:location.href,current:valid,
      commit:async receipt=>{if(!valid())throw Error('offline_retention_cancelled');await setRecord('files',receipt);inventoryGeneration++;}});
  });
}

export function offlineProgressFromInventory(
  items: OfflineMedia[],
  settings: OfflineSettings & {lastSyncedAt: string | null},
  inventory: OfflineCopyInventory,
): OfflineProgress {
  const photos = items.filter(x => x.mimeType.startsWith('image/'));
  const nativeWriter = hasConfirmedPhotoWriter();
  const expected = new Map<string, { item: OfflineMedia; kind: 'thumbnail' | 'preview' }>();
  for (const item of photos) {
    for (const kind of ['thumbnail', 'preview'] as const) {
      expected.set(nativeWriter ? nativePhotoKey(item,kind) ?? idFor(item,kind) : idFor(item,kind), {item, kind});
    }
  }
  const {all, cachedUrls, native} = inventory;
  let thumbnailsReady = 0, previewsReady = 0, storedBytes = 0;
  const receipts = new Map(all.map(record=>[record.id,record]));
  for (const target of expected.values()) {
    const record = receipts.get(idFor(target.item,target.kind));
    const nativeBytes = native?.get(nativePhotoKey(target.item,target.kind)??'');
    const verified = record && isPreparedOfflineReceipt(target.item,target.kind,record,cachedUrls,location.href);
    const readyBytes = nativeBytes || (!nativeWriter && verified ? record.bytes : 0);
    if (!readyBytes) continue;
    storedBytes += readyBytes;
    if (target.kind === 'thumbnail') thumbnailsReady += 1;
    else previewsReady += 1;
  }
  return {
    photoCount: photos.length, thumbnailsReady, previewsReady,
    storedBytes, maxBytes: settings.maxBytes, enabled: settings.enabled,
    autoWifi: settings.autoWifi, lastSyncedAt: settings.lastSyncedAt,
  };
}

/** Backward-compatible one-shot verified overview, with concurrent reads. */
export async function offlineProgress(
  items: OfflineMedia[],
  knownSettings?: OfflineSettings & {lastSyncedAt: string | null},
): Promise<OfflineProgress> {
  const [settings, inventory] = await Promise.all([
    knownSettings ?? offlineSettings(),
    readOfflineCopyInventory(),
  ]);
  return offlineProgressFromInventory(items, settings, inventory);
}

/**
 * One reconciliation policy for Smart Offline Sync and cleanup.
 * - A missing catalog key never proves that an offline copy was deleted.
 * - A newer version positively present in the catalog may supersede a receipt
 *   only after the new library pass succeeds.
 * - An empty catalog with existing receipts cannot authorize reconciliation.
 * Explicit sign-out/opt-out/clear-copies remain separate user actions.
 */
export function planOfflineReconciliation(
  items: readonly OfflineMedia[],
  receipts: readonly StoredEntry[],
  confirmed?: {
    deleted: readonly ConfirmedDeletedOfflineMedia[];
    savedItems: readonly (OfflineMedia & {accountId?: string})[];
  },
): { hold: boolean; superseded: StoredEntry[]; confirmedDeleted: StoredEntry[] } {
  return receiptReconciliationPlan(items,receipts,confirmed);
}

/** One physical deletion routine for positively planned receipts, not a new cache. */
async function removePlannedOfflineReceipts(
  entries: readonly StoredEntry[],
  isCurrent: () => boolean = () => true,
): Promise<number> {
  if (!entries.length) return 0;
  const cache = await caches.open(CACHE);
  let removed = 0;
  for (const entry of entries) {
    if (!isCurrent()) break;
    // Avoid deleting a newer receipt if a version changed since planning.
    const current = await getRecord<StoredEntry>('files', entry.id);
    if (!isCurrent()) break;
    if (!current || current.url !== entry.url || current.version !== entry.version) continue;
    await cache.delete(entry.url);
    // Finish this matched cache/receipt pair before evaluating cancellation
    // again, so no cancelled operation intentionally leaves half a pair.
    await removeRecord('files', entry.id);
    removed++;
  }
  return removed;
}

/**
 * The one completion gate. Only a fully downloaded, still-authoritative
 * catalog can reconcile obsolete versions and record successful sync.
 * A cancellation/fresher catalog leaves the old completion timestamp alone.
 */
export async function pruneOfflineFiles(
  items: OfflineMedia[],
  isCurrent: () => boolean,
): Promise<boolean> {
  return serializeOfflineWrite(async () => {
  if (!isCurrent()) return false;
  const plan = planOfflineReconciliation(items, await allEntries());
  if (plan.hold || !isCurrent()) return false;
  await removePlannedOfflineReceipts(plan.superseded, isCurrent);
  if (!isCurrent()) return false;
  const settings = await offlineSettings();
  if (!settings.enabled || !isCurrent()) return false;
  await setRecord('meta', { id: 'settings', ...settings, lastSyncedAt: new Date().toISOString() });
  return true;
  });
}

/**
 * Called ONLY after /api/trash/delete explicitly confirms individual keys.
 * No mass pruning on absent catalog entries and no IDB/schema migration.
 * Caller must settle in-flight offline writes before invoking this function.
 */
export async function removeConfirmedDeletedOfflineCopies(
  deleted: readonly ConfirmedDeletedOfflineMedia[],
): Promise<number> {
  if (deleted.length) copyEpoch++;
  return serializeOfflineWrite(async () => {
  if (!deleted.length || !(await offlineSettings()).enabled) return 0;
  const snapshot = await getRecord<StoredSnapshot>('meta', 'catalog');
  if (!snapshot?.data?.items) return 0;
  const plan = planOfflineReconciliation(snapshot.data.items, await allEntries(), {
    deleted, savedItems: snapshot.data.items as ConfirmedDeletedOfflineMedia[],
  });
  return removePlannedOfflineReceipts(plan.confirmedDeleted);
  });
}

export async function limitedImageBlob(response: Response, maxSize: number): Promise<Blob> { return readBoundedImageBlob(response,maxSize); }

/**
 * Persist one verified photo copy without sacrificing a previously prepared
 * thumbnail when a newer revision is cancelled or its IDB receipt fails.
 * A stable thumbnail URL may already hold the previous verified revision.
 */
export async function storeOfflineCacheCopyWithRollback(
  cache: Pick<Cache, 'put' | 'match' | 'delete'>,
  url: string,
  stable: Response,
  previousVerified: Response | undefined,
  persistReceipt: () => Promise<void>,
  signal: AbortSignal,
): Promise<boolean> {
  if (signal.aborted) return false;
  try {
    await cache.put(url, stable);
    if (!(await cache.match(url))) throw Error('offline_cache_write_failed');
    if (signal.aborted) throw Error('offline_sync_cancelled');
    await persistReceipt();
    return true;
  } catch (error) {
    // A thumbnail keeps the same URL across revisions: never blindly delete
    // the prior, still-verified copy when a replacement has not committed.
    if (previousVerified) await cache.put(url, previousVerified);
    else await cache.delete(url);
    if (signal.aborted) return false;
    throw error;
  }
}

export async function runOfflinePhotoSync(
  items: OfflineMedia[],
  onProgress: (progress: OfflineSyncProgress) => void,
  signal: AbortSignal,
  verifiedPreflight?: {
    settings: OfflineSettings & {lastSyncedAt: string | null};
    inventory: OfflineCopyInventory;
  },
  resolveSource?: (item:OfflineMedia,kind:'thumbnail'|'preview',canonical:string)=>OfflinePhotoSource,
): Promise<{ completed: boolean; errors: number; outOfSpace?: boolean }> {
  return serializeOfflineWrite(async () => {
  if (verifiedPreflight?.inventory.generation !== inventoryGeneration) verifiedPreflight = undefined;
  // Reuse the verified automatic preflight; manual sync scans once.
  const nativeWriter = hasConfirmedPhotoWriter();
  const [settings, inventory, cache] = await Promise.all([
    verifiedPreflight ? Promise.resolve(verifiedPreflight.settings) : offlineSettings(),
    verifiedPreflight ? Promise.resolve(verifiedPreflight.inventory) : readOfflineCopyInventory(),
    (async()=>caches.open(CACHE))().catch(error=>{if (!nativeWriter) throw error; return null;}),
  ]);
  if (!settings.enabled) throw Error('Activa primero la biblioteca sin conexión');
  if (nativeWriter) await (await import('./native-photo-port')).alignNativePhotoQuota(settings.maxBytes);
  const photos = items.filter(x => x.mimeType.startsWith('image/'));
  // Do not mutate the verified preflight inventory.
  const cachedUrls = new Set(inventory.cachedUrls);
  const entries = new Map(inventory.all.map(x=>[x.id,x]));
  const nativeCopies = new Map(inventory.native ?? []);
  // Start with every thumbnail so the WHOLE gallery becomes useful first.
  const tasks = (['thumbnail','preview'] as const).flatMap(kind => photos.map(item => ({ item, kind })));
  // Browser quota counts only physically present copies, including stale versions.
  let bytes = [...entries.values()].reduce(
    (total, record) => total + accountedOfflineReceiptBytes(record, cachedUrls, location.href), 0,
  );
  // Resume counters from verified current copies.
  let thumbnailsReady = 0, previewsReady = 0, storedBytes = 0;
  for (const task of tasks) {
    const receipt = entries.get(idFor(task.item, task.kind));
    const nativeBytes = nativeCopies.get(nativePhotoKey(task.item,task.kind)??'');
    const verified = receipt && isPreparedOfflineReceipt(task.item, task.kind, receipt, cachedUrls, location.href);
    const readyBytes = nativeBytes || (!nativeWriter && verified ? receipt.bytes : 0);
    if (!readyBytes) continue;
    storedBytes += readyBytes;
    if (task.kind === 'thumbnail') thumbnailsReady += 1;
    else previewsReady += 1;
  }
  let done = 0, errors = 0, outOfSpace = false;
  let lastProgressAt = 0;
  const emitProgress = (kind: string, force = false) => {
    const now = Date.now();
    // Show accurate copies about once per second, without 3254 React renders.
    if (!force && now - lastProgressAt < 800) return;
    lastProgressAt = now;
    onProgress({ done, total: tasks.length, kind, errorCount: errors,
      photoCount: photos.length, thumbnailsReady, previewsReady, storedBytes });
  };
  emitProgress('Preparando biblioteca', true);
  // Never reconcile an unexpectedly empty catalog.
  if (planOfflineReconciliation(photos, [...entries.values()]).hold) {
    emitProgress('Catálogo vacío: se conservan fotos offline', true);
    // This attempt never began: keep the last genuine completion timestamp
    // instead of making prepared photos appear "reset to zero".
    return { completed: false, errors: 0 };
  }
  if (signal.aborted) return { completed: false, errors: 0 };
  // Only finalization writes a successful completion.
  if (settings.lastSyncedAt !== null) {
    await setRecord('meta', { id: 'settings', ...settings, lastSyncedAt: null });
  }
  for (const task of tasks) {
    // No retry loop while a device moves out of cell coverage.
    if (signal.aborted) return { completed: false, errors };
    const {item,kind} = task, id = idFor(item,kind), url = offlinePhotoUrl(item,kind);
    const current = entries.get(id);
    const previouslyAccounted = accountedOfflineReceiptBytes(current, cachedUrls, location.href);
    try {
      const nativeKey = nativePhotoKey(item,kind);
      const webReady = isPreparedOfflineReceipt(item, kind, current, cachedUrls, location.href);
      if (nativeCopies.has(nativeKey??'') || (!nativeWriter && webReady)) {
        // Only Android confirmation completes a native preparation task.
      } else if (!outOfSpace) {
        // Reuse verified local bytes before requesting the provider.
        let source=resolveSource?.(item,kind,url) ?? {url};
        const reuseSmall=async()=>{
          if (kind!=='preview') return null;
          const drime=item as RetainedDrimePhoto;
          if (nativeWriter && drimeCopyIdentity(drime) && nativeCopies.has(nativePhotoKey(item,'thumbnail')??'')) {
            const response=await (await import('./native-photo-port')).readConfirmedNativePhoto(item,'thumbnail');
            const verified=await verifiedPreparedPhotoResponse(response,drime.drimeThumbnail!.size,drime.drimeThumbnail);
            if (verified) return verified;
          }
          return cache ? reusableDrimeOfflinePreview(item,entries.get(idFor(item,'thumbnail')),cachedUrls,cache,location.href) : null;
        };
        const prepared= nativeWriter && webReady && current && cache
          ? await verifiedPreparedPhotoResponse(await cache.match(current.url).catch(()=>undefined),current.bytes,source.expected) : undefined;
        const reused=prepared || (source.preferDisplay?null:await reuseSmall());
        const fetchSource=(input:OfflinePhotoSource)=>fetch(input.url,{
          credentials:'same-origin',signal,cache:'no-store',
          headers:{'x-hn-offline-sync':'1',...(input.hint?{'x-hn-drime-snapshot':input.hint}:{})},
        });
        const native = !reused && nativeWriter
          ? await (await import('./native-photo-port')).readConfirmedNativePhoto(item,kind) : undefined;
        let response=reused||native||await fetchSource(source);
        // HD 404 may fall back to a verified derivative, never an original.
        if(response.status===404&&source.preferDisplay&&source.fallback){
          if(response.body)await response.body.cancel().catch(()=>{});
          source=source.fallback;
          response=await reuseSmall()||await fetchSource(source);
        }
        if (response.status === 401 || response.status === 403) throw Error('offline_auth_expired');
        if (response.status === 429 || response.status === 503) {
          if(response.body) await response.body.cancel().catch(()=>{});
          errors += 1;
          emitProgress(response.status === 503 ? 'Nube no disponible; sincronización conservada' : 'Proveedor limitando lecturas; sincronización conservada', true);
          return {completed:false,errors};
        }
        if (!response.ok || !response.headers.get('content-type')?.toLowerCase().startsWith('image/')) {
          throw Error('offline_image_not_available');
        }
        const reported = Number(response.headers.get('content-length') || 0);
        if (reported > MAX_RESPONSE) throw Error('offline_media_too_large');
        if (!nativeWriter && reported && bytes - previouslyAccounted + reported > settings.maxBytes) {
          outOfSpace = true;
        } else {
          const blob = await limitedImageBlob(response, MAX_RESPONSE);
          if (signal.aborted) return { completed: false, errors };
          if (blob.size > MAX_RESPONSE || !blob.type.startsWith('image/')) {
            throw Error('offline_invalid_image');
          }
          if(!await verifyOfflinePhotoSource(blob,source.expected))throw Error('offline_drime_digest_mismatch');
          if (!nativeWriter && bytes - previouslyAccounted + blob.size > settings.maxBytes) {
            outOfSpace = true;
          } else {
            if (signal.aborted) return { completed: false, errors };
            if (nativeWriter) {
              if (!nativeKey || !await (await import('./native-photo-port')).saveNewNativePhoto(item, kind, blob, signal)) {
                emitProgress('Guardado en Android pendiente', true);
                return {completed:false,errors:errors+1};
              }
              nativeCopies.set(nativeKey,blob.size); inventoryGeneration++;
              storedBytes += blob.size;
              if (kind === 'thumbnail') thumbnailsReady += 1;
              else previewsReady += 1;
              done += 1;
              emitProgress('Copia Android verificada', done === tasks.length);
              continue;
            }
            if (!cache) throw Error('offline_cache_unavailable');
            const sharedCapacity = await getOriginWriteCapacity(blob.size);
            if (sharedCapacity.reason === 'origin-quota')
              throw new DOMException('Espacio compartido insuficiente.', 'QuotaExceededError');
            const stable = new Response(blob, {
              headers: { 'content-type': blob.type, 'cache-control': 'private, max-age=31536000' },
            });
            const previousVerified = current?.url === url &&
              cachedUrls.has(new URL(url, location.href).href)
              ? await cache.match(url) : undefined;
            const receipt: StoredEntry = { id, url, version: versionFor(item), bytes: blob.size, verifiedAt: new Date().toISOString() };
            const saved = await storeOfflineCacheCopyWithRollback(
              cache, url, stable, previousVerified,
              () => setRecord('files', receipt), signal,
            );
            if (!saved) return { completed: false, errors };
            cachedUrls.add(new URL(url, location.href).href);
            if (current && current.url !== url) await cache.delete(current.url);
            bytes += blob.size - previouslyAccounted;
            entries.set(id, receipt); inventoryGeneration++;
            // Count only after BOTH Cache Storage and IndexedDB have confirmed.
            storedBytes += blob.size;
            if (kind === 'thumbnail') thumbnailsReady += 1;
            else previewsReady += 1;
          }
        }
      }
    } catch (error) {
      if (signal.aborted) return { completed: false, errors };
      if (error instanceof Error && error.message === 'offline_auth_expired') {
        throw Error('Tu sesión necesita conectarse de nuevo antes de sincronizar.');
      }
      if ((error instanceof DOMException && error.name === 'QuotaExceededError') ||
          (error instanceof Error && /quota|storage.*full/i.test(error.message))) {
        outOfSpace = true;
      }
      // Android can report navigator.onLine=true even after reception dies.
      // Do not make thousands of doomed requests across the photo library.
      if (error instanceof TypeError ||
          (error instanceof DOMException && ['AbortError', 'NetworkError', 'TimeoutError'].includes(error.name))) {
        errors += 1;
        emitProgress('Conexión interrumpida', true);
        return { completed: false, errors };
      }
      errors += 1;
    }
    done += 1;
    const stage = outOfSpace ? 'Límite de almacenamiento alcanzado'
      : kind === 'thumbnail' ? 'Guardando miniaturas' : 'Preparando fotos';
    emitProgress(stage, done === photos.length || done === photos.length + 1 ||
      done === tasks.length || outOfSpace);
    if (done % 50 === 0) {
      await new Promise<void>(resolve=>setTimeout(resolve, 0));
    }
    if (outOfSpace) break;
  }
  // This reports only successful downloads. Final reconciliation and the
  // "lastSyncedAt" receipt belong to pruneOfflineFiles, never this pass.
  const completed = !outOfSpace && !signal.aborted && errors === 0;
  return { completed, errors, outOfSpace };
  });
}
async function clearOfflinePhotoCopiesUnlocked(): Promise<void> {
  // Invalidate the overview.
  await removeRecord('meta', VERIFIED_OVERVIEW_KEY);
  await removeRecord('meta', 'native-index-v1');
  await caches.delete(CACHE);
  const db = await openDb();
  try {
    const tx = db.transaction('files','readwrite');
    const done = transactionDone(tx);
    tx.objectStore('files').clear();
    await done;
  } finally {db.close();}
  const current = await offlineSettings();
  await setRecord('meta', {id:'settings',...current,lastSyncedAt:null});
}
export async function clearOfflinePhotoCopies(): Promise<void> {
  copyEpoch++; inventoryGeneration++;
  return serializeOfflineWrite(clearOfflinePhotoCopiesUnlocked);
}
export async function clearAllOfflineData(): Promise<void> {
  copyEpoch++; inventoryGeneration++;
  return serializeOfflineWrite(async () => {
  await clearOfflinePhotoCopiesUnlocked();
  const db = await openDb();
  try {
    const tx = db.transaction('meta','readwrite');
    const done = transactionDone(tx);
    tx.objectStore('meta').clear();
    await done;
  } finally {db.close();}
  });
}


// Retain exact authenticated JPEGs in the existing store.
type RetainedDrimePhoto = OfflineMedia & {
  accountId: string; storageProvider?: string; remoteId: string;
  remoteHash?: string; size: number; trashedAt?: string | null; driveTrashed?: boolean;
  drimeThumbnail?: {remoteId:string;remoteHash:string;size:number;sha256:string};
};
function drimeCopyIdentity(item: RetainedDrimePhoto): string | null {
  const thumb = item.drimeThumbnail;
  if (item.storageProvider !== 'drime' || item.accountId !== 'drime:primary' ||
      !item.key.startsWith('drime:') || !/^(image|video)\//.test(item.mimeType) ||
      item.trashedAt || item.driveTrashed || !item.remoteId || !item.remoteHash ||
      !thumb || !Number.isSafeInteger(thumb.size) || thumb.size < 4 || thumb.size > 131072 ||
      !/^[a-f0-9]{64}$/.test(thumb.sha256)) return null;
  return JSON.stringify([item.key,item.accountId,item.remoteId,item.remoteHash,item.size,item.mimeType,
    versionFor(item),thumb.remoteId,thumb.remoteHash,thumb.size,thumb.sha256]);
}
/** Reuse only exact, verified private JPEG bytes; old or corrupt receipts
 * fall through to the existing authenticated route. No new persistent store. */
export async function reusableDrimeOfflinePreview(item:OfflineMedia,receipt:StoredEntry|undefined,urls:ReadonlySet<string>,cache:Pick<Cache,'match'>,baseHref:string):Promise<Response|null>{
  const drime=item as RetainedDrimePhoto;
  if(!drimeCopyIdentity(drime)||!receipt||receipt.bytes!==drime.drimeThumbnail!.size||
      !isPreparedOfflineReceipt(item,'thumbnail',receipt,urls,baseHref))return null;
  try{return await verifiedPreparedPhotoResponse(await cache.match(receipt.url),receipt.bytes,drime.drimeThumbnail) ?? null;}catch{return null;}
}
/** Google retention proof is issued only by the authenticated thumbnail route
 * after its existing provider metadata response confirms the catalog revision.
 * No extra request or SQL read. Missing/legacy proof is display-only. */
export function googleThumbnailProof(item:RetainedDrimePhoto):string|null {
  if ((item.storageProvider!==undefined&&item.storageProvider!=='google-drive')||
      item.key.startsWith('drime:')||item.accountId==='drime:primary'||!item.accountId||
      !item.remoteId||!item.driveModifiedAt||!/^(image|video)\//.test(item.mimeType)||
      item.trashedAt||item.driveTrashed) return null;
  return encodeURIComponent(JSON.stringify([item.key,item.accountId,item.remoteId,item.driveModifiedAt]));
}
type RetentionCandidate=QueuedRetentionCandidate<RetainedDrimePhoto>;
const retentionQueue=createThumbnailRetentionQueue<RetainedDrimePhoto>(()=>copyEpoch,(batch,retry)=>retainVerifiedDrimeThumbnails(batch,undefined,retry));
export function offerVerifiedDrimeThumbnail(item:RetainedDrimePhoto,blob:Blob,current:()=>boolean):void {
  if(blob.size===item.drimeThumbnail?.size)offerBoundedPreview(item,blob,current,drimeCopyIdentity(item));
}
export function offerVerifiedGoogleThumbnail(item:RetainedDrimePhoto,blob:Blob,proof:string,current:()=>boolean):void {
  if(googleThumbnailProof(item)===proof)offerBoundedPreview(item,blob,current,proof,{googleProof:proof});
}
export function offerGeneratedDrimePreview(item:RetainedDrimePhoto,blob:Blob,current:()=>boolean):void {
  const proof=gridRetentionIdentity(item);
  if(proof)offerBoundedPreview(item,blob,current,proof,{gridProof:proof});
}
function offerBoundedPreview(item:RetainedDrimePhoto,blob:Blob,current:()=>boolean,identity:string|null,proof?:Pick<RetentionCandidate,'googleProof'|'gridProof'>):void {
  retentionQueue.offer(identity,{item,blob,current,epoch:copyEpoch,...proof});
}
let retainedInventory:{until:number;epoch:number;quota:number;copies:Map<string,number>}|undefined;
async function retainedNativeInventory(quota:number){
  if(retainedInventory&&retainedInventory.epoch===copyEpoch&&retainedInventory.quota===quota&&retainedInventory.until>Date.now())return retainedInventory.copies;
  const epoch=copyEpoch,port=await import('./native-photo-port');
  await port.alignNativePhotoQuota(quota);
  const copies=new Map(await port.loadNativePhotoInventory()??[]);
  retainedInventory={until:Date.now()+60000,epoch,quota,copies};
  return copies;
}
export async function retainVerifiedDrimeThumbnails(batch: readonly RetentionCandidate[], onBusy?:()=>void, onRetry?:(candidate:RetentionCandidate)=>void): Promise<number> {
  if (!batch.length) return 0;
  if (writes && !onRetry) { onBusy?.(); return 0; }
  const retain = async () => {
    const settings = await offlineSettings();
    if (!settings.enabled) return 0;
    const snapshot = await loadOfflineCatalogVersion<OfflineSnapshot<unknown,RetainedDrimePhoto>>();
    if (!snapshot?.etag || !snapshot.etag.startsWith('"hn-catalog-')) {batch.forEach(candidate=>onRetry?.(candidate));return 0;}
    const records = new Map(snapshot.data.items.map(item => [item.key,item]));
    const nativeWriter=hasConfirmedPhotoWriter();
    const inventory=nativeWriter?{all:[],cachedUrls:new Set<string>()}:await readBrowserPhotoInventory();
    const nativeCopies=nativeWriter?await retainedNativeInventory(settings.maxBytes):new Map<string,number>();
    const cachedUrls = new Set(inventory.cachedUrls);
    const entries = new Map(inventory.all.map(entry=>[entry.id,entry]));
    const cache = nativeWriter?null:await caches.open(CACHE);
    let bytes = inventory.all.reduce((sum,entry)=>sum+accountedOfflineReceiptBytes(entry,cachedUrls,location.href),0);
    let saved = 0;
    for (const candidate of batch.slice(0,RETENTION_BATCH)) {
      const {item,blob,current,epoch,googleProof,gridProof}=candidate;
      try {
      const stillCurrent = () => epoch === copyEpoch && current();
      if (!stillCurrent()) continue;
      const expected = records.get(item.key);
      const identity = gridProof ? gridRetentionIdentity(item) : googleProof ? googleThumbnailProof(item) : drimeCopyIdentity(item);
      if (!expected || !identity || (gridProof ? gridProof!==identity||gridRetentionIdentity(expected)!==identity : googleProof ? googleProof!==identity||googleThumbnailProof(expected)!==identity : drimeCopyIdentity(expected)!==identity) ||
          blob.type !== 'image/jpeg' || (gridProof||googleProof ? blob.size<4||blob.size>131072 : blob.size !== item.drimeThumbnail!.size)) continue;
      const grid=gridProof?drimeGridReceipt(item):null;
      const id=grid?.id??idFor(item,'thumbnail'),url=grid?.url??offlinePhotoUrl(item,'thumbnail');
      const old = entries.get(id);
      const nativeItem=nativeWriter?(grid?await nativeGridThumbnailRecord(item):item):null;
      const nativeKey=nativeItem?nativePhotoKey(nativeItem,'thumbnail'):null;
      if(nativeKey&&nativeCopies.has(nativeKey))continue;
      if (!nativeKey&&!grid&&isPreparedOfflineReceipt(item,'thumbnail',old,cachedUrls,location.href)) continue;
      const priorBytes = accountedOfflineReceiptBytes(old,cachedUrls,location.href);
      if (!nativeKey&&bytes-priorBytes+blob.size > settings.maxBytes) continue;
      const body = new Uint8Array(await blob.arrayBuffer());
      if (body[0]!==255 || body[1]!==216 || body.at(-2)!==255 || body.at(-1)!==217) continue;
      let gridSha256:string|undefined;
      if (grid||!googleProof) {
        const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',body)),b=>b.toString(16).padStart(2,'0')).join('');
        if(grid)gridSha256=sha;
        else if (sha !== item.drimeThumbnail!.sha256) continue;
      }
      if (!stillCurrent()) continue;
      if(nativeKey&&nativeItem){
        if(await (await import('./native-photo-port')).saveNewNativePhoto(nativeItem,'thumbnail',blob,new AbortController().signal)){
          nativeCopies.set(nativeKey,blob.size);saved++;inventoryGeneration++;
        }else if(stillCurrent())onRetry?.(candidate);
        continue;
      }
      if(!cache){onRetry?.(candidate);continue;}
      const capacity = await getOriginWriteCapacity(blob.size);
      if (capacity.reason === 'origin-quota' || !stillCurrent()) continue;
      const previous = old?.url === url ? await cache.match(url) : undefined;
      const receipt: StoredEntry = {id,url,version:grid?.version??versionFor(item),bytes:blob.size,verifiedAt:new Date().toISOString(),...(gridSha256?{gridSha256}:{})};
      if (!stillCurrent()) continue;
      const committed = await storeOfflineCacheCopyWithRollback(cache,url,
        new Response(blob,{headers:{'content-type':'image/jpeg','cache-control':'private, max-age=31536000'}}),
        previous,async()=>{
          if (!stillCurrent()) throw Error('offline_retention_cancelled');
          await setRecord('files',receipt);
        },new AbortController().signal);
      if (!committed) continue;
      entries.set(id,receipt); cachedUrls.add(new URL(url,location.href).href);
      bytes += blob.size-priorBytes; saved++; inventoryGeneration++;
      } catch(error) {
        if(!onRetry)throw error;
        // A single failed receipt cannot prevent the rest of this batch.
        // Revocation and quota are not transient capacity failures.
        if(epoch===copyEpoch&&current()&&!(error instanceof Error&&/quota|storage.*full/i.test(error.message+' '+error.name)))onRetry(candidate);
      }
    }
    return saved;
  };
  // Scheduled work waits its turn using the same existing writer and lock.
  // The direct helper retains its original nonblocking contract.
  if(onRetry)return serializeOfflineWrite(retain);
  writes++;
  const task = navigator.locks
    ? navigator.locks.request(writeLock,{ifAvailable:true},lock=>{if(lock)return retain();onBusy?.();return 0;})
    : retain();
  writeTail = task.catch(()=>{});
  try { return await task; } finally { writes--; }
}

/** Shared provider handoff stays in the existing offline engine chunk, not
 * the initial React bundle. No dependency on React or another feature. */
export function googleRetentionProof(item:RetainedDrimePhoto,live:RetainedDrimePhoto|undefined,eligible:boolean):string|null{
  if(!eligible||!live||navigator.onLine===false)return null;
  const proof=googleThumbnailProof(item);
  return proof&&googleThumbnailProof(live)===proof?proof:null;
}
export function subscribeThumbnailRetention(src:string,item:RetainedDrimePhoto,memory:RetentionMemory,proof:RetentionMemoryProof|string):(()=>void)|undefined{
  return subscribeRetentionHandoff(src,item,memory,proof,()=>copyEpoch,offerVerifiedGoogleThumbnail,offerVerifiedDrimeThumbnail,verifyPhotoSource);
}
