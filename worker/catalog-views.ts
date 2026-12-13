/**
 * Pure catalog view projections. The Durable Object remains the only owner of
 * reads, repair writes, revision changes, and persistence.
 *
 * Keep the exact current HAVANA NICE CLOUD rules: deleted logical folders
 * restore visible files to root, but gdrive-* parents are not repaired while
 * Drive is syncing. Trashed items never enter the visible view.
 */
export interface CatalogMediaViewRecord {
  key: string;
  folderKey: string | null;
  uploadedAt: string;
  trashedAt?: string | null;
}

/** Return read-only repair *instructions*, never write or mutate records. */
export function projectVisibleCatalogMedia<T extends CatalogMediaViewRecord>(
  records: readonly T[],
  validFolderKeys: ReadonlySet<string>,
): { visible: T[]; repairRecords: T[] } {
  const repairRecords: T[] = [];
  const visible = records
    .filter((item) => !item.trashedAt)
    .map((item) => {
      if (
        item.folderKey &&
        !validFolderKeys.has(item.folderKey) &&
        !item.folderKey.startsWith('gdrive-')
      ) {
        const repaired: T = {
          ...item,
          folderKey: null,
        };
        repairRecords.push(repaired);
        return repaired;
      }
      return item;
    })
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));

  return { visible, repairRecords };
}

/** The existing Trash order is descending trash date, with blank dates last. */
export function projectTrashedCatalogMedia<T extends CatalogMediaViewRecord>(
  records: readonly T[],
): T[] {
  return records
    .filter((item) => Boolean(item.trashedAt))
    .sort((a, b) => (b.trashedAt ?? '').localeCompare(a.trashedAt ?? ''));
}

/**
 * Prepare the original media-prefix-keyed repair write set without touching
 * storage or mutating catalog records. Duplicate media keys retain the
 * original last-value-wins semantics and first-key insertion order.
 * The Durable Object alone owns 100-entry write batches and revision updates.
 */
export function projectCatalogRepairEntries<T extends { key: string }>(
  repairRecords: readonly T[],
  mediaPrefix: string,
): Array<[string, T]> {
  const repairs: Record<string, T> = {};
  for (const repaired of repairRecords) {
    repairs[`${mediaPrefix}${repaired.key}`] = repaired;
  }
  return Object.entries(repairs);
}

/**
 * Legacy upload registration merge, with no storage or Drive access.
 * Preserve the original truthy fallbacks (notably size=0 and blank names),
 * nullish folder/checksum rules, original identity and all unknown fields.
 * The Durable Object remains the sole owner of remote-id lookup, indexing,
 * cache invalidation, writes and catalog revision changes.
 */
export interface IdempotentMediaMergeRecord {
  name: string;
  size: number;
  mimeType: string;
  eventName: string;
  folderKey: string | null;
  source?: 'app' | 'google-drive';
  md5Checksum?: string | null;
  sha256Checksum?: string | null;
}

export function mergeIdempotentMediaRecord<T extends IdempotentMediaMergeRecord>(
  existing: T,
  incoming: T,
): T {
  return {
    ...existing,
    name: incoming.name || existing.name,
    size: incoming.size || existing.size,
    mimeType: incoming.mimeType || existing.mimeType,
    eventName: incoming.eventName || existing.eventName,
    folderKey: incoming.folderKey ?? existing.folderKey,
    source: existing.source ?? incoming.source ?? 'app',
    md5Checksum: incoming.md5Checksum ?? existing.md5Checksum ?? null,
    sha256Checksum: incoming.sha256Checksum ?? existing.sha256Checksum ?? null,
  };
}

/**
 * Pure compatibility lookup for media created before the remote-id index
 * existed. Inspect the storage iteration order without copying or modifying
 * the records; the original behavior is the *first* exact account/remote match
 * (including items currently in Trash).
 *
 * Only the Durable Object can read or repair the stored remote-id index.
 */
export function findLegacyMediaByRemoteId<T extends {
  accountId: string;
  remoteId: string;
}>(
  records: Iterable<T>,
  accountId: string,
  remoteId: string,
): T | null {
  for (const record of records) {
    if (record.accountId === accountId && record.remoteId === remoteId) {
      return record;
    }
  }
  return null;
}

/**
 * Preserve the existing Durable Object mutation cap: exact key de-duplication
 * before taking the first 500. Do not trim or filter, including blank keys.
 */
export function projectMediaMutationKeys(keys: readonly string[]): string[] {
  return [...new Set(keys)].slice(0, 500);
}

