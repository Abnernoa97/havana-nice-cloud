// Stabilize server snapshots so a no-op reconciliation does not trigger
// another full gallery render or expensive similarity/quality regrouping.
export function retainUnchangedCatalogRecords<T extends { key: string }>(
  existing: T[],
  incoming: T[],
): T[] {
  if (!existing.length) return incoming.length ? incoming : existing;
  const existingByKey = new Map(existing.map((item) => [item.key, item]));
  let unchanged = existing.length === incoming.length;
  const stable = incoming.map((next, index) => {
    const prev = existingByKey.get(next.key);
    if (!prev) {
      unchanged = false;
      return next;
    }
    const nextFields = Object.keys(next) as Array<keyof T>;
    const prevFields = Object.keys(prev);
    const same = nextFields.length === prevFields.length &&
      nextFields.every((field) => prev[field] === next[field]);
    if (!same) {
      unchanged = false;
      return next;
    }
    if (existing[index] !== prev) unchanged = false;
    return prev;
  });
  return unchanged ? existing : stable;
}

type FolderOrderEntry = { name: string; sortOrder?: number };

export function compareFolderDisplayOrder(a: FolderOrderEntry, b: FolderOrderEntry) {
  const aOrder = Number.isFinite(a.sortOrder) ? (a.sortOrder as number) : null;
  const bOrder = Number.isFinite(b.sortOrder) ? (b.sortOrder as number) : null;

  if (aOrder !== null && bOrder !== null && aOrder !== bOrder) return aOrder - bOrder;
  if (aOrder !== null && bOrder === null) return -1;
  if (aOrder === null && bOrder !== null) return 1;

  return a.name.localeCompare(b.name);
}


/** The same identity-preserving replacement for optimistic edits and rollback
 * across folder drag, rename and move. Never mutates the old catalog, and
 * deliberately preserves map() behavior for missing or repeated keys.
 */
export function replaceFolderByKey<T extends { key: string }>(
  current: T[],
  targetKey: string,
  replacement: T,
): T[] {
  return current.map((entry) => entry.key === targetKey ? replacement : entry);
}
