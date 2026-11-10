/**
 * Cloud-only video preview: the existing browser encoder outputs a bounded
 * WebM Blob in memory, then Google Drive receives 4 MiB resumable slices.
 * No OPFS, R2, Cache Storage, IndexedDB, original overwrite or paid service.
 * Creating a preview requires a foreground browser that supports captureStream.
 */
import type { MediaRecord } from '../../services/media-types';
import { readCloudVideoPreviewJson } from './cloud-video-preview-common';
export { canCreateCloudVideoPreview } from './cloud-video-preview-common';
import {
  matchesVideoPreviewSource, cloudVideoPreviewContentUrl, type VideoPreviewRecord,
} from '../../../worker/video-preview-policy';

export { matchesVideoPreviewSource, cloudVideoPreviewContentUrl };
export type { VideoPreviewRecord };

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
