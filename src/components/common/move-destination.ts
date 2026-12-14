// Destination navigation uses only the already admitted folder snapshot.
// Unreachable, cyclic, blocked and duplicate keys cannot become destinations.
export type MoveDestinationFolder = { key: string; name: string; parentKey?: string | null; sortOrder?: number };
export function buildMoveDestinationIndex<T extends MoveDestinationFolder>(
  folders: readonly T[], blocked: ReadonlySet<string> = new Set(),
  compare: (a: T, b: T) => number = (a, b) => a.name.localeCompare(b.name),
) {
  const seen = new Set<string>();
  const candidates = new Map<string | null, T[]>();
  for (const folder of folders) {
    if (!folder.key || seen.has(folder.key)) continue;
    seen.add(folder.key);
    if (blocked.has(folder.key)) continue;
    const parent = folder.parentKey ?? null;
    const siblings = candidates.get(parent);
    if (siblings) siblings.push(folder);
    else candidates.set(parent, [folder]);
  }
  const byKey = new Map<string, T>();
  const children = new Map<string | null, T[]>();
  const queue: (string | null)[] = [null];
  for (let i = 0; i < queue.length; i++) {
    const key = queue[i];
    const entries = (candidates.get(key) ?? []).filter(folder => !byKey.has(folder.key));
    entries.sort(compare);
    children.set(key, entries);
    for (const folder of entries) {
      byKey.set(folder.key, folder);
      queue.push(folder.key);
    }
  }
  return { byKey, children };
}

export function moveDestinationTrail<T extends MoveDestinationFolder>(
  byKey: ReadonlyMap<string, T>, key: string | null,
): T[] | null {
  const trail: T[] = [];
  const seen = new Set<string>();
  let cursor = key;
  while (cursor !== null) {
    if (seen.has(cursor)) return null;
    seen.add(cursor);
    const folder = byKey.get(cursor);
    if (!folder) return null;
    trail.push(folder);
    cursor = folder.parentKey ?? null;
  }
  return trail.reverse();
}

export function canConfirmMoveDestination<T extends MoveDestinationFolder>(
  byKey: ReadonlyMap<string, T>, key: string | null, currentParent: string | null,
): boolean {
  return key !== currentParent && moveDestinationTrail(byKey, key) !== null;
}
