import type { MediaRecord } from '../../services/media-types';
/** Former App optimistic projection. No network, cache, local disk or UI state. */
export function previewMediaMove(items: MediaRecord[], keys: ReadonlySet<string>, folderKey: string | null) {
  return items.map((item) => keys.has(item.key) ? { ...item, folderKey } : item);
}
/** Same immutable response and rollback reconciler (last value wins). */
export function reconcileMediaRecords(current: MediaRecord[], updates: MediaRecord[]) {
  const byKey = new Map(updates.map((item) => [item.key, item]));
  return current.map((item) => byKey.get(item.key) ?? item);
}
