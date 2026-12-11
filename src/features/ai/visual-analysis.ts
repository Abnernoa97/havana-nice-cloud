import type { MediaRecord } from '../../services/media-types';
import type { AiVisualFingerprint } from './fingerprint-cache';
import { hexHammingDistance } from './review-pure';

export interface AiSimilarGroup {
  id: string;
  kind: 'visual-similar';
  similarity: number;
  items: MediaRecord[];
}

// Load the optional image decoder only for explicit visual analysis. Cached
// similarity grouping and the offline gallery retain their existing path.
export async function createSharedVisualFingerprint(item: MediaRecord) {
  try { return await (await import('./visual-fingerprint')).createSharedVisualFingerprint(item, yieldAiWorkToInterface); }
  catch { return null; }
}

async function buildAiSimilarGroups(
  items: MediaRecord[],
  fingerprints: Record<string, AiVisualFingerprint>,
): Promise<AiSimilarGroup[]> {
  const exactChecksums = new Map<string, number>();
  for (const item of items) {
    const checksum = item.sha256Checksum || item.md5Checksum;
    if (checksum) exactChecksums.set(checksum, (exactChecksums.get(checksum) ?? 0) + 1);
  }

  const candidates = items.filter((item) => {
    const fingerprint = fingerprints[item.key];
    return Boolean(
      fingerprint &&
      fingerprint.size === item.size &&
      fingerprint.mimeType === item.mimeType &&
      fingerprint.hash,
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
    // Compatibility mode must remain navigable on Android WebViews where
    // module Workers are unsupported or fail to initialize.
    if (left % 8 === 0) await yieldAiWorkToInterface(35);
    const a = candidates[left];
    const aKind = a.mimeType.startsWith('video/') ? 'video' : 'image';
    const aChecksum = a.sha256Checksum || a.md5Checksum || '';

    for (let right = left + 1; right < candidates.length; right += 1) {
      if ((right - left) % 512 === 0) await yieldAiWorkToInterface(35);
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

  const grouped = new Map<number, MediaRecord[]>();
  candidates.forEach((item, index) => {
    const root = find(index);
    const group = grouped.get(root) ?? [];
    group.push(item);
    grouped.set(root, group);
  });

  const resultGroups: AiSimilarGroup[] = [];
  const repeated = Array.from(grouped.values()).filter((group) => group.length > 1);
  for (const group of repeated) {
    await yieldAiWorkToInterface(35);
    let worstDistance = 0;
    for (let left = 0; left < group.length; left += 1) {
      if (left % 8 === 0) await yieldAiWorkToInterface(35);
      for (let right = left + 1; right < group.length; right += 1) {
        if ((right - left) % 512 === 0) await yieldAiWorkToInterface(35);
        worstDistance = Math.max(
          worstDistance,
          hexHammingDistance(
            fingerprints[group[left].key].hash,
            fingerprints[group[right].key].hash,
          ),
        );
      }
    }
    resultGroups.push({
      id: group.map((item) => item.key).sort().join(':'),
      kind: 'visual-similar',
      similarity: Math.max(0, Math.round((1 - worstDistance / 64) * 100)),
      items: [...group].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
    });
  }
  return resultGroups.sort(
    (a, b) => b.items.length - a.items.length || b.similarity - a.similarity,
  );
}

export async function buildAiSimilarGroupsInBackground(
  items: MediaRecord[],
  fingerprints: Record<string, AiVisualFingerprint>,
): Promise<AiSimilarGroup[]> {
  if (typeof Worker === 'undefined') {
    return await buildAiSimilarGroups(items, fingerprints);
  }

  try {
    const groups = await new Promise<Array<{ id: string; similarity: number; keys: string[] }>>(
      (resolve, reject) => {
        const worker = new Worker(
          new URL('./ai-similarity.worker.ts', import.meta.url),
          { type: 'module' },
        );
        const timeout = window.setTimeout(() => {
          worker.terminate();
          reject(new Error('ai_worker_timeout'));
        }, 30_000);

        worker.onmessage = (event: MessageEvent<{
          groups?: Array<{ id: string; similarity: number; keys: string[] }>;
        }>) => {
          window.clearTimeout(timeout);
          worker.terminate();
          resolve(event.data.groups ?? []);
        };

        worker.onerror = () => {
          window.clearTimeout(timeout);
          worker.terminate();
          reject(new Error('ai_worker_failed'));
        };

        worker.postMessage({ items, fingerprints });
      },
    );

    const byKey = new Map(items.map((item) => [item.key, item]));
    return groups
      .map((group) => ({
        id: group.id,
        kind: 'visual-similar' as const,
        similarity: group.similarity,
        items: group.keys
          .map((key) => byKey.get(key))
          .filter((item): item is MediaRecord => Boolean(item)),
      }))
      .filter((group) => group.items.length > 1);
  } catch {
    // Compatibility fallback for older WebViews without module-worker support.
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    return await buildAiSimilarGroups(items, fingerprints);
  }
}

export function yieldAiWorkToInterface(timeout = 70) {
  return new Promise<void>((resolve) => {
    const idleWindow = window as Window & {
      requestIdleCallback?: (
        callback: () => void,
        options?: { timeout?: number },
      ) => number;
    };

    if (idleWindow.requestIdleCallback) {
      idleWindow.requestIdleCallback(() => resolve(), { timeout });
      return;
    }

    window.setTimeout(resolve, 16);
  });
}

