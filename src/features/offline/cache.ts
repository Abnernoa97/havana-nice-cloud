/**
 * HAVANA CLOUD — safe local-first photo cache read contract.
 *
 * Used by the gallery through local-first-thumbnails.ts. The Service Worker
 * is a separate browser runtime and is audited separately.
 * Reads EXISTING Smart Offline Sync receipts and Cache Storage; no new cache.
 *
 * IMPORTANT: metadata/catalog access is not an authentication substitute.
 * Online callers must only supply a record from a server-authenticated catalog
 * after establishing valid session status. Offline callers use the previously
 * authorized opt-in snapshot saved on this same device.
 */

import { DATABASE, CACHE, MAX_RESPONSE, idFor, versionFor, offlinePhotoUrl, offlineCopyEpoch } from './engine';
import { drimeGridReceipt, matchingDrimeGridReceipt } from './receipt-policy';
import { readBoundedImageBlob, verifyPhotoSource } from './photo-source-validation';

// Reuse the canonical writer's schema and identity, rather than maintaining
// a second set of copy-pasted constants that could drift after an update.
export const LOCAL_FIRST_DB = DATABASE;
export const LOCAL_FIRST_CACHE = CACHE;
export const LOCAL_FIRST_MAX_IMAGE_BYTES = MAX_RESPONSE;

export type LocalPhotoKind = 'thumbnail' | 'preview';
export interface LocalPhotoRecord {
  key: string;
  accountId: string;
  mimeType: string;
  uploadedAt: string;
  driveModifiedAt?: string | null;
  trashedAt?: string | null;
  driveTrashed?: boolean;
  storageProvider?: string;
  drimeThumbnail?: { size: number; sha256: string };
}

export type LocalPhotoAccess =
  | { mode: 'authenticated'; sessionConfirmed: true; catalogItem: LocalPhotoRecord }
  | { mode: 'offline'; offlineOptIn: true };

export interface LocalPhotoReceipt {
  id: string;
  url: string;
  version: string;
  bytes: number;
  verifiedAt: string;
  gridSha256?:string;
}

export interface LocalPhotoSettings {
  enabled: boolean;
  autoWifi?: boolean;
}

export interface LocalPhotoSnapshot {
  data: { items: LocalPhotoRecord[] };
  etag?: string;
}

export interface LocalCacheReadPorts {
  readSettings(): Promise<LocalPhotoSettings | undefined>;
  readSnapshot(): Promise<LocalPhotoSnapshot | undefined>;
  findSnapshotItem?(snapshot: LocalPhotoSnapshot | undefined, key: string): LocalPhotoRecord | undefined;
  readReceipt(id: string): Promise<LocalPhotoReceipt | undefined>;
  readNativeThumbnail?(item: LocalPhotoRecord, bytes: number): Promise<Response | undefined>;
  matchPhoto(url: string, item?: LocalPhotoRecord, kind?: LocalPhotoKind, bytes?: number, authenticated?: boolean, autoWifi?: boolean): Promise<Response | undefined>;
}

/** For the existing immutable, coalesced gallery manifest only. An index
 * belongs to one snapshot object and array, never to a catalog revision string.
 * Preserve Array.find's first-match rule; malformed arrays take the old path.
 * Weak ownership does not extend the lifetime of a snapshot or cache bytes. */
export function createLocalPhotoSnapshotLookup() {
  const indexes = new WeakMap<LocalPhotoSnapshot, {items: LocalPhotoRecord[]; size: number; byKey: Map<string, LocalPhotoRecord> | null}>();
  return (snapshot: LocalPhotoSnapshot | undefined, key: string): LocalPhotoRecord | undefined => {
    const items = snapshot?.data?.items;
    if (!snapshot || !Array.isArray(items) || items.length < 128) return items?.find(x => x.key === key);
    let index = indexes.get(snapshot);
    if (!index || index.items !== items || index.size !== items.length) {
      const byKey = new Map<string, LocalPhotoRecord>();
      let valid = true;
      for (const item of items) {
        const itemKey = item?.key;
        if (typeof itemKey !== 'string') { valid = false; break; }
        if (!byKey.has(itemKey)) byKey.set(itemKey, item);
      }
      index = {items, size: items.length, byKey: valid ? byKey : null};
      indexes.set(snapshot, index);
    }
    return index.byKey ? index.byKey.get(key) : items.find(x => x.key === key);
  };
}

