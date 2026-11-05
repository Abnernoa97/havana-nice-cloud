// Pure, offline-safe photo review calculations; never open, upload or edit media.
export type AiReviewMedia = { key: string; name: string; size: number; mimeType: string };
export type AiReviewFingerprint = {
  size: number;
  mimeType: string;
  analysisVersion?: number;
  brightness?: number;
  contrast?: number;
  sharpness?: number;
};

export function hexHammingDistance(a: string, b: string) {
  if (a.length !== b.length) return 64;
  let distance = 0;
  for (let index = 0; index < a.length; index += 1) {
    const value = Number.parseInt(a[index], 16) ^ Number.parseInt(b[index], 16);
    distance += value.toString(2).replace(/0/g, '').length;
  }
  return distance;
}

export function buildAiQualityItems<T extends AiReviewMedia>(
  items: T[],
  fingerprints: Record<string, AiReviewFingerprint>,
): Array<{ item: T; reasons: string[]; score: number }> {
  return items
    .filter((item) => item.mimeType.startsWith('image/'))
    .flatMap((item) => {
      const fingerprint = fingerprints[item.key];
      if (
        !fingerprint ||
        fingerprint.analysisVersion !== 2 ||
        typeof fingerprint.brightness !== 'number' ||
        typeof fingerprint.contrast !== 'number' ||
        typeof fingerprint.sharpness !== 'number'
      ) {
        return [];
      }

      const reasons: string[] = [];
      let score = 0;

      if (fingerprint.brightness < 42) {
        reasons.push('Muy oscura');
        score += Math.min(45, 42 - fingerprint.brightness);
      } else if (fingerprint.brightness > 218) {
        reasons.push('Muy clara');
        score += Math.min(45, fingerprint.brightness - 218);
      }

      if (fingerprint.contrast < 13) {
        reasons.push('Muy poco contraste');
        score += Math.min(30, 13 - fingerprint.contrast);
      }

      // A conservative blur/definition flag. It is intentionally only a review
      // suggestion, because artistic soft-focus images can be intentional.
      if (fingerprint.sharpness < 85 && fingerprint.contrast > 16) {
        reasons.push('Poca definición');
        score += Math.min(40, (85 - fingerprint.sharpness) / 3);
      }

      return reasons.length ? [{ item, reasons, score }] : [];
    })
    .sort((a, b) => b.score - a.score);
}


/**
 * A conservative review hint from metrics already stored on the device.
 * It does NOT detect faces, artistic quality or the "best" image, and does
 * not request images or mutate originals. With close/incomplete metrics,
 * show no hint rather than inventing a winner.
 */
export function suggestSimilarReviewPhoto(
  items: AiReviewMedia[],
  fingerprints: Record<string, AiReviewFingerprint>,
): { key: string; name: string; reason: string } | null {
  if (items.length < 2 || items.some((item) => !item.mimeType.startsWith('image/'))) return null;

  const candidates: Array<{ item: AiReviewMedia; alerts: number; sharpness: number }> = [];
  for (const item of items) {
    const fp = fingerprints[item.key];
    if (!fp || fp.analysisVersion !== 2 || fp.size !== item.size ||
        fp.mimeType !== item.mimeType ||
        typeof fp.brightness !== 'number' || !Number.isFinite(fp.brightness) ||
        typeof fp.contrast !== 'number' || !Number.isFinite(fp.contrast) ||
        typeof fp.sharpness !== 'number' || !Number.isFinite(fp.sharpness)) {
      return null;
    }
    const alerts =
      (fp.brightness < 42 || fp.brightness > 218 ? 1 : 0) +
      (fp.contrast < 13 ? 1 : 0) +
      (fp.sharpness < 85 && fp.contrast > 16 ? 1 : 0);
    candidates.push({ item, alerts, sharpness: fp.sharpness });
  }

  candidates.sort((a, b) => a.alerts - b.alerts || b.sharpness - a.sharpness);
  const first = candidates[0], second = candidates[1];
  if (!first || !second) return null;

  if (first.alerts < second.alerts) {
    return { key: first.item.key, name: first.item.name, reason: 'Menos alertas técnicas' };
  }
  if (first.sharpness >= 100 &&
      first.sharpness > second.sharpness * 1.35 &&
      first.sharpness - second.sharpness > 20) {
    return { key: first.item.key, name: first.item.name, reason: 'Mayor definición estimada' };
  }
  return null;
}


/** Matches the original analysisVersion=2 and MIME/size checks. This function
 * does not scan, fetch thumbnails, create workers or update the fingerprint cache.
 */
export function selectPendingVisualScan<T extends AiReviewMedia>(
  mediaItems: T[], fingerprints: Record<string, AiReviewFingerprint>,
  mode: 'background' | 'all' | 'similar' | 'quality',
  limit: number | null,
) {
  const relevantItems = mode === 'quality'
    ? mediaItems.filter((item) => item.mimeType.startsWith('image/'))
    : mediaItems;
  const pending = relevantItems.filter((item) => {
    const fingerprint = fingerprints[item.key];
    return !fingerprint ||
      fingerprint.size !== item.size ||
      fingerprint.mimeType !== item.mimeType ||
      fingerprint.analysisVersion !== 2;
  });
  const candidates = limit === null ? pending : pending.slice(0, Math.max(1, limit));
  return { relevantItems, pending, candidates };
}

/** In Similar review, never move the entire currently visible group to Trash
 * in one action. No protections are bypassed by closing the dialog.
 */
export function wouldRemoveAllSimilarReviewItems<T extends {key:string}>(
  reviewKeys: string[] | null, requestedKeys: string[], activeMedia: T[],
): boolean {
  if (!reviewKeys) return false;
  const wanted = new Set(requestedKeys);
  const active = new Set(activeMedia.map((item) => item.key));
  const group = reviewKeys.filter((key) => active.has(key));
  return group.length >= 2 && group.every((key) => wanted.has(key));
}
