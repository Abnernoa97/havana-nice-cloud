/**
 * Read-only, deterministic grouping for exact Drive checksum duplicates.
 * This never reads or writes Drive, Durable Objects, Cache Storage or OPFS.
 * Missing checksums and matching names alone must never create a duplicate.
 */
export interface DuplicateCatalogItem {
  key: string;
  remoteId: string;
  accountId: string;
  accountEmail: string;
  name: string;
  size: number;
  mimeType: string;
  folderKey: string | null;
  uploadedAt: string;
  sha256Checksum?: string | null;
  md5Checksum?: string | null;
}

export function buildExactDuplicateCatalogProjection(
  items: readonly DuplicateCatalogItem[],
  enriched: number,
) {
  // Preserve the existing production algorithm: both checksum types can
  // bridge groups, but a digest NEVER matches an item of a different size.
  const fingerprinted = items.filter((item) =>
    item.size > 0 && Boolean(item.sha256Checksum || item.md5Checksum),
  );
  const parent = fingerprinted.map((_, index) => index);
  const findRoot = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    while (index !== root) {
      const next = parent[index];
      parent[index] = root;
      index = next;
    }
    return root;
  };
  const sharedDigest = new Map<string, number>();
  fingerprinted.forEach((item, index) => {
    const hashes = [
      item.sha256Checksum ? `sha256:${item.sha256Checksum.trim().toLowerCase()}` : null,
      item.md5Checksum ? `md5:${item.md5Checksum.trim().toLowerCase()}` : null,
    ].filter((hash): hash is string => Boolean(hash));
    for (const hash of hashes) {
      const signature = `${item.size}:${hash}`;
      const previouslySeen = sharedDigest.get(signature);
      if (previouslySeen === undefined) {
        sharedDigest.set(signature, index);
      } else {
        parent[findRoot(index)] = findRoot(previouslySeen);
      }
    }
  });

  const groupsByRoot = new Map<number, DuplicateCatalogItem[]>();
  fingerprinted.forEach((item, index) => {
    const root = findRoot(index);
    const group = groupsByRoot.get(root) ?? [];
    group.push(item);
    groupsByRoot.set(root, group);
  });

  const groups = Array.from(groupsByRoot.values())
    .filter((group) => group.length > 1)
    .map((group) => {
      const sorted = [...group].sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));
      // Stable group IDs preserve the selected copy across repeated scans.
      const strongestHash = sorted
        .map((item) => item.sha256Checksum?.trim().toLowerCase())
        .find((hash) => Boolean(hash));
      const checksum = strongestHash
        ? `sha256:${strongestHash}`
        : `md5:${sorted[0].md5Checksum?.trim().toLowerCase() ?? ''}`;
      const totalBytes = sorted.reduce((sum, item) => sum + item.size, 0);
      const keepBytes = sorted.reduce((largest, item) => Math.max(largest, item.size), 0);

      return {
        id: checksum,
        kind: 'exact' as const,
        count: sorted.length,
        reclaimableBytes: Math.max(0, totalBytes - keepBytes),
        items: sorted.map((item) => ({
          key: item.key,
          remoteId: item.remoteId,
          accountId: item.accountId,
          accountEmail: item.accountEmail,
          name: item.name,
          size: item.size,
          mimeType: item.mimeType,
          folderKey: item.folderKey,
          uploadedAt: item.uploadedAt,
        })),
      };
    })
    .sort((a, b) => b.reclaimableBytes - a.reclaimableBytes);

  const remaining = items.filter(
    (item) => !item.sha256Checksum && !item.md5Checksum,
  ).length;

  return {
    groups,
    enriched,
    remaining,
    checked: items.length - remaining,
    total: items.length,
    duplicateFiles: groups.reduce((sum, group) => sum + group.count, 0),
    reclaimableBytes: groups.reduce((sum, group) => sum + group.reclaimableBytes, 0),
  };
}