export type LocalPhotoLookup =
  | { status: 'hit'; response: Response; expectedBytes: number }
  | { status: 'unauthorized' | 'unsupported' | 'not-prepared' | 'stale' | 'missing' | 'unavailable' };

// Public compatibility names for callers/tests, but all computations now
// use exactly the same implementations as the offline download writer.
export const localPhotoVersion = versionFor;
export const localPhotoReceiptId = idFor;
export const localPhotoUrl = offlinePhotoUrl;

export function sameLocalPhotoVersion(a: LocalPhotoRecord, b: LocalPhotoRecord): boolean {
  return a.key === b.key &&
    a.accountId === b.accountId &&
    a.mimeType === b.mimeType &&
    localPhotoVersion(a) === localPhotoVersion(b);
}

function isVisiblePhoto(record: LocalPhotoRecord): boolean {
  return typeof record.key === 'string' && record.key.length > 0 &&
    typeof record.accountId === 'string' && record.accountId.length > 0 &&
    record.mimeType?.startsWith('image/') === true &&
    !record.trashedAt;
}

/**
 * Purely read-only.
 * No fetch(), no IndexedDB writes, no CacheStorage puts/deletes.
 *
 * A CacheStorage hit on a stable thumbnail URL is NEVER enough: its receipt
 * must match this exact record's verified Drive version and media key, and the
 * record must belong to an authenticated online catalog OR to the explicit
 * verified local offline snapshot. This protects against stale photo reuse.
 *
 * It does NOT check current server authentication; Phase 03 must arrange that.
 * A server 401/403/404 MUST NOT be replaced with this response.
 */
export async function readVerifiedLocalPhoto(
  item: LocalPhotoRecord,
  kind: LocalPhotoKind,
  access: LocalPhotoAccess,
  ports: LocalCacheReadPorts = browserLocalCachePorts,
): Promise<LocalPhotoLookup> {
  if (!isVisiblePhoto(item)) return { status: 'unsupported' };
  if (kind !== 'thumbnail' && kind !== 'preview') return { status: 'unsupported' };

  if (access.mode === 'authenticated') {
    if (access.sessionConfirmed !== true ||
        !isVisiblePhoto(access.catalogItem) ||
        !sameLocalPhotoVersion(item, access.catalogItem)) {
      return { status: 'unauthorized' };
    }
  } else if (access.mode !== 'offline' || access.offlineOptIn !== true) {
    return { status: 'unauthorized' };
  }

  try {
    const settings = await ports.readSettings();
    if (settings?.enabled !== true) return { status: 'not-prepared' };

    // A receipt has no accountId in the original offline schema. The saved
    // catalog supplies its account binding without changing/migrating legacy
    // receipts. Require this match in BOTH modes before trusting cached bytes.
    const snapshot = await ports.readSnapshot();
    const verified = ports.findSnapshotItem
      ? ports.findSnapshotItem(snapshot, item.key)
      : snapshot?.data?.items?.find(x => x.key === item.key);
    if (!verified || !isVisiblePhoto(verified) || !sameLocalPhotoVersion(item, verified)) {
      return { status: 'unauthorized' };
    }

    const receipt = await ports.readReceipt(localPhotoReceiptId(item, kind));
    if (!receipt) {
      const expected = verified.drimeThumbnail;
      const live = access.mode === 'authenticated' ? access.catalogItem : verified;
      if (kind !== 'thumbnail' || !ports.readNativeThumbnail || !snapshot?.etag?.startsWith('"hn-catalog-') ||
          verified.storageProvider !== 'drime' || verified.accountId !== 'drime:primary' ||
          !verified.key.startsWith('drime:') || item.driveTrashed || live.driveTrashed || verified.driveTrashed ||
          !expected || !Number.isSafeInteger(expected.size) || expected.size < 4 || expected.size > 131072 ||
          !/^[a-f0-9]{64}$/.test(expected.sha256) || live.drimeThumbnail?.sha256 !== expected.sha256 ||
          live.drimeThumbnail.size !== expected.size) return { status: 'not-prepared' };
      const epoch = offlineCopyEpoch();
      const native = await ports.readNativeThumbnail(verified, expected.size);
      if (!native?.ok) return { status: 'not-prepared' };
      const blob = await readBoundedImageBlob(native, expected.size);
      if (!await verifyPhotoSource(blob, expected) || epoch !== offlineCopyEpoch()) return { status: 'stale' };
      return { status: 'hit', response: new Response(blob), expectedBytes: expected.size };
    }
    if (receipt.id !== localPhotoReceiptId(item, kind) ||
        receipt.url !== localPhotoUrl(item, kind) ||
        receipt.version !== localPhotoVersion(item) ||
        !Number.isSafeInteger(receipt.bytes) ||
        receipt.bytes < 1 ||
        receipt.bytes > LOCAL_FIRST_MAX_IMAGE_BYTES) {
      return { status: 'stale' };
    }

    const response = await ports.matchPhoto(receipt.url, item, kind, receipt.bytes, access.mode === 'authenticated', settings.autoWifi === true);
    if (!response) return { status: 'missing' };
    const mimeType = response.headers.get('content-type')?.toLowerCase() ?? '';
    const length = Number(response.headers.get('content-length') || 0);
    if (!response.ok || !mimeType.startsWith('image/') ||
        (length > 0 && length !== receipt.bytes)) {
      return { status: 'stale' };
    }
    return { status: 'hit', response, expectedBytes: receipt.bytes };
  } catch {
    // The user still has the normal online gallery path. Never evict a valid
    // response or delete an IDB entry because one read failed.
    return { status: 'unavailable' };
  }
}

