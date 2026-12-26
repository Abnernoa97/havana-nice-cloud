import type { MediaRecord } from '../../src/services/media-types';
import { buildExactDuplicateCatalogProjection, buildDuplicateUploadCheckProjection, normalizeDuplicateUploadCheck, duplicateProvider } from '../duplicate-groups';
import { refreshGoogleAccessToken, getDriveFileMetadata } from '../google/transport';
import { json } from '../http/response';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

export async function handleDuplicateRoutes(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region duplicate-http
    if (url.pathname === '/api/media/duplicates' && request.method === 'GET') {
      const store = googleStore(env);
      let items = (await store.listDuplicateUploadCandidates('duplicates-analysis')).filter((item) => !item.trashedAt);

      // Older records predate checksum capture. Enrich a small batch per request so
      // analysis stays responsive and never blocks normal gallery work.
      const missing = items
        .filter((item) => duplicateProvider(item)==='google' && !item.sha256Checksum && !item.md5Checksum)
        .slice(0, 36);

      const byAccount = new Map<string, MediaRecord[]>();
      missing.forEach((item) => {
        const list = byAccount.get(item.accountId) ?? [];
        list.push(item);
        byAccount.set(item.accountId, list);
      });

      let enriched = 0;

      for (const [accountId, accountItems] of byAccount.entries()) {
        const account = await store.getStoredGoogleAccount(accountId);
        if (!account) continue;

        try {
          const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);

          for (let offset = 0; offset < accountItems.length; offset += 6) {
            const batch = accountItems.slice(offset, offset + 6);
            const results = await Promise.all(
              batch.map(async (item) => {
                try {
                  const metadata = await getDriveFileMetadata(accessToken, item.remoteId);
                  const updated: MediaRecord = {
                    ...item,
                    name: metadata.name?.trim() || item.name,
                    size: Number(metadata.size ?? item.size) || item.size,
                    mimeType: metadata.mimeType || item.mimeType,
                    driveModifiedAt: metadata.modifiedTime ?? item.driveModifiedAt ?? null,
                    md5Checksum: metadata.md5Checksum ?? null,
                    sha256Checksum: metadata.sha256Checksum ?? null,
                  };
                  // Skip only an exact no-op projection of the record already
                  // read above. Changed metadata keeps the existing write path.
                  if (JSON.stringify(updated) !== JSON.stringify(item)) {
                    await store.updateMedia(updated);
                  }
                  return Boolean(updated.sha256Checksum || updated.md5Checksum);
                } catch (error) {
                  console.error('Duplicate checksum enrichment failed', item.key, error);
                  return false;
                }
              }),
            );

            enriched += results.filter(Boolean).length;
          }
        } catch (error) {
          console.error('Duplicate account scan failed', accountId, error);
        }
      }

      if (enriched > 0) {
        items = (await store.listDuplicateUploadCandidates('duplicates-analysis-recheck')).filter((item) => !item.trashedAt);
      }

      // The catalog/Drive enrichment above stays in this authorized route.
      // Only its deterministic, read-only duplicate projection is delegated.
      return json({
        engine: 'multi-provider-checksum',
        ...buildExactDuplicateCatalogProjection(items, enriched),
      });
    }

    if (url.pathname === '/api/media/duplicates' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { files?: unknown } | null;
      const files = normalizeDuplicateUploadCheck(body);

      if (!files) {
        return json({ error: 'invalid_duplicate_check' }, { status: 400 });
      }

      const existing = (await googleStore(env).listDuplicateUploadCandidates())
        .filter((item) => !item.trashedAt);

      return json(buildDuplicateUploadCheckProjection(files, existing));
    }

// endregion duplicate-http
    return null;
}

