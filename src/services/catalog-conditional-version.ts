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
  return headers.get('if-none-match') === etag ||
    headers.get('x-hn-catalog-version') === etag;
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


/** Candidate delta application contract. No network, persistence or UI effects.
 * Reject anything that cannot reproduce the authoritative full view exactly.
 * The HTTP layer must still authenticate every request; proof is not auth.
 * Keep the certificate volatile and separate from the snapshot saved offline.
 */
type CatalogObject = Record<string, unknown>;
function catalogObject(value: unknown): value is CatalogObject {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
export function validSnapshotCertificate(value: unknown): value is string {
  return typeof value === 'string' && (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) || (value.length===67 && /^c1\.[a-f0-9]{64}$/.test(value)));
}
function catalogRevision(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}
function safeCatalogKey(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 1024;
}
function catalogDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(value);
}
function validQuota(value: unknown): boolean {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);
}

export function applyCertifiedCatalogDelta(
  base: unknown, baseEtag: string | null, baseProof: unknown,
  delta: unknown, responseEtag: string | null,
): { data: CatalogObject; etag: string; snapshotProof: string } | null {
  if (!baseEtag || !responseEtag || !validSnapshotCertificate(baseProof) ||
      !hasVerifiedBootstrapCatalog(base, baseEtag) || !catalogObject(base) ||
      !catalogObject(delta) || delta.kind !== 'catalog-delta-v1') return null;
  const proof = base.catalogIntegrity as CatalogObject;
  if (!catalogRevision(delta.baseRevision) || delta.baseRevision !== proof.revision ||
      !catalogRevision(delta.revision) || delta.revision === delta.baseRevision ||
      baseEtag !== '"hn-catalog-' + delta.baseRevision + '"' ||
      responseEtag !== '"hn-catalog-' + delta.revision + '"' ||
      !validSnapshotCertificate(delta.snapshotProof) || delta.snapshotProof === baseProof) return null;
  if (!Array.isArray(delta.mediaUpserts) || !Array.isArray(delta.removedMediaKeys) ||
      !Array.isArray(delta.accountUpserts)) return null;
  const changes = delta.mediaUpserts.length + delta.removedMediaKeys.length + delta.accountUpserts.length;
  if (!changes || changes > 128) return null;
  const accounts = (base.accounts as CatalogObject[]).slice();
  const folders = base.folders as CatalogObject[];
  const items = base.items as CatalogObject[];
  const folderKeys = new Set(folders.map(folder => folder.key));
  // Quota is the only tracked account change. Preserve order and all other
  // metadata, rejecting new or altered identities and any private credential.
  const accountPositions = new Map(accounts.map((account, index) => [account.id, index]));
  const seenAccounts = new Set<string>();
  for (const account of delta.accountUpserts) {
    if (!catalogObject(account) || !safeCatalogKey(account.id) || seenAccounts.has(account.id) ||
        !validQuota(account.quotaLimit) || !validQuota(account.quotaUsage) ||
        'refreshToken' in account || 'accessToken' in account) return null;
    const position = accountPositions.get(account.id);
    if (position === undefined) return null;
    const previous = accounts[position];
    const keys = new Set([...Object.keys(previous), ...Object.keys(account)]);
    for (const key of keys) {
      if (key !== 'quotaLimit' && key !== 'quotaUsage' && previous[key] !== account[key]) return null;
    }
    seenAccounts.add(account.id);
    accounts[position] = { ...previous, quotaLimit: account.quotaLimit, quotaUsage: account.quotaUsage };
  }
  // The full view sorts dates stably after SQLite's UTF-8 key order.
  // Reproduce touched ASCII-key tie groups; keep uncertain legacy groups safe.
  const media = new Map<string, CatalogObject>();
  let previousDate: string | undefined;
  for (const item of items) {
    if (!safeCatalogKey(item.key) || !catalogDate(item.uploadedAt) || item.trashedAt ||
        (previousDate !== undefined && previousDate.localeCompare(item.uploadedAt) < 0)) return null;
    previousDate = item.uploadedAt;
    media.set(item.key, item);
  }
  const changedMedia = new Set<string>();
  for (const key of delta.removedMediaKeys) {
    if (!safeCatalogKey(key) || changedMedia.has(key)) return null;
    changedMedia.add(key);
    media.delete(key);
  }
  const repositioned = new Set<string>();
  for (const item of delta.mediaUpserts) {
    if (!catalogObject(item) || !safeCatalogKey(item.key) || changedMedia.has(item.key) ||
        !catalogDate(item.uploadedAt) || !safeCatalogKey(item.accountId) || item.trashedAt ||
        (item.folderKey !== null && (!safeCatalogKey(item.folderKey) ||
          (!item.folderKey.startsWith('gdrive-') && !folderKeys.has(item.folderKey))))) return null;
    const previous = media.get(item.key);
    if (!previous || previous.uploadedAt !== item.uploadedAt) repositioned.add(item.key);
    changedMedia.add(item.key);
    media.set(item.key, item);
  }
  const nextItems = [...media.values()].sort((a, b) =>
    (b.uploadedAt as string).localeCompare(a.uploadedAt as string));
  for (let start=0;start<nextItems.length;) {
    let end=start+1;
    while(end<nextItems.length&&(nextItems[start].uploadedAt as string).localeCompare(nextItems[end].uploadedAt as string)===0)end++;
    if(end-start>1){
      const group=nextItems.slice(start,end);
      if(group.some(item=>repositioned.has(item.key as string))){
        let previousKey='';
        for(const item of group){
          const key=item.key as string;
          if(!/^[\x21-\x7e]+$/.test(key))return null;
          if(!repositioned.has(key)){
            if(previousKey&&previousKey>=key)return null;
            previousKey=key;
          }
        }
        group.sort((a,b)=>(a.key as string)<(b.key as string)?-1:(a.key as string)>(b.key as string)?1:0);
        for(let i=0;i<group.length;i++)nextItems[start+i]=group[i];
      }
    }
    start=end;
  }
  const data = {
    google: base.google, accounts, folders, items: nextItems,
    catalogIntegrity: { consistent: true, revision: delta.revision,
      accounts: accounts.length, folders: folders.length, items: nextItems.length },
  };
  if (!hasVerifiedBootstrapCatalog(data, responseEtag)) return null;
  return { data, etag: responseEtag, snapshotProof: delta.snapshotProof };
}