// Read ONLY from an already-existing IndexedDB (never create schema on lookup).
function fromExistingOfflineDb<T>(store: 'meta' | 'files', key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { resolve(undefined); return; }
    const open = indexedDB.open(LOCAL_FIRST_DB);
    open.onupgradeneeded = () => {
      // Missing store? Do not create an empty "offline" DB just by viewing.
      open.transaction?.abort();
    };
    open.onerror = () => reject(open.error ?? Error('offline_open_failed'));
    open.onblocked = () => reject(Error('offline_db_blocked'));
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (!db.objectStoreNames.contains(store)) {
          db.close();
          resolve(undefined);
          return;
        }
        const request = db.transaction(store, 'readonly').objectStore(store).get(key);
        request.onsuccess = () => { db.close(); resolve(request.result as T | undefined); };
        request.onerror = () => { db.close(); reject(request.error ?? Error('offline_read_failed')); };
      } catch (error) {
        db.close();
        reject(error);
      }
    };
  });
}

export const browserLocalCachePorts: LocalCacheReadPorts = {
  readSettings: () => fromExistingOfflineDb<LocalPhotoSettings>('meta','settings'),
  readSnapshot: () => fromExistingOfflineDb<LocalPhotoSnapshot>('meta','catalog'),
  readReceipt: id => fromExistingOfflineDb<LocalPhotoReceipt>('files', id),
  matchPhoto: async url => {
    if (typeof caches === 'undefined') return undefined;
    return (await caches.open(LOCAL_FIRST_CACHE)).match(url);
  },
};


/** The generated preview reader uses only the existing private ports.
 * It never claims an official receipt or reaches the provider. */
export async function readGeneratedDrimePreview(item:LocalPhotoRecord,current:()=>boolean,ports:LocalCacheReadPorts=browserLocalCachePorts):Promise<Blob|null>{
  const grid=drimeGridReceipt(item),epoch=offlineCopyEpoch();
  const valid=()=>epoch===offlineCopyEpoch()&&current()&&navigator.onLine!==false;
  if(!grid||!valid())return null;
  try{
    const receipt=await ports.readReceipt(grid.id);
    if(!valid()||!matchingDrimeGridReceipt(item,receipt))return null;
    if(!(await ports.readSettings())?.enabled||!valid())return null;
    const snapshot=await ports.readSnapshot();
    if(!valid()||!snapshot?.etag?.startsWith('"hn-catalog-'))return null;
    const saved=ports.findSnapshotItem?ports.findSnapshotItem(snapshot,item.key):snapshot.data.items.find(record=>record.key===item.key);
    if(!saved||drimeGridReceipt(saved)?.version!==grid.version)return null;
    const response=await ports.matchPhoto(grid.url);
    if(!valid()||!response?.ok||response.headers.get('content-type')!=='image/jpeg')return null;
    const blob=await readBoundedImageBlob(response,131072);
    if(!await verifyPhotoSource(blob,{size:receipt.bytes,sha256:receipt.gridSha256})||!valid())return null;
    return blob;
  }catch{return null;}
}