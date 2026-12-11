/**
 * Read-only, deterministic grouping for exact checksums across Google Drive and Drime.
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
  storageProvider?: string;
}

export function duplicateProvider(item: {key:string;accountId:string;storageProvider?:string}): 'drime'|'google' {
  return item.storageProvider==='drime'||item.accountId.startsWith('drime:')||item.key.startsWith('drime:')?'drime':'google';
}

function normalizedDigest(value: string|null|undefined,length:number): string|null {
  const normalized=value?.trim().toLowerCase();
  return normalized&&normalized.length===length&&/^[a-f0-9]+$/.test(normalized)?normalized:null;
}

// Destructive review needs direct current evidence, not merely a transitive
// MD5 bridge or matching filenames. Conflicting stronger hashes veto a match.
export function sameExactDuplicate(a:DuplicateCatalogItem,b:DuplicateCatalogItem):boolean {
  if(![a.key,b.key,a.accountId,b.accountId,a.remoteId,b.remoteId].every(v=>typeof v==='string'&&v.trim().length>0)||a.key===b.key||!Number.isSafeInteger(a.size)||a.size<=0||a.size!==b.size)return false;
  if(a.accountId===b.accountId&&a.remoteId===b.remoteId)return false;
  const as=normalizedDigest(a.sha256Checksum,64),bs=normalizedDigest(b.sha256Checksum,64);
  const am=normalizedDigest(a.md5Checksum,32),bm=normalizedDigest(b.md5Checksum,32);
  if(as&&bs)return as===bs&&(!am||!bm||am===bm);
  return Boolean(am&&bm&&am===bm);
}

export function buildExactDuplicateCatalogProjection(
  items: readonly DuplicateCatalogItem[],
  enriched: number,
) {
  // Preserve the existing production algorithm: both checksum types can
  // bridge groups, but a digest NEVER matches an item of a different size.
  const hasDigest = (item: DuplicateCatalogItem) => Boolean(normalizedDigest(item.sha256Checksum,64) || normalizedDigest(item.md5Checksum,32));
  const fingerprinted = items.filter((item) => Number.isSafeInteger(item.size) && item.size > 0 && hasDigest(item));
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
      normalizedDigest(item.sha256Checksum,64) ? `sha256:${normalizedDigest(item.sha256Checksum,64)}` : null,
      normalizedDigest(item.md5Checksum,32) ? `md5:${normalizedDigest(item.md5Checksum,32)}` : null,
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
    .filter((group) => group.length > 1 &&
      group.every(item=>Boolean(item.key&&item.accountId&&item.remoteId)) &&
      new Set(group.map(item=>item.key)).size===group.length &&
      new Set(group.map(item=>JSON.stringify([duplicateProvider(item),item.accountId,item.remoteId]))).size===group.length &&
      new Set(group.map(item=>normalizedDigest(item.sha256Checksum,64)).filter(Boolean)).size<=1 &&
      new Set(group.map(item=>normalizedDigest(item.md5Checksum,32)).filter(Boolean)).size<=1)
    .map((group) => {
      const sorted = [...group].sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));
      // Stable group IDs preserve the selected copy across repeated scans.
      const strongestHash = sorted
        .map((item) => normalizedDigest(item.sha256Checksum,64))
        .find((hash) => Boolean(hash));
      const checksum = strongestHash
        ? `sha256:${strongestHash}`
        : `md5:${normalizedDigest(sorted[0].md5Checksum,32) ?? ''}`;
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
          storageProvider: duplicateProvider(item),
          name: item.name,
          size: item.size,
          mimeType: item.mimeType,
          folderKey: item.folderKey,
          uploadedAt: item.uploadedAt,
        })),
      };
    })
    .sort((a, b) => b.reclaimableBytes - a.reclaimableBytes);

  // The same digest can occur with inconsistent sizes in imported metadata.
  // Keep legacy IDs for ordinary groups; disambiguate only actual collisions
  // so one review cannot inherit another group's selected survivor.
  const idCounts=new Map<string,number>();
  for(const group of groups)idCounts.set(group.id,(idCounts.get(group.id)??0)+1);
  for(const group of groups)if((idCounts.get(group.id)??0)>1)group.id += ':size:'+group.items[0].size;

  const remaining = items.filter(
    (item) => !hasDigest(item),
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

/**
 * Upload preflight compares normalized name, size and MIME type to avoid
 * uploading an apparently repeated file. This is intentionally NOT the exact
 * Drive-checksum detector above and must never authorize deletion.
 */
export interface DuplicateUploadCheckFile {
  index: number;
  name: string;
  size: number;
  type: string;
}

export interface DuplicateUploadCloudCandidate {
  key: string;
  name: string;
  size: number;
  mimeType: string;
  folderKey: string | null;
}

/** Preserves the existing 500-file cap, original index, and 400 validation. */
export function normalizeDuplicateUploadCheck(
  body: { files?: unknown } | null,
): DuplicateUploadCheckFile[] | null {
  const files = Array.isArray(body?.files)
    ? body.files.slice(0, 500).map((file, index) => ({
        index,
        name: typeof file?.name === 'string' ? file.name.trim() : '',
        size: Number(file?.size ?? 0),
        type: typeof file?.type === 'string' && file.type.trim()
          ? file.type.trim()
          : 'application/octet-stream',
      }))
    : [];

  if (
    !files.length ||
    files.some((file) => !file.name || !Number.isFinite(file.size) || file.size <= 0)
  ) {
    return null;
  }

  return files;
}

export function buildDuplicateUploadCheckProjection(
  files: readonly DuplicateUploadCheckFile[],
  existing: readonly DuplicateUploadCloudCandidate[],
) {
  const normalizeName = (value: string) => value.trim().normalize('NFC').toLocaleLowerCase();
  const signature = (name: string, size: number, type: string) =>
    `${normalizeName(name)}\u0000${size}\u0000${type.toLocaleLowerCase()}`;

  // The server route still owns the authorized, non-trashed catalog read.
  // Preserve the first catalog match if legacy entries share a signature.
  const bySignature = new Map<string, DuplicateUploadCloudCandidate>();
  existing.forEach((item) => {
    const key = signature(item.name, item.size, item.mimeType || 'application/octet-stream');
    if (!bySignature.has(key)) bySignature.set(key, item);
  });

  const seenBatch = new Map<string, number>();
  const duplicates: Array<{
    index: number;
    source: 'cloud' | 'batch';
    existingKey?: string;
    existingName?: string;
    existingFolderKey?: string | null;
    duplicateOfIndex?: number;
  }> = [];

  files.forEach((file) => {
    const key = signature(file.name, file.size, file.type);
    const existingItem = bySignature.get(key);

    if (existingItem) {
      duplicates.push({
        index: file.index,
        source: 'cloud',
        existingKey: existingItem.key,
        existingName: existingItem.name,
        existingFolderKey: existingItem.folderKey ?? null,
      });
      return;
    }

    const earlierIndex = seenBatch.get(key);
    if (earlierIndex !== undefined) {
      duplicates.push({
        index: file.index,
        source: 'batch',
        duplicateOfIndex: earlierIndex,
      });
      return;
    }

    seenBatch.set(key, file.index);
  });

  return { duplicates, checked: files.length };
}
