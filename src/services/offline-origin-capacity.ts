/**
 * The browser owns one physical storage quota for this origin: OPFS video,
 * Smart Offline photo Cache Storage, IndexedDB, and the app shell all count.
 *
 * This guard does NOT reinterpret the user's photo-only "maxBytes" choice as
 * a hard video cap. It only protects common origin headroom. Do not add
 * cached image/video sizes to navigator.storage.estimate().usage: those
 * bytes are already included in the browser's reported usage.
 */
export const SHARED_ORIGIN_RESERVE_BYTES = 256 * 1024 * 1024;

export interface OriginCapacity {
  allowed: boolean;
  reason: 'ready' | 'invalid-size' | 'quota-unavailable' | 'origin-quota';
  remainingBytes: number | null;
}

export function evaluateOriginCapacity(
  incomingBytes: number,
  estimate: { usage?: number; quota?: number },
  reserveBytes = SHARED_ORIGIN_RESERVE_BYTES,
): OriginCapacity {
  if (!Number.isSafeInteger(incomingBytes) || incomingBytes < 0 ||
      !Number.isSafeInteger(reserveBytes) || reserveBytes < 0) {
    return { allowed: false, reason: 'invalid-size', remainingBytes: null };
  }
  if (!Number.isSafeInteger(estimate.usage) || !Number.isSafeInteger(estimate.quota) ||
      estimate.usage! < 0 || estimate.quota! <= 0 || estimate.usage! > estimate.quota!) {
    return { allowed: false, reason: 'quota-unavailable', remainingBytes: null };
  }
  const remainingBytes = Math.max(0, estimate.quota! - estimate.usage! - reserveBytes);
  return incomingBytes <= remainingBytes
    ? { allowed: true, reason: 'ready', remainingBytes }
    : { allowed: false, reason: 'origin-quota', remainingBytes };
}

/** Read the shared browser storage quota without touching or pruning files. */
export async function getOriginWriteCapacity(
  incomingBytes: number,
): Promise<OriginCapacity> {
  if (typeof navigator === 'undefined' ||
      typeof navigator.storage?.estimate !== 'function') {
    return { allowed: false, reason: 'quota-unavailable', remainingBytes: null };
  }
  try {
    const estimate = await navigator.storage.estimate();
    return evaluateOriginCapacity(incomingBytes, estimate);
  } catch {
    return { allowed: false, reason: 'quota-unavailable', remainingBytes: null };
  }
}

export function hasConfirmedPhotoWriter(): boolean {
  const host = globalThis as typeof globalThis & {
    HavanaNativeUploads?: {supportsConfirmedPhotoWrites?: () => boolean};
  };
  return host.HavanaNativeUploads?.supportsConfirmedPhotoWrites?.() === true;
}
