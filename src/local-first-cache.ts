/**
 * HAVANA CLOUD 3 — Phase 02: safe local-first photo cache read contract.
 *
 * This is deliberately NOT wired into the gallery or Service Worker yet.
 * It reads the EXISTING Smart Offline Sync IndexedDB receipts and Cache Storage
 * entries without creating another cache, downloading media or altering files.
 * Phase 03 will integrate the contract with authenticated page/SW requests.
 *
 * IMPORTANT: metadata/catalog access is not an authentication substitute.
 * Online callers must only supply a record from a server-authenticated catalog
 * after establishing valid session status. Offline callers use the previously
 * authorized opt-in snapshot saved on this same device.
 */

export const LOCAL_FIRST_DB = 'hn-cloud-private-offline-v1';
export const LOCAL_FIRST_CACHE = 'hn-cloud-private-photos-v1';
export const LOCAL_FIRST_MAX_IMAGE_BYTES = 15 * 1024 * 1024;

export type LocalPhotoKind = 'thumbnail' | 'preview';
export interface LocalPhotoRecord {
  key: string;
  accountId: string;
  mimeType: string;
  uploadedAt: string;
  driveModifiedAt?: string | null;
  trashedAt?: string | null;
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
}

export interface LocalPhotoSettings {
  enabled: boolean;
}

export interface LocalPhotoSnapshot {
  data: { items: LocalPhotoRecord[] };
  etag?: string;
}

export interface LocalCacheReadPorts {
  readSettings(): Promise<LocalPhotoSettings | undefined>;
  readSnapshot(): Promise<LocalPhotoSnapshot | undefined>;
  readReceipt(id: string): Promise<LocalPhotoReceipt | undefined>;
  matchPhoto(url: string): Promise<Response | undefined>;
}

export type LocalPhotoLookup =
  | { status: 'hit'; response: Response }
  | { status: 'unauthorized' | 'unsupported' | 'not-prepared' | 'stale' | 'missing' | 'unavailable' };

export function localPhotoVersion(item: LocalPhotoRecord): string {
  return item.driveModifiedAt || item.uploadedAt || '1';
}

export function localPhotoReceiptId(item: LocalPhotoRecord, kind: LocalPhotoKind): string {
  return kind + ':' + item.key;
}

/** Must match src/offline.ts offlinePhotoUrl() byte-for-byte. */
export function localPhotoUrl(item: LocalPhotoRecord, kind: LocalPhotoKind): string {
  const base = '/api/media/' + encodeURIComponent(item.key) + '/' + kind;
  return kind === 'thumbnail' ? base
    : base + '?v=' + encodeURIComponent(localPhotoVersion(item));
}

export function sameLocalPhotoVersion(a: LocalPhotoRecord, b: LocalPhotoRecord): boolean {
  return a.key === b.key &&
    a.accountId === b.accountId &&
    a.mimeType === b.mimeType &&
    localPhotoVersion(a) === localPhotoVersion(b);
}

/**
 * The gallery may verify hundreds of nearby thumbnails against one saved
 * offline snapshot. Build a first-record-wins lookup once per snapshot so
 * every thumbnail does not scan the entire catalog again.
 *
 * Weak keys let snapshots and their indexes be garbage-collected together.
 * We intentionally preserve Array.find()'s FIRST duplicate-key semantics:
 * a later duplicate must never override the original account/version check.
 * This index is metadata-only and performs no cache read or write.
 */
const verifiedSnapshotIndexes = new WeakMap<
  LocalPhotoSnapshot,
  { items: LocalPhotoRecord[]; byKey: Map<string, LocalPhotoRecord> }
>();

function verifiedSnapshotRecord(
  snapshot: LocalPhotoSnapshot | undefined,
  key: string,
): LocalPhotoRecord | undefined {
  if (!snapshot) return undefined;
  const items = snapshot.data.items;
  let index = verifiedSnapshotIndexes.get(snapshot);
  // A replacement of data.items on the same wrapper object is not allowed
  // to reuse old authorization metadata.
  if (!index || index.items !== items) {
    const byKey = new Map<string, LocalPhotoRecord>();
    for (const record of items) {
      if (!byKey.has(record.key)) byKey.set(record.key, record);
    }
    index = { items, byKey };
    verifiedSnapshotIndexes.set(snapshot, index);
  }
  return index.byKey.get(key);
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
    const verified = verifiedSnapshotRecord(snapshot, item.key);
    if (!verified || !isVisiblePhoto(verified) || !sameLocalPhotoVersion(item, verified)) {
      return { status: 'unauthorized' };
    }

    const receipt = await ports.readReceipt(localPhotoReceiptId(item, kind));
    if (!receipt) return { status: 'not-prepared' };
    if (receipt.id !== localPhotoReceiptId(item, kind) ||
        receipt.url !== localPhotoUrl(item, kind) ||
        receipt.version !== localPhotoVersion(item) ||
        !Number.isSafeInteger(receipt.bytes) ||
        receipt.bytes < 1 ||
        receipt.bytes > LOCAL_FIRST_MAX_IMAGE_BYTES) {
      return { status: 'stale' };
    }

    const response = await ports.matchPhoto(receipt.url);
    if (!response) return { status: 'missing' };
    const mimeType = response.headers.get('content-type')?.toLowerCase() ?? '';
    const length = Number(response.headers.get('content-length') || 0);
    if (!response.ok || !mimeType.startsWith('image/') ||
        (length > 0 && length !== receipt.bytes)) {
      return { status: 'stale' };
    }
    return { status: 'hit', response };
  } catch {
    // The user still has the normal online gallery path. Never evict a valid
    // response or delete an IDB entry because one read failed.
    return { status: 'unavailable' };
  }
}

/** Phase 02 defines the mutation policy without deleting user data.
 * Phase 07 will apply it only AFTER remotely confirmed operations, with
 * version-conditional cleanup and synchronization serialization.
 */
export type CatalogMutation =
  | { kind: 'sent-to-trash' | 'restored' | 'moved'; confirmed: true; item: LocalPhotoRecord }
  | { kind: 'permanently-deleted' | 'content-replaced'; confirmed: true; item: LocalPhotoRecord };
export interface LocalPhotoInvalidationPlan {
  hideFromMainGallery: boolean;
  removePreparedCopies: boolean;
  checkRemoteVersionBeforeRestore: boolean;
  receiptIds: string[];
  paths: string[];
  version: string;
}
export function planLocalPhotoInvalidation(change: CatalogMutation): LocalPhotoInvalidationPlan {
  const removed = change.kind === 'permanently-deleted' || change.kind === 'content-replaced';
  return {
    hideFromMainGallery: change.kind === 'sent-to-trash' || change.kind === 'permanently-deleted',
    removePreparedCopies: removed,
    checkRemoteVersionBeforeRestore: change.kind === 'restored',
    receiptIds: removed ? (['thumbnail','preview'] as const).map(kind => localPhotoReceiptId(change.item,kind)) : [],
    paths: removed ? (['thumbnail','preview'] as const).map(kind => localPhotoUrl(change.item,kind)) : [],
    version: localPhotoVersion(change.item),
  };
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
