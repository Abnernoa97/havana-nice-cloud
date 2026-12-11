import {
  createCompressedOpfsWriter, patchQueuedOpfsVideo, findPlayableOpfsVideo,
} from './opfs-video-local';
import type { RemoteOpfsVideo } from './opfs-video-transfer';

/**
 * Pull an ALREADY compressed WebM video from the independent secondary
 * Google account directly into this device's private OPFS folder.
 *
 * No recompression, no writes to primary Drive or Smart Offline Sync.
 * Never replace an existing valid local copy. Incomplete downloads have
 * no index entry and are removed on error/cancel.
 */
export async function downloadRemoteOpfsVideo(
  remote: RemoteOpfsVideo,
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
): Promise<'downloaded' | 'already-local'> {
  if (!/^[a-zA-Z0-9_:\-.]{1,160}$/.test(remote.sourceKey) ||
      !remote.mimeType.startsWith('video/webm') ||
      !Number.isSafeInteger(remote.compressedSize) || remote.compressedSize <= 4 ||
      !Number.isSafeInteger(remote.originalSize) ||
      remote.originalSize <= remote.compressedSize ||
      !remote.remoteId) {
    throw new Error('Los metadatos del video comprimido no son válidos.');
  }
  if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
  if (await findPlayableOpfsVideo(remote.sourceKey,remote.sourceKey.startsWith('drime:')?remote.sourceProof??null:undefined)) {
    onProgress(1);
    return 'already-local';
  }
  // If an index entry exists but the underlying file is damaged/evicted,
  // the existing OPFS writer refuses to overwrite it. This is deliberate:
  // never silently destroy local data to repair a copy.
  const url = '/api/opfs/video/' + encodeURIComponent(remote.sourceKey) + '/content';
  const response = await fetch(url, {
    method: 'GET', credentials: 'same-origin', cache: 'no-store', signal,
  });
  if (!response.ok || !response.body) {
    throw new Error('No fue posible descargar la copia del Drive secundario (' + response.status + ').');
  }
  if (response.status !== 200) {
    throw new Error('La descarga no comenzó desde el primer byte del video.');
  }
  const reader = response.body.getReader();
  let writer: Awaited<ReturnType<typeof createCompressedOpfsWriter>> | null = null;
  let complete = false;
  let count = 0;
  let signature: number[] = [];
  try {
    writer = await createCompressedOpfsWriter(remote.sourceKey);
    while (true) {
      if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.byteLength) continue;
      if (signature.length < 4) {
        for (let i = 0; i < value.byteLength && signature.length < 4; i++) {
          signature.push(value[i]);
        }
        if (signature.length >= 4 && (
          signature[0] !== 0x1a || signature[1] !== 0x45 ||
          signature[2] !== 0xdf || signature[3] !== 0xa3
        )) throw new Error('El archivo descargado no es un video WebM válido.');
      }
      count += value.byteLength;
      if (count > remote.compressedSize) throw new Error('El archivo remoto excede el tamaño esperado.');
      // Copy to an owned ArrayBuffer; TS DOM BlobPart rejects a
      // SharedArrayBuffer-compatible Uint8Array<ArrayBufferLike>.
      const ownedBytes = new Uint8Array(value.byteLength);
      ownedBytes.set(value);
      await writer.append(new Blob([ownedBytes.buffer], { type: remote.mimeType }));
      onProgress(Math.min(0.99, count / remote.compressedSize));
    }
    if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
    if (signature.length !== 4 || count !== remote.compressedSize) {
      throw new Error('La descarga quedó incompleta. Puedes volver a sincronizar.');
    }
    const localRecord = {
      sourceKey: remote.sourceKey,
      sourceProof: remote.sourceProof,
      compressedSha256: remote.compressedSha256,
      name: remote.name,
      mimeType: remote.mimeType,
      originalSize: remote.originalSize,
      compressedSize: remote.compressedSize,
      savedPercent: Math.round((1 - remote.compressedSize / remote.originalSize) * 100),
    };
    await writer.commit(localRecord);
    complete = true;
    await patchQueuedOpfsVideo(remote.sourceKey, {
      syncedAt: remote.storedAt,
      remoteId: remote.remoteId,
    });
    onProgress(1);
    return 'downloaded';
  } finally {
    void reader.cancel().catch(() => {});
    if (!complete && writer) await writer.abort().catch(() => {});
  }
}
