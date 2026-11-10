/**
 * Cloud-only video preview: the existing browser encoder outputs a bounded
 * WebM Blob in memory, then Google Drive receives 4 MiB resumable slices.
 * No OPFS, R2, Cache Storage, IndexedDB, original overwrite or paid service.
 * Creating a preview requires a foreground browser that supports captureStream.
 */
import type { MediaRecord } from '../../services/media-types';
import { canCompressVideo } from '../../services/video-codec-capability';
import {
  VIDEO_PREVIEW_MAX_BYTES, VIDEO_PREVIEW_CHUNK_BYTES,
  matchesVideoPreviewSource, cloudVideoPreviewContentUrl, type VideoPreviewRecord,
} from '../../../worker/video-preview-policy';

export { matchesVideoPreviewSource, cloudVideoPreviewContentUrl };
export type { VideoPreviewRecord };

export function canCreateCloudVideoPreview(): boolean {
  return canCompressVideo() && typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function';
}
async function readJson<T>(response: Response, fallback: string): Promise<T> {
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok) {
    if (response.status === 413) throw new Error('No hay espacio libre suficiente en Google Drive para la vista ligera.');
    if (response.status === 401) throw new Error('Tu sesión caducó. Vuelve a entrar.');
    if (response.status === 409) throw new Error('Este video cambió o ya tiene una versión ligera. Actualiza la biblioteca.');
    throw new Error(fallback);
  }
  if (!data) throw new Error(fallback);
  return data;
}
export async function fetchCloudVideoPreviews(request: typeof fetch = fetch): Promise<VideoPreviewRecord[]> {
  const response = await request('/api/video-preview/list', {
    cache: 'no-store', credentials: 'same-origin',
  });
  const data = await readJson<{ previews: VideoPreviewRecord[] }>(response, 'No se pudieron consultar los videos ligeros.');
  return Array.isArray(data.previews) ? data.previews : [];
}
export async function createCloudVideoPreview(
  item: MediaRecord,
  onProgress: (stage: 'compress' | 'upload', percent: number) => void,
  signal?: AbortSignal,
  request: typeof fetch = fetch,
): Promise<VideoPreviewRecord> {
  if (!canCreateCloudVideoPreview()) throw new Error('Este navegador no admite conversión de video. Prueba Chrome en computadora o Android.');
  if (!item.mimeType.startsWith('video/') || !/^[a-f0-9-]{36}$/i.test(item.key)) throw new Error('Selecciona un video original válido.');
  const checkAbort = () => { if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError'); };
  const chunks: Blob[] = [];
  let bytes = 0;
  onProgress('compress', 0);
  // Encoding is loaded only after an explicit user action. The gallery and
  // folder browsing bundles never pay the encoder cost or initialize MediaRecorder.
  const { compressVideoFromUrl } = await import('../../services/video-compression');
  const output = await compressVideoFromUrl({
    url: '/api/media/' + encodeURIComponent(item.key) + '/content',
    mimeType: item.mimeType,
    originalBytes: item.size,
  }, {
    signal, maxHeight: 720,
    bitsPerSecond: 1_100_000,
    audioBitsPerSecond: 128_000,
    onProgress: value => onProgress('compress', Math.round(value * 100)),
    onChunk: async part => {
      checkAbort();
      bytes += part.size;
      if (bytes > VIDEO_PREVIEW_MAX_BYTES) {
        throw new Error('La versión ligera supera el límite de memoria seguro (192 MB). El original sigue intacto.');
      }
      chunks.push(part);
    },
  });
  checkAbort();
  const blob = new Blob(chunks, { type: output.mimeType });
  if (!blob.size || blob.size !== bytes || blob.size > VIDEO_PREVIEW_MAX_BYTES) {
    throw new Error('La versión ligera no pudo validarse. No se modificó el original.');
  }
  // Keep exactly one preview per original source key. Uploaded WebM is never a
  // second gallery item and will never replace the original Drive object.
  const sessionResponse = await request('/api/video-preview/upload/session', {
    method: 'POST', credentials: 'same-origin', signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      sourceKey: item.key,
      name: '.hn-video-preview-' + item.key + '.webm',
      type: 'video/webm', size: blob.size,
    }),
  });
  const session = await readJson<{
    ready?: boolean; record?: VideoPreviewRecord; uploadKey?: string; chunkSize?: number;
  }>(sessionResponse, 'No se pudo iniciar la subida de la versión ligera.');
  if (session.ready && session.record) return session.record;
  if (!session.uploadKey) throw new Error('Sesión de video ligero inválida.');
  const chunkSize = Math.min(VIDEO_PREVIEW_CHUNK_BYTES, Math.max(1, Number(session.chunkSize) || VIDEO_PREVIEW_CHUNK_BYTES));
  let offset = 0;
  let stalled = 0;
  onProgress('upload', 0);
  while (offset < blob.size) {
    checkAbort();
    const end = Math.min(blob.size, offset + chunkSize);
    let response: Response | null = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      checkAbort();
      try {
        response = await request('/api/video-preview/upload/chunk', {
          method: 'POST', credentials: 'same-origin', signal,
          headers: {
            'content-type': 'application/octet-stream',
            'x-upload-key': session.uploadKey,
            'x-upload-start': String(offset),
          },
          body: blob.slice(offset, end),
        });
        if (response.ok || (response.status < 500 && response.status !== 429)) break;
      } catch (error) {
        if (signal?.aborted) throw error;
      }
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
    }
    if (!response?.ok) throw new Error('La subida de la vista ligera se interrumpió. El original está intacto.');
    const result = await response.json() as { complete?: boolean; nextOffset?: number; record?: VideoPreviewRecord };
    if (result.complete) {
      if (!result.record || !matchesVideoPreviewSource(result.record, item)) {
        throw new Error('Google Drive guardó la copia, pero no confirmó su asociación con el video.');
      }
      onProgress('upload', 100);
      return result.record;
    }
    if (!Number.isSafeInteger(result.nextOffset) || result.nextOffset! < offset || result.nextOffset! > blob.size) {
      throw new Error('Google Drive devolvió una posición de subida inválida.');
    }
    if (result.nextOffset === offset) {
      if (++stalled > 2) throw new Error('La subida no avanzó; no se modificó el original.');
    } else stalled = 0;
    offset = result.nextOffset!;
    onProgress('upload', Math.min(99, Math.round(offset / blob.size * 100)));
  }
  throw new Error('Google Drive no confirmó la versión ligera.');
}
