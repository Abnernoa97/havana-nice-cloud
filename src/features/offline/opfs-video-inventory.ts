import type { MediaRecord } from '../../services/media-types';
import type { CompressionQuality } from './video-compression';
import type { QueuedOpfsVideo, SkippedOpfsVideo } from './opfs-video-local';
import type { RemoteOpfsVideo } from './opfs-video-transfer';

/**
 * Canonical pure inventory for the secondary compressed-video library.
 * The server's remote records are shared by all phones. Physical playable
 * keys describe only this device. Compression never changes originals.
 *
 * Keep this outside the progress-render loop; no network, OPFS or cache work.
 */
export interface OpfsVideoInventoryInput {
  mediaItems: MediaRecord[];
  queue: QueuedOpfsVideo[];
  remote: RemoteOpfsVideo[];
  skipped: SkippedOpfsVideo[];
  compressionQuality: CompressionQuality;
  playableKeys: ReadonlySet<string>;
}

export function buildOpfsVideoInventory({
  mediaItems, queue, remote, skipped, compressionQuality, playableKeys,
}: OpfsVideoInventoryInput) {
  // Source keys, not filenames, distinguish vertical/horizontal originals.
  // A temporarily duplicated catalog row must not trigger two compressions.
  const videos = [...new Map(mediaItems
    .filter(item => item.mimeType.startsWith('video/') && !item.trashedAt)
    .map(item => [item.key, item] as const)).values()];
  const remoteKeys = new Set(remote.map(item => item.sourceKey));
  const queuedKeys = new Set(queue.map(item => item.sourceKey));
  const pending = queue.filter(item => !item.syncedAt && !remoteKeys.has(item.sourceKey));
  const missingOffline = remote.filter(item => !playableKeys.has(item.sourceKey));
  const nextVideos = videos.filter(item => !remoteKeys.has(item.key) && !queuedKeys.has(item.key));
  const ineffective = new Set(skipped
    .filter(row => row.quality === compressionQuality)
    .map(row => row.sourceKey + ':' + row.originalSize));
  const eligibleNext = nextVideos.filter(item =>
    Number.isSafeInteger(item.size) && item.size > 0 &&
    !ineffective.has(item.key + ':' + item.size));
  const skippedNow = nextVideos.filter(item => ineffective.has(item.key + ':' + item.size));
  const unsupportedNext = nextVideos.length - eligibleNext.length - skippedNow.length;

  return { videos, pending, missingOffline, eligibleNext, skippedNow, unsupportedNext };
}
