/**
 * HAVANA CLOUD · Video compatibility links (experimental).
 *
 * A compatible version must already exist as a separate, deliberately
 * encoded MP4 in the same private account and folder. This module does NOT
 * convert video and cannot infer whether an MP4 contains H.264 SDR solely
 * from its MIME type.
 */
export interface PlaybackVideoRecord {
  key: string;
  name: string;
  accountId: string;
  folderKey: string | null;
  mimeType: string;
  trashedAt?: string | null;
  compatibleVideoKey?: string | null;
}

export function isEligiblePlaybackVariant(
  original: PlaybackVideoRecord,
  candidate: PlaybackVideoRecord | null | undefined,
): boolean {
  const expectedName = original.name.replace(/\.mp4$/i, '_compatible.mp4');
  return Boolean(
    original.mimeType.startsWith('video/') &&
    original.name.toLowerCase().endsWith('.mp4') &&
    !original.trashedAt &&
    candidate &&
    candidate.key !== original.key &&
    !candidate.trashedAt &&
    candidate.mimeType === 'video/mp4' &&
    candidate.name.toLowerCase() === expectedName.toLowerCase() &&
    candidate.accountId === original.accountId &&
    (candidate.folderKey ?? null) === (original.folderKey ?? null) &&
    !candidate.compatibleVideoKey,
  );
}

export function resolveVideoPlaybackKey(
  original: PlaybackVideoRecord,
  records: readonly PlaybackVideoRecord[],
): string {
  const key = original.compatibleVideoKey;
  if (!key) return original.key;
  const alternate = records.find(item => item.key === key);
  return isEligiblePlaybackVariant(original, alternate) ? key : original.key;
}
