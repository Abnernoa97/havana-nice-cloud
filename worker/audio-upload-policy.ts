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
  /** AUDIO-only recycle bin: original Drive object remains intact until explicit permanent deletion. */
  trashedAt?: string | null;
  md5Checksum?: string | null;
  sha256Checksum?: string | null;
}
export const AUDIO_STORE_PREFIX = 'audio:';
export const AUDIO_REMOTE_PREFIX = 'remote-audio:';
/** Audio-only 3 decimal GB file ceiling. Gallery and OPFS policies are unchanged. */
export const MAX_AUDIO_UPLOAD_BYTES = 3_000_000_000;
export const AUDIO_CHUNK_BYTES = 8 * 1024 * 1024;

// A Google Drive resumable session expires after inactivity. Keep a more
// conservative grace window for local metadata and scan only once a week.
export const AUDIO_UPLOAD_ABANDONED_MS = 30 * 24 * 60 * 60_000;
export const AUDIO_UPLOAD_CLEANUP_INTERVAL_MS = 7 * 24 * 60 * 60_000;

/** Leave completed/recoverable uploads and all gallery/OPFS sessions untouched. */
export function isExpiredIncompleteAudioUpload(
  session: { category?: string; remoteId?: string; createdAt?: string } | null | undefined,
  now: number,
): boolean {
  if (session?.category !== 'audio' || session.remoteId || !Number.isFinite(now)) return false;
  const created = Date.parse(session.createdAt ?? '');
  return Number.isFinite(created) && now - created > AUDIO_UPLOAD_ABANDONED_MS;
}

/** Allow MP3 and M4A only. The extension and declared MIME must agree. */
export function audioMimeType(name: string): 'audio/mpeg' | 'audio/mp4' {
  return /\.m4a$/i.test(name) ? 'audio/mp4' : 'audio/mpeg';
}
export function isAllowedAudioUpload(name: string | undefined, size: number, mimeType: string): boolean {
  if (!name || !/^[^\\/]+\.(mp3|m4a)$/i.test(name) ||
      !Number.isSafeInteger(size) || size <= 0 || size > MAX_AUDIO_UPLOAD_BYTES) return false;
  const type = mimeType.trim().toLowerCase();
  if (type === '' || type === 'application/octet-stream') return true;
  return audioMimeType(name) === 'audio/mp4'
    ? ['audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac'].includes(type)
    : ['audio/mpeg', 'audio/mp3', 'audio/x-mpeg'].includes(type);
}

/** The audio upload and gallery upload namespaces must never cross. */
export function matchesAudioUploadRoute(category: string | undefined, audioRoute: boolean): boolean {
  return (category === 'audio') === audioRoute;
}
