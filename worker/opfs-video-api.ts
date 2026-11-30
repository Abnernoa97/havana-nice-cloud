/**
 * Secondary video storage API. This module must never write to the primary
 * catalog or use the primary Google account. All writes use a separate DO key.
 */
export interface OpfsVideoRecord {
  sourceKey: string;
  sourceProof?: string;
  compressedSha256?: string;
  remoteId: string;
  name: string;
  mimeType: string;
  originalSize: number;
  compressedSize: number;
  accountEmail: string;
  storedAt: string;
}

export interface OpfsUpload {
  key: string;
  sessionUrl: string;
  accountId: string;
  accountEmail: string;
  accountDisplayName: string;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  opfsSourceKey?: string;
  opfsOriginalSize?: number;
  opfsSourceProof?: string;
  remoteId?: string;
  remoteName?: string;
  remoteSize?: number;
  remoteMimeType?: string;
}

interface SecondaryAccount {
  id: string;
  email: string;
  displayName: string;
  refreshToken: string;
}
export interface OpfsVideoStore {
  listStoredGoogleAccounts(): Promise<SecondaryAccount[]>;
  getOpfsVideo(sourceKey: string): Promise<OpfsVideoRecord | null>;
  listOpfsVideos(): Promise<OpfsVideoRecord[]>;
  putOpfsVideo(record: OpfsVideoRecord): Promise<void>;
  getUploadSession(key: string): Promise<OpfsUpload | null>;
  getOpfsActiveUpload(sourceKey: string): Promise<OpfsUpload | null>;
  claimOpfsUploadInitialization(sourceKey: string): Promise<string | null>;
  releaseOpfsUploadInitialization(sourceKey: string, token: string): Promise<void>;
  registerUploadSession(upload: OpfsUpload): Promise<void>;
  deleteUploadSession(key: string): Promise<void>;
}
export interface OpfsVideoServices {
  accessToken(refreshToken: string): Promise<string>;
  initiateUpload(token: string, name: string, mime: string, size: number): Promise<string>;
  quota(token: string): Promise<{ storageQuota?: { usage?: string; limit?: string } }>;
  metadata(token: string, id: string): Promise<{ size?: string; name?: string; mimeType?: string; sha256Checksum?:string; id?:string; createdTime?:string; modifiedTime?:string; trashed?:boolean }>;
  sourceAllowed(sourceKey: string): Promise<boolean>;
  sourceProof?(sourceKey:string):Promise<string|null>;
}
const BLOCK_BYTES = 4 * 1024 * 1024;
const RESERVE_BYTES = 64 * 1024 * 1024;
function reply(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
  });
}
async function connected(store: OpfsVideoStore): Promise<SecondaryAccount | null> {
  const accounts = await store.listStoredGoogleAccounts();
  return accounts.length === 1 ? accounts[0] : null;
}
function isValidSource(key: string): boolean {
  return /^[a-zA-Z0-9_:\-.]{1,160}$/.test(key);
}
/** Native consumers must prove the exact original revision and derivative bytes.
 * Legacy PWA records remain readable only on their preexisting route. */
async function verifiedNativeRecord(record:OpfsVideoRecord,services:OpfsVideoServices):Promise<boolean> {
  return Boolean(record.sourceProof && record.sourceProof.length<=4096 &&
    record.compressedSha256 && /^[a-f0-9]{64}$/.test(record.compressedSha256) &&
    record.mimeType.split(';')[0].trim().toLowerCase()==='video/webm' &&
    Number.isSafeInteger(record.originalSize) && Number.isSafeInteger(record.compressedSize) &&
    record.compressedSize>4 && record.compressedSize<record.originalSize &&
    record.remoteId && record.remoteId.length<=512 && record.storedAt &&
    await services.sourceProof?.(record.sourceKey)===record.sourceProof);
}
/** Historical records were registered against sourceKey, not an exact source
 * revision. Accept them only with current source size, chronology and fresh
 * secondary Drive metadata. This is compatibility evidence, not proof of the
 * original compression-time digest. Never rewrite or upgrade a legacy row. */
