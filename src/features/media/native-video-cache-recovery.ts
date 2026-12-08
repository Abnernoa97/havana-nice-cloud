/**
 * HAVANA CLOUD 3 — native Media3 one-file cache recovery.
 *
 * Media3's CacheDataSource uses the requested URL as its default cache key.
 * A stable harmless query parameter causes it to fetch the SAME authenticated
 * Google Drive original without reusing a potentially incomplete offline span.
 *
 * No video conversion, upload, deletion, Android APK or photo-cache changes.
 */
export const NATIVE_VIDEO_OFFLINE_OPEN_STORAGE = 'hn-native-video-offline-open-v1';
const MAX_RECOVERY_KEYS = 32;
const RECOVERY_QUERY = 'hn_native_cache_recovery=20261012';

// One previous offline-open incident predates recording offline attempts.
// Scoped ONLY to the exact filename the user reported, as a diagnostic bypass.
// Remove this legacy exception after the phone verifies its behavior.
const PREEXISTING_INCIDENT_NAME = '20260726_125627.mp4';

export type NativeVideoRef = { key: string; name: string; storageProvider?: string; accountId?: string; remoteId?: string; remoteHash?: string; size?: number; trashedAt?: string|null; driveTrashed?: boolean };

/** Same authenticated media route, with the exact linked Drime source locator.
 * Google and older records use their original URL. No token or signed URL. */
export function originalMediaContentUrl(item:NativeVideoRef,connected=true):string {
 const url=`/api/media/${encodeURIComponent(item.key)}/content`;
 if(!connected||item.storageProvider!=='drime'||item.accountId!=='drime:primary'||!item.key.startsWith('drime:')||item.trashedAt||item.driveTrashed||!item.remoteId||!/^[1-9][0-9]{0,15}$/.test(item.remoteId)||!Number.isSafeInteger(Number(item.remoteId))||!item.remoteHash||!/^[A-Za-z0-9_-]{1,512}$/.test(item.remoteHash)||!Number.isSafeInteger(item.size)||Number(item.size)<=0)return url;
 return url+'?drimeId='+encodeURIComponent(item.remoteId)+'&drimeHash='+encodeURIComponent(item.remoteHash)+'&drimeSize='+String(item.size);
}
export type SimpleLocalStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function readPreviouslyOpenedOfflineVideos(
  storage: Pick<SimpleLocalStorage, 'getItem'> | null | undefined,
): ReadonlySet<string> {
  try {
    const stored = storage?.getItem(NATIVE_VIDEO_OFFLINE_OPEN_STORAGE);
    if (!stored) return new Set();
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((key): key is string =>
      typeof key === 'string' && key.length > 0 && key.length <= 200,
    ).slice(-MAX_RECOVERY_KEYS));
  } catch {
    return new Set();
  }
}

/** Record only a video key, never video bytes or a Google account/token. */
export function noteNativeVideoOpenedOffline(
  mediaKey: string,
  storage: SimpleLocalStorage | null | undefined,
): void {
  if (!mediaKey || mediaKey.length > 200 || !storage) return;
  try {
    const keys = [...readPreviouslyOpenedOfflineVideos(storage)]
      .filter(key => key !== mediaKey);
    keys.push(mediaKey);
    storage.setItem(NATIVE_VIDEO_OFFLINE_OPEN_STORAGE,
      JSON.stringify(keys.slice(-MAX_RECOVERY_KEYS)));
  } catch {
    // No localStorage permission: playback stays unchanged.
  }
}

/**
 * Only on a VALIDATED ONLINE launch may we bypass an old native video cache
 * entry. The source URI remains the SAME /api/media/<key>/content endpoint.
 * The query value is stable: one new entry, not a fresh download per tap.
 */
export function nativeVideoContentUrl(
  item: NativeVideoRef,
  currentlyOffline: boolean,
  previouslyOpenedOffline: ReadonlySet<string>,
): string {
  // Catalog recovery is not network loss for the Drime original.
  const originalUrl = originalMediaContentUrl(item,typeof navigator==='undefined'||navigator.onLine!==false);
  if (currentlyOffline || originalUrl.includes('?drimeId=')) return originalUrl;
  const needsFreshSource =
    previouslyOpenedOffline.has(item.key) ||
    item.name.trim().toLowerCase() === PREEXISTING_INCIDENT_NAME;
  return needsFreshSource ? `${originalUrl}?${RECOVERY_QUERY}` : originalUrl;
}
