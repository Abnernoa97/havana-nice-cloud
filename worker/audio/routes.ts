import type { GoogleAccountStore } from '../index';
import type { StoredGoogleAccount } from '../contracts/records';
import { json } from '../http/response';
import { refreshGoogleAccessToken, type GoogleOAuthConfig } from '../google/transport';
import { audioMimeType, type AudioRecord } from '../audio-upload-policy';
import { normalizeAudioFolderName } from '../audio-folder-policy';
import { isMediaCatalogQuotaFailure, mediaCatalogRetryAfterSeconds, preferredMediaAcceptRanges, mediaAttachmentDisposition, projectedDriveMediaResponseHeaders } from '../media-delivery-projections';

type AudioStore = Pick<DurableObjectStub<GoogleAccountStore>,
  'listAudioFolders' | 'createAudioFolder' | 'updateAudioFolder' | 'deleteAudioFolder' |
  'moveAudio' | 'trashAudio' | 'listTrashedAudio' | 'restoreAudio' | 'listAudio' |
  'getAudio' | 'getStoredGoogleAccount'>;

// Shared validation for reversible trash and restore; no gallery IDs.
function validAudioSelection(value: unknown): string[] | null {
  const keys = Array.isArray(value) ? [...new Set(value)] : [];
  if (!keys.length || keys.length > 30 ||
      keys.some(key => typeof key !== 'string' || !/^[a-f0-9-]{36}$/i.test(key))) {
    return null;
  }
  return keys as string[];
}

