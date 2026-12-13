import type { MediaRecord } from '../src/services/media-types';

/** NAT-SQL-01: private, read-only maintenance of explicitly saved video keys.
 * The full catalog, folder repair, providers and upload transport are never used.
 * Missing and trashed records are absent from the old visible catalog; a present
 * but unparseable identity remains inconclusive on Android, never absent.
 */
type MaintenanceQuery = { keys: string[]; revision: string | null };
const MAX_KEYS = 64;
const MAX_BODY = 210_000;
const validRevision = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);

export function parseMaintenanceQuery(value: unknown): MaintenanceQuery | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const q = value as Partial<MaintenanceQuery>;
  if (!Array.isArray(q.keys) || !q.keys.length || q.keys.length > MAX_KEYS ||
      q.keys.some(key => typeof key !== 'string' || !key.trim() || key === 'null' ||
        key.length > 512 || /[\u0000-\u001f\u007f-\u009f]/u.test(key)) ||
      new Set(q.keys).size !== q.keys.length ||
      (q.revision !== null && !validRevision(q.revision))) return null;
  return { keys: [...q.keys], revision: q.revision };
}

function identity(row: MediaRecord) {
  return {
    key: row.key, accountId: row.accountId, remoteId: row.remoteId,
    name: row.name, size: row.size, mimeType: row.mimeType, uploadedAt: row.uploadedAt,
    driveModifiedAt: row.driveModifiedAt, sha256Checksum: row.sha256Checksum,
    trashedAt: row.trashedAt, driveTrashed: row.driveTrashed,
  };
}
type MaintenanceItem =
  | { key: string; state: 'absent' }
  | { key: string; state: 'present'; item: ReturnType<typeof identity> };
type MaintenanceResult = { revision: string; items: MaintenanceItem[] };

export async function readNativeMaintenance(
  storage: DurableObjectStorage, revisionKey: string, prefix: string, input: unknown,
  stable: () => boolean, barrierClear: (tx: DurableObjectTransaction) => Promise<boolean>,
): Promise<MaintenanceResult | null> {
  const query = parseMaintenanceQuery(input);
  if (!query || !stable()) return null;
  const result = await storage.transaction(async tx => {
    if (!stable()) return null;
    const revision = await tx.get<string>(revisionKey) ?? 'legacy';
    if (!validRevision(revision) || (query.revision !== null && revision !== query.revision) ||
        !await barrierClear(tx) || !stable()) return null;
    const records = await tx.get<MediaRecord>(query.keys.map(key => prefix + key));
    const items: MaintenanceItem[] = [];
    for (const key of query.keys) {
      const storageKey = prefix + key;
      if (!records.has(storageKey)) { items.push({ key, state: 'absent' }); continue; }
      const row = records.get(storageKey);
      // A corrupt row at a requested canonical key invalidates the whole batch.
      if (!row || typeof row !== 'object' || row.key !== key ||
          ('accountId' in row && (typeof row.accountId !== 'string' || !row.accountId))) return null;
      if (row.trashedAt) items.push({ key, state: 'absent' });
      else items.push({ key, state: 'present', item: identity(row) });
    }
    return stable() ? { revision, items } : null;
  });
  if (!result || !stable() || (await storage.get<string>(revisionKey) ?? 'legacy') !== result.revision ||
      !stable()) return null;
  return result;
}

export async function handleNativeMaintenance(
  request: Request, read: (query: MaintenanceQuery) => Promise<MaintenanceResult | null>,
): Promise<Response> {
  const headers = { 'content-type': 'application/json', 'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff' };
  const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers });
  if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
  if (request.headers.get('origin') !== new URL(request.url).origin ||
      !/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? ''))
    return reply({ error: 'invalid_origin' }, 403);
  let query: MaintenanceQuery | null = null;
  try {
    if (!request.body) return reply({ error: 'invalid_maintenance_query' }, 400);
    const reader = request.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
    let bytes = 0, raw = '';
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        bytes += next.value.byteLength;
        if (bytes > MAX_BODY) { await reader.cancel(); return reply({ error: 'invalid_maintenance_query' }, 400); }
        raw += decoder.decode(next.value, { stream: true });
      }
      raw += decoder.decode();
    } finally { reader.releaseLock(); }
    query = parseMaintenanceQuery(JSON.parse(raw));
  } catch { return reply({ error: 'invalid_maintenance_query' }, 400); }
  if (!query) return reply({ error: 'invalid_maintenance_query' }, 400);
  try {
    const result = await read(query);
    return result ? reply(result) : reply({ error: 'maintenance_unconfirmed' }, 503);
  } catch { return reply({ error: 'maintenance_unconfirmed' }, 503); }
}