function legacySourceEligible(record:OpfsVideoRecord,proof:string):boolean {
  try {
    const fields=JSON.parse(proof);
    const revision=Date.parse(fields[3]);
    const stored=Date.parse(record.storedAt);
    return !record.sourceProof && Array.isArray(fields) && fields.length===7 &&
      fields[0]===record.sourceKey && fields[5]===record.originalSize &&
      Number.isFinite(revision) && Number.isFinite(stored) && revision<=stored &&
      record.mimeType.split(';')[0].trim().toLowerCase()==='video/webm' &&
      Number.isSafeInteger(record.originalSize) && Number.isSafeInteger(record.compressedSize) &&
      record.compressedSize>4 && record.compressedSize<record.originalSize &&
      Boolean(record.remoteId && record.remoteId.length<=512);
  } catch { return false; }
}
async function nativeRecord(record:OpfsVideoRecord,services:OpfsVideoServices,
    account:SecondaryAccount,token:()=>Promise<string>):Promise<{
      record:OpfsVideoRecord; legacy:boolean
    }|null> {
  if (await verifiedNativeRecord(record,services)) return {record,legacy:false};
  // Never downgrade a versioned record whose proof is stale or invalid.
  if (record.sourceProof) return null;
  const proof=await services.sourceProof?.(record.sourceKey);
  if (!proof || !legacySourceEligible(record,proof) || account.email!==record.accountEmail) return null;
  const metadata=await services.metadata(await token(),record.remoteId);
  const sha=metadata.sha256Checksum?.toLowerCase();
  const created=Date.parse(metadata.createdTime||'');
  const modified=Date.parse(metadata.modifiedTime||'');
  const stored=Date.parse(record.storedAt);
  const revision=Date.parse(JSON.parse(proof)[3]);
  if (metadata.id!==record.remoteId || metadata.trashed!==false ||
      Number(metadata.size)!==record.compressedSize ||
      metadata.mimeType?.split(';')[0].trim().toLowerCase()!=='video/webm' ||
      !sha || !/^[a-f0-9]{64}$/.test(sha) ||
      (record.compressedSha256 && record.compressedSha256!==sha) ||
      !Number.isFinite(created) || !Number.isFinite(modified) ||
      revision>created || created>stored || modified>stored ||
      await services.sourceProof?.(record.sourceKey)!==proof) return null;
  return {record:{...record,sourceProof:proof,compressedSha256:sha},legacy:true};
}
async function completeUpload(
  store: OpfsVideoStore, services: OpfsVideoServices, account: SecondaryAccount,
  upload: OpfsUpload, googleFile: { id?: string; size?: string; name?: string; mimeType?: string },
): Promise<Response> {
  if (!upload.opfsSourceKey || !googleFile.id) return reply({ error: 'invalid_opfs_completion' }, 502);
  // Persist the returned file ID BEFORE any additional API call. If Google
  // metadata is temporarily unavailable, retry completes this same file.
  await store.registerUploadSession({ ...upload, remoteId: googleFile.id });
  const token = await services.accessToken(account.refreshToken);
  const metadata = await services.metadata(token, googleFile.id);
  if (Number(metadata.size) !== upload.size) return reply({ error: 'remote_size_mismatch' }, 502);
  if (upload.opfsSourceProof && await services.sourceProof?.(upload.opfsSourceKey) !== upload.opfsSourceProof)
    return reply({error:'source_revision_changed'},409);
  const compressedSha256=metadata.sha256Checksum?.toLowerCase();
  const record: OpfsVideoRecord = {
    sourceKey: upload.opfsSourceKey,
    ...(upload.opfsSourceProof ? {sourceProof:upload.opfsSourceProof} : {}),
    ...(compressedSha256 && /^[a-f0-9]{64}$/.test(compressedSha256) ? {compressedSha256} : {}),
    remoteId: googleFile.id,
    name: metadata.name || upload.fileName,
    mimeType: metadata.mimeType || upload.mimeType,
    originalSize: upload.opfsOriginalSize || 0,
    compressedSize: upload.size,
    accountEmail: account.email,
    storedAt: new Date().toISOString(),
  };
  await store.putOpfsVideo(record);
  await store.deleteUploadSession(upload.key);
  return reply({ complete: true, record });
}

