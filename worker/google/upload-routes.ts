import { MAX_AUDIO_UPLOAD_BYTES, AUDIO_CHUNK_BYTES, isAllowedAudioUpload, audioMimeType, matchesAudioUploadRoute, type AudioRecord } from '../audio-upload-policy';
import { googleQuotaChanged, type GoogleQuotaValues } from '../account-quota';
import { normalizeDriveUploadName, normalizeDriveUploadSize, normalizeDriveUploadMimeType, normalizeDriveUploadFolderKey, normalizeDriveUploadEventName, isValidDriveUploadInput, eligibleDriveUploadAccounts, projectDriveUploadAccountSummary, projectDriveChunkResumeOffset, projectDriveUploadMediaRecord, needsNativeGoogleQuotaPreflight, parseNativeGoogleQuotaObservation } from '../upload-request-projections';
import type { MediaRecord } from '../../src/services/media-types';
import type { StoredGoogleAccount, UploadSessionRecord } from '../contracts/records';
import { refreshGoogleAccessToken, generateFreshNativeGoogleId, initiateDriveUpload, getDriveAccount, getDriveFileMetadata } from './transport';
import { json } from '../http/response';
import type { Env } from '../contracts/env';
import { googleStore } from '../storage/lookup';

export async function handleNativeRegistration(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region native-register-http
    if (url.pathname === '/api/media/register' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        remoteId?: string;
        accountId?: string;
        accountEmail?: string;
        name?: string;
        size?: number;
        mimeType?: string;
        eventName?: string;
        folderKey?: string | null;
      } | null;

      const remoteId = body?.remoteId?.trim();
      const accountId = body?.accountId?.trim();
      const accountEmail = body?.accountEmail?.trim();
      const name = body?.name?.trim();
      const size = Number(body?.size ?? 0);
      const mimeType = body?.mimeType?.trim() || 'application/octet-stream';
      const eventName = body?.eventName?.trim() || 'UNSORTED';
      const folderKey = body?.folderKey?.trim() || null;

      if (!remoteId || !accountId || !accountEmail || !name || !Number.isFinite(size) || size < 0) {
        return json({ error: 'invalid_media_record' }, { status: 400 });
      }

      const store = googleStore(env);
      const validAccount = await store.getStoredGoogleAccount(accountId);

      if (!validAccount || validAccount.id !== accountId || validAccount.email !== accountEmail) {
        return json({ error: 'unknown_storage_account' }, { status: 400 });
      }

      let driveMetadata: Awaited<ReturnType<typeof getDriveFileMetadata>> | null = null;
      try {
        const accessToken = await refreshGoogleAccessToken(validAccount.refreshToken, env);
        driveMetadata = await getDriveFileMetadata(accessToken, remoteId);
      } catch (error) {
        console.error('Checksum enrichment after media registration failed', remoteId, error);
      }

      const record: MediaRecord = {
        key: crypto.randomUUID(),
        remoteId,
        accountId,
        accountEmail,
        name: driveMetadata?.name?.trim() || name,
        size: Number(driveMetadata?.size ?? size) || size,
        mimeType: driveMetadata?.mimeType || mimeType,
        eventName,
        folderKey,
        uploadedAt: new Date().toISOString(),
        source: 'app',
        driveModifiedAt: driveMetadata?.modifiedTime ?? null,
        md5Checksum: driveMetadata?.md5Checksum ?? null,
        sha256Checksum: driveMetadata?.sha256Checksum ?? null,
      };

      // Check issued receipts even after the admission gate is turned OFF,
      // so already-started sessions can finish without a new identity or scan.
      const direct = await store.registerFreshNativeGoogleMedia(record, driveMetadata);
      if (direct.kind === 'registered') return json({ item: direct.item }, { status: 201 });
      if (direct.kind === 'pending') return json({ error: 'native_google_registration_pending' }, { status: 409 });
      const item = await store.registerNativeMediaRecoverable(record);
      return json({ item }, { status: 201 });
    }

// endregion native-register-http
    return null;
}

