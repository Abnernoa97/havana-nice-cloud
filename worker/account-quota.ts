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