export async function handleOpfsVideoRequest(
  request: Request, url: URL, store: OpfsVideoStore, services: OpfsVideoServices,
): Promise<Response | null> {
  if (!url.pathname.startsWith('/api/opfs/video/')) return null;
  // Cookies authenticate each request in the parent Worker. Also reject
  // cross-origin POSTs to protect upload state from cross-site requests.
  if (request.method !== 'GET' && request.headers.get('origin') &&
      request.headers.get('origin') !== url.origin) return reply({ error: 'invalid_origin' }, 403);

  if (url.pathname === '/api/opfs/video/list' && request.method === 'GET') {
    return reply({ videos: await store.listOpfsVideos() });
  }

  if (url.pathname === '/api/opfs/video/audit' && request.method === 'GET') {
    // Read-only comparison against actual files in the secondary Google Drive,
    // NOT the primary media catalog. A repeated name alone is only a SUSPECT.
    const account = await connected(store);
    if (!account) return reply({ error: 'secondary_account_not_connected' }, 409);
    try {
      const token = await services.accessToken(account.refreshToken);
      const registered = await store.listOpfsVideos();
      const knownIds = new Set(registered.map(item => item.remoteId));
      type DriveEntry = { id: string; name?: string; size?: string; mimeType?: string; md5Checksum?: string };
      const files: DriveEntry[] = [];
      let nextPageToken: string | undefined;
      let truncated = false;
      // Read at most 10k account files on an explicit user request.
      for (let page = 0; page < 10; page++) {
        const endpoint = new URL('https://www.googleapis.com/drive/v3/files');
        endpoint.searchParams.set('q', 'trashed = false');
        endpoint.searchParams.set('pageSize', '1000');
        endpoint.searchParams.set('fields', 'nextPageToken,files(id,name,size,mimeType,md5Checksum)');
        if (nextPageToken) endpoint.searchParams.set('pageToken', nextPageToken);
        const response = await fetch(endpoint, { headers: { authorization: 'Bearer ' + token } });
        if (!response.ok) return reply({ error: 'secondary_drive_audit_failed' }, 502);
        const data = await response.json() as { files?: DriveEntry[]; nextPageToken?: string };
        files.push(...(data.files ?? []).filter(file => file.name?.toLowerCase().endsWith('-opfs.webm')));
        nextPageToken = data.nextPageToken;
        if (!nextPageToken) break;
        if (page === 9) truncated = true;
      }
      function duplicateGroups(keyOf: (file: DriveEntry) => string | undefined) {
        const groups = new Map<string, DriveEntry[]>();
        for (const file of files) {
          const key = keyOf(file);
          if (!key) continue;
          const group = groups.get(key) ?? [];
          group.push(file);
          groups.set(key, group);
        }
        return [...groups.values()].filter(group => group.length > 1).map(group => ({
          name: group[0].name ?? '', copies: group.length,
          registeredCopies: group.filter(file => knownIds.has(file.id)).length,
        })).sort((a, b) => b.copies - a.copies).slice(0, 30);
      }
      const exactDuplicateGroups = duplicateGroups(file => file.md5Checksum || undefined);
      const repeatedNameGroups = duplicateGroups(file => file.name?.toLowerCase());
      const suspectFiles = files.filter(file => /susana|mario/i.test(file.name || '')).map(file => ({
        name: file.name || '', size: Number(file.size || 0),
        registered: knownIds.has(file.id), fingerprint: file.md5Checksum || null,
      }));
      return reply({
        scannedFiles: files.length, registeredVideos: registered.length,
        unregisteredCopies: files.filter(file => !knownIds.has(file.id)).length,
        exactDuplicateGroups, repeatedNameGroups, suspectFiles: suspectFiles.slice(0, 80),
        suspectTruncated: suspectFiles.length > 80, truncated,
        note: 'Auditoría de solo lectura. No se modificó ni eliminó ningún archivo.',
      });
    } catch (error) {
      console.error('Read-only secondary video audit failed', error);
      return reply({ error: 'secondary_drive_audit_failed' }, 502);
    }
  }

  if (url.pathname === '/api/opfs/video/upload/session' && request.method === 'POST') {
    const body = await request.json().catch(() => null) as {
      sourceKey?: string; name?: string; size?: number; type?: string; originalSize?: number;
      sourceProof?: string;
    } | null;
    const sourceKey = body?.sourceKey?.trim() || '';
    const name = body?.name?.trim() || '';
    const type = body?.type?.trim() || '';
    const size = Number(body?.size);
    const originalSize = Number(body?.originalSize);
    if (!isValidSource(sourceKey) || !name || name.length > 220 ||
        !type.startsWith('video/webm') || !Number.isSafeInteger(size) || size <= 0 ||
        !Number.isSafeInteger(originalSize) || originalSize <= size) {
      return reply({ error: 'invalid_compressed_video' }, 400);
    }
    if (!await services.sourceAllowed(sourceKey)) return reply({ error: 'source_video_not_found' }, 404);
    const sourceProof=body?.sourceProof;
    if (sourceProof !== undefined && (typeof sourceProof!=='string' || sourceProof.length>4096 ||
        await services.sourceProof?.(sourceKey)!==sourceProof))
      return reply({error:'source_revision_changed'},409);
    const existing = await store.getOpfsVideo(sourceKey);
    if (existing) return sourceProof && existing.sourceProof!==sourceProof
      ? reply({error:'existing_compressed_revision_unverified'},409)
      : reply({ alreadySynced: true, record: existing });
    const account = await connected(store);
    if (!account) return reply({ error: 'secondary_account_not_connected' }, 409);
    // Retry the exact resumable Google session for this source instead of
    // creating another remote file after a lost acknowledgement or app reload.
    const active = await store.getOpfsActiveUpload(sourceKey);
    if (active) {
      if (active.accountId !== account.id || active.size !== size ||
          active.opfsOriginalSize !== originalSize || active.mimeType !== type ||
          active.opfsSourceProof !== sourceProof) {
        return reply({ error: 'conflicting_upload_for_same_source' }, 409);
      }
      return reply({ uploadKey: active.key, chunkSize: BLOCK_BYTES, reused: true }, 200);
    }

    // Only one phone may initialize a Google upload for this source at once.
    // Durable storage makes the claim atomic across Worker isolates/phones.
    const claim = await store.claimOpfsUploadInitialization(sourceKey);
    if (!claim) return reply({ error: 'secondary_upload_initializing', retryAfterMs: 700 }, 409);
    try {
      // The previous request may have completed while this call acquired
      // the lease. Recheck inside the lease before any external API call.
      const uploaded = await store.getOpfsVideo(sourceKey);
      if (uploaded) return sourceProof && uploaded.sourceProof!==sourceProof
        ? reply({error:'existing_compressed_revision_unverified'},409)
        : reply({ alreadySynced: true, record: uploaded });
      const inProgress = await store.getOpfsActiveUpload(sourceKey);
      if (inProgress) {
        if (inProgress.accountId !== account.id || inProgress.size !== size ||
            inProgress.opfsOriginalSize !== originalSize || inProgress.mimeType !== type ||
            inProgress.opfsSourceProof !== sourceProof) {
          return reply({ error: 'conflicting_upload_for_same_source' }, 409);
        }
        return reply({ uploadKey: inProgress.key, chunkSize: BLOCK_BYTES, reused: true }, 200);
      }
      const token = await services.accessToken(account.refreshToken);
      const info = await services.quota(token);
      const limit = Number(info.storageQuota?.limit);
      const usage = Number(info.storageQuota?.usage);
      if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(usage) || usage < 0) {
        return reply({ error: 'secondary_quota_unavailable' }, 503);
      }
      if (limit - usage < size + RESERVE_BYTES) {
        return reply({ error: 'secondary_drive_space_insufficient', freeBytes: Math.max(0, limit - usage) }, 413);
      }
      const sessionUrl = await services.initiateUpload(token, name, type, size);
      const upload: OpfsUpload = {
        key: crypto.randomUUID(), sessionUrl, accountId: account.id,
        accountEmail: account.email, accountDisplayName: account.displayName,
        fileName: name, mimeType: type, size, opfsSourceKey: sourceKey,
        opfsOriginalSize: originalSize, opfsSourceProof:sourceProof, createdAt: new Date().toISOString(),
      };
      await store.registerUploadSession(upload);
      return reply({ uploadKey: upload.key, chunkSize: BLOCK_BYTES, nextOffset: 0 }, 201);
    } catch (error) {
      console.error('OPFS secondary upload session failed', error);
      return reply({ error: 'secondary_upload_session_failed' }, 502);
    } finally {
      // A failed release must not erase the successfully registered session.
      await store.releaseOpfsUploadInitialization(sourceKey, claim)
        .catch(error => console.error('OPFS upload lease release failed', error));
    }
  }

  if (url.pathname === '/api/opfs/video/upload/state' && request.method === 'GET') {
    const key = url.searchParams.get('uploadKey') || '';
    if (!isValidSource(key)) return reply({ error: 'invalid_upload_key' }, 400);
    const upload = await store.getUploadSession(key);
    if (!upload?.opfsSourceKey) return reply({ error: 'upload_session_not_found' }, 404);
    const account = await connected(store);
    if (!account || account.id !== upload.accountId) return reply({ error: 'secondary_account_changed' }, 409);
    if (upload.remoteId) {
      return completeUpload(store, services, account, upload, { id: upload.remoteId });
    }
    try {
      const response = await fetch(upload.sessionUrl, {
        method: 'PUT', redirect: 'manual',
        headers: { 'content-length': '0', 'content-range': 'bytes */' + upload.size },
      });
      if (response.status === 308) {
        const range = response.headers.get('range');
        const match = range?.match(/^bytes=0-(\d+)$/i);
        const nextOffset = match ? Number(match[1]) + 1 : 0;
        const nextUrl = response.headers.get('location');
        if (nextUrl && nextUrl !== upload.sessionUrl) {
          await store.registerUploadSession({ ...upload, sessionUrl: nextUrl });
        }
        return reply({ complete: false, nextOffset });
      }
      if (response.ok) {
        const file = await response.json() as { id?: string; size?: string };
        return completeUpload(store, services, account, upload, file);
      }
      if (response.status === 404 || response.status === 410) {
        // Only remove a confirmed expired/inaccessible resumable session.
        // Never delete a completed Google file or any original.
        await store.deleteUploadSession(upload.key);
        return reply({ error: 'upload_session_expired' }, 410);
      }
      return reply({ error: 'google_upload_status_failed', status: response.status }, 502);
    } catch (error) {
      console.error('OPFS upload resume check failed', error);
      return reply({ error: 'secondary_upload_status_failed' }, 502);
    }
  }

  if (url.pathname === '/api/opfs/video/upload/chunk' && request.method === 'POST') {
    const key = request.headers.get('x-upload-key') || '';
    const start = Number(request.headers.get('x-upload-start'));
    if (!isValidSource(key) || !Number.isSafeInteger(start) || start < 0) {
      return reply({ error: 'invalid_upload_chunk' }, 400);
    }
    const upload = await store.getUploadSession(key);
    if (!upload?.opfsSourceKey) return reply({ error: 'upload_session_not_found' }, 404);
    const account = await connected(store);
    if (!account || account.id !== upload.accountId) return reply({ error: 'secondary_account_changed' }, 409);
    if (upload.remoteId) return completeUpload(store, services, account, upload, { id: upload.remoteId });
    if (Number(request.headers.get('content-length')) > BLOCK_BYTES) return reply({ error: 'chunk_too_large' }, 413);
    const chunk = await request.arrayBuffer();
    if (!chunk.byteLength || chunk.byteLength > BLOCK_BYTES || start + chunk.byteLength > upload.size ||
        (start + chunk.byteLength < upload.size && chunk.byteLength % (256 * 1024) !== 0)) {
      return reply({ error: 'invalid_chunk_size' }, 400);
    }
    // WebM always starts with the EBML magic number. Prevent an image or
    // thumbnail from being uploaded merely by declaring a video MIME type.
    if (start === 0) {
      const header = new Uint8Array(chunk, 0, Math.min(chunk.byteLength, 4));
      if (header.length < 4 || header[0] !== 0x1a || header[1] !== 0x45 ||
          header[2] !== 0xdf || header[3] !== 0xa3) {
        return reply({ error: 'not_a_valid_webm_video' }, 415);
      }
    }
    try {
      const response = await fetch(upload.sessionUrl, {
        method: 'PUT', redirect: 'manual',
        headers: {
          'content-type': upload.mimeType,
          'content-length': String(chunk.byteLength),
          'content-range': 'bytes ' + start + '-' + (start + chunk.byteLength - 1) + '/' + upload.size,
        },
        body: chunk,
      });
      if (response.status === 308) {
        const range = response.headers.get('range');
        const match = range?.match(/^bytes=0-(\d+)$/i);
        const nextOffset = match ? Number(match[1]) + 1 : 0;
        const nextUrl = response.headers.get('location');
        if (nextUrl && nextUrl !== upload.sessionUrl) {
          await store.registerUploadSession({ ...upload, sessionUrl: nextUrl });
        }
        return reply({ complete: false, nextOffset });
      }
      if (response.ok) {
        const file = await response.json() as { id?: string; size?: string; name?: string };
        return completeUpload(store, services, account, upload, file);
      }
      console.error('Secondary Drive rejected upload chunk', response.status);
      return reply({ error: 'secondary_chunk_failed', status: response.status }, 502);
    } catch (error) {
      console.error('Secondary Drive chunk proxy failed', error);
      return reply({ error: 'secondary_chunk_failed' }, 502);
    }
  }

  const manifestMatch = url.pathname.match(/^\/api\/opfs\/video\/([^/]+)\/manifest$/);
  if (manifestMatch && request.method==='GET') {
    const sourceKey=decodeURIComponent(manifestMatch[1]);
    if (!isValidSource(sourceKey)) return reply({error:'invalid_source_key'},400);
    const record=await store.getOpfsVideo(sourceKey);
    if (!record) return reply({error:'compressed_video_not_found'},404);
    if (record.sourceKey!==sourceKey || (record.sourceProof && !await verifiedNativeRecord(record,services)))
      return reply({error:'compressed_revision_unverified'},409);
    // Reject impossible legacy mappings before requesting secondary credentials.
    if (!record.sourceProof && !legacySourceEligible(record,await services.sourceProof?.(sourceKey)||''))
      return reply({error:'compressed_revision_unverified'},409);
    const account=await connected(store);
    if (!account || account.email!==record.accountEmail)
      return reply({error:'secondary_account_changed'},409);
    try {
      const valid=await nativeRecord(record,services,account,()=>services.accessToken(account.refreshToken));
      if(!valid) return reply({error:'compressed_revision_unverified'},409);
      const copy=valid.record;
      // Metadata only: no Google access token, URL, account email or media body.
      return reply({sourceKey,sourceProof:copy.sourceProof,remoteId:copy.remoteId,
        mimeType:'video/webm',originalSize:copy.originalSize,
        compressedSize:copy.compressedSize,compressedSha256:copy.compressedSha256,
        storedAt:copy.storedAt,...(valid.legacy?{provenance:'legacy-registered'}:{})});
    } catch { return reply({error:'secondary_video_metadata_unavailable'},502); }
  }

  const downloadMatch = url.pathname.match(/^\/api\/opfs\/video\/([^/]+)\/content$/);
  if (downloadMatch && request.method === 'GET') {
    const sourceKey = decodeURIComponent(downloadMatch[1]);
    if (!isValidSource(sourceKey)) return reply({ error: 'invalid_source_key' }, 400);
    const record = await store.getOpfsVideo(sourceKey);
    if (!record) return reply({ error: 'compressed_video_not_found' }, 404);
    const native=request.headers.get('x-hn-native-copy') === '1';
    if(native && (record.sourceKey!==sourceKey ||
       (record.sourceProof ? !await verifiedNativeRecord(record,services) :
         !legacySourceEligible(record,await services.sourceProof?.(sourceKey)||''))))
      return reply({error:'compressed_revision_unverified'},409);
    if(native && record.sourceProof && request.headers.get('x-hn-compressed-sha256')!==record.compressedSha256)
      return reply({error:'compressed_manifest_changed'},409);
    const account = await connected(store);
    if (!account || account.email !== record.accountEmail) return reply({ error: 'secondary_account_changed' }, 409);
    try {
      let tokenPromise:Promise<string>|undefined;
      const getToken=()=>tokenPromise ??= services.accessToken(account.refreshToken);
      if(native && !record.sourceProof) {
        const valid=await nativeRecord(record,services,account,getToken);
        if(!valid) return reply({error:'compressed_revision_unverified'},409);
        if(request.headers.get('x-hn-compressed-sha256')!==valid.record.compressedSha256)
          return reply({error:'compressed_manifest_changed'},409);
      }
      const token = await getToken();
      const headers = new Headers({ authorization: 'Bearer ' + token });
      const range = request.headers.get('range');
      if (range) headers.set('range', range);
      const response = await fetch(
        'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(record.remoteId) + '?alt=media',
        { headers },
      );
      if (!response.ok || !response.body) return reply({ error: 'secondary_video_download_failed' }, 502);
      const out = new Headers({
        'content-type': record.mimeType, 'cache-control': 'private, no-store',
        'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff',
      });
      for (const name of ['content-range', 'content-length']) {
        const value = response.headers.get(name);
        if (value) out.set(name, value);
      }
      return new Response(response.body, { status: response.status, headers: out });
    } catch (error) {
      console.error('Secondary Drive video download failed', error);
      return reply({ error: 'secondary_video_download_failed' }, 502);
    }
  }
  return reply({ error: 'opfs_endpoint_not_found' }, 404);
}
