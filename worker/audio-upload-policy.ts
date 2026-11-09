/** Pure audio-only admission contract. Never writes to the photo/video catalog. */
export interface AudioRecord {
  key: string;
  remoteId: string;
  accountId: string;
  accountEmail: string;
  name: string;
  folderKey?: string | null;
  size: number;
  mimeType: string;
  uploadedAt: string;
  md5Checksum?: string | null;
  sha256Checksum?: string | null;
}
export const AUDIO_STORE_PREFIX = 'audio:';
export const AUDIO_REMOTE_PREFIX = 'remote-audio:';

/** First milestone: MP3 only. A filename and declared MIME are not a codec scan. */
export function isAllowedMp3Upload(name: string | undefined, size: number, mimeType: string): boolean {
  return Boolean(
    name &&
    /^[^\\/]+\.mp3$/i.test(name) &&
    Number.isSafeInteger(size) &&
    size > 0 &&
    ['', 'audio/mpeg', 'audio/mp3', 'audio/x-mpeg', 'application/octet-stream']
      .includes(mimeType.trim().toLowerCase()),
  );
}

/** The audio upload and gallery upload namespaces must never cross. */
export function matchesAudioUploadRoute(category: string | undefined, audioRoute: boolean): boolean {
  return (category === 'audio') === audioRoute;
}
