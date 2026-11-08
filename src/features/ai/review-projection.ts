import type { MediaRecord } from '../../services/media-types';
import type { AiVisualFingerprint } from './fingerprint-cache';
import { suggestSimilarReviewPhoto } from './review-pure';

/** Canonical AI review modal state; visual state lives in the AI owner. */
export interface AiReviewDetailState {
  kind: 'duplicate' | 'similar' | 'quality';
  id: string;
  title: string;
  keys: string[];
  similarity?: number;
  reasonsByKey?: Record<string, string[]>;
}

type SimilarHint = ReturnType<typeof suggestSimilarReviewPhoto>;

interface AiReviewProjectionArgs {
  detail: AiReviewDetailState;
  mediaItems: MediaRecord[];
  fingerprints: Record<string, AiVisualFingerprint>;
  cachedHints: ReadonlyMap<string, SimilarHint>;
  protectedKey: string | null;
  selectedKeys: readonly string[];
}

/** Pure read-only selector. No image fetching, Drive access or trash writes.
 * Preserve the existing protected-copy and similar-group selection rules.
 */
export function buildAiReviewProjection({
  detail, mediaItems, fingerprints, cachedHints, protectedKey, selectedKeys,
}: AiReviewProjectionArgs) {
  const mediaByKey = new Map<string, MediaRecord>();
  for (const item of mediaItems) {
    if (!mediaByKey.has(item.key)) mediaByKey.set(item.key, item);
  }
  const detailItems = detail.keys
    .map(key => mediaByKey.get(key))
    .filter((item): item is MediaRecord => Boolean(item));
  const reviewSuggestion = detail.kind === 'similar'
    ? (cachedHints.has(detail.id)
      ? cachedHints.get(detail.id) ?? null
      : suggestSimilarReviewPhoto(detailItems, fingerprints))
    : null;
  const maxBytes = detailItems.reduce((largest, item) => Math.max(largest, item.size), 0);
  const selectableItems = detailItems.filter(item => item.key !== protectedKey);
  const selectedSet = new Set(selectedKeys);
  const selectedBytes = detailItems
    .filter(item => selectedSet.has(item.key))
    .reduce((sum, item) => sum + item.size, 0);
  const allSelected = selectableItems.length > 0 &&
    selectableItems.every(item => selectedSet.has(item.key));
  const similarGroupFullySelected = detail.kind === 'similar' &&
    detailItems.length >= 2 && detailItems.every(item => selectedSet.has(item.key));

  return {
    detailItems, reviewSuggestion, maxBytes, protectedKey,
    selectableItems, selectedSet, selectedBytes, allSelected,
    similarGroupFullySelected,
  };
}
