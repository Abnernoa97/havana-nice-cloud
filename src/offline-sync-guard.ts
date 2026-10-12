/**
 * HAVANA CLOUD 3 · Local First 05.1
 * Read-only decision for AUTO Smart Offline Sync. An up-to-date, authenticated
 * catalog is checked by the caller BEFORE applying this shortcut.
 *
 * Counters come from offlineProgress(), which verifies the exact receipt
 * version/URL AND the Cache Storage entry for every current photo.
 * If in doubt, return false and use the unchanged sync engine.
 */
import type { OfflineProgress } from './offline';

export function canSkipPreparedAutoPhotoSync(
  progress: Pick<OfflineProgress,
    'enabled' | 'photoCount' | 'thumbnailsReady' | 'previewsReady' | 'storedBytes' | 'maxBytes'>,
): boolean {
  const { enabled, photoCount, thumbnailsReady, previewsReady, storedBytes, maxBytes } = progress;
  return enabled === true &&
    Number.isSafeInteger(photoCount) && photoCount > 0 &&
    Number.isSafeInteger(thumbnailsReady) && thumbnailsReady === photoCount &&
    Number.isSafeInteger(previewsReady) && previewsReady === photoCount &&
    Number.isFinite(storedBytes) && storedBytes >= 0 &&
    Number.isFinite(maxBytes) && maxBytes > 0 &&
    storedBytes <= maxBytes;
}
