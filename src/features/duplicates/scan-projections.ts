import type { DuplicateGroup } from '../../services/duplicate-types';
import type { MediaRecord } from '../../services/media-types';

/** Derive displayed duplicates without fetching checksums, triggering a scan
 * or changing selection. The original duplicate server loop remains in App.
 */
export function projectScannedDuplicateGroups(groups: DuplicateGroup[], pendingTrash: ReadonlySet<string>) {
  return groups.flatMap((group) => {
    const items = group.items.filter((item) => !pendingTrash.has(item.key));
    if (items.length < 2) return [];
    const total = items.reduce((sum, item) => sum + item.size, 0);
    const heaviest = Math.max(...items.map((item) => item.size));
    return [{ ...group, items, count: items.length, reclaimableBytes: Math.max(0, total - heaviest) }];
  });
}

/** The exact old preferred-keep-key fallback for changing scan results. */
export function keepDuplicateGroupSelections(current: Record<string,string>, groups: DuplicateGroup[]) {
  const next: Record<string,string> = {};
  for (const group of groups) {
    const existing = current[group.id];
    next[group.id] = group.items.some((item) => item.key === existing)
      ? existing
      : (group.items[0]?.key ?? '');
  }
  return next;
}

/** Keep at least one available copy when the exact-duplicate review is open. */
export function protectedDuplicateReviewKey(
  reviewKeys: string[], reviewId: string, mediaItems: MediaRecord[], keepKeys: Record<string,string>,
): string | null {
  const availableKeys = reviewKeys.filter((key) => mediaItems.some((item) => item.key === key));
  if (!availableKeys.length) return null;
  const preferredKey = keepKeys[reviewId];
  return preferredKey && availableKeys.includes(preferredKey) ? preferredKey : availableKeys[0];
}

/** Optimistically remove queued items; leave unaffected groups reference-equal. */
export function excludeQueuedDuplicateItems(groups: DuplicateGroup[], removed: ReadonlySet<string>) {
  return groups.flatMap((group) => {
    const remaining = group.items.filter((item) => !removed.has(item.key));
    if (remaining.length === group.items.length) return [group];
    if (remaining.length < 2) return [];
    const total = remaining.reduce((sum, item) => sum + item.size, 0);
    const largest = Math.max(...remaining.map((item) => item.size));
    return [{ ...group, items: remaining, count: remaining.length, reclaimableBytes: Math.max(0, total - largest) }];
  });
}

/** User-initiated trash command for exact duplicates; ALWAYS leave the chosen
 * surviving key. No server mutation or new AI scan is initiated here.
 */
export function disposableExactDuplicateKeys(
  group: DuplicateGroup, mediaItems: MediaRecord[],
  pendingTrash: ReadonlySet<string>, keepKeys: Record<string,string>,
): string[] {
  if (group.items.length < 2) return [];
  const requestedKeepKey = keepKeys[group.id] || group.items[0]?.key;
  const surviving = group.items.filter((item) =>
    mediaItems.some((record) => record.key === item.key) && !pendingTrash.has(item.key)
  );
  if (surviving.length < 2) return [];
  const keepKey = surviving.some((item) => item.key === requestedKeepKey) ? requestedKeepKey : surviving[0].key;
  return surviving.filter((item) => item.key !== keepKey).map((item) => item.key);
}
