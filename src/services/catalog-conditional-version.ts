/**
 * Private catalogue conditional requests. The standard HTTP header remains
 * primary; a same-origin application header is a fallback for Android WebViews
 * or intermediaries that omit the conditional header.
 *
 * The version is a random catalog revision, not a credential. Never log it.
 * Authentication still happens separately before the Worker serves bootstrap.
 */
export function catalogVersionRequestHeaders(etag: string | null | undefined): Record<string, string> {
  return etag
    ? { 'If-None-Match': etag, 'X-HN-Catalog-Version': etag }
    : {};
}

export function clientHasCurrentCatalogVersion(headers: Headers, etag: string): boolean {
  const standard = headers.get('if-none-match')?.replace(/^W\//, '');
  const application = headers.get('x-hn-catalog-version')?.replace(/^W\//, '');
  return (!standard || !application || standard === application) &&
    (standard === etag || application === etag);
}

/**
 * One admission contract for an authenticated full bootstrap snapshot.
 * A successful HTTP status alone is not a complete, stable catalog read.
 * The server must attest a single unchanged revision after reading all lists.
 * Old unverified offline snapshots stay readable while offline, but are never
 * used as an ETag shortcut that could avoid a fresh verified online response.
 */
/** Structural readability only: permits old opt-in snapshots without granting a 304. */
export function hasReadableCatalogShape(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  const data = payload as Record<string, unknown>;
  if (!Array.isArray(data.accounts) || !Array.isArray(data.folders) ||
      !Array.isArray(data.items) || !data.google ||
      typeof data.google !== 'object' || Array.isArray(data.google)) return false;
  // Duplicate IDs or missing identity make a response unsafe to overwrite the
  // previously verified catalog; never guess the omitted/missing records.
  const accountIds = new Set<string>();
  for (const account of data.accounts) {
    if (!account || typeof account !== 'object' ||
        typeof account.id !== 'string' || !account.id ||
        accountIds.has(account.id)) return false;
    accountIds.add(account.id);
  }
  const folderIds = new Set<string>();
  for (const folder of data.folders) {
    if (!folder || typeof folder !== 'object' ||
        typeof folder.key !== 'string' || !folder.key ||
        folderIds.has(folder.key)) return false;
    folderIds.add(folder.key);
  }
  const mediaIds = new Set<string>();
  for (const item of data.items) {
    // Older, real records may lack newer descriptive fields. Reject a missing
    // identity or duplicate, not historical optional metadata: a catalogue
    // admission guard must not lock an otherwise valid existing library.
    if (!item || typeof item !== 'object' ||
        typeof item.key !== 'string' || !item.key ||
        mediaIds.has(item.key)) return false;
    if ('accountId' in item &&
        (typeof item.accountId !== 'string' || !item.accountId)) return false;
    mediaIds.add(item.key);
  }
  return true;
}

export function hasVerifiedBootstrapCatalog(payload: unknown, etag: string | null | undefined): boolean {
  if (!hasReadableCatalogShape(payload)) return false;
  // The shared shape check above already proved these are arrays.
  const data = payload as Record<string, unknown> & {
    accounts: unknown[]; folders: unknown[]; items: unknown[];
  };
  const integrity = data.catalogIntegrity;
  if (!integrity || typeof integrity !== 'object' || Array.isArray(integrity)) return false;
  const proof = integrity as Record<string, unknown>;
  if (proof.consistent !== true || typeof proof.revision !== 'string' ||
      !proof.revision) return false;
  // Cloudflare and some WebViews can omit ETag on a 200. The stable revision
  // attestation and exact list counts still certify that full response. Never
  // invent an ETag: without a response header the next load re-fetches 200
  // instead of skipping verification with a 304.
  const normalizedEtag = etag?.startsWith('W/') ? etag.slice(2) : etag;
  if (normalizedEtag && normalizedEtag !== '"hn-catalog-' + proof.revision + '"') return false;
  if (proof.accounts !== data.accounts.length ||
      proof.folders !== data.folders.length ||
      proof.items !== data.items.length) return false;

  return true;
}


/** UI-only diagnosis of an existing failed private bootstrap read. No logging
 * of private IDs, tokens or request content; no network or cache side effects.
 */
export type BootstrapFailureDetail = {error?: string; stage?: string; reason?: string};
export function describeBootstrapFailure(status: number, detail: BootstrapFailureDetail | null): string {
  const stage = detail?.error === 'bootstrap_storage_read_failed' &&
    ['accounts', 'folders', 'media'].includes(detail.stage ?? '')
    ? ' · fallo interno: ' + detail?.stage : '';
  const reason = detail?.reason === 'daily_quota' ? ' · límite diario de Cloudflare'
    : detail?.reason === 'overloaded' ? ' · servidor sobrecargado'
    : detail?.reason === 'storage_full' ? ' · almacenamiento lleno'
    : detail?.reason === 'storage_error' ? ' · error de almacenamiento'
    : '';
  return 'Catálogo: HTTP ' + status + stage + reason;
}

/** Next UTC billing boundary, with a small reset grace period. */
export function nextCloudQuotaResetUtc(now: Date): number {
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 15);
}

/** Bound a quota refusal to one recovery opportunity per 15 minutes or the
 * next reset, whichever comes first. A legacy next-day pause beyond this
 * deadline is not trusted on startup. No extra timer or SQL endpoint. */
export function nextCloudQuotaProbeUtc(now: Date): number {
  return Math.min(nextCloudQuotaResetUtc(now), now.getTime() + 900_000);
}


export function validSnapshotCertificate(value: unknown): value is string {
  return typeof value === 'string' && (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) || (value.length===67 && /^c1\.[a-f0-9]{64}$/.test(value)));
}
