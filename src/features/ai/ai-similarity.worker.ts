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

interface WorkerImageRequest {
  type: 'fingerprint';
  requestId: number;
  image: Blob;
}

interface WorkerImageResponse {
  type: 'fingerprint-result';
  requestId: number;
  supported: boolean;
  metrics: { hash: string; brightness: number; contrast: number; sharpness: number } | null;
}

// Run image decoding, sampling, and metrics outside React's UI thread.
async function fingerprintImageInWorker(blob: Blob): Promise<WorkerImageResponse['metrics']> {
  try {
    const bitmap = await createImageBitmap(blob);

    const metricCanvas = new OffscreenCanvas(1, 1);
    metricCanvas.width = 32;
    metricCanvas.height = 32;
    const metricContext = metricCanvas.getContext('2d', { willReadFrequently: true });

    const hashCanvas = new OffscreenCanvas(1, 1);
    hashCanvas.width = 9;
    hashCanvas.height = 8;
    const hashContext = hashCanvas.getContext('2d', { willReadFrequently: true });

    if (!metricContext || !hashContext) {
      bitmap.close();
      return null;
    }

    metricContext.drawImage(bitmap, 0, 0, 32, 32);
    hashContext.drawImage(bitmap, 0, 0, 9, 8);
    bitmap.close();

    const metricPixels = metricContext.getImageData(0, 0, 32, 32).data;
    const gray = new Float32Array(32 * 32);
    let brightnessTotal = 0;

    for (let index = 0; index < gray.length; index += 1) {
      const pixel = index * 4;
      const value =
        metricPixels[pixel] * 0.299 +
        metricPixels[pixel + 1] * 0.587 +
        metricPixels[pixel + 2] * 0.114;
      gray[index] = value;
      brightnessTotal += value;
    }

    const brightness = brightnessTotal / gray.length;
    let varianceTotal = 0;
    for (let index = 0; index < gray.length; index += 1) {
      const delta = gray[index] - brightness;
      varianceTotal += delta * delta;
    }
    const contrast = Math.sqrt(varianceTotal / gray.length);

    let laplacianTotal = 0;
    let laplacianSquaredTotal = 0;
    let laplacianCount = 0;
    for (let y = 1; y < 31; y += 1) {
      for (let x = 1; x < 31; x += 1) {
        const center = gray[y * 32 + x];
        const laplacian =
          gray[(y - 1) * 32 + x] +
          gray[(y + 1) * 32 + x] +
          gray[y * 32 + x - 1] +
          gray[y * 32 + x + 1] -
          4 * center;
        laplacianTotal += laplacian;
        laplacianSquaredTotal += laplacian * laplacian;
        laplacianCount += 1;
      }
    }
    const laplacianMean = laplacianCount ? laplacianTotal / laplacianCount : 0;
    const sharpness = laplacianCount
      ? Math.max(0, laplacianSquaredTotal / laplacianCount - laplacianMean * laplacianMean)
      : 0;

    const pixels = hashContext.getImageData(0, 0, 9, 8).data;
    let binary = '';

    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        const leftIndex = (y * 9 + x) * 4;
        const rightIndex = (y * 9 + x + 1) * 4;
        const left =
          pixels[leftIndex] * 0.299 +
          pixels[leftIndex + 1] * 0.587 +
          pixels[leftIndex + 2] * 0.114;
        const right =
          pixels[rightIndex] * 0.299 +
          pixels[rightIndex + 1] * 0.587 +
          pixels[rightIndex + 2] * 0.114;
        binary += left > right ? '1' : '0';
      }
    }

    let hash = '';
    for (let index = 0; index < binary.length; index += 4) {
      hash += Number.parseInt(binary.slice(index, index + 4), 2).toString(16);
    }

    return {
      hash: hash.padStart(16, '0'),
      brightness,
      contrast,
      sharpness,
    };

  } catch {
    return null;
  }
}

async function handleFingerprintRequest(request: WorkerImageRequest): Promise<void> {
  const supported = typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function';
  const metrics = supported ? await fingerprintImageInWorker(request.image) : null;
  self.postMessage({ type: 'fingerprint-result', requestId: request.requestId, supported, metrics } satisfies WorkerImageResponse);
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

self.onmessage = (event: MessageEvent<WorkerRequest | WorkerImageRequest>) => {
  if ('type' in event.data && event.data.type === 'fingerprint') {
    void handleFingerprintRequest(event.data);
    return;
  }
  const { items, fingerprints } = event.data as WorkerRequest;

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