/** Pure trash update; the Durable Object still owns all storage writes. */
export function projectTrashedMediaRecord<T extends {
  folderKey: string | null;
  trashedAt?: string | null;
  driveTrashed?: boolean;
}>(
  record: T,
  trashedAt: string,
  clearFolderOnRestore: boolean,
): T {
  return {
    ...record,
    folderKey: clearFolderOnRestore ? null : record.folderKey,
    trashedAt,
    driveTrashed: false,
  };
}

/** Pure folder-only media move, retaining all legacy media metadata. */
export function projectMovedMediaRecord<T extends { folderKey: string | null }>(
  record: T,
  folderKey: string | null,
): T {
  return { ...record, folderKey };
}

/**
 * Exact write payload for new media and its remote-id index.
 * The Durable Object still decides when to persist and invalidate the cache.
 * Computed object keys intentionally preserve the old last-value-wins
 * behavior if a legacy key ever overlaps another stored key.
 */
export function projectMediaRegistrationWrites<T extends { key: string }>(
  record: T,
  mediaPrefix: string,
  remoteIndexKey: string,
): Record<string, T | string> {
  return {
    [`${mediaPrefix}${record.key}`]: record,
    [remoteIndexKey]: record.key,
  };
}

/**
 * Exact paired delete keys for an indexed media record. The Durable Object
 * continues to handle missing records with the original single-key delete.
 */
export function projectMediaIndexedDeleteKeys(
  storageKey: string,
  remoteIndexKey: string,
): string[] {
  return [storageKey, remoteIndexKey];
}

/** Provider namespaces are independent. Existing Google account/index keys are unchanged.
 * Drime account keys are assigned by the server, not supplied by a browser.
 * No storage access, migrations or network calls in these projections.
 */
export function isDrimeCatalogAccount(accountId: string): boolean {
  return /^drime:[a-z0-9][a-z0-9_-]{0,63}$/.test(accountId);
}
export function projectProviderRemoteIndexKey(accountId: string, remoteId: string, legacyPrefix: string): string {
  return isDrimeCatalogAccount(accountId)
    ? 'drime-remote-media:' + encodeURIComponent(accountId) + ':' + encodeURIComponent(remoteId)
    : legacyPrefix + accountId + ':' + remoteId;
}
export function validMediaProviderIdentity(record: {accountId: string; remoteId: string; storageProvider?: string; remoteHash?: string}): boolean {
  if (record.storageProvider === 'drime') {
    return isDrimeCatalogAccount(record.accountId) && /^[1-9][0-9]*$/.test(record.remoteId) &&
      Number.isSafeInteger(Number(record.remoteId)) && typeof record.remoteHash === 'string' && /^[A-Za-z0-9_-]{1,512}$/.test(record.remoteHash);
  }
  return (record.storageProvider === undefined || record.storageProvider === 'google-drive') && !record.accountId.startsWith('drime:');
}


/** Read-only migration diagnostics. Never choose a winner between duplicates. */
export function classifyGoogleRemoteIndex(
  record: { key: string; accountId: string; remoteId: string; storageProvider?: string },
  storageKey: string,
  mediaPrefix: string,
  indexedKey: unknown,
  indexedRecord: unknown,
): 'excluded' | 'invalid' | 'missing' | 'valid' | 'conflict' | 'stale' {
  if (!record || typeof record.accountId !== 'string' || typeof record.remoteId !== 'string' ||
      typeof record.key !== 'string' || !record.key || !record.accountId || !record.remoteId ||
      storageKey !== mediaPrefix + record.key) return 'invalid';
  if (record.storageProvider === 'drime' || record.accountId.startsWith('drime:')) return 'excluded';
  if (!validMediaProviderIdentity(record)) return 'invalid';
  if (indexedKey === undefined) return 'missing';
  if (typeof indexedKey !== 'string' || !indexedKey) return 'stale';
  if (indexedKey === record.key) return 'valid';
  if (!indexedRecord || typeof indexedRecord !== 'object') return 'stale';
  const candidate = indexedRecord as typeof record;
  if (typeof candidate.accountId !== 'string' || typeof candidate.remoteId !== 'string') return 'stale';
  return candidate.key === indexedKey && candidate.accountId === record.accountId &&
    candidate.remoteId === record.remoteId && validMediaProviderIdentity(candidate) ? 'conflict' : 'stale';
}


/** Only fresh Google imports may claim an absent pointer. Preserve a stale or
 * foreign historical pointer for explicit audit/repair. A live matching
 * pointer signals a concurrent import/registration and requires a fresh page.
 */