/** Routes exclusive to the authenticated Audio library (upload routes remain separate). */
export async function handleAudioRequest<E extends GoogleOAuthConfig>(
  request: Request, url: URL, env: E, googleStore: (env: E) => AudioStore,
): Promise<Response | null> {
    // AUDIO folder metadata is its own Durable Object namespace.
    // Neither endpoint creates or changes a Drive directory or photo album.
    if (url.pathname === '/api/audio/folders' && request.method === 'GET') {
      return json({ folders: await googleStore(env).listAudioFolders() }, {
        headers: { 'cache-control': 'private, no-store' },
      });
    }
    if (url.pathname === '/api/audio/folders' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { name?: unknown; parentKey?: unknown } | null;
      const name = normalizeAudioFolderName(body?.name);
      const parentKey = body?.parentKey == null ? null : body.parentKey;
      if (!name || (parentKey !== null && (typeof parentKey !== 'string' || !/^[a-f0-9-]{36}$/i.test(parentKey)))) {
        return json({ error: 'invalid_audio_folder_name' }, { status: 400 });
      }
      const result = await googleStore(env).createAudioFolder(name, parentKey);
      if (!result) return json({ error: 'audio_parent_folder_not_found' }, { status: 404 });
      return json(result, {
        status: result.created ? 201 : 200,
        headers: { 'cache-control': 'private, no-store' },
      });
    }

    // Authenticated AUDIO folder settings. Gallery media are read only as cover IDs.
    if (url.pathname === '/api/audio/folders/update' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as Record<string, unknown> | null;
      const key = body?.key;
      const isKey = (value: unknown): value is string =>
        typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
      // Existing gallery imports can use legacy media keys, not only UUIDs.
      // The Durable Object checks that the reference is an actual live image.
      const isPhotoReference = (value: unknown): value is string =>
        typeof value === 'string' && value.length > 0 && value.length <= 256 &&
        !/[\/\\\u0000-\u001f\u007f]/u.test(value);
      if (!isKey(key) || !body || !['name', 'parentKey', 'coverMediaKey'].some(field =>
        Object.prototype.hasOwnProperty.call(body, field))) {
        return json({ error: 'invalid_audio_folder_update' }, { status: 400 });
      }
      const changes: { name?: string; parentKey?: string | null; coverMediaKey?: string | null } = {};
      if (Object.prototype.hasOwnProperty.call(body, 'name')) {
        const name = normalizeAudioFolderName(body.name);
        if (!name) return json({ error: 'invalid_audio_folder_name' }, { status: 400 });
        changes.name = name;
      }
      if (Object.prototype.hasOwnProperty.call(body, 'parentKey')) {
        if (body.parentKey !== null && !isKey(body.parentKey)) {
          return json({ error: 'invalid_audio_folder_parent' }, { status: 400 });
        }
        changes.parentKey = body.parentKey as string | null;
      }
      if (Object.prototype.hasOwnProperty.call(body, 'coverMediaKey')) {
        if (body.coverMediaKey !== null && !isPhotoReference(body.coverMediaKey)) {
          return json({ error: 'invalid_audio_folder_cover' }, { status: 400 });
        }
        changes.coverMediaKey = body.coverMediaKey as string | null;
      }
      const result = await googleStore(env).updateAudioFolder(key, changes);
      if ('error' in result) {
        const status = result.error === 'not_found' || result.error === 'parent_missing' ? 404
          : result.error === 'invalid_cover' ? 400 : 409;
        return json({ error: result.error }, { status, headers: { 'cache-control': 'private, no-store' } });
      }
      return json(result, { headers: { 'cache-control': 'private, no-store' } });
    }

    // Folder removal never deletes physical audio files; it rehomes nested files.
    if (url.pathname === '/api/audio/folders/delete' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { key?: unknown } | null;
      if (typeof body?.key !== 'string' || !/^[a-f0-9-]{36}$/i.test(body.key)) {
        return json({ error: 'invalid_audio_folder_key' }, { status: 400 });
      }
      const result = await googleStore(env).deleteAudioFolder(body.key);
      if (!result) return json({ error: 'audio_folder_not_found' }, { status: 404 });
      return json(result, {
        status: result.done ? 200 : 202,
        headers: { 'cache-control': 'private, no-store' },
      });
    }

    // Private AUDIO-only move; do not forward to gallery /api/media/move.
    if (url.pathname === '/api/audio/move' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { key?: unknown; folderKey?: unknown } | null;
      const key = body?.key;
      const folderKey = body?.folderKey;
      if (
        typeof key !== 'string' || !/^[a-f0-9-]{36}$/i.test(key) ||
        (folderKey !== null && (typeof folderKey !== 'string' || !/^[a-f0-9-]{36}$/i.test(folderKey)))
      ) {
        return json({ error: 'invalid_audio_move' }, { status: 400 });
      }
      const item = await googleStore(env).moveAudio(key, folderKey);
      if (!item) return json({ error: 'audio_or_folder_not_found' }, { status: 404 });
      return json({ item }, { headers: { 'cache-control': 'private, no-store' } });
    }

    // AUDIO's reversible recycle bin matches Photos' first BORRAR action.
    // No destructive Drive call, no gallery/trash cross-contamination.
    if (url.pathname === '/api/audio/delete' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { keys?: unknown } | null;
      const keys = validAudioSelection(body?.keys);
      if (!keys) return json({ error: 'invalid_audio_selection' }, { status: 400 });
      const result = await googleStore(env).trashAudio(keys);
      return json({ trashedKeys: result.trashedKeys,
        failed: result.failedKeys.map(key => ({ key, error: 'audio_not_found' })) },
        { headers: { 'cache-control': 'private, no-store' } });
    }

    if (url.pathname === '/api/audio/trash' && request.method === 'GET') {
      return json({ items: await googleStore(env).listTrashedAudio() }, {
        headers: { 'cache-control': 'private, no-store' },
      });
    }

    if (url.pathname === '/api/audio/trash/restore' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { keys?: unknown } | null;
      const keys = validAudioSelection(body?.keys);
      if (!keys) return json({ error: 'invalid_audio_selection' }, { status: 400 });
      const result = await googleStore(env).restoreAudio(keys);
      return json({ restoredKeys: result.restoredKeys, items: result.restoredItems,
        failed: result.failedKeys.map(key => ({ key, error: 'audio_not_in_trash' })) },
        { headers: { 'cache-control': 'private, no-store' } });
    }

    // Dedicated authenticated AUDIO list; never reads or repairs the gallery.
    if (url.pathname === '/api/audio' && request.method === 'GET') {
      return json({ items: await googleStore(env).listAudio() }, {
        headers: { 'cache-control': 'private, no-store' },
      });
    }

    // Range-capable, authenticated AUDIO stream. Never falls back to /api/media,
    // caches.default, OPFS or public Google Drive URLs.
    const audioContentMatch = url.pathname.match(/^\/api\/audio\/([^/]+)\/content$/);
    if (audioContentMatch && request.method === 'GET') {
      let audioKey: string;
      try {
        audioKey = decodeURIComponent(audioContentMatch[1]);
      } catch {
        return json({ error: 'invalid_audio_key' }, { status: 400 });
      }

      const store = googleStore(env);
      let audio: AudioRecord | null;
      let account: StoredGoogleAccount | null;
      try {
        audio = await store.getAudio(audioKey);
        if (!audio || audio.trashedAt) return json({ error: 'audio_not_found' }, { status: 404 });
        account = await store.getStoredGoogleAccount(audio.accountId);
        if (!account) return json({ error: 'storage_account_not_found' }, { status: 404 });
      } catch (error) {
        console.error('Audio source catalog read failed', error);
        const quota = isMediaCatalogQuotaFailure(error);
        const retrySeconds = mediaCatalogRetryAfterSeconds(new Date(), Date.now());
        return json(
          { error: 'audio_catalog_unavailable', reason: quota ? 'daily_quota' : 'storage_unavailable' },
          { status: 503, headers: { 'retry-after': String(quota ? retrySeconds : 60), 'cache-control': 'no-store' } },
        );
      }

      const requestedRange = request.headers.get('range');
      // Mobile HTML5 players send single byte ranges such as bytes=0-.
      // Reject malformed and multipart ranges instead of forwarding them.
      if (requestedRange && (requestedRange.length > 128 || !/^bytes=(?:\d+-\d*|-\d+)$/.test(requestedRange))) {
        return json({ error: 'invalid_audio_range' }, { status: 416 });
      }

      try {
        const token = await refreshGoogleAccessToken(account.refreshToken, env);
        const driveHeaders = new Headers({ authorization: `Bearer ${token}` });
        if (requestedRange) driveHeaders.set('range', requestedRange);
        const driveResponse = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(audio.remoteId)}?alt=media`,
          { headers: driveHeaders },
        );

        if (driveResponse.status === 416) {
          const headers = new Headers({ 'cache-control': 'private, no-store', 'accept-ranges': 'bytes' });
          const contentRange = driveResponse.headers.get('content-range');
          if (contentRange) headers.set('content-range', contentRange);
          return new Response(null, { status: 416, headers });
        }
        if ((driveResponse.status !== 200 && driveResponse.status !== 206) || !driveResponse.body) {
          return json({ error: 'audio_fetch_failed' }, { status: 502 });
        }

        const headers = new Headers({
          'content-type': audioMimeType(audio.name),
          'cache-control': 'private, no-store, no-transform',
          'accept-ranges': preferredMediaAcceptRanges(driveResponse.headers.get('accept-ranges')),
          'x-content-type-options': 'nosniff',
          'vary': 'Cookie',
        });
        if (url.searchParams.get('download') === '1') {
          headers.set('content-disposition', mediaAttachmentDisposition(audio.name));
        }
        for (const [name, value] of projectedDriveMediaResponseHeaders(driveResponse.headers)) {
          headers.set(name, value);
        }

        return new Response(driveResponse.body, { status: driveResponse.status, headers });
      } catch (error) {
        console.error('Audio streaming proxy failed', audio.key, error);
        return json({ error: 'audio_fetch_failed' }, { status: 502 });
      }
    }

    return null;
}
