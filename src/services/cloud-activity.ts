/**
 * Local, low-overhead request counters for one UTC day, per device.
 * These are NOT billed SQL row measurements; Cloudflare Analytics separately
 * supplies authoritative account-wide Rows Read/Written totals.
 * No file names, IDs, image bytes, tokens, or server writes are recorded.
 */
export type CloudOperation =
  | 'semanticLocalThumbnail'
  | 'semanticOnlineThumbnail'
  | 'semanticEdgeHit'
  | 'semanticEdgeMiss'
  | 'semanticFailedThumbnail'
  | 'duplicateRequests'
  | 'driveSyncPageRequests'
  | 'bootstrapRequests'
  | 'bootstrapNotModified'
  | 'bootstrapFullResponse'
  | 'bootstrapDeltaResponse'
  | 'bootstrapDeltaRejected'
  | 'bootstrapFailed'
  | 'bootstrapWithoutEtag'
  | 'bootstrapFullMatchingEtag'
  | 'bootstrapFullChangedEtag'
  | 'bootstrapFullMissingResponseEtag'
  | 'galleryThumbnailResources'
  | 'galleryLocalThumbnailHit'
  | 'galleryLocalThumbnailMiss'
  | 'galleryLocalThumbnailFallback'
  | 'galleryPreviewResources'
  | 'galleryLocalPreviewHit'
  | 'galleryLocalPreviewMiss'
  | 'galleryLocalPreviewFallback'
  | 'galleryOriginalOnDemand'
  | 'galleryOriginalResources';
export const CLOUD_OPS_STORAGE = 'hn-cloud-activity-diagnostics-v1';
const OPERATIONS: CloudOperation[] = [
  'semanticLocalThumbnail', 'semanticOnlineThumbnail', 'semanticEdgeHit',
  'semanticEdgeMiss', 'semanticFailedThumbnail',
  'duplicateRequests', 'driveSyncPageRequests', 'bootstrapRequests',
  'bootstrapNotModified', 'bootstrapFullResponse', 'bootstrapDeltaResponse', 'bootstrapDeltaRejected', 'bootstrapFailed', 'bootstrapWithoutEtag',
  'bootstrapFullMatchingEtag', 'bootstrapFullChangedEtag', 'bootstrapFullMissingResponseEtag',
  'galleryThumbnailResources', 'galleryLocalThumbnailHit', 'galleryLocalThumbnailMiss',
  'galleryLocalThumbnailFallback', 'galleryPreviewResources',
  'galleryLocalPreviewHit', 'galleryLocalPreviewMiss', 'galleryLocalPreviewFallback',
  'galleryOriginalOnDemand', 'galleryOriginalResources',
];
export type CloudActivity = {
  date: string;
  updatedAt: string;
  counts: Record<CloudOperation, number>;
};
function blank(date: string): CloudActivity {
  return { date, updatedAt: new Date().toISOString(),
    counts: Object.fromEntries(OPERATIONS.map(key => [key, 0])) as Record<CloudOperation, number> };
}
export function readCloudActivity(): CloudActivity {
  const date = new Date().toISOString().slice(0, 10);
  try {
    const raw = window.localStorage.getItem(CLOUD_OPS_STORAGE);
    if (raw) {
      const parsed = JSON.parse(raw) as CloudActivity;
      if (parsed.date === date && parsed.counts && typeof parsed.counts === 'object') {
        const result = blank(date);
        for (const key of OPERATIONS) {
          const v = parsed.counts[key];
          result.counts[key] = Number.isSafeInteger(v) && v >= 0 ? v : 0;
        }
        result.updatedAt = parsed.updatedAt || result.updatedAt;
        return result;
      }
    }
  } catch { /* Private WebViews may disable localStorage */ }
  return blank(date);
}
export function recordCloudActivityBatch(batch: Partial<Record<CloudOperation, number>>): void {
  try {
    // One small update for a whole batch of image resources instead of
    // writing localStorage for every image and blocking Android's UI thread.
    const previous = readCloudActivity();
    let changed = false;
    for (const key of OPERATIONS) {
      const count = batch[key];
      if (typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 0) continue;
      previous.counts[key] += count;
      changed = true;
    }
    if (!changed) return;
    previous.updatedAt = new Date().toISOString();
    window.localStorage.setItem(CLOUD_OPS_STORAGE, JSON.stringify(previous));
  } catch { /* diagnostics are strictly optional; never block the gallery */ }
}
export function recordCloudActivity(kind: CloudOperation, count = 1): void {
  recordCloudActivityBatch({ [kind]: count });
}
