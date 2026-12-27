export interface AlbumSeparatorRecord {
  id: string;
  slot: number;
}

export type AlbumSeparatorLayouts = Record<string, AlbumSeparatorRecord[]>;
export const ALBUM_SEPARATOR_STORAGE = 'hn.gallery.album-separators.v1';

export function albumSeparatorScope(folderKey: string | null): string {
  return folderKey === null ? 'root' : 'folder:' + folderKey;
}

export function separatorSlot(slot: number, count: number): number {
  return Math.max(0, Math.min(count, Math.trunc(slot)));
}

export function nextSeparatorSlot(items: AlbumSeparatorRecord[], count: number): number | null {
  if (count < 2) return null;
  const occupied = new Set(items.map(item => separatorSlot(item.slot, count)));
  const preferred = Math.min(3, count - 1);
  for (let slot = preferred; slot < count; slot++) if (!occupied.has(slot)) return slot;
  for (let slot = preferred - 1; slot > 0; slot--) if (!occupied.has(slot)) return slot;
  for (const slot of [count, 0]) if (!occupied.has(slot)) return slot;
  return null;
}

export function moveAlbumSeparator(items: AlbumSeparatorRecord[], id: string, target: number, count: number): AlbumSeparatorRecord[] {
  const moving = items.find(item => item.id === id);
  if (!moving || !Number.isFinite(target)) return items;
  const from = separatorSlot(moving.slot, count);
  const to = separatorSlot(target, count);
  if (from === to) return items;
  const displaced = items.find(item => item.id !== id && separatorSlot(item.slot, count) === to);
  return items.map(item => item.id === id ? { ...item, slot: to }
    : item.id === displaced?.id ? { ...item, slot: from } : item);
}

export function readAlbumSeparatorLayouts(storage: Pick<Storage, 'getItem'> | null): AlbumSeparatorLayouts {
  try {
    const value: unknown = JSON.parse(storage?.getItem(ALBUM_SEPARATOR_STORAGE) ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const result: AlbumSeparatorLayouts = {};
    for (const [scope, items] of Object.entries(value)) {
      if ((scope !== 'root' && !scope.startsWith('folder:')) || !Array.isArray(items)) continue;
      const seen = new Set<string>();
      result[scope] = items.filter((item): item is AlbumSeparatorRecord => {
        if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id) ||
            !Number.isSafeInteger(item.slot) || item.slot < 0) return false;
        seen.add(item.id);
        return true;
      });
    }
    return result;
  } catch {
    return {};
  }
}

export interface AlbumTileBounds {
  top: number; bottom: number; left: number; right: number;
}

/** A gap between siblings, independent of the current column count. */
export function albumSeparatorSlotAtPoint(tiles: AlbumTileBounds[], x: number, y: number): number {
  for (let first = 0; first < tiles.length;) {
    let end = first + 1;
    while (end < tiles.length && Math.abs(tiles[end].top - tiles[first].top) < 2) end++;
    const top = tiles[first].top;
    const bottom = Math.max(...tiles.slice(first, end).map(tile => tile.bottom));
    if (y < top) return first;
    if (y <= bottom) {
      if (y < top + (bottom - top) * .25) return first;
      if (y > bottom - (bottom - top) * .25) return end;
      for (let index = first; index < end; index++) {
        if (x < (tiles[index].left + tiles[index].right) / 2) return index;
      }
      return end;
    }
    first = end;
  }
  return tiles.length;
}
