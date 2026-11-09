/**
 * Pure, read-only projections for catalogued Google Drive account metadata.
 * These helpers neither authenticate callers nor access storage or Google.
 * The authenticated Durable Object remains the only owner of account reads,
 * updates, tokens, persistence and catalog revision tracking.
 */

/** Return a sorted public copy without the stored Google refresh token. */
export function projectPublicGoogleAccounts<T extends { email: string; refreshToken: string }>(
  records: Iterable<T>,
): Array<Omit<T, 'refreshToken'>> {
  return Array.from(records, ({ refreshToken: _refreshToken, ...account }) => account)
    .sort((a, b) => a.email.localeCompare(b.email));
}

/** Return a sorted copy for internal authenticated Drive operations. */
export function projectSortedStoredGoogleAccounts<T extends { email: string }>(
  records: Iterable<T>,
): T[] {
  return Array.from(records)
    .sort((a, b) => a.email.localeCompare(b.email));
}