/** Same-origin bootstrap negotiation. Request and cancellation remain owned by
 * App. On a rejected partial response, at most one unconditional legacy read;
 * never retry authorization, network or quota errors. No certificate storage. */
export async function negotiateCatalogBootstrap(
  base: { data: unknown; etag: string | null } | null,
  baseProof: string | null,
  request: (incremental: boolean) => Promise<Response | null>,
  isCurrent: () => boolean,
  report: (event: 'deltaAccepted' | 'deltaRejected') => void,
): Promise<{ response: Response | null; payload: unknown; snapshotProof: string | null; usedDelta: boolean }> {
  let response = await request(true);
  let payload: unknown = response?.ok ? await response.json().catch(() => null) : null;
  if (response?.ok && catalogObject(payload) && payload.kind === 'catalog-delta-v1') {
    const merged = base && applyCertifiedCatalogDelta(base.data, base.etag, baseProof, payload, response.headers.get('etag'));
    if (merged) {
      report('deltaAccepted');
      return { response, payload: merged.data, snapshotProof: merged.snapshotProof, usedDelta: true };
    }
    report('deltaRejected');
    if (!isCurrent()) return { response: null, payload: null, snapshotProof: null, usedDelta: false };
    response = await request(false);
    payload = response?.ok ? await response.json().catch(() => null) : null;
  }
  const proof = response?.headers.get('x-hn-catalog-snapshot-proof');
  const etag = response?.headers.get('etag');
  return { response, payload, usedDelta: false,
    snapshotProof: response?.ok && etag && validSnapshotCertificate(proof) &&
      hasVerifiedBootstrapCatalog(payload, etag) ? proof : null };
}
