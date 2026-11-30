import {
  getQueuedOpfsVideo, patchQueuedOpfsVideo, type QueuedOpfsVideo,
} from './opfs-video-local';

export interface RemoteOpfsVideo {
  sourceKey: string;
  sourceProof?: string;
  compressedSha256?: string;
  remoteId: string;
  name: string;
  mimeType: string;
  originalSize: number;
  compressedSize: number;
  storedAt: string;
  accountEmail: string;
}
interface SessionReply {
  alreadySynced?: boolean;
  record?: RemoteOpfsVideo;
  uploadKey?: string;
  chunkSize?: number;
  nextOffset?: number;
  complete?: boolean;
  reused?: boolean;
}
async function responseJson<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || 'La transferencia no pudo completarse.');
  return data;
}
export async function listRemoteOpfsVideos(): Promise<RemoteOpfsVideo[]> {
  const response = await fetch('/api/opfs/video/list', { credentials: 'same-origin', cache: 'no-store' });
  const data = await responseJson<{ videos: RemoteOpfsVideo[] }>(response);
  return data.videos;
}
export async function syncQueuedOpfsVideo(
  item: QueuedOpfsVideo,
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
): Promise<RemoteOpfsVideo> {
  const checkAbort = () => { if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError'); };
  checkAbort();
  const blob = await getQueuedOpfsVideo(item.sourceKey);
  if (blob.size !== item.compressedSize) throw new Error('La copia local no coincide con el índice OPFS.');
  let uploadKey = item.uploadKey;
  let offset = 0;
  async function requestState(key: string): Promise<SessionReply | null> {
    const response = await fetch('/api/opfs/video/upload/state?uploadKey=' + encodeURIComponent(key), {
      credentials: 'same-origin', cache: 'no-store', signal,
    });
    if (response.status === 404 || response.status === 410) return null;
    return responseJson<SessionReply>(response);
  }
  if (uploadKey) {
    const state = await requestState(uploadKey);
    if (state?.complete && state.record) {
      await patchQueuedOpfsVideo(item.sourceKey, { syncedAt: state.record.storedAt, remoteId: state.record.remoteId, uploadKey: undefined, nextOffset: blob.size });
      return state.record;
    }
    if (state) {
      offset = state.nextOffset ?? 0;
    } else {
      // The backend may have committed the upload before the last response
      // reached the browser. Reconcile remote records before a new session.
      const remotelySynced = (await listRemoteOpfsVideos()).find(video => video.sourceKey === item.sourceKey);
      if (remotelySynced) {
        await patchQueuedOpfsVideo(item.sourceKey, { syncedAt: remotelySynced.storedAt, remoteId: remotelySynced.remoteId, uploadKey: undefined, nextOffset: blob.size });
        return remotelySynced;
      }
      uploadKey = undefined;
    }
  }
  if (!uploadKey) {
    // Another phone may be starting the same source upload. Wait briefly
    // for that session to become available instead of creating a duplicate.
    // Bounded retries honor pause/cancel and never lose the local OPFS copy.
    let sessionResponse: Response | null = null;
    for (let attempt = 0; attempt < 10; attempt++) {
      checkAbort();
      const response = await fetch('/api/opfs/video/upload/session', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sourceKey: item.sourceKey, name: item.name,
          type: item.mimeType, size: blob.size, originalSize: item.originalSize,
          sourceProof: item.sourceProof,
        }),
        signal,
      });
      if (response.status !== 409) {
        sessionResponse = response;
        break;
      }
      const problem = await response.clone().json().catch(() => ({})) as { error?: string };
      if (problem.error !== 'secondary_upload_initializing') {
        sessionResponse = response;
        break;
      }
      if (attempt === 9) break;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, Math.min(1200, 450 + attempt * 150));
        function onAbort() {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          reject(new DOMException('Cancelado', 'AbortError'));
        }
        signal?.addEventListener('abort', onAbort, { once: true });
        if (signal?.aborted) onAbort();
      });
    }
    if (!sessionResponse) {
      throw new Error('Otro teléfono está preparando este video. Se reintentará sin duplicarlo.');
    }
    const session = await responseJson<SessionReply>(sessionResponse);
    if (session.alreadySynced && session.record) {
      await patchQueuedOpfsVideo(item.sourceKey, { syncedAt: session.record.storedAt, remoteId: session.record.remoteId, uploadKey: undefined, nextOffset: blob.size });
      return session.record;
    }
    if (!session.uploadKey) throw new Error('Google Drive no devolvió una sesión de subida.');
    uploadKey = session.uploadKey;
    if (session.reused) {
      const restored = await requestState(uploadKey);
      if (restored?.complete && restored.record) {
        await patchQueuedOpfsVideo(item.sourceKey, {
          syncedAt: restored.record.storedAt, remoteId: restored.record.remoteId,
          uploadKey: undefined, nextOffset: blob.size,
        });
        onProgress(1);
        return restored.record;
      }
      if (!restored) {
        throw new Error('Sesión vencida. Vuelve a sincronizar para crear una nueva.');
      }
      offset = restored.nextOffset ?? 0;
    } else {
      offset = 0;
    }
    await patchQueuedOpfsVideo(item.sourceKey, { uploadKey, nextOffset: offset });
  }
  // A resumable Google upload only accepts non-final chunks divisible by
  // 256 KiB. 4 MiB also fits Cloudflare's free-plan request constraints.
  const chunkSize = 4 * 1024 * 1024;
  let stalled = 0;
  while (offset < blob.size) {
    checkAbort();
    const end = Math.min(blob.size, offset + chunkSize);
    let step: SessionReply;
    try {
      const response = await fetch('/api/opfs/video/upload/chunk', {
        method: 'POST', credentials: 'same-origin',
        headers: {
          'content-type': 'application/octet-stream',
          'x-upload-key': uploadKey,
          'x-upload-start': String(offset),
        },
        body: blob.slice(offset, end),
        signal,
      });
      step = await responseJson<SessionReply>(response);
    } catch (error) {
      if (signal?.aborted) throw error;
      // Keep the OPFS copy and resumable key; the next explicit sync request
      // queries Google for its committed offset rather than guessing.
      throw new Error('Transferencia interrumpida. Puedes pulsar sincronizar nuevamente.');
    }
    if (step.complete && step.record) {
      await patchQueuedOpfsVideo(item.sourceKey, { syncedAt: step.record.storedAt, remoteId: step.record.remoteId, uploadKey: undefined, nextOffset: blob.size });
      onProgress(1);
      return step.record;
    }
    const next = step.nextOffset;
    if (typeof next !== 'number' || next < offset || next > blob.size) {
      throw new Error('Google Drive devolvió una posición de subida inválida.');
    }
    if (next === offset) {
      stalled += 1;
      if (stalled > 1) throw new Error('La subida no avanzó; vuelve a intentar la sincronización.');
    } else {
      stalled = 0;
    }
    offset = next;
    await patchQueuedOpfsVideo(item.sourceKey, { uploadKey, nextOffset: offset });
    onProgress(offset / blob.size);
  }
  // Handles the rare case that the final acknowledgement was lost.
  const final = await requestState(uploadKey);
  if (final?.complete && final.record) {
    await patchQueuedOpfsVideo(item.sourceKey, { syncedAt: final.record.storedAt, remoteId: final.record.remoteId, uploadKey: undefined, nextOffset: blob.size });
    onProgress(1);
    return final.record;
  }
  throw new Error('Esperando verificación de Google Drive. Reintenta para comprobar el archivo.');
}