export async function handleGoogleUpload(request: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response | null> {
// region google-upload-http
    if (url.pathname === '/api/google/upload/fast' && request.method === 'POST') {
      const rawName = request.headers.get('x-file-name')?.trim();
      const name = rawName ? decodeURIComponent(rawName) : '';
      const size = normalizeDriveUploadSize(request.headers.get('x-file-size'));
      const type = normalizeDriveUploadMimeType(request.headers.get('x-file-type'));

      if (!request.body || !isValidDriveUploadInput(name, size)) {
        return json({ error: 'invalid_fast_upload_request' }, { status: 400 });
      }

      const store = googleStore(env);
      const accounts = await store.listStoredGoogleAccounts();
      const eligible = eligibleDriveUploadAccounts(accounts, size);

      if (!eligible.length) {
        return json({ error: 'no_google_account_has_enough_space' }, { status: 413 });
      }

      const selected = eligible[0].account;

      try {
        const accessToken = await refreshGoogleAccessToken(selected.refreshToken, env);
        const sessionUrl = await initiateDriveUpload(accessToken, name, type, size);

        const googleResponse = await fetch(sessionUrl, {
          method: 'PUT',
          redirect: 'manual',
          headers: {
            'content-type': type,
            'content-length': String(size),
            'content-range': `bytes 0-${size - 1}/${size}`,
          },
          body: request.body,
        });

        if (!googleResponse.ok) {
          const detail = await googleResponse.text().catch(() => '');
          console.error('Google fast upload failed', googleResponse.status, detail);
          return json({ error: 'google_fast_upload_failed' }, { status: 502 });
        }

        const file = await googleResponse.json() as {
          id?: string;
          name?: string;
          size?: string;
          mimeType?: string;
        };

        if (!file.id) {
          return json({ error: 'google_upload_missing_file_id' }, { status: 502 });
        }

        return json({
          file,
          account: projectDriveUploadAccountSummary(selected, eligible[0].freeBytes),
        });
      } catch (error) {
        console.error('Google fast upload failed', selected.email, error);
        return json({ error: 'google_fast_upload_failed' }, { status: 502 });
      }
    }

    if (url.pathname === '/api/google/upload/native-session' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        name?: string;
        size?: number;
        type?: string;
        folderKey?: string | null;
      } | null;

      const name = normalizeDriveUploadName(body?.name);
      const size = normalizeDriveUploadSize(body?.size);
      const type = normalizeDriveUploadMimeType(body?.type);

      if (!isValidDriveUploadInput(name, size)) {
        return json({ error: 'invalid_upload_request' }, { status: 400 });
      }

      const store = googleStore(env);
      const folderKey = normalizeDriveUploadFolderKey(body?.folderKey);
      if (folderKey && !await store.getFolder(folderKey)) {
        return json({ error: 'folder_not_found' }, { status: 409 });
      }
      const accounts = await store.listStoredGoogleAccounts();
      const eligible = eligibleDriveUploadAccounts(accounts, size);

      if (!eligible.length) {
        return json({ error: 'no_google_account_has_enough_space' }, { status: 413 });
      }

      // Near the capacity boundary, confirm actual Google quota before
      // admitting a new native transfer. This protects batched quota updates;
      // it is not a reservation against concurrent remote usage.
      let selected = eligible[0].account;
      let selectedFreeBytes = eligible[0].freeBytes;
      try {
        const observations: Array<{ account: StoredGoogleAccount; next: GoogleQuotaValues }> = [];
        let admission: { account: StoredGoogleAccount; freeBytes: number } | null = null;
        for (const candidate of eligible) {
          if (!needsNativeGoogleQuotaPreflight(candidate.freeBytes, size)) {
            admission = candidate;
            break;
          }
          const accessToken = await refreshGoogleAccessToken(candidate.account.refreshToken, env);
          const about = await getDriveAccount(accessToken);
          const live = parseNativeGoogleQuotaObservation(about.storageQuota);
          if (!live) return json({ error: 'google_upload_capacity_unverified' }, { status: 503 });
          const next = { quotaLimit: live.quotaLimit, quotaUsage: live.quotaUsage };
          if (googleQuotaChanged(candidate.account, next)) observations.push({ account: candidate.account, next });
          if (live.freeBytes >= size) {
            admission = { account: candidate.account, freeBytes: live.freeBytes };
            break;
          }
        }
        for (let offset = 0; offset < observations.length; offset += 64) {
          await store.applyGoogleQuotaObservations(observations.slice(offset, offset + 64));
        }
        if (!admission) return json({ error: 'no_google_account_has_enough_space' }, { status: 413 });
        selected = admission.account;
        selectedFreeBytes = admission.freeBytes;
        const accessToken = await refreshGoogleAccessToken(selected.refreshToken, env);
        // New native visual uploads may use a provider-generated unused ID.
        // The existing APK receives the same sessionUrl/account response.
        const directIndex = env.NATIVE_GOOGLE_DIRECT_INDEX_ENABLED === '1' &&
          Number.isSafeInteger(size) && (type.startsWith('image/') || type.startsWith('video/'));
        let sessionUrl: string;
        if (directIndex) {
          const freshRemoteId = await generateFreshNativeGoogleId(accessToken);
          sessionUrl = await initiateDriveUpload(accessToken, name, type, size, freshRemoteId);
          if (!await store.reserveFreshNativeGoogleIdentity(selected.id, freshRemoteId, size)) {
            return json({ error: 'google_upload_identity_conflict' }, { status: 409 });
          }
        } else {
          sessionUrl = await initiateDriveUpload(accessToken, name, type, size);
        }

        return json({
          sessionUrl,
          account: projectDriveUploadAccountSummary(selected, selectedFreeBytes),
        });
      } catch (error) {
        console.error('Native upload session failed', selected.email, error);
        return json({ error: 'google_upload_session_failed' }, { status: 502 });
      }
    }

    if ((url.pathname === '/api/google/upload/session' || url.pathname === '/api/audio/upload/session') && request.method === 'POST') {
      const audioUpload = url.pathname === '/api/audio/upload/session';
      const body = await request.json().catch(() => null) as {
        name?: string;
        size?: number;
        type?: string;
        folderKey?: string | null;
        eventName?: string;
        nativeDirect?: boolean;
      } | null;
      const nativeAudio = audioUpload && body?.nativeDirect === true;

      const name = normalizeDriveUploadName(body?.name);
      const size = normalizeDriveUploadSize(body?.size);
      const type = normalizeDriveUploadMimeType(body?.type);
      const folderKey = audioUpload
        ? (body?.folderKey == null ? null : typeof body.folderKey === 'string' && /^[a-f0-9-]{36}$/i.test(body.folderKey) ? body.folderKey : '__invalid_audio_folder__')
        : normalizeDriveUploadFolderKey(body?.folderKey);
      const eventName = audioUpload ? 'AUDIO' : normalizeDriveUploadEventName(body?.eventName);

      if (audioUpload && size > MAX_AUDIO_UPLOAD_BYTES) {
        return json({ error: 'audio_file_too_large', maxBytes: MAX_AUDIO_UPLOAD_BYTES }, { status: 413 });
      }
      if (audioUpload && !isAllowedAudioUpload(name, size, type)) {
        return json({ error: 'only_mp3_or_m4a_files_allowed' }, { status: 415 });
      }
      if (!isValidDriveUploadInput(name, size)) {
        return json({ error: 'invalid_upload_request' }, { status: 400 });
      }

      const store = googleStore(env);

      if (audioUpload && folderKey) {
        if (!await store.getAudioFolder(folderKey)) {
          return json({ error: 'audio_folder_not_found' }, { status: 400 });
        }
      } else if (!audioUpload && folderKey) {
        if (!await store.getFolder(folderKey)) {
          return json({ error: 'folder_not_found' }, { status: 400 });
        }
      }

      const accounts = await store.listStoredGoogleAccounts();
      const eligible = eligibleDriveUploadAccounts(accounts, size);

      if (!eligible.length) {
        return json({ error: 'no_google_account_has_enough_space' }, { status: 413 });
      }

      const selected = eligible[0].account;

      try {
        const accessToken = await refreshGoogleAccessToken(selected.refreshToken, env);
        const sessionUrl = await initiateDriveUpload(accessToken, name, audioUpload ? audioMimeType(name) : type, size);
        const uploadKey = crypto.randomUUID();

        await store.registerUploadSession({
          key: uploadKey,
          sessionUrl,
          accountId: selected.id,
          accountEmail: selected.email,
          accountDisplayName: selected.displayName,
          fileName: name,
          mimeType: audioUpload ? audioMimeType(name) : type,
          size,
          folderKey,
          eventName,
          ...(audioUpload ? { category: 'audio' as const } : {}),
          ...(nativeAudio ? { nativeAudio: true as const } : {}),
          createdAt: new Date().toISOString(),
        });

        // Housekeeping touches only incomplete AUDIO session metadata and
        // never delays this upload response or deletes Google Drive files.
        if (audioUpload) {
          ctx.waitUntil(store.pruneAbandonedAudioUploadSessions().catch(error => {
            console.error('AUDIO upload metadata cleanup failed', error);
          }));
        }

        return json({
          uploadKey,
          ...(nativeAudio ? { sessionUrl } : {}),
          chunkSize: audioUpload ? AUDIO_CHUNK_BYTES : 4 * 1024 * 1024,
          account: projectDriveUploadAccountSummary(selected, eligible[0].freeBytes),
        });
      } catch (error) {
        console.error('Google upload session failed', selected.email, error);
        return json({ error: 'google_upload_session_failed' }, { status: 502 });
      }
    }

    // Native AUDIO shares the direct resumable Drive transport, but its
    // session key and final registration belong exclusively to AUDIO.
    if (url.pathname === '/api/audio/upload/native-register' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as {
        uploadKey?: string; remoteId?: string;
      } | null;
      const uploadKey = typeof body?.uploadKey === 'string' ? body.uploadKey.trim() : '';
      const remoteId = typeof body?.remoteId === 'string' ? body.remoteId.trim() : '';
      if (!uploadKey || !remoteId) {
        return json({ error: 'invalid_audio_registration' }, { status: 400 });
      }

      const store = googleStore(env);
      const upload = await store.getUploadSession(uploadKey);
      if (!upload || upload.category !== 'audio' || upload.nativeAudio !== true) {
        return json({ error: 'native_audio_session_not_found' }, { status: 404 });
      }
      if (upload.remoteId && upload.remoteId !== remoteId) {
        return json({ error: 'native_audio_remote_mismatch' }, { status: 409 });
      }

      // Derive all catalog identity from the saved session and Google, never
      // from client-provided MIME, folder, account, size or name.
      const account = await store.getStoredGoogleAccount(upload.accountId);
      if (!account || account.id!==upload.accountId || account.email!==upload.accountEmail) return json({ error: 'unknown_storage_account' }, { status: 400 });

      try {
        const accessToken = await refreshGoogleAccessToken(account.refreshToken, env);
        const metadata = await getDriveFileMetadata(accessToken, remoteId);
        const actualSize = Number(metadata.size);
        if (metadata.id !== remoteId || metadata.name !== upload.fileName ||
            actualSize !== upload.size ||
            !isAllowedAudioUpload(metadata.name, actualSize, metadata.mimeType ?? '') ||
            audioMimeType(metadata.name) !== upload.mimeType) {
          return json({ error: 'native_audio_metadata_mismatch' }, { status: 409 });
        }

        // Store physical confirmation before idempotent catalog registration.
        // Keep the completed session for retries; cleanup never discards
        // completed sessions and a retry cannot upload another physical file.
        if (!await store.confirmNativeAudioSession(uploadKey, remoteId)) {
          return json({ error: 'native_audio_remote_mismatch' }, { status: 409 });
        }
        const record: AudioRecord = {
          key: crypto.randomUUID(), remoteId,
          accountId: upload.accountId, accountEmail: upload.accountEmail,
          name: metadata.name, size: actualSize, mimeType: upload.mimeType,
          folderKey: upload.folderKey ?? null, uploadedAt: new Date().toISOString(),
          md5Checksum: metadata.md5Checksum ?? null,
          sha256Checksum: metadata.sha256Checksum ?? null,
        };
        const item = await store.registerAudioIdempotent(record);
        return json({ item }, { status: 201 });
      } catch (error) {
        console.error('Native AUDIO finalization failed', uploadKey, error);
        return json({ error: 'native_audio_registration_pending' }, { status: 502 });
      }
    }

    if ((url.pathname === '/api/google/upload/chunk' || url.pathname === '/api/audio/upload/chunk') && request.method === 'POST') {
      const audioChunk = url.pathname === '/api/audio/upload/chunk';
      const uploadKey = request.headers.get('x-upload-key')?.trim();
      const start = Number(request.headers.get('x-upload-start') ?? NaN);

      if (!uploadKey || !Number.isSafeInteger(start) || start < 0) {
        return json({ error: 'invalid_upload_chunk' }, { status: 400 });
      }

      const store = googleStore(env);
      const upload = await store.getUploadSession(uploadKey);

      if (!upload) {
        return json({ error: 'upload_session_not_found' }, { status: 404 });
      }
      if (!matchesAudioUploadRoute(upload.category, audioChunk)) {
        return json({ error: 'upload_category_mismatch' }, { status: 409 });
      }
      if (upload.nativeAudio === true) {
        return json({ error: 'native_audio_direct_session' }, { status: 409 });
      }

      if (upload.remoteId) {
        const record: MediaRecord = projectDriveUploadMediaRecord(
          upload, crypto.randomUUID(), new Date().toISOString(), null,
        );
        const item = audioChunk
          ? await store.registerAudioIdempotent(record)
          : await store.registerMediaIdempotent(record);
        await store.deleteUploadSession(uploadKey);

        return json({
          complete: true,
          file: {
            id: upload.remoteId,
            name: item.name,
            size: String(item.size),
            mimeType: item.mimeType,
          },
          item,
          account: {
            id: upload.accountId,
            email: upload.accountEmail,
            displayName: upload.accountDisplayName,
          },
        });
      }

      const chunk = await request.arrayBuffer();
      const length = chunk.byteLength;

      if (!length || (audioChunk && length > AUDIO_CHUNK_BYTES) || start + length > upload.size) {
        return json({ error: 'invalid_upload_chunk_size' }, { status: 400 });
      }

      const end = start + length - 1;

      try {
        const googleResponse = await fetch(upload.sessionUrl, {
          method: 'PUT',
          redirect: 'manual',
          headers: {
            'content-type': upload.mimeType || 'application/octet-stream',
            'content-length': String(length),
            'content-range': `bytes ${start}-${end}/${upload.size}`,
          },
          body: chunk,
        });

        if (googleResponse.status === 308) {
          const committedRange = googleResponse.headers.get('range');
          // A Drive 308 without Range acknowledges zero bytes.
          const nextOffset = projectDriveChunkResumeOffset(committedRange);
          const nextSessionUrl = googleResponse.headers.get('location');

          if (nextSessionUrl && nextSessionUrl !== upload.sessionUrl) {
            await store.registerUploadSession({
              ...upload,
              sessionUrl: nextSessionUrl,
            });
          }

          return json({
            complete: false,
            nextOffset,
          });
        }

        if (!googleResponse.ok) {
          const detail = await googleResponse.text().catch(() => '');
          console.error('Google chunk upload failed', googleResponse.status, detail);
          return json({ error: 'google_chunk_upload_failed' }, { status: 502 });
        }

        const file = await googleResponse.json() as {
          id?: string;
          name?: string;
          size?: string;
          mimeType?: string;
          md5Checksum?: string;
          sha256Checksum?: string;
        };

        if (!file.id) {
          return json({ error: 'google_upload_missing_file_id' }, { status: 502 });
        }

        const completedUpload: UploadSessionRecord = {
          ...upload,
          remoteId: file.id,
          remoteName: file.name || upload.fileName,
          remoteSize: Number(file.size ?? upload.size),
          remoteMimeType: file.mimeType || upload.mimeType,
        };

        // Persist physical completion first. If catalog registration is interrupted,
        // the same uploadKey can finalize later without creating another Drive file.
        await store.registerUploadSession(completedUpload);

        const record: MediaRecord = projectDriveUploadMediaRecord(
          upload, crypto.randomUUID(), new Date().toISOString(), file,
        );
        const item = audioChunk
          ? await store.registerAudioIdempotent(record)
          : await store.registerMediaIdempotent(record);
        await store.deleteUploadSession(uploadKey);

        return json({
          complete: true,
          file,
          item,
          account: {
            id: upload.accountId,
            email: upload.accountEmail,
            displayName: upload.accountDisplayName,
          },
        });
      } catch (error) {
        console.error('Google chunk upload proxy failed', uploadKey, error);
        return json({ error: 'google_chunk_upload_failed' }, { status: 502 });
      }
    }

// endregion google-upload-http
    return null;
}

