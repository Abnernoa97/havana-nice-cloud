/**
 * Refreshing Drive quota should not invalidate every phone's catalog ETag
 * when the underlying quota numbers did not change.
 * This is a pure comparison with no database access and no mutation.
 */
export function googleQuotaChanged(
  previous: { quotaLimit: number | null; quotaUsage: number | null },
  next: { quotaLimit: number | null; quotaUsage: number | null },
): boolean {
  return previous.quotaLimit !== next.quotaLimit ||
    previous.quotaUsage !== next.quotaUsage;
}


export interface GoogleQuotaValues {
  quotaLimit: number | null;
  quotaUsage: number | null;
}
interface GoogleQuotaObservation extends GoogleQuotaValues {
  id: string;
  email: string;
  refreshToken: string;
  connectedAt: string;
  lastOAuthAuthorizationAt?: string | null;
}

/** An external quota response cannot restore stale credentials, overwrite
 * a newer quota observation, or revert unrelated sync/account metadata.
 */
export function mergeGoogleQuotaObservation<T extends GoogleQuotaObservation>(
  current: T | undefined,
  observed: GoogleQuotaObservation,
  next: GoogleQuotaValues,
): T | null {
  if (!current || current.id !== observed.id || current.email !== observed.email ||
      current.refreshToken !== observed.refreshToken || current.connectedAt !== observed.connectedAt ||
      current.lastOAuthAuthorizationAt !== observed.lastOAuthAuthorizationAt ||
      googleQuotaChanged(current, observed) || !googleQuotaChanged(current, next)) return null;
  return { ...current, ...next };
}
