import { googleQuotaChanged } from '../account-quota';
import type { MediaRecord } from '../../src/services/media-types';
import { refreshGoogleAccessToken, getDriveAccount } from '../google/transport';
import { json } from '../http/response';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

// region trash-selection
export function trashSelectionKeys(keys: unknown): string[] {
  return Array.isArray(keys) ? [...new Set(keys.filter(
    (key): key is string => typeof key === 'string' && key.trim().length > 0,
  ))] : [];
}
// endregion trash-selection

export async function handleTrashRoutes(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region trash-http
    if (url.pathname === '/api/media/delete' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { keys?: unknown; duplicateKeepKey?:unknown } | null;
      const keys = trashSelectionKeys(body?.keys);

      if (!keys.length || keys.length > 500) {
        return json({ error: 'invalid_media_selection' }, { status: 400 });
      }

      // Moving to HAVANA NICE CLOUD's recycle bin is intentionally local-only.
      // The original stays untouched in its Google Drive account until permanent delete.
      const keep=body?.duplicateKeepKey;
      if(keep!==undefined&&(typeof keep!=='string'||!keep.trim()||keep.length>256||keys.includes(keep)||keys.length>25)){
        return json({error:'invalid_duplicate_selection'},{status:400});
      }
      const trashed = typeof keep==='string'
        ? await googleStore(env).trashExactDuplicateCopies(keys,keep,new Date().toISOString())
        : await googleStore(env).trashMediaFast(keys, new Date().toISOString());

      return json({
        trashedKeys: trashed.map((item) => item.key),
        failed: keys
          .filter((key) => !trashed.some((item) => item.key === key))
          .map((key) => ({ key, error: 'media_not_found' })),
      });
    }

    if (url.pathname === '/api/trash' && request.method === 'GET') {
      return json({
        items: await googleStore(env).listTrashedMedia(),
      }, {
        headers: {
          'cache-control': 'private, no-cache',
        },
      });
    }

    if (url.pathname === '/api/trash/restore' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { keys?: unknown } | null;
      const keys = trashSelectionKeys(body?.keys);

      if (!keys.length || keys.length > 30) {
        return json({ error: 'invalid_media_selection' }, { status: 400 });
      }

      const store = googleStore(env);
      const restored: MediaRecord[] = [];
      const failed: Array<{ key: string; error: string }> = [];
      // At most 30 selected media. Read only their referenced folders;
      // share repeated lookups within this request, never across requests.
      // Drime still validates its folder in its own deletion-safe transaction.
      const folderChecks = new Map<string, boolean>();
      const restoreFolderKey = async (media: MediaRecord): Promise<string | null> => {
        const key = media.folderKey;
        if (!key) return null;
        if (!folderChecks.has(key)) folderChecks.set(key, Boolean(await store.getFolder(key)));
        return folderChecks.get(key) ? key : null;
      };

      for (const key of keys) {
        const media = await store.getMedia(key);
        if (!media) {
          failed.push({ key, error: 'media_not_found' });
          continue;
        }

        // Drime restoration and permanent deletion share a transactional intent.
        if (media.storageProvider === 'drime' || media.accountId.startsWith('drime:')) {
          const updated=await store.restoreDrimeMedia(key);
          if(!updated)failed.push({key,error:'drime_restore_identity_unverified'});
          else restored.push(updated);
          continue;
        }

        if (!media.trashedAt) {
          const targetFolderKey = await restoreFolderKey(media);
          if (targetFolderKey !== media.folderKey) {
            const repaired: MediaRecord = {
              ...media,
              folderKey: targetFolderKey,
            };
            await store.updateMedia(repaired);
            restored.push(repaired);
          } else {
            restored.push(media);
          }
          continue;
        }

        if (media.driveTrashed === false) {
          const updated: MediaRecord = {
            ...media,
            folderKey: await restoreFolderKey(media),
            trashedAt: null,
            driveTrashed: false,
          };
          await store.updateMedia(updated);
          restored.push(updated);
          continue;
        }

        // Compatibility for items moved to Google Drive trash by the first recycle-bin version.
        const account = await store.getStoredGoogleAccount(media.accountId);
        if (!account) {
          failed.push({ key, error: 'storage_account_not_found' });
          continue;
        }

        try {
          const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
          const driveResponse = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(media.remoteId)}?supportsAllDrives=true`,
            {
              method: 'PATCH',
              headers: {
                authorization: `Bearer ${accessToken}`,
                'content-type': 'application/json',
              },
              body: JSON.stringify({ trashed: false }),
            },
          );

          if (!driveResponse.ok) {
            failed.push({ key, error: 'google_restore_http_' + driveResponse.status });
            continue;
          }

          const updated: MediaRecord = {
            ...media,
            folderKey: await restoreFolderKey(media),
            trashedAt: null,
            driveTrashed: false,
          };
          await store.updateMedia(updated);
          restored.push(updated);
        } catch (error) {
          console.error('Trash restore failed', media.key, error);
          failed.push({ key, error: 'google_restore_failed' });
        }
      }

      return json({ restored, failed });
    }

    if (url.pathname === '/api/trash/delete' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { keys?: unknown } | null;
      const keys = trashSelectionKeys(body?.keys);

      if (!keys.length || keys.length > 30) {
        return json({ error: 'invalid_media_selection' }, { status: 400 });
      }

      const store = googleStore(env);
      const deletedKeys: string[] = [];
      const failed: Array<{ key: string; error: string }> = [];
      const affectedAccountIds = new Set<string>();

      for (const key of keys) {
        const media = await store.getMedia(key);

        if (!media) {
          // Without the catalog entry we cannot verify the remote Drive file
          // or even determine which connected account owns it. Never report
          // permanent deletion as successful without that confirmation.
          failed.push({ key, error: 'media_not_found_delete_unverified' });
          continue;
        }

        if (!media.trashedAt) {
          failed.push({ key, error: 'media_not_in_trash' });
          continue;
        }

        // Drime never enters Google deletion or quota refresh.
        if (media.storageProvider === 'drime' || media.accountId.startsWith('drime:')) {
          const result=await store.deleteDrimeMedia(key);
          if(result.deleted)deletedKeys.push(key);
          else failed.push({key,error:result.error||'drime_delete_unconfirmed'});
          continue;
        }

        const account = await store.getStoredGoogleAccount(media.accountId);
        if (!account) {
          failed.push({ key, error: 'storage_account_not_found' });
          continue;
        }

        try {
          const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
          const driveResponse = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(media.remoteId)}?supportsAllDrives=true`,
            {
              method: 'DELETE',
              headers: {
                authorization: `Bearer ${accessToken}`,
              },
            },
          );

          if (!driveResponse.ok && driveResponse.status !== 404) {
            failed.push({ key, error: 'google_delete_http_' + driveResponse.status });
            continue;
          }

          await store.deleteMedia(key);
          deletedKeys.push(key);
          affectedAccountIds.add(media.accountId);

          const thumbnailCacheKey = new Request(
            `${url.origin}/__hn_thumb_cache/${encodeURIComponent(key)}`,
            { method: 'GET' },
          );
          ctx.waitUntil(caches.default.delete(thumbnailCacheKey));
        } catch (error) {
          console.error('Permanent trash delete failed', media.key, error);
          failed.push({ key, error: 'google_delete_failed' });
        }
      }

      for (const accountId of affectedAccountIds) {
        try {
          const account = await store.getStoredGoogleAccount(accountId);
          if (!account) continue;

          const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
          const about = await getDriveAccount(accessToken);
          const quotaLimit = about.storageQuota?.limit ? Number(about.storageQuota.limit) : null;
          const quotaUsage = about.storageQuota?.usage ? Number(about.storageQuota.usage) : null;

          const nextQuota = {
            quotaLimit: Number.isFinite(quotaLimit) ? quotaLimit : null,
            quotaUsage: Number.isFinite(quotaUsage) ? quotaUsage : null,
          };
          // Reuse the existing atomic quota observation owner. Equal values
          // need no revision; a late observation cannot revert a newer one.
          if (googleQuotaChanged(account, nextQuota)) {
            await store.applyGoogleQuotaObservations([{ account, next: nextQuota }]);
          }
        } catch (error) {
          console.error('Quota refresh after trash delete failed', accountId, error);
        }
      }

      return json({ deletedKeys, failed });
    }

// endregion trash-http
    return null;
}

