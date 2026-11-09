/**
 * Read-only catalog response policy for HAVANA CLOUD.
 *
 * No Durable Object access, authentication, Drive calls, storage mutation,
 * cookies, or local WebView/OPFS operations are allowed in this module.
 * The Worker route remains the sole owner of each authorized catalog read.
 */
export type BootstrapStorageFailureReason =
  | 'daily_quota' | 'overloaded' | 'storage_full' | 'storage_error';

export function classifyBootstrapStorageFailure(error: unknown): BootstrapStorageFailureReason {
  const cause = error && typeof error === 'object' && 'cause' in error
    ? (error as { cause?: unknown }).cause : null;
  const message = [error, cause]
    .map(value => value instanceof Error ? value.message : String(value ?? ''))
    .join(' ').toLowerCase();
  const overloaded = Boolean(error && typeof error === 'object' &&
    'overloaded' in error && (error as { overloaded?: unknown }).overloaded);

  // Preserve the exact allowlisted reason and precedence of the original route.
  // Never send the raw error or a cloud resource identifier to the client.
  return /free tier|daily.*limit|exceeded.*limit|quota|row.read.limit|row.write.limit|too many rows/i.test(message)
    ? 'daily_quota'
    : overloaded || /overloaded|too much load|too many concurrent|back off/i.test(message)
      ? 'overloaded'
      : /sqlite_full|database or disk is full/i.test(message)
        ? 'storage_full'
        : 'storage_error';
}

export function buildBootstrapCatalogIntegrity(
  etag: string,
  counts: { accounts: number; folders: number; items: number },
) {
  return {
    consistent: true as const,
    revision: etag.slice('"hn-catalog-'.length, -1),
    accounts: counts.accounts,
    folders: counts.folders,
    items: counts.items,
  };
}

/**
 * Build the exact authenticated /api/bootstrap JSON shape after the Worker has
 * completed its double-revision check. No identity, cookies or storage calls.
 * Preserve references; the response encoder owns serialization.
 */
export function buildBootstrapCatalogResponse<TAccount, TFolder, TMedia>(
  google: { configured: boolean; callback: string; scope: string },
  accounts: TAccount[],
  folders: TFolder[],
  items: TMedia[],
  etag: string,
) {
  return {
    google,
    accounts,
    folders,
    items,
    catalogIntegrity: buildBootstrapCatalogIntegrity(etag, {
      accounts: accounts.length,
      folders: folders.length,
      items: items.length,
    }),
  };
}
