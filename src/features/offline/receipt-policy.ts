export const PHOTO_CACHE_NAME = 'hn-cloud-private-photos-v1';
export interface OfflineMedia {
  key: string;
  mimeType: string;
  driveModifiedAt?: string | null;
  uploadedAt: string;
  trashedAt?: string | null;
  driveTrashed?: boolean;
}
// Shared, storage-independent photo read contract for web and Android.
export type LocalPhotoKind = 'thumbnail' | 'preview';
export type NativePhotoReadOptions={signal?:AbortSignal;priority?:()=>number;speculative?:boolean};
export interface LocalPhotoRecord {
  key: string;
  accountId: string;
  mimeType: string;
  uploadedAt: string;
  driveModifiedAt?: string | null;
  trashedAt?: string | null;
  driveTrashed?: boolean;
}

export type LocalPhotoAccess =
  | { mode: 'authenticated'; sessionConfirmed: true; catalogItem: LocalPhotoRecord }
  | { mode: 'offline'; offlineOptIn: true };

/** Only verified server-deletion receipts may use this account-bound path. */
export interface ConfirmedDeletedOfflineMedia extends OfflineMedia {
  accountId: string;
}
export type StoredEntry = { id: string; url: string; version: string; bytes: number; verifiedAt: string; gridSha256?: string };
export const MAX_RESPONSE = 15 * 1024 * 1024; // Reject unexpected originals and huge bodies.

export function offlinePhotoUrl(item: OfflineMedia, kind: 'thumbnail' | 'preview') {
  const base = '/api/media/' + encodeURIComponent(item.key) + '/' + kind;
  if (kind === 'thumbnail') return base;
  return base + '?v=' + encodeURIComponent(item.driveModifiedAt || item.uploadedAt || '1');
}
export function idFor(item: OfflineMedia, kind: 'thumbnail' | 'preview') {
  return kind + ':' + item.key;
}
export function versionFor(item: OfflineMedia) {
  return item.driveModifiedAt || item.uploadedAt || '1';
}

export function sameLocalPhotoVersion(a: LocalPhotoRecord, b: LocalPhotoRecord): boolean {
  return a.key === b.key &&
    a.accountId === b.accountId &&
    a.mimeType === b.mimeType &&
    versionFor(a) === versionFor(b);
}

export function isVisiblePhoto(record: LocalPhotoRecord): boolean {
  return typeof record?.key === 'string' && record.key.length > 0 &&
    typeof record.accountId === 'string' && record.accountId.length > 0 &&
    record.mimeType?.startsWith('image/') === true &&
    !record.trashedAt && !record.driveTrashed;
}

export function isVisibleThumbnailMedia(record:LocalPhotoRecord,kind:LocalPhotoKind):boolean {
  return isVisiblePhoto(record) || (kind==='thumbnail' && typeof record?.key==='string' && !!record.key && typeof record.accountId==='string' && !!record.accountId &&
    record.mimeType?.startsWith('video/')===true && !record.trashedAt && !record.driveTrashed);
}

/** A generated local gallery image is display-only, never an official
 * thumbnail/preview receipt. Its copy shares the existing private store and
 * quota but is identified by the exact authenticated original revision. */
type GridOriginal = OfflineMedia & {accountId?:string;storageProvider?:string;remoteId?:string;remoteHash?:string;size?:number;sha256Checksum?:string;trashedAt?:string|null;driveTrashed?:boolean};
export function drimeGridReceipt(item:GridOriginal) {
  if(item.storageProvider!=='drime'||item.accountId!=='drime:primary'||!item.key.startsWith('drime:')||
     !/^(image|video)\//.test(item.mimeType)||item.trashedAt||item.driveTrashed||
     !/^[1-9][0-9]{0,15}$/.test(item.remoteId||'')||!Number.isSafeInteger(Number(item.remoteId))||
     !/^[A-Za-z0-9_-]{1,512}$/.test(item.remoteHash||'')||!Number.isSafeInteger(item.size)||Number(item.size)<=0)return null;
  return {id:'grid-preview:'+item.key,url:'/__hn_private_grid_preview/'+encodeURIComponent(item.key),
    version:JSON.stringify([item.accountId,item.remoteId,item.remoteHash,item.size,item.mimeType,versionFor(item),item.sha256Checksum||''])};
}
export function gridRetentionIdentity(item:GridOriginal):string|null {
  const receipt=drimeGridReceipt(item);
  return receipt?JSON.stringify([receipt.id,receipt.version]):null;
}
/** Native physical identity for a derived display thumbnail. A separate key
 * namespace and original fingerprint prevent it from counting as an official
 * provider thumbnail. No schema change or second physical store. */
export async function nativeGridThumbnailRecord(item:GridOriginal):Promise<LocalPhotoRecord|null>{
  const proof=gridRetentionIdentity(item);
  if(!proof)return null;
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof));
  const key='grid-preview:'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  return {key,accountId:item.accountId!,mimeType:'image/jpeg',uploadedAt:'grid-v1'};
}
export function matchingDrimeGridReceipt(item:GridOriginal,entry:StoredEntry|undefined):entry is StoredEntry & {gridSha256:string} {
  const expected=drimeGridReceipt(item);
  return !!expected&&!!entry&&entry.id===expected.id&&entry.url===expected.url&&entry.version===expected.version&&
    Number.isSafeInteger(entry.bytes)&&entry.bytes>=4&&entry.bytes<=131072&&/^[a-f0-9]{64}$/.test(entry.gridSha256||'');
}

