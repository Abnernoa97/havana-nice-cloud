/** Shared Drime quota contract, independent of UI features. */
export type DrimeQuota = { connected: true; usedBytes: number; totalBytes: number; availableBytes: number; writeReady?: boolean } | { connected: false };

/** Shared byte arithmetic only; callers retain their own connection policy. */
export function hasValidDrimeQuotaBytes(quota: Extract<DrimeQuota, { connected: true }>): boolean {
  return Number.isSafeInteger(quota.totalBytes) &&
    Number.isSafeInteger(quota.usedBytes) &&
    Number.isSafeInteger(quota.availableBytes) &&
    quota.totalBytes >= 0 && quota.usedBytes >= 0 &&
    quota.availableBytes === Math.max(0, quota.totalBytes - quota.usedBytes);
}
