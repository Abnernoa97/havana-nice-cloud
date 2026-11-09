/**
 * Pure projections for secondary OPFS upload session bookkeeping.
 * Durable Object exclusively owns all reads, writes, transactions, lease
 * acquisition/release and the separate Google storage account.
 *
 * Compatibility rule: maintain exact legacy key bytes, truthy source checks,
 * sort stability and expiry semantics. No network, cache or database access.
 */

export interface OpfsSessionView {
  key: string;
  createdAt: string;
  opfsSourceKey?: string;
}

export function uploadSessionStorageKey(key: string, prefix: string): string {
  return `${prefix}${key}`;
}

export function opfsActiveUploadPointerKey(sourceKey: string): string {
  return 'opfs-upload-active:' + sourceKey;
}

/** Use this two-key write only for records with a truthy source key. */
export function projectSecondaryUploadWrites<T extends { key: string }>(
  record: T,
  uploadPrefix: string,
  sourceKey: string,
): Record<string, T | string> {
  return {
    [uploadSessionStorageKey(record.key, uploadPrefix)]: record,
    [opfsActiveUploadPointerKey(sourceKey)]: record.key,
  };
}

export function matchesOpfsIndexedSession<T extends { opfsSourceKey?: string }>(
  record: T | null | undefined,
  sourceKey: string,
): record is T {
  return record?.opfsSourceKey === sourceKey;
}

/** The original migration fallback selects the latest matching createdAt. */
export function projectLatestLegacyOpfsSession<T extends OpfsSessionView>(
  records: Iterable<T>,
  sourceKey: string,
): T | undefined {
  return [...records]
    .filter(upload => upload.opfsSourceKey === sourceKey)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

/** Delete a pointer only when it still refers to the removed upload. */
export function shouldDeleteOpfsActivePointer(
  current: string | undefined,
  uploadKey: string,
): boolean {
  return current === uploadKey;
}

export function opfsVideoStorageKey(sourceKey: string): string {
  return 'opfs-video:' + sourceKey;
}

export function projectSortedOpfsVideoRecords<T extends { storedAt: string }>(
  records: Iterable<T>,
): T[] {
  return [...records].sort((a, b) => b.storedAt.localeCompare(a.storedAt));
}

export function opfsUploadInitializationLeaseKey(sourceKey: string): string {
  return 'opfs-upload-init:' + sourceKey;
}

export function isActiveOpfsUploadLease(
  existing: { expiresAt: number },
  now: number,
): boolean {
  return existing.expiresAt > now;
}

export function projectOpfsUploadLease(
  token: string,
  now: number,
): { token: string; expiresAt: number } {
  return { token, expiresAt: now + 180_000 };
}

export function isOwnedOpfsUploadLease(
  existing: { token: string } | undefined,
  token: string,
): boolean {
  return existing?.token === token;
}
