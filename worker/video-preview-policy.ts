/**
 * Isolated cloud-video-preview contract.
 * Original gallery media are immutable; only an explicitly requested, already
 * compressed WebM can be stored in a separate Drive object and DO namespace.
 */
export const VIDEO_PREVIEW_PREFIX = 'video-preview:';
export const VIDEO_PREVIEW_MAX_BYTES = 192 * 1024 * 1024;
export const VIDEO_PREVIEW_CHUNK_BYTES = 4 * 1024 * 1024;

export interface VideoPreviewRecord {
  sourceKey: string;
  sourceRemoteId: string;
  sourceAccountId: string;
  sourceSize: number;
  sourceModifiedAt: string;
  accountId: string;
  remoteId: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: string;
}
export interface VideoPreviewSource {
  key: string;
  remoteId: string;
  accountId: string;
  size: number;
  mimeType: string;
  uploadedAt: string;
  driveModifiedAt?: string | null;
  trashedAt?: string | null;
  driveTrashed?: boolean;
}
export function sourceVideoRevision(source: VideoPreviewSource): string {
  return source.driveModifiedAt || source.uploadedAt || '';
}
export function matchesVideoPreviewSource(
  record: VideoPreviewRecord | null | undefined,
  source: VideoPreviewSource | null | undefined,
): boolean {
  return Boolean(record && source && source.mimeType.startsWith('video/') &&
    !source.trashedAt && !source.driveTrashed &&
    record.sourceKey === source.key &&
    record.sourceRemoteId === source.remoteId &&
    record.sourceAccountId === source.accountId &&
    record.sourceSize === source.size &&
    record.sourceModifiedAt === sourceVideoRevision(source));
}
export function isVideoPreviewPayload(name: string | undefined, type: string, size: number): boolean {
  return Boolean(name && /^\.hn-video-preview-[0-9a-f-]{36}\.webm$/i.test(name) &&
    type.startsWith('video/webm') && Number.isSafeInteger(size) &&
    size > 0 && size <= VIDEO_PREVIEW_MAX_BYTES);
}
export function isVideoPreviewKey(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value);
}

/** One canonical private, version-keyed video preview URL for React and Media3. */
export function cloudVideoPreviewContentUrl(sourceKey: string, remoteId?: string): string {
  return '/api/video-preview/' + encodeURIComponent(sourceKey) + '/content' +
    (remoteId ? '?v=' + encodeURIComponent(remoteId) : '');
}
