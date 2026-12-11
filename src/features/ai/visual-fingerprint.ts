import type { MediaRecord } from '../../services/media-types';
type YieldToInterface = (timeout?: number) => Promise<void>;

type AiThumbnailMetrics = { hash: string; brightness: number; contrast: number; sharpness: number };

// One shared worker for image decoding/metrics, rather than starting dozens
// of worker instances during a library scan on a memory-limited phone.
let aiFingerprintWorker: Worker | null = null;
let aiFingerprintWorkerUnavailable = false;
let aiFingerprintSequence = 0;
const aiFingerprintPending = new Map<number, { resolve: (value: AiThumbnailMetrics | null) => void; timeout: number }>();

function stopAiFingerprintWorker() {
  aiFingerprintWorkerUnavailable = true;
  aiFingerprintWorker?.terminate();
  aiFingerprintWorker = null;
  for (const pending of aiFingerprintPending.values()) {
    window.clearTimeout(pending.timeout);
    pending.resolve(null);
  }
  aiFingerprintPending.clear();
}

function analyzeThumbnailInWorker(image: Blob): Promise<AiThumbnailMetrics | null> {
  if (aiFingerprintWorkerUnavailable || typeof Worker === 'undefined') return Promise.resolve(null);
  try {
    if (!aiFingerprintWorker) {
      const worker = new Worker(new URL('./ai-similarity.worker.ts', import.meta.url), { type: 'module' });
      worker.onerror = () => stopAiFingerprintWorker();
      worker.onmessage = (event: MessageEvent<{
        type?: string;
        requestId?: number;
        supported?: boolean;
        metrics?: AiThumbnailMetrics | null;
      }>) => {
        const answer = event.data;
        if (answer.type !== 'fingerprint-result' || typeof answer.requestId !== 'number') return;
        const pending = aiFingerprintPending.get(answer.requestId);
        if (!pending) return;
        window.clearTimeout(pending.timeout);
        aiFingerprintPending.delete(answer.requestId);
        const metrics = answer.metrics;
        const valid = Boolean(
          metrics && typeof metrics.hash === 'string' && metrics.hash.length === 16 &&
          Number.isFinite(metrics.brightness) && Number.isFinite(metrics.contrast) &&
          Number.isFinite(metrics.sharpness),
        );
        pending.resolve(valid ? metrics! : null);
        if (answer.supported === false) stopAiFingerprintWorker();
      };
      aiFingerprintWorker = worker;
    }
    return new Promise<AiThumbnailMetrics | null>((resolve) => {
      const requestId = ++aiFingerprintSequence;
      const timeout = window.setTimeout(() => stopAiFingerprintWorker(), 15_000);
      aiFingerprintPending.set(requestId, { resolve, timeout });
      try {
        aiFingerprintWorker!.postMessage({ type: 'fingerprint', requestId, image });
      } catch {
        stopAiFingerprintWorker();
      }
    });
  } catch {
    stopAiFingerprintWorker();
    return Promise.resolve(null);
  }
}
async function createVisualFingerprint(
  item: MediaRecord,
  yieldAiWorkToInterface: YieldToInterface,
): Promise<{
  hash: string;
  brightness: number;
  contrast: number;
  sharpness: number;
} | null> {
  try {
    // A stalled Drive/thumbnail request must not occupy one of the two image
    // decoder slots indefinitely while other module scans are waiting.
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30_000);
    let blob: Blob;
    try {
      const response = await fetch(
        `/api/media/${encodeURIComponent(item.key)}/thumbnail?ai=1`,
        { credentials: 'same-origin', signal: controller.signal },
      );
      if (!response.ok) return null;
      blob = await response.blob();
    } finally {
      window.clearTimeout(timeout);
    }
    const offThread = await analyzeThumbnailInWorker(blob);
    if (offThread) return offThread;

    // Legacy Android WebView fallback: only used when the worker lacks
    // OffscreenCanvas, fails to load, or cannot decode this particular image.
    await yieldAiWorkToInterface(35);
    const bitmap = await createImageBitmap(blob);

    const metricCanvas = document.createElement('canvas');
    metricCanvas.width = 32;
    metricCanvas.height = 32;
    const metricContext = metricCanvas.getContext('2d', { willReadFrequently: true });

    const hashCanvas = document.createElement('canvas');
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

// Concurrent visual jobs share one thumbnail calculation per file and use no
// more than two decoding slots, protecting memory-limited Android devices.
const aiSharedImageJobs = new Map<string, Promise<AiThumbnailMetrics | null>>();
const aiImageQueue: Array<() => void> = [];
let aiImagesRunning = 0;

export async function createSharedVisualFingerprint(item: MediaRecord, yieldAiWorkToInterface: YieldToInterface): Promise<AiThumbnailMetrics | null> {
  const key = `${item.key}:${item.size}:${item.mimeType}`;
  const existing = aiSharedImageJobs.get(key);
  if (existing) return existing;
  const job = (async () => {
    if (aiImagesRunning >= 2) {
      await new Promise<void>((resolve) => aiImageQueue.push(resolve));
    }
    aiImagesRunning += 1;
    try {
      return await createVisualFingerprint(item, yieldAiWorkToInterface);
    } finally {
      aiImagesRunning -= 1;
      aiImageQueue.shift()?.();
    }
  })();
  aiSharedImageJobs.set(key, job);
  try {
    return await job;
  } finally {
    if (aiSharedImageJobs.get(key) === job) aiSharedImageJobs.delete(key);
  }
}

