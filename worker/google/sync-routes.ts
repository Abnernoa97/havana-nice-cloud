import { isRecentDriveFullSync } from '../../src/features/drive/schedule';
import type { DriveSyncFile } from '../contracts/records';
import { refreshGoogleAccessToken } from './transport';
import { json } from '../http/response';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

export async function handleGoogleSync(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region google-sync-http
    // Record the first foreground-sync boundary as soon as the application
    // opens. Old Drive items not already in the catalog are intentionally not
    // reimported by background sync: some were removed from the gallery earlier.
    if (url.pathname === '/api/google/auto-sync/baseline' && request.method === 'POST') {
      const store = googleStore(env);
      const accounts = (await store.listStoredGoogleAccounts())
        .filter((account) => account.fullDriveAccess && account.lastSyncAt);
      for (const account of accounts) {
        await store.getAutoDriveSyncCutoff(account.id);
      }
      return json({ ok: true, prepared: accounts.length });
    }

    if (url.pathname === '/api/google/sync' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        accountId?: string;
        pageToken?: string | null;
        runId?: string;
        auto?: boolean;
      } | null;

      if(body?.auto===true&&env.GOOGLE_AUTO_FULL_SYNC_PAUSED==='1')return json({error:'drive_auto_sync_paused'},{status:409});
      const accountId = body?.accountId?.trim();
      const runId = body?.runId?.trim();

      if (!accountId || !runId) {
        return json({ error: 'invalid_sync_request' }, { status: 400 });
      }

      const store = googleStore(env);
      const account = await store.getStoredGoogleAccount(accountId);

      if (!account) {
        return json({ error: 'storage_account_not_found' }, { status: 404 });
      }

      if (!account.fullDriveAccess) {
        return json({
          error: 'drive_full_access_required',
          accountId,
          email: account.email,
        }, { status: 409 });
      }

      // Recheck first-page automatic sync against authoritative time.
      if (body?.auto === true && !body.pageToken && isRecentDriveFullSync(account.lastSyncAt, Date.now())) {
        return json({
          accountId: account.id, email: account.email, done: true, nextPageToken: null,
          counts: { folders: 0, media: 0, updated: 0 }, cleanup: null,
        });
      }

      let syncStage = 'token';

      try {
        const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
        let rootRemoteId = account.rootRemoteId ?? null;
        syncStage = 'root';

        if (!rootRemoteId) {
          const rootResponse = await fetch(
            'https://www.googleapis.com/drive/v3/files/root?fields=id',
            {
              headers: {
                authorization: `Bearer ${accessToken}`,
              },
            },
          );

          if (!rootResponse.ok) {
            return json({ error: 'google_drive_root_failed' }, { status: 502 });
          }

          const root = await rootResponse.json() as { id?: string };
          rootRemoteId = root.id ?? null;

          if (!rootRemoteId) {
            return json({ error: 'google_drive_root_missing' }, { status: 502 });
          }

          await store.upsertGoogleAccount({
            ...account,
            rootRemoteId,
          });
        }

        // The first actual Drive page initializes the account root inside
        // syncDriveBatch. Avoid an extra empty batch and full catalog read.
        syncStage = 'list';
        const driveUrl = new URL('https://www.googleapis.com/drive/v3/files');
        driveUrl.searchParams.set(
          'q',
          "trashed = false and (mimeType = 'application/vnd.google-apps.folder' or mimeType contains 'image/' or mimeType contains 'video/')",
        );
        driveUrl.searchParams.set(
          'fields',
          'nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime,parents,md5Checksum,sha256Checksum)',
        );
        driveUrl.searchParams.set('pageSize', '40');
        driveUrl.searchParams.set('spaces', 'drive');
        driveUrl.searchParams.set('corpora', 'user');
        driveUrl.searchParams.set('supportsAllDrives', 'true');
        driveUrl.searchParams.set('includeItemsFromAllDrives', 'true');

        if (body?.pageToken) {
          driveUrl.searchParams.set('pageToken', body.pageToken);
        }

        const driveResponse = await fetch(driveUrl.toString(), {
          headers: {
            authorization: `Bearer ${accessToken}`,
          },
        });

        if (!driveResponse.ok) {
          const detail = await driveResponse.text().catch(() => '');
          console.error('Google Drive sync page failed', account.email, driveResponse.status, detail.slice(0, 1000));
          return json({
            error: driveResponse.status === 403
              ? 'drive_full_access_required'
              : 'google_drive_sync_failed',
            stage: 'list',
            httpStatus: driveResponse.status,
            detail: detail.slice(0, 500),
          }, { status: driveResponse.status === 403 ? 409 : 502 });
        }

        const page = await driveResponse.json() as {
          nextPageToken?: string;
          files?: DriveSyncFile[];
        };

        syncStage = 'catalog';
        const counts = await store.syncDriveBatch(
          account,
          rootRemoteId,
          runId,
          page.files ?? [],
          body?.auto === true,
        );

        let cleanup: { removedMedia: number; removedFolders: number } | null = null;
        const done = !page.nextPageToken;

        if (done) {
          cleanup = await store.finishDriveSync(account.id, rootRemoteId, runId);
        }

        return json({
          accountId: account.id,
          email: account.email,
          done,
          nextPageToken: page.nextPageToken ?? null,
          counts,
          cleanup,
        });
      } catch (error) {
        console.error('Google Drive sync failed', account.email, syncStage, error);
        return json({
          error: 'google_drive_sync_failed',
          stage: syncStage,
          detail: error instanceof Error ? error.message : 'unknown_sync_error',
        }, { status: 502 });
      }
    }

// endregion google-sync-http
    return null;
}

