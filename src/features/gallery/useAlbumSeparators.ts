import { useCallback, useEffect, useState } from 'react';
import {
  ALBUM_SEPARATOR_STORAGE, albumSeparatorScope, moveAlbumSeparator, nextSeparatorSlot,
  readAlbumSeparatorLayouts, type AlbumSeparatorLayouts, type AlbumSeparatorRecord,
} from './album-separators';

const EMPTY_SEPARATORS: AlbumSeparatorRecord[] = [];

function deviceStorage() {
  try { return window.localStorage; } catch { return null; }
}

/** Visual preferences only; never mutates folders, media, SQL or offline copies. */
export default function useAlbumSeparators(folderKey: string | null, count: number) {
  const [layouts, setLayouts] = useState(() => readAlbumSeparatorLayouts(deviceStorage()));
  const scope = albumSeparatorScope(folderKey);
  const separators = layouts[scope] ?? EMPTY_SEPARATORS;

  const change = useCallback((update: (items: AlbumSeparatorRecord[]) => AlbumSeparatorRecord[]) => {
    setLayouts(previous => {
      const items = previous[scope] ?? EMPTY_SEPARATORS;
      const next = update(items);
      if (next === items) return previous;
      const updated: AlbumSeparatorLayouts = { ...previous };
      if (next.length) updated[scope] = next;
      else delete updated[scope];
      return updated;
    });
  }, [scope]);

  // Save committed preferences after render; a blocked browser storage is non-fatal.
  // Storage deliberately contains only separator IDs and positions.
  useEffect(() => {
    try { deviceStorage()?.setItem(ALBUM_SEPARATOR_STORAGE, JSON.stringify(layouts)); }
    catch { /* Storage may be unavailable; the current session remains usable. */ }
  }, [layouts]);

  const add = useCallback(() => {
    const id = globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
    change(items => {
      const slot = nextSeparatorSlot(items, count);
      return slot === null ? items : [...items, { id, slot }];
    });
  }, [change, count]);

  const move = useCallback((id: string, target: number) => {
    change(items => moveAlbumSeparator(items, id, target, count));
  }, [change, count]);

  const remove = useCallback((id: string) => {
    change(items => items.filter(item => item.id !== id));
  }, [change]);

  return { separators, canAdd: nextSeparatorSlot(separators, count) !== null, add, move, remove };
}