export function classifyNewGoogleImportIndex(
  record: { key: string; accountId: string; remoteId: string },
  pointer: unknown,
  target: unknown,
): 'create' | 'preserve' | 'conflict' {
  if (pointer === undefined) return 'create';
  if (typeof pointer !== 'string' || !pointer || !target || typeof target !== 'object') return 'preserve';
  const existing = target as typeof record & { storageProvider?: string };
  if (typeof existing.accountId !== 'string' || typeof existing.remoteId !== 'string') return 'preserve';
  if (existing.key === pointer && existing.accountId === record.accountId &&
      existing.remoteId === record.remoteId && validMediaProviderIdentity(existing)) return 'conflict';
  return 'preserve';
}


/** A complete read-only snapshot may propose only unambiguous Google identities.
 * Keep duplicate identities and colliding legacy index keys out of backfill.
 * No historical winner selection; no storage access.
 */
export interface GoogleIndexBackfillCandidate {
  storageKey: string;
  key: string;
  accountId: string;
  remoteId: string;
  indexKey: string;
}
export function planGoogleIndexBackfill(
  rows: Iterable<[string, unknown]>,
  mediaPrefix: string,
  remotePrefix: string,
) {
  const groups = new Map<string, GoogleIndexBackfillCandidate | null>();
  const ambiguous = new Set<string>();
  let invalid = 0, excluded = 0, scanned = 0, units = 0;
  for (const [storageKey, value] of rows) {
    scanned++;
    if (scanned > 20_000) return null;
    if (!value || typeof value !== 'object') { invalid++; continue; }
    const record = value as { key: string; accountId: string; remoteId: string; storageProvider?: string };
    if (typeof record.accountId !== 'string' || typeof record.remoteId !== 'string') {
      invalid++; continue;
    }
    if (record.accountId.startsWith('drime:')) { excluded++; continue; }
    const indexKey = projectProviderRemoteIndexKey(record.accountId, record.remoteId, remotePrefix);
    units += indexKey.length + storageKey.length + record.accountId.length + record.remoteId.length;
    if (units > 2_000_000) return null;
    const eligible = classifyGoogleRemoteIndex(record, storageKey, mediaPrefix, undefined, undefined) === 'missing';
    if (!eligible) invalid++;
    if (groups.has(indexKey)) {
      groups.set(indexKey, null);
      ambiguous.add(indexKey);
    } else {
      groups.set(indexKey, eligible ? {
        storageKey, key: record.key, accountId: record.accountId, remoteId: record.remoteId, indexKey,
      } : null);
    }
  }
  const candidates: GoogleIndexBackfillCandidate[] = [];
  for (const candidate of groups.values()) if (candidate) candidates.push(candidate);
  return { candidates, scanned, invalid, excluded, ambiguousGroups: ambiguous.size };
}


/** SQL07B2: pure projection of the exact changed rows already read by the
 * owning transaction. Keep legacy missing-folder and trash rules. No I/O. */
export function projectDeltaMedia<T extends CatalogMediaViewRecord>(
  change:{media:readonly string[];folders?:readonly string[]},media:ReadonlyMap<string,T>,prefix:string,allowFolders:boolean,
){
 const upserts:T[]=[],removedMediaKeys:string[]=[];
 const addedFolderKeys=change.folders??[];
 if(addedFolderKeys.length&&!allowFolders)return null;
 const folderKeys=new Set<string>(addedFolderKeys);
 for(const key of change.media){
  const record=media.get(prefix+key);
  if (!record || record.key !== key || typeof record.uploadedAt !== 'string' ||
      (record.folderKey !== null && typeof record.folderKey !== 'string')) return null;
  if (record.trashedAt) { removedMediaKeys.push(key); continue; }
  if(record.folderKey&&!record.folderKey.startsWith('gdrive-'))folderKeys.add(record.folderKey);
  upserts.push(record);
 }
 return {upserts,removedMediaKeys,folderKeys,addedFolderKeys};
}

export function projectDeltaFolders<T extends {key:string}>(
 folders:ReadonlyMap<string,T>,prefix:string,required:ReadonlySet<string>,added:readonly string[],
):T[]|null{
 for(const key of required)if(folders.get(prefix+key)?.key!==key)return null;
 const result:T[]=[];
 for(const key of added){const folder=folders.get(prefix+key);if(!folder||folder.key!==key)return null;result.push(folder);}
 return result;
}