/**
 * Single definition of "prepared": writer, progress counters and automatic
 * sync must agree. Cache presence alone does NOT verify a legacy zero-byte or
 * oversized receipt. The gallery's existing read-only viewer validates bytes
 * and account authorization separately.
 */
/**
 * Budget only the receipts whose physical Cache Storage copy is still present.
 * Browser eviction can leave IndexedDB receipts without bodies for days.
 * Missing/malformed receipts are *not* proof of physical occupancy; unknown
 * orphan cache entries remain subject to the browser's own storage quota.
 * No cache deletion, mutation or extra cache scan is performed.
 */
export function accountedOfflineReceiptBytes(
  receipt: Pick<StoredEntry, 'url' | 'bytes'> | undefined,
  cachedUrls: ReadonlySet<string>,
  baseHref: string,
): number {
  if (!receipt || typeof receipt.url !== 'string' ||
      !Number.isSafeInteger(receipt.bytes) ||
      receipt.bytes < 1 || receipt.bytes > MAX_RESPONSE) return 0;
  try {
    return cachedUrls.has(new URL(receipt.url, baseHref).href) ? receipt.bytes : 0;
  } catch {
    return 0;
  }
}

export function isPreparedOfflineReceipt(
  item: OfflineMedia,
  kind: 'thumbnail' | 'preview',
  receipt: StoredEntry | undefined,
  cachedUrls: ReadonlySet<string>,
  baseHref: string,
): boolean {
  return Boolean(receipt &&
    receipt.id === idFor(item, kind) &&
    receipt.version === versionFor(item) &&
    receipt.url === offlinePhotoUrl(item, kind) &&
    accountedOfflineReceiptBytes(receipt, cachedUrls, baseHref) > 0);
}
/** Stable catalog-version signature; no remote keys/files or private names
 * are persisted in the checkpoint itself. This is a display-only match gate.
 */
export function offlineCatalogSignature(items: readonly OfflineMedia[]): string {
  const descriptors = items.filter(item => item.mimeType.startsWith('image/'))
    .map(item => JSON.stringify([item.key, item.mimeType, versionFor(item)])).sort();
  let first = 2166136261, second = 3339675911;
  for (const descriptor of descriptors) {
    for (let i = 0; i < descriptor.length; i++) {
      const code = descriptor.charCodeAt(i);
      first = Math.imul(first ^ code, 16777619) >>> 0;
      second = Math.imul(second ^ (code + 17), 2246822519) >>> 0;
    }
    first = Math.imul(first ^ 255, 16777619) >>> 0;
    second = Math.imul(second ^ 127, 2246822519) >>> 0;
  }
  return descriptors.length + ':' + first.toString(16).padStart(8,'0') +
    ':' + second.toString(16).padStart(8,'0');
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
  const wanted = new Map<string, { url: string; version: string }>();
  let photoCount = 0;
  for (const item of items) {
    if (!/^(image|video)\//.test(item.mimeType)) continue;
    if(item.mimeType.startsWith('image/'))photoCount++;
    const grid=drimeGridReceipt(item);if(grid)wanted.set(grid.id,grid);
    for (const kind of ['thumbnail', 'preview'] as const) {
      if(kind==='preview'&&!item.mimeType.startsWith('image/'))continue;
      wanted.set(idFor(item, kind), {url:offlinePhotoUrl(item, kind),version:versionFor(item)});
    }
  }
  const superseded = receipts.filter(entry => {
    const target = wanted.get(entry.id);
    return target !== undefined &&
      (target.url !== entry.url || target.version !== entry.version);
  });
  // Remote deletion must be positively confirmed AND tied to the exact
  // account/version previously authorized in this device's saved snapshot.
  // A missing snapshot item is not an authorization to remove cached bytes.
  const saved = new Map(confirmed?.savedItems.map(item => [item.key, item]) ?? []);
  const confirmedPaths = new Map<string, {url: string; version: string}>();
  for (const item of confirmed?.deleted ?? []) {
    const local = saved.get(item.key);
    if (!item.key || !item.accountId || !/^(image|video)\//.test(item.mimeType) ||
        !local || local.accountId !== item.accountId ||
        local.mimeType !== item.mimeType || versionFor(local) !== versionFor(item)) continue;
    const grid=drimeGridReceipt(local);if(grid)confirmedPaths.set(grid.id,grid);
    for (const kind of ['thumbnail', 'preview'] as const) {
      if(kind==='preview'&&!item.mimeType.startsWith('image/'))continue;
      confirmedPaths.set(idFor(item, kind), {url: offlinePhotoUrl(item, kind), version: versionFor(item)});
    }
  }
  const confirmedDeleted = receipts.filter(entry => {
    const target = confirmedPaths.get(entry.id);
    return target !== undefined && entry.url === target.url && entry.version === target.version;
  });
  return {hold: photoCount === 0 && receipts.length > 0, superseded, confirmedDeleted};
}

