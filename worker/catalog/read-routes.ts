import type { MediaRecord } from '../../src/services/media-types';
import { clientHasCurrentCatalogVersion, validSnapshotCertificate } from '../../src/services/catalog-conditional-version';
import { buildBootstrapCatalogResponse, classifyBootstrapStorageFailure } from '../bootstrap-catalog';
import type { PublicGoogleAccount, FolderRecord } from '../contracts/records';
import { DRIVE_SCOPE } from '../google/transport';
import { json } from '../http/response';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

export async function handleCatalogRead(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region catalog-read
    // Private point lookup; no scan, provider or mutation.
    if (url.pathname === '/api/catalog/item' && request.method === 'GET') {
      const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
      const key = url.searchParams.get('key');
      const kind = url.searchParams.get('kind');
      if (!key || key.length > 512 || /[\u0000-\u001f\u007f]/u.test(key) ||
          url.searchParams.getAll('key').length !== 1 || url.searchParams.getAll('kind').length !== 1 ||
          (kind !== 'photo' && kind !== 'video' && kind !== 'audio')) {
        return json({ error: 'invalid_catalog_item' }, { status: 400, headers });
      }
      try {
        const store = googleStore(env);
        const row = kind === 'audio' ? await store.getAudio(key) : await store.getMedia(key);
        if (!row || row.key !== key || row.trashedAt ||
            (kind !== 'audio' && !row.mimeType.startsWith(kind === 'photo' ? 'image/' : 'video/')) ||
            ('driveTrashed' in row && row.driveTrashed)) return json({ item: null }, { headers });
        return json({ item: {
          key: row.key, accountId: row.accountId, remoteId: row.remoteId,
          name: row.name, size: row.size, mimeType: row.mimeType, uploadedAt: row.uploadedAt,
          driveModifiedAt: 'driveModifiedAt' in row ? row.driveModifiedAt : null,
          sha256Checksum: 'sha256Checksum' in row ? row.sha256Checksum : null,
          trashedAt: null, driveTrashed: false,
        } }, { headers });
      } catch (error) {
        return json({ error: 'catalog_item_unavailable', reason: classifyBootstrapStorageFailure(error) },
          { status: 503, headers });
      }
    }

    if (url.pathname === '/api/bootstrap' && request.method === 'GET') {
      const store = googleStore(env);
      let etag = '';
      let stage = 'accounts';
      let recoveredSnapshotProof: string | null = null;
      let accounts: PublicGoogleAccount[];
      let folders: FolderRecord[];
      let items: MediaRecord[];
      try {
        const revision = await store.getCatalogRevision();
        etag = '"hn-catalog-' + revision + '"';
        if (clientHasCurrentCatalogVersion(request.headers, etag)) {
          const proof=request.headers.get('x-hn-catalog-snapshot-proof');
          if(env.CATALOG_DELTA_ENABLED==='1' && request.headers.get('x-hn-catalog-delta')==='1' &&
             proof && /^[0-9a-f-]{36}$/i.test(proof)){
            await store.renewCatalogProof(revision,proof).catch(()=>false);
          }
          return new Response(null, { status: 304, headers: { etag, 'cache-control': 'no-store' } });
        }
        console.info('hn-catalog-request',{delta:request.headers.get('x-hn-catalog-delta')==='1',base:request.headers.has('x-hn-catalog-version')||request.headers.has('if-none-match'),proof:request.headers.get('x-hn-catalog-snapshot-proof')?.startsWith('c1.')?'signed':request.headers.has('x-hn-catalog-snapshot-proof')?'other':'absent',native:/^okhttp\//i.test(request.headers.get('user-agent')??'')});
        if (env.CATALOG_DELTA_ENABLED === '1' &&
            request.headers.get('x-hn-catalog-delta') === '1') {
          stage = 'catalog';
          const applicationTag = request.headers.get('x-hn-catalog-version')?.replace(/^W\//,'');
          const standardTag = request.headers.get('if-none-match')?.replace(/^W\//,'');
          const baseTag = applicationTag ?? standardTag;
          const baseMatch = baseTag?.match(/^"hn-catalog-([A-Za-z0-9_-]{1,128})"$/);
          const snapshotProof = request.headers.get('x-hn-catalog-snapshot-proof');
          if (baseMatch && (!applicationTag || !standardTag || applicationTag === standardTag) &&
              validSnapshotCertificate(snapshotProof)) {
            const delta = await store.readCatalogDelta(baseMatch[1], snapshotProof, request.headers.get('x-hn-catalog-folders')==='1', request.headers.get('x-hn-catalog-large')==='1');
            console.info('hn-catalog-delta-result',{ok:!!delta});
            if (delta) {
              const deltaTag = '"hn-catalog-' + delta.revision + '"';
              return json({ kind: 'catalog-delta-v1', ...delta }, {
                headers: { 'cache-control': 'private, no-store', etag: deltaTag },
              });
            }
          } else console.info('hn-catalog-delta-skip',{base:!!baseMatch,agree:!applicationTag||!standardTag||applicationTag===standardTag,proof:validSnapshotCertificate(snapshotProof)});
            const snapshot = await store.readCertifiedCatalogSnapshot();
          if (!snapshot) {
            return json({ error: 'bootstrap_catalog_changed_during_read' }, {
              status: 503, headers: { 'cache-control': 'private, no-store' },
            });
          }
          const snapshotTag = '"hn-catalog-' + snapshot.revision + '"';
          return json(buildBootstrapCatalogResponse({
            configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
            callback: `${url.origin}/api/oauth/google/callback`,
            scope: DRIVE_SCOPE,
          }, snapshot.accounts, snapshot.folders, snapshot.items, snapshotTag), {
            headers: { 'cache-control': 'private, no-store', etag: snapshotTag,
              'x-hn-catalog-snapshot-proof': snapshot.snapshotProof },
          });
        }
        const legacySnapshot = await store.readCertifiedCatalogSnapshot();
        if (legacySnapshot && legacySnapshot.revision === revision) {
          ({ accounts, folders, items } = legacySnapshot);
          if (env.CATALOG_DELTA_ENABLED === '1') recoveredSnapshotProof = legacySnapshot.snapshotProof;
        } else {
          if (await store.getCatalogRevision() !== revision) {
            return json({error: 'bootstrap_catalog_changed_during_read'}, {status: 503});
          }
          accounts = await store.listBootstrapAccounts(revision);
          stage = 'folders';
          folders = await store.listBootstrapFolders(revision);
          stage = 'media';
          items = await store.listBootstrapMedia(revision);
        }
        if (await store.getCatalogRevision() !== revision) {
          return json({error: 'bootstrap_catalog_changed_during_read'}, {status: 503});
        }
      } catch (error) {
        console.error('bootstrap storage read failed', stage, error);
        const reason = classifyBootstrapStorageFailure(error);
        return json(
          { error: 'bootstrap_storage_read_failed', stage, reason },
          { status: 503 },
        );
      }

      return json(buildBootstrapCatalogResponse({
        configured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
        callback: `${url.origin}/api/oauth/google/callback`,
        scope: DRIVE_SCOPE,
      }, accounts, folders, items, etag), {
        headers: {
          'cache-control': 'private, no-cache',
          etag,
          ...(recoveredSnapshotProof ? { 'x-hn-catalog-snapshot-proof': recoveredSnapshotProof } : {}),
        },
      });
    }

// endregion catalog-read
    return null;
}

