interface WorkerItem {
  key: string;
  mimeType: string;
  uploadedAt: string;
  md5Checksum?: string | null;
  sha256Checksum?: string | null;
}

interface WorkerFingerprint {
  hash: string;
  size: number;
  mimeType: string;
}

interface WorkerRequest {
  items: WorkerItem[];
  fingerprints: Record<string, WorkerFingerprint>;
}

function hexHammingDistance(a: string, b: string) {
  if (a.length !== b.length) return 64;
  let distance = 0;

  for (let index = 0; index < a.length; index += 1) {
    const value = Number.parseInt(a[index], 16) ^ Number.parseInt(b[index], 16);
    distance += value.toString(2).replace(/0/g, '').length;
  }

  return distance;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { items, fingerprints } = event.data;

  const candidates = items.filter((item) => {
    const fingerprint = fingerprints[item.key];
    return Boolean(
      fingerprint &&
      fingerprint.hash &&
      fingerprint.mimeType === item.mimeType,
    );
  });

  const parent = candidates.map((_, index) => index);

  const find = (index: number): number => {
    let cursor = index;

    while (parent[cursor] !== cursor) {
      parent[cursor] = parent[parent[cursor]];
      cursor = parent[cursor];
    }

    return cursor;
  };

  const union = (left: number, right: number) => {
    const a = find(left);
    const b = find(right);
    if (a !== b) parent[b] = a;
  };

  for (let left = 0; left < candidates.length; left += 1) {
    const a = candidates[left];
    const aKind = a.mimeType.startsWith('video/') ? 'video' : 'image';
    const aChecksum = a.sha256Checksum || a.md5Checksum || '';

    for (let right = left + 1; right < candidates.length; right += 1) {
      const b = candidates[right];
      const bKind = b.mimeType.startsWith('video/') ? 'video' : 'image';
      if (aKind !== bKind) continue;

      const bChecksum = b.sha256Checksum || b.md5Checksum || '';
      if (aChecksum && bChecksum && aChecksum === bChecksum) continue;

      const distance = hexHammingDistance(
        fingerprints[a.key].hash,
        fingerprints[b.key].hash,
      );
      const threshold = aKind === 'video' ? 2 : 4;

      if (distance <= threshold) union(left, right);
    }
  }

  const grouped = new Map<number, WorkerItem[]>();

  candidates.forEach((item, index) => {
    const root = find(index);
    const group = grouped.get(root) ?? [];
    group.push(item);
    grouped.set(root, group);
  });

  const groups = Array.from(grouped.values())
    .filter((group) => group.length > 1)
    .map((group) => {
      let worstDistance = 0;

      for (let left = 0; left < group.length; left += 1) {
        for (let right = left + 1; right < group.length; right += 1) {
          worstDistance = Math.max(
            worstDistance,
            hexHammingDistance(
              fingerprints[group[left].key].hash,
              fingerprints[group[right].key].hash,
            ),
          );
        }
      }

      return {
        id: group.map((item) => item.key).sort().join(':'),
        similarity: Math.max(0, Math.round((1 - worstDistance / 64) * 100)),
        keys: [...group]
          .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
          .map((item) => item.key),
      };
    })
    .sort((a, b) => b.keys.length - a.keys.length || b.similarity - a.similarity);

  self.postMessage({ groups });
};

export {};
