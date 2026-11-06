/**
 * Shared, conservative admission budget for FUTURE OPFS video downloads.
 *
 * Pure contract only. Not imported by the live PWA or the photo writer.
 * All input byte counters must be physically verified, not the small
 * last-seen checkpoint used for immediate Profile presentation.
 *
 * navigator.storage.estimate().usage ALREADY includes Cache Storage, OPFS,
 * IndexedDB and other origin data. Never add photos/videos to that usage
 * when applying the origin-wide quota. Apply the user's configured offline
 * limit separately to verified photos and video files (complete + partial).
 *
 * This is only preflight admission: an actual writer must handle
 * QuotaExceededError and partial writes; estimates are not guaranteed.
 */
export interface SharedOfflineBudgetInput {
  expectedNewVideoBytes: number;
  photoCacheVerifiedBytes: number;
  opfsCompleteVerifiedBytes: number;
  opfsPartialVerifiedBytes: number;
  configuredOfflineLimitBytes: number;
  originUsageEstimateBytes: number | null;
  originQuotaEstimateBytes: number | null;
  /** Explicit space reserved for browser/app essentials, defaults to 128 MiB. */
  reserveForBrowserBytes?: number;
}
export type SharedOfflineBudgetReason =
  | 'ready' | 'invalid-input' | 'estimate-unavailable'
  | 'configured-limit' | 'origin-quota';
export interface SharedOfflineBudgetResult {
  allowed: boolean;
  reason: SharedOfflineBudgetReason;
  accountedOfflineBytes: number;
  remainingConfiguredBytes: number;
  remainingOriginEstimateBytes: number | null;
  potentialDownloadBytes: number;
}

const RESERVED_BYTES = 128 * 1024 ** 2;
function safeByteCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Fail closed if the physical inventory or quota estimate is unusable. */
export function evaluateSharedOfflineBudget(
  input: SharedOfflineBudgetInput,
): SharedOfflineBudgetResult {
  const {
    expectedNewVideoBytes, photoCacheVerifiedBytes, opfsCompleteVerifiedBytes,
    opfsPartialVerifiedBytes, configuredOfflineLimitBytes,
    originUsageEstimateBytes, originQuotaEstimateBytes,
  } = input;
  const reserve = input.reserveForBrowserBytes ?? RESERVED_BYTES;
  const counts = [
    expectedNewVideoBytes, photoCacheVerifiedBytes, opfsCompleteVerifiedBytes,
    opfsPartialVerifiedBytes, configuredOfflineLimitBytes, reserve,
  ];
  const invalid = counts.some(x => !safeByteCount(x)) ||
    expectedNewVideoBytes === 0 || configuredOfflineLimitBytes === 0;
  const occupied = photoCacheVerifiedBytes +
    opfsCompleteVerifiedBytes + opfsPartialVerifiedBytes;
  const remaining = Number.isSafeInteger(occupied) &&
    safeByteCount(configuredOfflineLimitBytes)
    ? Math.max(0, configuredOfflineLimitBytes - occupied) : 0;
  const base: SharedOfflineBudgetResult = {
    allowed:false, reason:'invalid-input',
    accountedOfflineBytes: Number.isSafeInteger(occupied) ? occupied : 0,
    remainingConfiguredBytes: remaining,
    remainingOriginEstimateBytes:null,
    potentialDownloadBytes:0,
  };
  if (invalid || !Number.isSafeInteger(occupied)) return base;
  // A blank or rounded origin estimate must never be treated as infinite.
  if (!safeByteCount(originUsageEstimateBytes) ||
      !safeByteCount(originQuotaEstimateBytes) ||
      originUsageEstimateBytes > originQuotaEstimateBytes) {
    return {...base,reason:'estimate-unavailable'};
  }
  const originRemaining = Math.max(0,
    originQuotaEstimateBytes - originUsageEstimateBytes - reserve);
  const available = Math.min(remaining, originRemaining);
  const result: SharedOfflineBudgetResult = {
    ...base, remainingOriginEstimateBytes:originRemaining,
    potentialDownloadBytes:available,
    reason:'ready',
    allowed:true,
  };
  if (expectedNewVideoBytes > remaining) {
    return {...result,allowed:false,reason:'configured-limit'};
  }
  if (expectedNewVideoBytes > originRemaining) {
    return {...result,allowed:false,reason:'origin-quota'};
  }
  return result;
}
