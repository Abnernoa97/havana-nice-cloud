/**
 * Cloud-only video preview: the existing browser encoder outputs a bounded
 * WebM Blob in memory, then Google Drive receives 4 MiB resumable slices.
 * No OPFS, R2, Cache Storage, IndexedDB, original overwrite or paid service.
 * Creating a preview requires a foreground browser that supports captureStream.
 */
import type { MediaRecord } from '../../services/media-types';
import { canCompressVideo } from '../../services/video-codec-capability';
import {
  matchesVideoPreviewSource, cloudVideoPreviewContentUrl, type VideoPreviewRecord,
} from '../../../worker/video-preview-policy';

export { matchesVideoPreviewSource, cloudVideoPreviewContentUrl };
export type { VideoPreviewRecord };

export function canCreateCloudVideoPreview(): boolean {
  return canCompressVideo() && typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function';
}
export async function readCloudVideoPreviewJson<T>(response: Response, fallback: string): Promise<T> {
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
  const data = await readCloudVideoPreviewJson<{ previews: VideoPreviewRecord[] }>(response, 'No se pudieron consultar los videos ligeros.');
  return Array.isArray(data.previews) ? data.previews : [];
}
export async function createCloudVideoPreview(
  item: MediaRecord,
  onProgress: (stage: 'compress' | 'upload', percent: number) => void,
  signal?: AbortSignal,
  request: typeof fetch = fetch,
): Promise<VideoPreviewRecord> {
  const { createCloudVideoPreviewOnce } = await import('./cloud-video-preview-upload');
  return createCloudVideoPreviewOnce(item, onProgress, signal, request);
}
