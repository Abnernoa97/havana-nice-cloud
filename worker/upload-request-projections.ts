/**
 * Pure shared policies for primary Google Drive upload routes. This module
 * has no network, catalog, cache or storage effects.
 */
export interface UploadAccountCapacity {
  quotaLimit: number | null;
  quotaUsage: number | null;
}
export interface UploadAccountDisplay {
  id: string;
  email: string;
  displayName: string;
}

// 01: Preserve original optional name and trimming semantics.
export function normalizeDriveUploadName(name: string | undefined): string | undefined {
  return name?.trim();
}

// 02: One numeric conversion for fast, native and browser upload routes.
export function normalizeDriveUploadSize(raw: number | string | null | undefined): number {
  return Number(raw ?? 0);
}

// 03: The same MIME fallback must apply to each upload route.
export function normalizeDriveUploadMimeType(value: string | null | undefined): string {
  return value?.trim() || 'application/octet-stream';
}

// 04: Empty gallery folder means the library root.
export function normalizeDriveUploadFolderKey(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

// 05: The original session event fallback includes the accented name.
export function normalizeDriveUploadEventName(value: string | undefined): string {
  return value?.trim() || 'RAÍZ';
}

// 06: Fast upload additionally checks request.body in the calling Worker.
export function isValidDriveUploadInput(name: string | undefined, size: number): name is string {
  return Boolean(name && Number.isFinite(size) && size > 0);
}

// 07: Unify three identical Google-account free-space ranking calculations.
export function eligibleDriveUploadAccounts<T extends UploadAccountCapacity>(
  accounts: readonly T[],
  size: number,
): Array<{ account: T; freeBytes: number }> {
  return accounts
    .map((account) => ({
      account,
      freeBytes: account.quotaLimit !== null && account.quotaUsage !== null
        ? Math.max(0, account.quotaLimit - account.quotaUsage)
        : -1,
    }))
    .filter((entry) => entry.freeBytes >= size)
    .sort((a, b) => b.freeBytes - a.freeBytes);
}

// 08: Keep public upload-account summaries identical in all three responses.
export function projectDriveUploadAccountSummary<T extends UploadAccountDisplay>(
  account: T,
  freeBytes: number,
): { id: string; email: string; displayName: string; freeBytes: number } {
  return {
    id: account.id,
    email: account.email,
    displayName: account.displayName,
    freeBytes,
  };
}

// 09: A Google 308 without Range acknowledges zero bytes.
export function projectDriveChunkResumeOffset(committedRange: string | null): number {
  const match = committedRange?.match(/bytes=0-(\d+)/i);
  return match ? Number(match[1]) + 1 : 0;
}

export interface CompletedDriveUploadFile {
  id?: string;
  name?: string;
  size?: string;
  mimeType?: string;
  md5Checksum?: string;
  sha256Checksum?: string;
}
export interface DriveUploadSessionView {
  remoteId?: string;
  accountId: string;
  accountEmail: string;
  fileName: string;
  size: number;
  mimeType: string;
  eventName?: string;
  folderKey?: string | null;
  remoteName?: string;
  remoteSize?: number;
  remoteMimeType?: string;
}

// 10: Preserve two completion paths: legacy recovered uploads omit checksum
// fields, while freshly completed uploads explicitly include nullable checksums.
// UUID generation, storage and final catalog registration remain in the Worker.
export function projectDriveUploadMediaRecord(
  upload: DriveUploadSessionView,
  key: string,
  uploadedAt: string,
  file: CompletedDriveUploadFile | null,
) {
  return {
    key,
    remoteId: file ? file.id ?? '' : upload.remoteId ?? '',
    accountId: upload.accountId,
    accountEmail: upload.accountEmail,
    name: file ? file.name || upload.fileName : upload.remoteName || upload.fileName,
    size: file ? Number(file.size ?? upload.size) : upload.remoteSize ?? upload.size,
    mimeType: file ? file.mimeType || upload.mimeType : upload.remoteMimeType || upload.mimeType,
    eventName: upload.eventName || 'RAÍZ',
    folderKey: upload.folderKey ?? null,
    uploadedAt,
    source: 'app' as const,
    ...(file ? {
      md5Checksum: file.md5Checksum ?? null,
      sha256Checksum: file.sha256Checksum ?? null,
    } : {}),
  };
}


/** The Android batch can defer confirmation of up to 64 MiB per worker.
 * Recheck only near the capacity boundary; the extra margin is conservative
 * for two concurrent workers, NOT a remote quota reservation or guarantee.
 * Normal admission keeps its original account ranking and network work.
 */
export const NATIVE_GOOGLE_QUOTA_GUARD_BYTES = 128 * 1024 * 1024;
export function needsNativeGoogleQuotaPreflight(freeBytes: number, fileSize: number): boolean {
  return !Number.isSafeInteger(freeBytes) || !Number.isSafeInteger(fileSize) ||
    freeBytes - fileSize <= NATIVE_GOOGLE_QUOTA_GUARD_BYTES;
}

/** Reject malformed/unknown quota observations instead of treating them as
 * zero usage. Google may return an unlimited or unavailable limit. */
export function parseNativeGoogleQuotaObservation(quota: { limit?: unknown; usage?: unknown } | undefined) {
  const parse = (value: unknown) => {
    if (typeof value !== 'string' || !/^[0-9]+$/.test(value)) return null;
    const n = Number(value);
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  };
  const quotaLimit = parse(quota?.limit);
  const quotaUsage = parse(quota?.usage);
  if (quotaLimit === null || quotaUsage === null) return null;
  return { quotaLimit, quotaUsage, freeBytes: Math.max(0, quotaLimit - quotaUsage) };
}
