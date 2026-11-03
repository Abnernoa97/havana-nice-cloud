import { CSSProperties, FormEvent, PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent, StrictMode, TouchEvent as ReactTouchEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import SemanticSearch, { clearSemanticSearchIndex } from './SemanticSearch';
import CloudflareUsage from './CloudflareUsage';
import HavanaNiceAppProfile from './HavanaNiceAppProfile';
import { recordCloudActivity } from './cloud-activity';
import { resolvedUploadMimeType } from './audio-support';
import { catalogVersionRequestHeaders } from './catalog-conditional-version';
import { dueAutoDriveAccounts } from './auto-drive-sync-schedule';
import { readLocalPhotoObjectUrl, readLocalThumbnailObjectUrl, clearThumbnailManifest } from './local-first-thumbnails';
import { sameLocalPhotoVersion } from './local-first-cache';
import { nextFolderDragOrder, shouldPreviewFolderDrag } from './folder-drag-order';
import { canSkipPreparedAutoPhotoSync } from './offline-sync-guard';
import { canStartAutomaticOfflineSync } from './offline-sync-coordination';
import { nativeVideoContentUrl, noteNativeVideoOpenedOffline, readPreviouslyOpenedOfflineVideos } from './native-video-cache-recovery';
import { isIncidentVideo, shouldProbeWithExistingWebViewer, describeWebVideoError } from './video-web-probe';
import { observeGalleryMediaResources } from './gallery-resource-telemetry';
import { installCloudDiagnostics, recordDiagnosticAction, recordDiagnosticIssue } from './cloud-diagnostics';
import {
  canAutoSyncOnWifi, changeOfflineSettings, clearAllOfflineData,
  clearOfflinePhotoCopies, loadOfflineCatalog, loadOfflineCatalogVersion, offlineProgress,
  offlineSettings, pruneOfflineFiles, runOfflinePhotoSync, saveOfflineCatalog,
  type OfflineProgress, type OfflineSnapshot, type OfflineSettings, type OfflineSyncProgress,
} from './offline';

interface AuthStatus {
  configured: boolean;
  authenticated: boolean;
}

interface GoogleStatus {
  configured: boolean;
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface NativeUploadStatus {
  active: boolean;
  total: number;
  current: number;
  percent: number;
  sentBytes?: number;
  totalBytes?: number;
  text: string;
  completed?: boolean;
  error?: string | null;
  workerState?: string;
  transferring?: boolean;
  stalled?: boolean;
  lastProgressAt?: number;
}

declare global {
  interface Window {
    HavanaNativeUploads?: {
      isAvailable(): boolean;
      pickFiles(folderKey: string, folderName: string): void;
      getStatus(): string;
      cancelAll?(): void;
    };
    HavanaNativeMedia?: {
      isAvailable(): boolean;
      openVideos(payload: string): void;
    };
    HavanaNativeDownloads?: {
      isAvailable(): boolean;
      downloadItems(payload: string): number;
    };
    HavanaNativeDiagnostics?: {
      isAvailable(): boolean;
      getReport(): string;
      clearReport(): void;
      copyReport(): boolean;
    };
  }
}

interface GoogleAccount {
  id: string;
  email: string;
  displayName: string;
  quotaLimit: number | null;
  quotaUsage: number | null;
  connectedAt: string;
  lastOAuthAuthorizationAt?: string | null;
  driveScope?: string;
  fullDriveAccess?: boolean;
  rootRemoteId?: string | null;
  lastSyncAt?: string | null;
}

interface FolderRecord {
  key: string;
  name: string;
  parentKey: string | null;
  createdAt: string;
  sortOrder?: number;
  manualParent?: boolean;
  source?: 'app' | 'google-drive';
  sourceAccountId?: string;
  sourceRemoteId?: string;
  driveSyncRunId?: string;
}

interface MediaRecord {
  key: string;
  remoteId: string;
  accountId: string;
  accountEmail: string;
  name: string;
  size: number;
  mimeType: string;
  eventName: string;
  folderKey: string | null;
  uploadedAt: string;
  trashedAt?: string | null;
  driveTrashed?: boolean;
  source?: 'app' | 'google-drive';
  driveParentId?: string | null;
  driveModifiedAt?: string | null;
  driveSyncRunId?: string;
  md5Checksum?: string | null;
  sha256Checksum?: string | null;
}

interface DuplicateGroupItem {
  key: string;
  remoteId: string;
  accountId: string;
  accountEmail: string;
  name: string;
  size: number;
  mimeType: string;
  folderKey: string | null;
  uploadedAt: string;
}

interface DuplicateGroup {
  id: string;
  kind: 'exact';
  count: number;
  reclaimableBytes: number;
  items: DuplicateGroupItem[];
}

interface DuplicateScanResponse {
  engine: string;
  groups: DuplicateGroup[];
  enriched: number;
  remaining: number;
  checked: number;
  total: number;
  duplicateFiles: number;
  reclaimableBytes: number;
}

interface AiVisualFingerprint {
  key: string;
  size: number;
  mimeType: string;
  hash: string;
  brightness?: number;
  contrast?: number;
  sharpness?: number;
  analysisVersion?: number;
  analyzedAt: string;
}

interface AiQualityItem {
  item: MediaRecord;
  reasons: string[];
  score: number;
}

interface AiSimilarGroup {
  id: string;
  kind: 'visual-similar';
  similarity: number;
  items: MediaRecord[];
}

interface AiReviewDetailState {
  kind: 'duplicate' | 'similar' | 'quality';
  id: string;
  title: string;
  keys: string[];
  similarity?: number;
  reasonsByKey?: Record<string, string[]>;
}

const AI_VISUAL_CACHE_KEY = 'hn_ai_visual_fingerprints_v1';

// Stabilize server snapshots so a no-op reconciliation does not trigger
// another full gallery render or expensive similarity/quality regrouping.
function retainUnchangedCatalogRecords<T extends { key: string }>(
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

function loadAiVisualCache(): Record<string, AiVisualFingerprint> {
  try {
    const raw = window.localStorage.getItem(AI_VISUAL_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, AiVisualFingerprint>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

// Coalesce large JSON writes and perform them when the browser is idle.
// Persist the latest scan on pagehide so an Android app switch does not lose it.
let pendingAiVisualCache: Record<string, AiVisualFingerprint> | null = null;
let aiCacheSaveScheduled = false;
let aiCachePagehideRegistered = false;

function flushAiVisualCache() {
  aiCacheSaveScheduled = false;
  const latest = pendingAiVisualCache;
  pendingAiVisualCache = null;
  if (!latest) return;
  try {
    window.localStorage.setItem(AI_VISUAL_CACHE_KEY, JSON.stringify(latest));
  } catch {
    // Storage limits cannot prevent the gallery or AI from working.
  }
}

function saveAiVisualCache(cache: Record<string, AiVisualFingerprint>) {
  pendingAiVisualCache = cache;
  if (!aiCachePagehideRegistered) {
    window.addEventListener('pagehide', flushAiVisualCache);
    aiCachePagehideRegistered = true;
  }
  if (aiCacheSaveScheduled) return;
  aiCacheSaveScheduled = true;
  const idle = window as Window & {
    requestIdleCallback?: (
      callback: () => void,
      options?: { timeout?: number },
    ) => number;
  };
  if (idle.requestIdleCallback) {
    idle.requestIdleCallback(flushAiVisualCache, { timeout: 2500 });
  } else {
    // A short deferred write is preferable to blocking every thumbnail batch.
    window.setTimeout(flushAiVisualCache, 400);
  }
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

async function createSharedVisualFingerprint(item: MediaRecord): Promise<AiThumbnailMetrics | null> {
  const key = `${item.key}:${item.size}:${item.mimeType}`;
  const existing = aiSharedImageJobs.get(key);
  if (existing) return existing;
  const job = (async () => {
    if (aiImagesRunning >= 2) {
      await new Promise<void>((resolve) => aiImageQueue.push(resolve));
    }
    aiImagesRunning += 1;
    try {
      return await createVisualFingerprint(item);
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

function buildAiQualityItems(
  items: MediaRecord[],
  fingerprints: Record<string, AiVisualFingerprint>,
): AiQualityItem[] {
  return items
    .filter((item) => item.mimeType.startsWith('image/'))
    .flatMap((item) => {
      const fingerprint = fingerprints[item.key];
      if (
        !fingerprint ||
        fingerprint.analysisVersion !== 2 ||
        typeof fingerprint.brightness !== 'number' ||
        typeof fingerprint.contrast !== 'number' ||
        typeof fingerprint.sharpness !== 'number'
      ) {
        return [];
      }

      const reasons: string[] = [];
      let score = 0;

      if (fingerprint.brightness < 42) {
        reasons.push('Muy oscura');
        score += Math.min(45, 42 - fingerprint.brightness);
      } else if (fingerprint.brightness > 218) {
        reasons.push('Muy clara');
        score += Math.min(45, fingerprint.brightness - 218);
      }

      if (fingerprint.contrast < 13) {
        reasons.push('Muy poco contraste');
        score += Math.min(30, 13 - fingerprint.contrast);
      }

      // A conservative blur/definition flag. It is intentionally only a review
      // suggestion, because artistic soft-focus images can be intentional.
      if (fingerprint.sharpness < 85 && fingerprint.contrast > 16) {
        reasons.push('Poca definición');
        score += Math.min(40, (85 - fingerprint.sharpness) / 3);
      }

      return reasons.length ? [{ item, reasons, score }] : [];
    })
    .sort((a, b) => b.score - a.score);
}


/**
 * A conservative review hint from metrics already stored on the device.
 * It does NOT detect faces, artistic quality or the "best" image, and does
 * not request images or mutate originals. With close/incomplete metrics,
 * show no hint rather than inventing a winner.
 */
function suggestSimilarReviewPhoto(
  items: MediaRecord[],
  fingerprints: Record<string, AiVisualFingerprint>,
): { key: string; name: string; reason: string } | null {
  if (items.length < 2 || items.some((item) => !item.mimeType.startsWith('image/'))) return null;

  const candidates: Array<{ item: MediaRecord; alerts: number; sharpness: number }> = [];
  for (const item of items) {
    const fp = fingerprints[item.key];
    if (!fp || fp.analysisVersion !== 2 || fp.size !== item.size ||
        fp.mimeType !== item.mimeType ||
        typeof fp.brightness !== 'number' || !Number.isFinite(fp.brightness) ||
        typeof fp.contrast !== 'number' || !Number.isFinite(fp.contrast) ||
        typeof fp.sharpness !== 'number' || !Number.isFinite(fp.sharpness)) {
      return null;
    }
    const alerts =
      (fp.brightness < 42 || fp.brightness > 218 ? 1 : 0) +
      (fp.contrast < 13 ? 1 : 0) +
      (fp.sharpness < 85 && fp.contrast > 16 ? 1 : 0);
    candidates.push({ item, alerts, sharpness: fp.sharpness });
  }

  candidates.sort((a, b) => a.alerts - b.alerts || b.sharpness - a.sharpness);
  const first = candidates[0], second = candidates[1];
  if (!first || !second) return null;

  if (first.alerts < second.alerts) {
    return { key: first.item.key, name: first.item.name, reason: 'Menos alertas técnicas' };
  }
  if (first.sharpness >= 100 &&
      first.sharpness > second.sharpness * 1.35 &&
      first.sharpness - second.sharpness > 20) {
    return { key: first.item.key, name: first.item.name, reason: 'Mayor definición estimada' };
  }
  return null;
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

async function buildAiSimilarGroupsInBackground(
  items: MediaRecord[],
  fingerprints: Record<string, AiVisualFingerprint>,
): Promise<AiSimilarGroup[]> {
  // Audio has no visual fingerprint and must not reach image/video similarity.
  items = items.filter((item) => item.mimeType.startsWith('image/') || item.mimeType.startsWith('video/'));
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

function yieldAiWorkToInterface(timeout = 70) {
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

function formatStorage(value: number | null) {
  if (value === null) return '—';
  const gigabytes = value / 1024 / 1024 / 1024;
  const decimals = gigabytes >= 1 ? 2 : 3;
  return `${gigabytes.toFixed(decimals)} GB`;
}

function formatFileSize(value: number) {
  if (value >= 1024 * 1024 * 1024) return `${(value / 1024 / 1024 / 1024).toFixed(1)} GB`;
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${value} B`;
}

function formatReclaimableSpace(value: number) {
  if (value >= 1024 * 1024 * 1024) return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`;
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${value} B`;
}

type MediaMutationKeyField = 'trashedKeys' | 'deletedKeys';

// A successful HTTP response must account for every requested key.
// Missing or malformed acknowledgements must NEVER be displayed as success.
function validateMediaMutationBatch(
  payload: unknown,
  requestedKeys: string[],
  successField: MediaMutationKeyField,
): { succeeded: string[]; failed: Array<{ key: string; error: string }> } {
  const unconfirmed = () => ({
    succeeded: [] as string[],
    failed: requestedKeys.map((key) => ({ key, error: 'unconfirmed_server_response' })),
  });
  if (!payload || typeof payload !== 'object') return unconfirmed();
  const data = payload as Record<string, unknown>;
  const successes = data[successField];
  const errors = data.failed;
  if (!Array.isArray(successes) || !Array.isArray(errors)) return unconfirmed();

  const allowed = new Set(requestedKeys);
  const accountedFor = new Set<string>();
  const succeeded: string[] = [];
  const failed: Array<{ key: string; error: string }> = [];

  for (const key of successes) {
    if (typeof key !== 'string' || !allowed.has(key) || accountedFor.has(key)) return unconfirmed();
    succeeded.push(key);
    accountedFor.add(key);
  }
  for (const entry of errors) {
    if (!entry || typeof entry !== 'object') return unconfirmed();
    const failure = entry as Record<string, unknown>;
    if (
      typeof failure.key !== 'string' ||
      !allowed.has(failure.key) ||
      accountedFor.has(failure.key)
    ) return unconfirmed();
    failed.push({ key: failure.key, error: typeof failure.error === 'string' ? failure.error : 'operation_failed' });
    accountedFor.add(failure.key);
  }
  for (const key of requestedKeys) {
    if (!accountedFor.has(key)) failed.push({ key, error: 'unconfirmed_server_result' });
  }
  return { succeeded, failed };
}

function formatDuration(value: number | undefined) {
  if (!value || !Number.isFinite(value) || value <= 0) return '';
  const total = Math.round(value);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function compareFolderDisplayOrder(a: FolderRecord, b: FolderRecord) {
  const aOrder = Number.isFinite(a.sortOrder) ? (a.sortOrder as number) : null;
  const bOrder = Number.isFinite(b.sortOrder) ? (b.sortOrder as number) : null;

  if (aOrder !== null && bOrder !== null && aOrder !== bOrder) return aOrder - bOrder;
  if (aOrder !== null && bOrder === null) return -1;
  if (aOrder === null && bOrder !== null) return 1;

  return a.name.localeCompare(b.name);
}

const VIDEO_THUMBNAIL_RETRY_DELAYS = [2500, 6000, 12000, 25000, 45000, 90000];

type LocalThumbnailPermission = 'online' | 'offline' | 'pending' | null;

/** Every album cover and gallery tile goes through this one component.
 * Online local thumbnails require a server-confirmed catalog record.
 * Offline thumbnails require the user's existing opt-in/saved snapshot.
 * Missing/unverified images retain the exact original network fallback.
 */
function PhotoVideoThumbnail({
  item,
  localMode,
  authenticatedItem,
}: {
  item: MediaRecord;
  localMode: LocalThumbnailPermission;
  authenticatedItem?: MediaRecord;
}) {
  const isVideo = item.mimeType.startsWith('video/');
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [useOriginal, setUseOriginal] = useState(false);
  const retryTimerRef = useRef<number | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [localResult, setLocalResult] = useState<{ identity: string; url: string | null } | null>(null);

  useEffect(() => () => {
    if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
  }, []);

  const canReadLocal = !isVideo && !item.trashedAt &&
    (localMode === 'offline' || (
      localMode === 'online' && authenticatedItem !== undefined &&
      sameLocalPhotoVersion(item, authenticatedItem) &&
      !authenticatedItem.trashedAt
    ));
  const identity = [
    item.key, item.accountId, item.mimeType,
    item.driveModifiedAt || item.uploadedAt || '1',
    localMode || 'remote',
    authenticatedItem?.key || '',
    authenticatedItem?.accountId || '',
    authenticatedItem?.mimeType || '',
    authenticatedItem?.driveModifiedAt || authenticatedItem?.uploadedAt || '1',
    authenticatedItem?.trashedAt || '',
    item.trashedAt || '',
  ].join('|');

  useEffect(() => {
    if (!canReadLocal) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    let observer: IntersectionObserver | null = null;
    const start = () => {
      observer?.disconnect();
      observer = null;
      const access = localMode === 'offline'
        ? { mode: 'offline' as const, offlineOptIn: true as const }
        : { mode: 'authenticated' as const, sessionConfirmed: true as const, catalogItem: authenticatedItem! };
      void readLocalThumbnailObjectUrl(item, access).then(result => {
        if (cancelled) {
          if (result.status === 'hit') URL.revokeObjectURL(result.url);
          return;
        }
        if (result.status === 'hit') {
          objectUrl = result.url;
          setLocalResult({ identity, url: result.url });
        } else {
          recordCloudActivity('galleryLocalThumbnailMiss');
          setLocalResult({ identity, url: null });
        }
      }).catch(() => {
        if (!cancelled) setLocalResult({ identity, url: null });
      });
    };

    // Only check visible/nearby thumbnails. Avoid opening thousands of
    // IndexedDB transactions for an album that hasn't been scrolled into view.
    const image = imageRef.current;
    if (!image || typeof IntersectionObserver === 'undefined') {
      start();
    } else {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) start();
      }, { rootMargin: '500px' });
      observer.observe(image);
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [identity, canReadLocal]);

  const thumbnailBase = `/api/media/${encodeURIComponent(item.key)}/thumbnail`;
  const remoteSrc = useOriginal
    ? `/api/media/${encodeURIComponent(item.key)}/content`
    : `${thumbnailBase}${attempt > 0 ? `?retry=${attempt}` : ''}`;
  const localUrl = canReadLocal && localResult?.identity === identity
    ? localResult.url : undefined;
  // undefined = wait for nearby local verification; null = verified miss.
  // Never start a remote image request before this lookup has finished.
  const src = localMode === 'pending' && !isVideo ? undefined
    : !canReadLocal ? remoteSrc
      : localUrl === undefined ? undefined : localUrl || remoteSrc;

  const handleError = () => {
    recordDiagnosticAction('thumbnailError');
    setReady(false);

    if (src?.startsWith('blob:')) {
      // One corrupt local photo must not poison the entire gallery or trigger
      // original-size downloads. First fall back to the prior thumbnail path.
      recordCloudActivity('galleryLocalThumbnailFallback');
      setLocalResult({ identity, url: null });
      return;
    }

    if (!isVideo) {
      if (!useOriginal) {
        recordDiagnosticAction('photoOriginalFallback');
        setUseOriginal(true);
      }
      return;
    }

    if (attempt >= VIDEO_THUMBNAIL_RETRY_DELAYS.length || retryTimerRef.current !== null) return;

    const seed = item.key.charCodeAt(item.key.length - 1) || 0;
    const jitter = (seed % 5) * 240;
    const delay = VIDEO_THUMBNAIL_RETRY_DELAYS[attempt] + jitter;

    recordDiagnosticAction('videoThumbnailRetry');
    retryTimerRef.current = window.setTimeout(() => {
      retryTimerRef.current = null;
      setAttempt((current) => current + 1);
    }, delay);
  };

  return (
    <img
      ref={imageRef}
      className={`galleryThumbImage ${ready ? 'is-ready' : 'is-pending'}`}
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={() => {
        setReady(true);
        if (src?.startsWith('blob:')) recordCloudActivity('galleryLocalThumbnailHit');
      }}
      onError={handleError}
    />
  );
}

// Separate audio rendering from the photos-only local/offline thumbnail path.
// PhotoVideoThumbnail retains its exact existing cache and offline behavior.
function AudioFileArtwork() {
  return (
    <div className="hnAudioArtwork" aria-hidden="true">
      <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="1" y="1" width="46" height="46" rx="11" stroke="currentColor" strokeOpacity=".15" strokeWidth="1.5" />
        <path d="M20 29.5V13l13-3v17" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
        <ellipse cx="16" cy="31" rx="5.3" ry="3.8" fill="currentColor" />
        <ellipse cx="29" cy="28.4" rx="5.3" ry="3.8" fill="currentColor" />
      </svg>
    </div>
  );
}

function GalleryThumbnail(props: {
  item: MediaRecord;
  localMode: LocalThumbnailPermission;
  authenticatedItem?: MediaRecord;
}) {
  // Do not call any IndexedDB, offline thumbnail or original-photo fallback for audio.
  if (props.item.mimeType.startsWith('audio/')) return <AudioFileArtwork />;
  return <PhotoVideoThumbnail {...props} />;
}

type PublicPage = 'ABOUT' | 'PRIVACY' | 'TERMS';

function PublicInfoPage({ page }: { page: PublicPage }) {
  const content = {
    ABOUT: {
      eyebrow: 'HAVANA NICE CLOUD',
      title: 'Almacenamiento privado en múltiples proveedores.',
      body: (
        <>
          <p>
            HAVANA NICE CLOUD is a private storage application that lets authorized users
            connect selected cloud-storage accounts and manage HAVANA NICE media from one place.
          </p>
          <p>
            Google Drive access is used only for accounts explicitly authorized by the user so
            HAVANA NICE CLOUD can index, display, organize, restore, upload, move, rename, and delete
            media from one private interface.
          </p>
        </>
      ),
    },
    PRIVACY: {
      eyebrow: 'POLÍTICA DE PRIVACIDAD',
      title: 'Cómo HAVANA NICE CLOUD maneja los datos.',
      body: (
        <>
          <p>
            HAVANA NICE CLOUD uses Google OAuth to connect Google Drive accounts that the user
            explicitly authorizes. To show and manage existing photos and videos across those accounts,
            the application requests the Google Drive <code>drive</code> scope. This access is used only
            to provide the private storage and media-management features requested by the user.
          </p>
          <p>
            To operate the service, HAVANA NICE CLOUD may store the connected account email address,
            display name, Google Drive account identifier, storage quota information, connection date,
            and an OAuth refresh token on the application backend. OAuth refresh tokens are kept
            server-side and are not intentionally exposed to the browser after connection.
          </p>
          <p>
            Google user data is used only to provide the storage features requested by the user.
            It is not sold, used for advertising, or shared with third parties except infrastructure
            providers required to operate the application or when required by law.
          </p>
          <p>
            Users can revoke Google access at any time from their Google Account permissions.
            Questions about privacy can be sent to <a href="mailto:havananice.cu@gmail.com">havananice.cu@gmail.com</a>.
          </p>
        </>
      ),
    },
    TERMS: {
      eyebrow: 'CONDICIONES DEL SERVICIO',
      title: 'Condiciones para usar HAVANA NICE CLOUD.',
      body: (
        <>
          <p>
            HAVANA NICE CLOUD is a private application intended for authorized HAVANA NICE users.
            Users are responsible for the content they connect, upload, organize, or store through the service.
          </p>
          <p>
            The service depends on third-party platforms, including Google Drive and Cloudflare,
            and availability can be affected by changes or interruptions in those services.
          </p>
          <p>
            Users must not use HAVANA NICE CLOUD to store unlawful content or content they do not
            have the right to use. Access may be suspended when needed to protect the service or its data.
          </p>
          <p>
            Las preguntas sobre estas condiciones pueden enviarse a <a href="mailto:havananice.cu@gmail.com">havananice.cu@gmail.com</a>.
          </p>
        </>
      ),
    },
  }[page];

  return (
    <main className="publicPage">
      <header className="publicHeader">
        <a href="/about" className="brandLink">HAVANA NICE CLOUD</a>
        <a href="/" className="privateLink">APP PRIVADA</a>
      </header>
      <section className="publicHero">
        <small>{content.eyebrow}</small>
        <h1>{content.title}</h1>
        <div className="publicBody">{content.body}</div>
      </section>
      <footer className="publicFooter">
        <a href="/about">ACERCA DE</a>
        <a href="/privacy">PRIVACIDAD</a>
        <a href="/terms">CONDICIONES</a>
      </footer>
    </main>
  );
}


/** Preview stays visible until the original completes decoding.
 * All pinch and drag frames paint imperatively: React re-renders only when the
 * zoomed/unzoomed state changes, never for every touchmove. */
function ViewerPhotoSurface({
  item,
  isActive,
  prepareLocal,
  offlineMode,
  localMode,
  authenticatedItem,
  onZoomChange,
  setControlsVisible,
}: {
  item: MediaRecord;
  isActive: boolean;
  prepareLocal: boolean;
  offlineMode: boolean;
  localMode: LocalThumbnailPermission;
  authenticatedItem?: MediaRecord;
  onZoomChange: (value: number) => void;
  setControlsVisible: (value: boolean | ((previous: boolean) => boolean)) => void;
}) {
  const [originalReady, setOriginalReady] = useState(false);
  const [displayReady, setDisplayReady] = useState(false);
  const [displayFailed, setDisplayFailed] = useState(false);
  const [loadOriginal, setLoadOriginal] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [localPreview, setLocalPreview] = useState<{ identity: string; url: string | null } | null>(null);
  const [localThumbnail, setLocalThumbnail] = useState<{ identity: string; url: string | null } | null>(null);
  const originalRequestedRef = useRef(false);
  const [isZoomed, setIsZoomed] = useState(false);
  // Visual-only transition state. Never updated for each finger movement.
  const [isTapAnimating, setIsTapAnimating] = useState(false);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLImageElement>(null);
  const displayRef = useRef<HTMLImageElement>(null);
  const fullImageRef = useRef<HTMLImageElement>(null);
  const displayUrl = `/api/media/${encodeURIComponent(item.key)}/preview?v=${encodeURIComponent(item.driveModifiedAt || item.uploadedAt || '1')}`;
  // The online proof is shared with cache-first thumbnails. For snapshots
  // saved offline, the existing consent and receipt verification still applies.
  const canReadLocal = !item.trashedAt && (
    localMode === 'offline' || (
      localMode === 'online' && authenticatedItem !== undefined &&
      !authenticatedItem.trashedAt && sameLocalPhotoVersion(item, authenticatedItem)
    )
  );
  const previewIdentity = [
    item.key, item.accountId, item.mimeType,
    item.driveModifiedAt || item.uploadedAt || '1', item.trashedAt || '',
    localMode || 'remote',
    authenticatedItem?.key || '', authenticatedItem?.accountId || '',
    authenticatedItem?.mimeType || '',
    authenticatedItem?.driveModifiedAt || authenticatedItem?.uploadedAt || '1',
    authenticatedItem?.trashedAt || '',
  ].join('|');
  // Only the active slide and its immediate neighbor can prepare media.
  // These are reads of the same verified photo Cache Storage, with NO network
  // prefetch. This gives the next slide a decoded photo before the swipe lands.
  useEffect(() => {
    if (!prepareLocal || !canReadLocal) return;
    let cancelled = false;
    let previewObjectUrl: string | null = null;
    let thumbnailObjectUrl: string | null = null;
    const access = localMode === 'offline'
      ? { mode: 'offline' as const, offlineOptIn: true as const }
      : { mode: 'authenticated' as const, sessionConfirmed: true as const, catalogItem: authenticatedItem! };
    void readLocalPhotoObjectUrl(item, 'preview', access).then(result => {
      if (cancelled) {
        if (result.status === 'hit') URL.revokeObjectURL(result.url);
        return;
      }
      if (result.status === 'hit') {
        previewObjectUrl = result.url;
        setLocalPreview({ identity: previewIdentity, url: result.url });
      } else {
        // Count only the active photo, not unviewed neighbors.
        if (isActive) recordCloudActivity('galleryLocalPreviewMiss');
        setLocalPreview({ identity: previewIdentity, url: null });
      }
    }).catch(() => {
      if (!cancelled) setLocalPreview({ identity: previewIdentity, url: null });
    });
    // A cached thumbnail is a genuine photo immediately available while the
    // larger cached preview finishes reading/decoding. It MUST NOT trigger a
    // remote thumbnail request merely because a neighbor is being prepared.
    void readLocalPhotoObjectUrl(item, 'thumbnail', access).then(result => {
      if (cancelled) {
        if (result.status === 'hit') URL.revokeObjectURL(result.url);
        return;
      }
      if (result.status === 'hit') {
        thumbnailObjectUrl = result.url;
        setLocalThumbnail({ identity: previewIdentity, url: result.url });
      } else {
        setLocalThumbnail({ identity: previewIdentity, url: null });
      }
    }).catch(() => {
      if (!cancelled) setLocalThumbnail({ identity: previewIdentity, url: null });
    });
    return () => {
      cancelled = true;
      if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
      if (thumbnailObjectUrl) URL.revokeObjectURL(thumbnailObjectUrl);
    };
  }, [previewIdentity, canReadLocal, prepareLocal]);

  // A catalog version, account or authorization change invalidates decoded
  // viewer state as well as the object URL, preventing a previous photo from
  // staying visible after session/catalog transitions.
  useEffect(() => {
    setDisplayReady(false);
    setDisplayFailed(false);
    setOriginalReady(false);
    setLoadOriginal(false);
    setImageError(false);
    setLocalPreview(null);
    setLocalThumbnail(null);
    originalRequestedRef.current = false;
  }, [previewIdentity]);

  // Leaving the small preload window releases decoded layers and cached blob
  // URLs; no unbounded preloading when swiping through hundreds of photos.
  useEffect(() => {
    if (prepareLocal) return;
    setLocalPreview(null);
    setLocalThumbnail(null);
    setDisplayReady(false);
  }, [prepareLocal]);

  // Never load a remote preview before the local receipt is checked.
  // If the catalog is awaiting authentication, do not start a network
  // preview request merely because a cached startup screen exists.
  const localUrl = canReadLocal && localPreview?.identity === previewIdentity
    ? localPreview.url : undefined;
  const previewSrc = localMode === 'pending' ? undefined
    : !canReadLocal ? (isActive ? displayUrl : undefined)
      : localUrl === undefined ? undefined : localUrl || (isActive ? displayUrl : undefined);
  // Display a genuine local photo in place of a black slide while the
  // higher-resolution preview decodes. NEVER load remote thumbnails for
  // inactive neighbors or unverified online sessions.
  const placeholderSrc = !prepareLocal || localMode === 'pending' ? undefined
    : canReadLocal && localThumbnail?.identity === previewIdentity && localThumbnail.url
      ? localThumbnail.url
      : isActive && displayFailed ? `/api/media/${encodeURIComponent(item.key)}/thumbnail` : undefined;
  // A neighboring preview may decode before it becomes active. Count a
  // successful local view when the user actually sees it, not when preload
  // happens silently. Count at most once per active visit.
  const reportedLocalPreviewRef = useRef(false);
  useEffect(() => {
    if (!isActive) {
      reportedLocalPreviewRef.current = false;
      return;
    }
    if (displayReady && previewSrc?.startsWith('blob:') && !reportedLocalPreviewRef.current) {
      reportedLocalPreviewRef.current = true;
      recordCloudActivity('galleryLocalPreviewHit');
    }
  }, [isActive, displayReady, previewSrc]);

  const viewRef = useRef({ scale: 1, x: 0, y: 0 });
  // A native gallery reads its viewport once per gesture, not on every
  // touchmove. Keep these dimensions stable until the fingers are released.
  const gestureGeometryRef = useRef<{
    left: number; top: number; width: number; height: number;
    fitWidth: number; fitHeight: number;
  } | null>(null);
  const zoomedRef = useRef(false);
  const frameRef = useRef<number | null>(null);
  const animationTimerRef = useRef<number | null>(null);
  const gestureRef = useRef<{
    kind: 'pinch' | 'pan';
    distance: number;
    centerX: number;
    centerY: number;
    startScale: number;
    startX: number;
    startY: number;
    touchX: number;
    touchY: number;
  } | null>(null);
  const mouseRef = useRef<{ id: number; x: number; y: number; panX: number; panY: number; dragged: boolean } | null>(null);
  const tapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const tapTimerRef = useRef<number | null>(null);
  const suppressClickRef = useRef(0);

  const cancelTap = () => {
    tapRef.current = null;
    if (tapTimerRef.current !== null) window.clearTimeout(tapTimerRef.current);
    tapTimerRef.current = null;
  };

  const stopTapAnimation = () => {
    setIsTapAnimating(false);
    if (animationTimerRef.current !== null) window.clearTimeout(animationTimerRef.current);
    animationTimerRef.current = null;
  };

  const paint = () => {
    frameRef.current = null;
    const { scale, x, y } = viewRef.current;
    const value = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + scale + ')';
    if (previewRef.current) previewRef.current.style.transform = value;
    if (displayRef.current) displayRef.current.style.transform = value;
    if (fullImageRef.current) fullImageRef.current.style.transform = value;
  };

  const schedulePaint = () => {
    if (frameRef.current === null) frameRef.current = window.requestAnimationFrame(paint);
  };

  const measureGestureGeometry = () => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    const width = rect?.width || window.innerWidth;
    const height = rect?.height || window.innerHeight;
    const image = fullImageRef.current?.naturalWidth ? fullImageRef.current
      : displayRef.current?.naturalWidth ? displayRef.current : previewRef.current;
    const intrinsicWidth = image?.naturalWidth || width;
    const intrinsicHeight = image?.naturalHeight || height;
    const fit = Math.min(width / intrinsicWidth, height / intrinsicHeight);
    const geometry = {
      left: rect?.left ?? 0, top: rect?.top ?? 0, width, height,
      fitWidth: intrinsicWidth * fit, fitHeight: intrinsicHeight * fit,
    };
    gestureGeometryRef.current = geometry;
    return geometry;
  };

  const limits = (scale: number) => {
    const { width, height, fitWidth, fitHeight } =
      gestureGeometryRef.current ?? measureGestureGeometry();
    return {
      x: Math.max(0, (fitWidth * scale - width) / 2),
      y: Math.max(0, (fitHeight * scale - height) / 2),
    };
  };

  const bound = (scale: number, x: number, y: number) => {
    const max = limits(scale);
    return { scale, x: Math.max(-max.x, Math.min(max.x, x)), y: Math.max(-max.y, Math.min(max.y, y)) };
  };

  const markZoomed = (scale: number) => {
    // Hysteresis avoids repeatedly locking/unlocking the carousel when
    // two fingers tremble around 1x during the end of a pinch.
    const zoomed = zoomedRef.current ? scale > 1.005 : scale > 1.025;
    if (zoomed === zoomedRef.current) return;
    zoomedRef.current = zoomed;
    setIsZoomed(zoomed);
    onZoomChange(zoomed ? scale : 1);
  };

  const updateView = (scale: number, x: number, y: number) => {
    viewRef.current = bound(scale, x, y);
    markZoomed(scale);
    // Fetch the original only if the user intentionally zooms beyond the
    // display-size preview. Never fetch originals just by opening/swiping.
    if (isActive && localMode !== 'pending' && !offlineMode && scale >= 2.25 && !originalRequestedRef.current) {
      originalRequestedRef.current = true;
      recordCloudActivity('galleryOriginalOnDemand');
      setLoadOriginal(true);
    }
    schedulePaint();
  };

  const animateTapZoom = (scale: number, x: number, y: number) => {
    stopTapAnimation();
    setIsTapAnimating(true);
    updateView(scale, x, y);
    // Slightly longer than the CSS ease so the class is not removed mid-frame.
    animationTimerRef.current = window.setTimeout(stopTapAnimation, 225);
    gestureGeometryRef.current = null;
  };

  const relativeCenter = (clientX: number, clientY: number) => {
    const g = gestureGeometryRef.current ?? measureGestureGeometry();
    return { x: clientX - g.left - g.width / 2,
      y: clientY - g.top - g.height / 2 };
  };

  // Keep the exact photo pixel below the user's fingers while the pinch center moves.
  const startPinch = (touches: TouchList) => {
    measureGestureGeometry();
    const a = touches.item(0), b = touches.item(1);
    if (!a || !b) return;
    const center = relativeCenter((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    gestureRef.current = {
      kind: 'pinch',
      distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
      centerX: center.x, centerY: center.y,
      startScale: viewRef.current.scale, startX: viewRef.current.x, startY: viewRef.current.y,
      touchX: 0, touchY: 0,
    };
    stopTapAnimation();
    cancelTap();
    suppressClickRef.current = Date.now();
  };

  const startPan = (clientX: number, clientY: number) => {
    // A new finger gesture must immediately override any visual easing.
    stopTapAnimation();
    measureGestureGeometry();
    gestureRef.current = {
      kind: 'pan', distance: 0, centerX: 0, centerY: 0,
      startScale: viewRef.current.scale,
      startX: viewRef.current.x, startY: viewRef.current.y,
      touchX: clientX, touchY: clientY,
    };
  };

  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface || !isActive) return;
    const onStart = (event: TouchEvent) => {
      if (event.touches.length >= 2) {
        event.preventDefault();
        startPinch(event.touches);
      } else if (event.touches.length === 1 && viewRef.current.scale > 1.015) {
        const t = event.touches.item(0);
        if (t) startPan(t.clientX, t.clientY);
      }
    };
    const onMove = (event: TouchEvent) => {
      if (event.touches.length >= 2) {
        event.preventDefault();
        if (gestureRef.current?.kind !== 'pinch') startPinch(event.touches);
        const g = gestureRef.current;
        const a = event.touches.item(0), b = event.touches.item(1);
        if (!g || !a || !b) return;
        const center = relativeCenter((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
        const scale = Math.max(1, Math.min(5, g.startScale *
          Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / g.distance));
        const ratio = scale / g.startScale;
        updateView(scale,
          center.x - (g.centerX - g.startX) * ratio,
          center.y - (g.centerY - g.startY) * ratio);
      } else if (event.touches.length === 1 && viewRef.current.scale > 1.015) {
        event.preventDefault();
        const t = event.touches.item(0);
        if (!t) return;
        if (gestureRef.current?.kind !== 'pan') startPan(t.clientX, t.clientY);
        const g = gestureRef.current;
        if (g) updateView(viewRef.current.scale,
          g.startX + t.clientX - g.touchX, g.startY + t.clientY - g.touchY);
        suppressClickRef.current = Date.now();
      }
    };
    const onEnd = (event: TouchEvent) => {
      const wasPinching = gestureRef.current?.kind === 'pinch';
      if (event.touches.length >= 2) {
        startPinch(event.touches);
        return;
      }
      if (event.touches.length === 1 && viewRef.current.scale > 1.015) {
        const t = event.touches.item(0);
        if (t) startPan(t.clientX, t.clientY);
      } else {
        gestureRef.current = null;
        gestureGeometryRef.current = null;
        const view = viewRef.current;
        if (view.scale > 1.005 && view.scale <= 1.045) {
          // Smooth only the tiny final settle after pinch; full pinch/drag
          // still follows the fingers without transitions.
          animateTapZoom(1, 0, 0);
        } else if (view.scale <= 1.045) {
          updateView(1, 0, 0);
        } else {
          updateView(view.scale, view.x, view.y);
        }
      }
      // A pinch-generated click must not count as one of the double taps.
      // Ordinary taps after a pinch must still be allowed.
      if (wasPinching) suppressClickRef.current = Date.now();
    };
    surface.addEventListener('touchstart', onStart, { passive: false });
    surface.addEventListener('touchmove', onMove, { passive: false });
    surface.addEventListener('touchend', onEnd);
    surface.addEventListener('touchcancel', onEnd);
    return () => {
      surface.removeEventListener('touchstart', onStart);
      surface.removeEventListener('touchmove', onMove);
      surface.removeEventListener('touchend', onEnd);
      surface.removeEventListener('touchcancel', onEnd);
    };
  }, [isActive, onZoomChange]);

  // Rotation, browser viewport changes and split-screen resizing can alter
  // the visible bounds. Re-clamp only after the current gesture has ended.
  useEffect(() => {
    if (!isActive) return;
    const remeasure = () => {
      if (gestureRef.current || mouseRef.current) return;
      gestureGeometryRef.current = null;
      const view = viewRef.current;
      updateView(view.scale, view.x, view.y);
    };
    window.addEventListener('resize', remeasure, { passive: true });
    return () => window.removeEventListener('resize', remeasure);
  }, [isActive, item.key]);

  useEffect(() => {
    if (isActive) {
      schedulePaint();
      return;
    }
    viewRef.current = { scale: 1, x: 0, y: 0 };
    zoomedRef.current = false;
    setIsZoomed(false);
    setOriginalReady(false);
    // Keep the neighboring cached preview decoded and visible. Clearing
    // displayReady here would hide a photo just as the user starts swiping
    // toward it, recreating the black gap we are eliminating.
    setDisplayFailed(false);
    setLoadOriginal(false);
    originalRequestedRef.current = false;
    setImageError(false);
    gestureRef.current = null;
    gestureGeometryRef.current = null;
    mouseRef.current = null;
    suppressClickRef.current = 0;
    cancelTap();
    stopTapAnimation();
    schedulePaint();
  }, [isActive, item.key]);

  // Local First phase 04: no timer-triggered originals and no background
  // HTTP prefetch of the next photo. Swipe uses existing in-memory catalog,
  // and only the active slide reads its verified local preview.

  useEffect(() => () => {
    cancelTap();
    stopTapAnimation();
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
  }, []);

  const handleTap = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!isActive || Date.now() - suppressClickRef.current < 380) return;
    const now = Date.now();
    const previous = tapRef.current;
    if (previous && now - previous.time < 320 && Math.hypot(
      event.clientX - previous.x, event.clientY - previous.y) < 55) {
      cancelTap();
      const current = viewRef.current;
      if (current.scale > 1.015) {
        animateTapZoom(1, 0, 0);
      } else {
        const center = relativeCenter(event.clientX, event.clientY);
        const scale = 2.5;
        animateTapZoom(scale, center.x * (1 - scale), center.y * (1 - scale));
      }
      setControlsVisible(true);
      return;
    }
    cancelTap();
    tapRef.current = { time: now, x: event.clientX, y: event.clientY };
    tapTimerRef.current = window.setTimeout(() => {
      setControlsVisible((old) => !old);
      tapRef.current = null;
      tapTimerRef.current = null;
    }, 330);
  };

  return (
    <div
      ref={surfaceRef}
      className={`viewerMediaSurface photoSurface ${isActive && isZoomed ? 'is-zoomed' : ''} ${isActive && isTapAnimating ? 'is-tap-animating' : ''}`}
      onClick={handleTap}
      onPointerDown={(event) => {
        if (!isActive || event.pointerType !== 'mouse' || viewRef.current.scale <= 1.015) return;
        measureGestureGeometry();
        const v = viewRef.current;
        mouseRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
          panX: v.x, panY: v.y, dragged: false };
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Best effort. */ }
      }}
      onPointerMove={(event) => {
        const g = mouseRef.current;
        if (!g || g.id !== event.pointerId) return;
        const dx = event.clientX - g.x, dy = event.clientY - g.y;
        if (Math.hypot(dx, dy) > 6) g.dragged = true;
        if (g.dragged) updateView(viewRef.current.scale, g.panX + dx, g.panY + dy);
      }}
      onPointerUp={(event) => {
        const g = mouseRef.current;
        if (g?.id !== event.pointerId) return;
        if (g.dragged) suppressClickRef.current = Date.now();
        mouseRef.current = null;
        gestureGeometryRef.current = null;
        try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* Best effort. */ }
      }}
      onPointerCancel={() => { mouseRef.current = null; gestureGeometryRef.current = null; }}
    >
      {!displayReady && !originalReady && placeholderSrc && (
        <img
          ref={previewRef}
          className="viewerImage viewerImagePreview"
          src={placeholderSrc}
          alt=""
          aria-hidden="true"
          decoding="async"
          draggable={false}
          onLoad={schedulePaint}
        />
      )}
      {(isActive || (prepareLocal && previewSrc?.startsWith('blob:'))) && !originalReady && (
        <img
          ref={displayRef}
          className={`viewerImage viewerImageDisplay ${displayReady && !originalReady ? 'is-ready' : ''}`}
          src={previewSrc}
          alt=""
          aria-hidden="true"
          loading="eager"
          decoding="async"
          fetchPriority="high"
          draggable={false}
          onLoad={(event) => {
            const node = event.currentTarget;
            const source = node.currentSrc;
            void (async () => {
              try { if (node.decode) await node.decode(); } catch { /* onLoad succeeded */ }
              if (node.isConnected && node.currentSrc === source && node.complete && node.naturalWidth) {
                setDisplayReady(true);
                setDisplayFailed(false);
                // A local view is recorded only when this slide is active.
                schedulePaint();
              }
            })();
          }}
          onError={() => {
            if (previewSrc?.startsWith('blob:')) {
              // Do not bypass authorization or download an original if a
              // cached display copy is corrupt. Retry normal preview path.
              recordCloudActivity('galleryLocalPreviewFallback');
              setLocalPreview({ identity: previewIdentity, url: null });
            } else {
              setDisplayFailed(true);
            }
          }}
        />
      )}
      {isActive && loadOriginal && (
        <img
          ref={fullImageRef}
          className={`viewerImage viewerImageFull ${originalReady ? 'is-ready' : ''}`}
          src={`/api/media/${encodeURIComponent(item.key)}/content`}
          alt={item.name}
          decoding="async"
          loading="eager"
          draggable={false}
          onLoad={(event) => {
            const node = event.currentTarget;
            const source = node.currentSrc;
            void (async () => {
              try { if (node.decode) await node.decode(); } catch { /* onLoad succeeded */ }
              if (node.isConnected && node.currentSrc === source && node.complete && node.naturalWidth) {
                setOriginalReady(true);
                setImageError(false);
                schedulePaint();
              }
            })();
          }}
          onError={() => { setOriginalReady(false); setImageError(true); }}
        />
      )}
      {isActive && imageError && <span className="viewerImageError" role="status">No se pudo cargar el original. La vista previa sigue disponible.</span>}
    </div>
  );
}

function App() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const publicPage: PublicPage | null =
    path === '/about' ? 'ABOUT' :
    path === '/privacy' ? 'PRIVACY' :
    path === '/terms' ? 'TERMS' :
    null;

  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);
  // Only a successful, authenticated /api/bootstrap (200 or 304) grants
  // cache-first thumbnail access while online. Never trust the optimistic
  // saved-catalog state at startup before the server answers.
  const [onlineCatalogVerified, setOnlineCatalogVerified] = useState<Map<string, MediaRecord> | null>(null);
  const [awaitingOnlineSession, setAwaitingOnlineSession] = useState(false);
  // Read-only, device-local diagnosis of private API access; no secrets or tokens.
  const [offlineConnectionInfo, setOfflineConnectionInfo] = useState('');
  // Cloudflare's free Durable Object row quota resets at midnight UTC.
  // Keep this local backoff across WebView restarts, never in the photo cache.
  const cloudQuotaUntilRef = useRef<number>((() => {
    try {
      const stored = Number(window.localStorage.getItem('hn-cloud-quota-until') || 0);
      return Number.isFinite(stored) && stored > Date.now() ? stored : 0;
    } catch { return 0; }
  })());
  // One inexpensive authentication check per ~5 min WHILE an online local
  // catalog gate is active. This does not query Durable Objects / SQL rows,
  // and revokes cached-image authorization if the server revokes the session.
  // Never poll per thumbnail, and never replace an explicit denial with cache.
  useEffect(() => {
    if (!auth?.authenticated || !onlineCatalogVerified || offlineMode) return;
    let disposed = false;
    let checking = false;
    let last = Date.now();
    const verify = () => {
      if (checking || disposed || document.visibilityState !== 'visible' ||
          Date.now() - last < 5 * 60_000) return;
      last = Date.now();
      checking = true;
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 9000);
      void fetch('/api/auth/status', {
        credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
      }).then(async response => {
        if (disposed) return;
        if (response.status === 401 || response.status === 403) {
          setOnlineCatalogVerified(null);
          clearThumbnailManifest();
          setAuth(current => current ? { ...current, authenticated: false } : current);
          return;
        }
        if (!response.ok) return; // Network errors use existing offline flow.
        const status = await response.json() as AuthStatus;
        if (!disposed && !status.authenticated) {
          setOnlineCatalogVerified(null);
          clearThumbnailManifest();
          setAuth(status);
        }
      }).catch(() => undefined).finally(() => {
        window.clearTimeout(timeout);
        checking = false;
      });
    };
    const id = window.setInterval(verify, 60_000);
    document.addEventListener('visibilitychange', verify);
    return () => {
      disposed = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', verify);
    };
  }, [auth?.authenticated, onlineCatalogVerified, offlineMode]);

  const [offlinePrefs, setOfflinePrefs] = useState<(OfflineSettings & {lastSyncedAt: string | null}) | null>(null);
  const [offlineStats, setOfflineStats] = useState<OfflineProgress | null>(null);
  const [offlineSyncDetail, setOfflineSyncDetail] = useState<OfflineSyncProgress | null>(null);
  const [offlineNote, setOfflineNote] = useState('');
  const offlineAbortRef = useRef<AbortController | null>(null);
  const offlineSyncActiveRef = useRef(false);
  const offlineAutoLastRef = useRef(0);
  const offlineSyncTaskRef = useRef<Promise<void> | null>(null);
  const offlineCatalogSaveRef = useRef<Promise<void>>(Promise.resolve());
  // Reuse one trusted catalog in memory even when opt-in offline is disabled.
  // The in-memory copy is never persisted unless Smart Offline Sync is enabled.
  const liveCatalogRef = useRef<{
    data: OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>;
    etag: string | null;
  } | null>(null);
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  // Preserve the two-step Drive setup when returning from Google Cloud
  // Console or Google's OAuth consent page in the Android WebView.
  const [showStorageInfo, setShowStorageInfo] = useState(
    () => window.sessionStorage.getItem('hn_drive_setup_open') === '1',
  );
  const [showAddDriveSetup, setShowAddDriveSetup] = useState(
    () => window.sessionStorage.getItem('hn_drive_setup_open') === '1',
  );
  // The admin can paste the exact Google Cloud Console URL they trust.
  // Store it locally so the next account does not require finding it again.
  const [driveConsoleLink, setDriveConsoleLink] = useState(() => {
    try { return window.localStorage.getItem('hn_drive_console_link') ?? ''; }
    catch { return ''; }
  });
  const validDriveConsoleLink = (() => {
    try {
      const target = new URL(driveConsoleLink.trim());
      return target.protocol === 'https:' && target.hostname === 'console.cloud.google.com';
    } catch {
      return false;
    }
  })();
  // Google confirms OAuth server-side; retain the success indicator after
  // the browser URL is cleaned by the existing auto-sync redirect logic.
  const [driveLinkConfirmed, setDriveLinkConfirmed] = useState(
    () => window.sessionStorage.getItem('hn_drive_link_in_progress') === '1' &&
      new URLSearchParams(window.location.search).get('google') === 'connected',
  );
  const [showTrash, setShowTrash] = useState(false);
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [duplicateGroups, setDuplicateGroups] = useState<DuplicateGroup[]>([]);
  const [duplicateBusy, setDuplicateBusy] = useState(false);
  const duplicateScanInFlightRef = useRef(false);
  const [duplicateScan, setDuplicateScan] = useState<DuplicateScanResponse | null>(null);
  const [duplicateCleaningGroupId, setDuplicateCleaningGroupId] = useState<string | null>(null);
  const [duplicateKeepKeys, setDuplicateKeepKeys] = useState<Record<string, string>>({});
  const [trashItems, setTrashItems] = useState<MediaRecord[]>([]);
  const [trashBusy, setTrashBusy] = useState(false);
  const [trashViewerKey, setTrashViewerKey] = useState<string | null>(null);
  const [trashSelectedKeys, setTrashSelectedKeys] = useState<string[]>([]);
  const [showTrashViewMenu, setShowTrashViewMenu] = useState(false);
  const [trashDeleteKeys, setTrashDeleteKeys] = useState<string[] | null>(null);
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [showSemanticSearch, setShowSemanticSearch] = useState(false);
  // The semantic-search worker runs independently of the older AI scan state.
  // Its flag must immediately block costly automatic cloud operations.
  const semanticIndexingRef = useRef(false);
  // Timers must see the latest view state, even before indexing begins.
  const aiPanelOpenRef = useRef(false);
  aiPanelOpenRef.current = showAiPanel;
  // Preserve the full semantic-search session when opening a result's album.
  // The component stays mounted but hidden; its AI worker pauses separately.
  const [semanticSessionMounted, setSemanticSessionMounted] = useState(false);
  const [aiFingerprints, setAiFingerprints] = useState<Record<string, AiVisualFingerprint>>(
    () => loadAiVisualCache(),
  );
  const [aiSimilarGroups, setAiSimilarGroups] = useState<AiSimilarGroup[]>([]);
  const [aiSimilarRefreshTick, setAiSimilarRefreshTick] = useState(0);
  const [aiScanning, setAiScanning] = useState(false);
  const [aiModuleRunning, setAiModuleRunning] = useState({ similar: false, quality: false });
  const [aiScanMessage, setAiScanMessage] = useState('');
  const [aiModuleMessages, setAiModuleMessages] = useState({ similar: '', quality: '' });
  const [aiRunMode, setAiRunMode] = useState<'all' | 'similar' | 'quality' | null>(null);
  const [aiExpandedModule, setAiExpandedModule] = useState<'duplicates' | 'similar' | 'quality' | null>(null);
  const [aiReviewDetail, setAiReviewDetail] = useState<AiReviewDetailState | null>(null);
  const [aiReviewSelectedKeys, setAiReviewSelectedKeys] = useState<string[]>([]);
  const aiFingerprintRef = useRef<Record<string, AiVisualFingerprint>>(loadAiVisualCache());
  const aiActiveModesRef = useRef<Set<'background' | 'all' | 'similar' | 'quality'>>(new Set());
  const aiFullScanInFlightRef = useRef(false);
  // Mutations continue after closing or switching AI views. The set prevents
  // a second tap from sending the same file to the server twice.
  const mediaTrashPendingRef = useRef<Set<string>>(new Set());
  const mediaTrashQueueRef = useRef<Promise<void>>(Promise.resolve());
  const mediaTrashJobsRef = useRef(0);
  const mediaTrashReconcileTimerRef = useRef<number | null>(null);
  const mediaTrashNeedsDuplicateRefreshRef = useRef(false);
  const privateDataReadVersionRef = useRef(0);
  const trashReadVersionRef = useRef(0);
  const [showGallerySearch, setShowGallerySearch] = useState(false);
  const [showGalleryMenu, setShowGalleryMenu] = useState(false);
  const [gallerySearch, setGallerySearch] = useState('');
  const [selectedMedia, setSelectedMedia] = useState<MediaRecord | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  // The viewer only mounts the active slide and a small overscan window.
  // The absolute scroll positions remain identical to the full carousel.
  const [viewerWindowAnchor, setViewerWindowAnchor] = useState<number | null>(null);
  const [viewerPlaying, setViewerPlaying] = useState(false);
  // Diagnostic UI is shown only for the one previously working HEVC video.
  const [videoWebProbeResult, setVideoWebProbeResult] = useState<{key: string; message: string} | null>(null);
  const [viewerTime, setViewerTime] = useState(0);
  const [viewerDuration, setViewerDuration] = useState(0);
  const [viewerControlsVisible, setViewerControlsVisible] = useState(true);
  const [viewerPhotoZoom, setViewerPhotoZoom] = useState(1);
  const [actionMedia, setActionMedia] = useState<MediaRecord | null>(null);
  const [selectedMediaKeys, setSelectedMediaKeys] = useState<string[]>([]);
  const [showMoveMedia, setShowMoveMedia] = useState(false);
  const [movingMedia, setMovingMedia] = useState(false);
  const [mediaDragVisual, setMediaDragVisual] = useState<{
    keys: string[];
    key: string;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
    targetFolderKey: string | null;
    targetMediaKey: string | null;
  } | null>(null);
  const [deleteMediaKeys, setDeleteMediaKeys] = useState<string[] | null>(null);
  const [deletingMedia, setDeletingMedia] = useState(false);
  const [folderAction, setFolderAction] = useState<FolderRecord | null>(null);
  const [folderActionMode, setFolderActionMode] = useState<'details' | 'rename' | 'move' | 'delete'>('details');
  const [folderRename, setFolderRename] = useState('');
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderDragVisual, setFolderDragVisual] = useState<{
    key: string;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    width: number;
    groupTargetKey: string | null;
  } | null>(null);
  const [folderDragOrder, setFolderDragOrder] = useState<string[] | null>(null);
  const [videoDurations, setVideoDurations] = useState<Record<string, number>>({});
  const galleryGridRef = useRef<HTMLElement>(null);
  const galleryGridMetricsRef = useRef<{ key: string; columns: number; stride: number; gap: number } | null>(null);
  const [galleryGridWindow, setGalleryGridWindow] = useState<{
    key: string; startRow: number; endRow: number; columns: number; stride: number; gap: number;
  } | null>(null);
  const viewerCarouselRef = useRef<HTMLDivElement>(null);
  const viewerVideoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  // Central request/action monitor: local only; no extra backend requests.
  useEffect(() => installCloudDiagnostics(), []);
  // Passive resource timings do not trigger any gallery or backend requests.
  useEffect(() => observeGalleryMediaResources(), []);
  // Pausing hidden WebView videos prevents decoding and audio work in the
  // background; playback remains user-controlled on returning to the app.
  useEffect(() => {
    const pauseWhenHidden = () => {
      if (document.visibilityState !== 'hidden') return;
      Object.values(viewerVideoRefs.current).forEach((video) => video?.pause());
    };
    document.addEventListener('visibilitychange', pauseWhenHidden);
    return () => document.removeEventListener('visibilitychange', pauseWhenHidden);
  }, []);
  const viewerNeedsPositionRef = useRef(false);
  const viewerScrollTimerRef = useRef<number | null>(null);
  const viewerSettledIndexRef = useRef<number | null>(null);
  const [googleStatus, setGoogleStatus] = useState<GoogleStatus | null>(null);
  const [googleAccounts, setGoogleAccounts] = useState<GoogleAccount[]>([]);
  const [driveSyncing, setDriveSyncing] = useState(false);
  const [driveSyncText, setDriveSyncText] = useState('');
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaRecord[]>([]);
  const [currentFolderKey, setCurrentFolderKey] = useState<string | null>(null);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState('');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(
    window.matchMedia('(display-mode: standalone)').matches,
  );
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [nativeUploadStatus, setNativeUploadStatus] = useState<NativeUploadStatus | null>(null);
  const [nativeVideoDiagnostic, setNativeVideoDiagnostic] = useState<string | null>(null);
  const [viewDensity, setViewDensity] = useState<0 | 1 | 2 | 3>(2);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const pinchDistanceRef = useRef<number | null>(null);
  const mediaLongPressTimerRef = useRef<number | null>(null);
  const mediaLongPressStartRef = useRef<{
    key: string;
    x: number;
    y: number;
    pointerId: number;
    element: HTMLButtonElement;
  } | null>(null);
  const mediaDragRef = useRef<{
    key: string;
    keys: string[];
    startX: number;
    startY: number;
    pointerId: number;
    element: HTMLButtonElement;
    moved: boolean;
    targetFolderKey: string | null;
    targetMediaKey: string | null;
  } | null>(null);
  const mediaDragGhostRef = useRef<HTMLDivElement | null>(null);
  const mediaDragFrameRef = useRef<number | null>(null);
  const mediaDragPendingPointRef = useRef<{ x: number; y: number } | null>(null);
  const suppressMediaClickRef = useRef<string | null>(null);
  const trashLongPressTimerRef = useRef<number | null>(null);
  const trashLongPressStartRef = useRef<{ key: string; x: number; y: number } | null>(null);
  const suppressTrashClickRef = useRef<string | null>(null);
  const folderLongPressTimerRef = useRef<number | null>(null);
  const folderLongPressStartRef = useRef<{
    key: string;
    x: number;
    y: number;
    pointerId: number;
    element: HTMLButtonElement;
  } | null>(null);
  const folderDragRef = useRef<{
    key: string;
    folder: FolderRecord;
    startX: number;
    startY: number;
    pointerId: number;
    element: HTMLButtonElement;
    moved: boolean;
    groupTargetKey: string | null;
  } | null>(null);
  const folderDragOrderRef = useRef<string[] | null>(null);
  const folderDragLastReorderPreviewAtRef = useRef<number | null>(null);
  const folderGroupHoverTimerRef = useRef<number | null>(null);
  const folderGroupHoverKeyRef = useRef<string | null>(null);
  const folderDragGhostRef = useRef<HTMLDivElement | null>(null);
  const folderDragFrameRef = useRef<number | null>(null);
  const folderDragPendingPointRef = useRef<{ x: number; y: number } | null>(null);
  const suppressFolderClickRef = useRef<string | null>(null);
  const navigationHistoryReadyRef = useRef(false);
  const oauthAutoSyncStartedRef = useRef(false);
  const foregroundSyncBaselineReadyRef = useRef(false);
  const foregroundSyncBaselineBusyRef = useRef(false);
  const foregroundSyncLastAttemptRef = useRef(0);
  const lastUserInteractionRef = useRef(Date.now());
  const driveSyncInFlightRef = useRef(false);
  const driveSyncAutomaticRef = useRef(false);
  const quotaRefreshInFlightRef = useRef(false);
  const quotaLastRefreshRef = useRef(0);
  const nativeUploadProgressRef = useRef<{ current: number; completed: boolean } | null>(null);

  useEffect(() => {
    const preventNativeScrollWhileDragging = (event: TouchEvent) => {
      if (!folderDragRef.current && !mediaDragRef.current) return;
      event.preventDefault();
    };

    document.addEventListener('touchmove', preventNativeScrollWhileDragging, {
      passive: false,
      capture: true,
    });

    return () => {
      document.removeEventListener('touchmove', preventNativeScrollWhileDragging, true);
    };
  }, []);

  const loadTrashItems = useCallback(async () => {
    const readVersion = ++trashReadVersionRef.current;
    const response = await fetch('/api/trash', {
      credentials: 'same-origin',
    }).catch(() => null);

    if (!response?.ok) return;

    const data = await response.json().catch(() => null) as { items?: MediaRecord[] } | null;
    if (readVersion !== trashReadVersionRef.current || !Array.isArray(data?.items)) return;
    setTrashItems((current) => retainUnchangedCatalogRecords(current, data.items!));
  }, []);

  const loadDuplicateGroups = useCallback(async (fullScan = false) => {
    if (semanticIndexingRef.current || duplicateScanInFlightRef.current) return;
    duplicateScanInFlightRef.current = true;
    setDuplicateBusy(true);

    try {
      let latest: DuplicateScanResponse | null = null;
      const maxPasses = fullScan ? 120 : 1;
      let lastRemaining: number | null = null;
      let stalledPasses = 0;

      for (let pass = 0; pass < maxPasses; pass += 1) {
        // A scan started just before indexing must stop before its next full catalog read.
        if (semanticIndexingRef.current) break;
        recordCloudActivity('duplicateRequests');
        const response = await fetch('/api/media/duplicates', {
          credentials: 'same-origin',
        }).catch(() => null);

        if (!response?.ok) break;

        latest = await response.json() as DuplicateScanResponse;
        const visibleGroups = (latest.groups ?? []).flatMap((group) => {
          const items = group.items.filter((item) =>
            !mediaTrashPendingRef.current.has(item.key),
          );
          if (items.length < 2) return [];
          const total = items.reduce((sum, item) => sum + item.size, 0);
          const heaviest = Math.max(...items.map((item) => item.size));
          return [{
            ...group,
            items,
            count: items.length,
            reclaimableBytes: Math.max(0, total - heaviest),
          }];
        });
        setDuplicateScan({
          ...latest,
          groups: visibleGroups,
          duplicateFiles: visibleGroups.reduce((sum, group) => sum + group.count, 0),
          reclaimableBytes: visibleGroups.reduce((sum, group) => sum + group.reclaimableBytes, 0),
        });
        setDuplicateGroups(visibleGroups);
        setDuplicateKeepKeys((current) => {
          const next: Record<string, string> = {};
          for (const group of visibleGroups) {
            const existing = current[group.id];
            next[group.id] = group.items.some((item) => item.key === existing)
              ? existing
              : (group.items[0]?.key ?? '');
          }
          return next;
        });

        if (!latest.remaining) break;

        if (lastRemaining === latest.remaining) {
          stalledPasses += 1;
        } else {
          stalledPasses = 0;
        }
        lastRemaining = latest.remaining;

        // Avoid an endless loop if Google repeatedly refuses metadata for a few files.
        if (fullScan && stalledPasses >= 4) break;

        await new Promise((resolve) => window.setTimeout(resolve, fullScan ? 80 : 120));
      }
    } finally {
      duplicateScanInFlightRef.current = false;
      setDuplicateBusy(false);
    }
  }, []);

  const runAiVisualScan = useCallback(async (
    limit: number | null = 18,
    mode: 'background' | 'all' | 'similar' | 'quality' = 'background',
  ) => {
    const activeModes = aiActiveModesRef.current;
    if (
      uploading ||
      nativeUploadStatus?.active ||
      (mode === 'background' && semanticIndexingRef.current) ||
      !mediaItems.length ||
      activeModes.has(mode) ||
      (mode === 'background' && (activeModes.size > 0 || aiFullScanInFlightRef.current)) ||
      (mode === 'all' && activeModes.size > 0) ||
      ((mode === 'similar' || mode === 'quality') &&
        (activeModes.has('all') || aiFullScanInFlightRef.current))
    ) return;

    activeModes.add(mode);
    if (mode === 'similar') recordDiagnosticAction('aiSimilarStart');
    if (mode === 'quality') recordDiagnosticAction('aiQualityStart');
    if (mode === 'all') recordDiagnosticAction('aiAllStart');
    setAiScanning(true);
    if (mode === 'similar' || mode === 'quality') {
      setAiModuleRunning((previous) => ({ ...previous, [mode]: true }));
    }

    try {
    // Each card runs its own job. Quality only checks photographs; Similar
    // checks photos/videos and builds visual groups. Both reuse fingerprints
    // that were already calculated, avoiding a second thumbnail download.
    const current = aiFingerprintRef.current;
    const relevantItems = mode === 'quality'
      ? mediaItems.filter((item) => item.mimeType.startsWith('image/'))
      : mediaItems.filter((item) => item.mimeType.startsWith('image/') || item.mimeType.startsWith('video/'));
    const pending = relevantItems.filter((item) => {
      const fingerprint = current[item.key];
      return !fingerprint ||
        fingerprint.size !== item.size ||
        fingerprint.mimeType !== item.mimeType ||
        fingerprint.analysisVersion !== 2;
    });
    const candidates = limit === null
      ? pending
      : pending.slice(0, Math.max(1, limit));

    if (!candidates.length) {
      if (mode !== 'quality') {
        setAiScanMessage('Actualizando grupos similares en segundo plano…');
        const groups = await buildAiSimilarGroupsInBackground(mediaItems, current);
        setAiSimilarGroups(groups);
      }
      const message = mode === 'quality'
        ? 'Calidad al día · todas las fotos ya fueron revisadas.'
        : mode === 'similar'
          ? 'Similares al día · archivos y grupos revisados.'
          : 'Biblioteca visual al día.';
      setAiScanMessage(message);
      if (mode === 'similar' || mode === 'quality') {
        setAiModuleMessages((previous) => ({ ...previous, [mode]: message }));
      }
      return;
    }

    if (mode === 'similar' || mode === 'quality') {
      setAiModuleMessages((previous) => ({
        ...previous,
        [mode]: mode === 'quality' ? 'Revisando calidad de las fotos…' : 'Buscando similares…',
      }));
    }

      let analyzed = 0;
      let processedSincePublish = 0;
      let lastUiPublishAt = performance.now();
      const alreadyAnalyzed = Math.max(0, relevantItems.length - pending.length);

      // Two thumbnails at a time keeps network use moving without saturating
      // the Android WebView/main interface.
      for (let offset = 0; offset < candidates.length; offset += 2) {
        await yieldAiWorkToInterface();

        const batch = candidates.slice(offset, offset + 2);
        const results = await Promise.all(
          batch.map(async (item) => {
            const cached = aiFingerprintRef.current[item.key];
            const validCache = cached &&
              cached.size === item.size &&
              cached.mimeType === item.mimeType &&
              cached.analysisVersion === 2;
            return {
              item,
              analysis: validCache ? cached : await createSharedVisualFingerprint(item),
            };
          }),
        );

        const updates: Record<string, AiVisualFingerprint> = {};
        for (const { item, analysis } of results) {
          if (!analysis) continue;
          updates[item.key] = {
            key: item.key,
            size: item.size,
            mimeType: item.mimeType,
            hash: analysis.hash,
            brightness: analysis.brightness,
            contrast: analysis.contrast,
            sharpness: analysis.sharpness,
            analysisVersion: 2,
            analyzedAt: new Date().toISOString(),
          };
          analyzed += 1;
          processedSincePublish += 1;
        }

        if (Object.keys(updates).length) {
          // Merge fresh results from other simultaneous modules, never replace
          // them with the snapshot captured when this scan first started.
          aiFingerprintRef.current = { ...aiFingerprintRef.current, ...updates };
        }

        const processed = Math.min(offset + batch.length, candidates.length);
        const now = performance.now();
        const shouldPublish =
          processed === candidates.length ||
          processedSincePublish >= 24 ||
          now - lastUiPublishAt >= 350;

        if (shouldPublish) {
          setAiFingerprints(aiFingerprintRef.current);
          const progress = limit === null
            ? `${Math.min(relevantItems.length, alreadyAnalyzed + processed)} de ${relevantItems.length}`
            : `${processed} de ${candidates.length}`;
          const message = mode === 'quality'
            ? `Revisando calidad · ${progress} fotos`
            : mode === 'similar'
              ? `Buscando similares · ${progress} archivos`
              : `Analizando en segundo plano · ${progress} archivos`;
          setAiScanMessage(message);
          if (mode === 'similar' || mode === 'quality') {
            setAiModuleMessages((previous) => ({ ...previous, [mode]: message }));
          }
          processedSincePublish = 0;
          lastUiPublishAt = now;
        }

        // localStorage serialization is intentionally much less frequent than
        // thumbnail analysis because it can momentarily occupy the UI thread.
        if (processed === candidates.length || processed % 60 === 0) {
          saveAiVisualCache(aiFingerprintRef.current);
        }
      }

      setAiFingerprints(aiFingerprintRef.current);
      saveAiVisualCache(aiFingerprintRef.current);

      // Quality never triggers the expensive visual-similarity regrouping.
      if (mode !== 'quality') {
        setAiScanMessage('Calculando grupos similares en segundo plano…');
        const groups = await buildAiSimilarGroupsInBackground(mediaItems, aiFingerprintRef.current);
        setAiSimilarGroups(groups);
      }

      const failed = candidates.length - analyzed;
      const scope = mode === 'quality' ? 'Calidad' : mode === 'similar' ? 'Similares' : 'Análisis';
      const message = limit === null
        ? failed
          ? `${scope} terminado · ${analyzed} estudiados · ${failed} sin lectura.`
          : `${scope} completo · archivos al día.`
        : analyzed
          ? `${analyzed} archivo${analyzed === 1 ? '' : 's'} estudiado${analyzed === 1 ? '' : 's'} en segundo plano.`
          : 'No se pudieron estudiar nuevos archivos en esta pasada.';
      setAiScanMessage(message);
      if (mode === 'similar' || mode === 'quality') {
        setAiModuleMessages((previous) => ({ ...previous, [mode]: message }));
      }
    } finally {
      activeModes.delete(mode);
      setAiScanning(activeModes.size > 0);
      if (mode === 'similar' || mode === 'quality') {
        setAiModuleRunning((previous) => ({ ...previous, [mode]: false }));
      }
    }
  }, [mediaItems, nativeUploadStatus?.active, uploading]);

  async function runAiFullAnalysis() {
    if (
      aiFullScanInFlightRef.current ||
      aiActiveModesRef.current.size > 0 ||
      duplicateScanInFlightRef.current ||
      uploading ||
      nativeUploadStatus?.active
    ) return;

    aiFullScanInFlightRef.current = true;
    setAiRunMode('all');
    setAiScanMessage('1 de 2 · Analizando duplicados exactos de inicio a fin…');

    try {
      await loadDuplicateGroups(true);
      setAiScanMessage('2 de 2 · Analizando similares y calidad de inicio a fin…');
      await runAiVisualScan(null, 'all');
    } finally {
      aiFullScanInFlightRef.current = false;
      setAiRunMode(null);
    }
  }

  function buildFolderPath(folderKey: string | null) {
    if (!folderKey) return 'Álbumes / Raíz';

    const parts: string[] = [];
    const visited = new Set<string>();
    let cursor = folders.find((folder) => folder.key === folderKey);

    while (cursor && !visited.has(cursor.key)) {
      visited.add(cursor.key);
      parts.unshift(cursor.name);
      cursor = cursor.parentKey
        ? folders.find((folder) => folder.key === cursor?.parentKey)
        : undefined;
    }

    return parts.length ? `Álbumes / ${parts.join(' / ')}` : 'Álbumes / Raíz';
  }

  function buildDriveLocation(item: MediaRecord) {
    const account = googleAccounts.find((entry) => entry.id === item.accountId);
    const driveFolder = item.driveParentId
      ? folders.find((folder) => (
          folder.source === 'google-drive' &&
          folder.sourceAccountId === item.accountId &&
          folder.sourceRemoteId === item.driveParentId
        ))
      : null;

    let folderPath = 'Ubicación de Drive pendiente de indexar';

    if (driveFolder) {
      const parts: string[] = [];
      const visited = new Set<string>();
      let cursor: FolderRecord | undefined = driveFolder;

      while (cursor && !visited.has(cursor.key)) {
        visited.add(cursor.key);
        parts.unshift(cursor.name);
        cursor = cursor.parentKey
          ? folders.find((folder) => folder.key === cursor?.parentKey)
          : undefined;
      }

      folderPath = parts.join(' / ');
    } else if (item.driveParentId && account?.rootRemoteId === item.driveParentId) {
      folderPath = 'Google Drive / Raíz';
    } else if (!item.driveParentId && item.source === 'app') {
      folderPath = 'Google Drive / ubicación física administrada por HAVANA NICE CLOUD';
    }

    return {
      accountEmail: account?.email || item.accountEmail,
      folderPath,
      remoteId: item.remoteId,
    };
  }

  function openAiReviewDetail(detail: AiReviewDetailState) {
    setAiReviewSelectedKeys([]);
    setAiReviewDetail(detail);
  }

  function protectedAiDuplicateKey(): string | null {
    if (aiReviewDetail?.kind !== 'duplicate') return null;
    const availableKeys = aiReviewDetail.keys.filter((key) =>
      mediaItems.some((item) => item.key === key),
    );
    if (!availableKeys.length) return null;
    const preferredKey = duplicateKeepKeys[aiReviewDetail.id];
    return preferredKey && availableKeys.includes(preferredKey)
      ? preferredKey
      : availableKeys[0];
  }

  function toggleAiReviewSelection(key: string) {
    if (protectedAiDuplicateKey() === key) {
      flashGalleryMessage('Esta copia está protegida. Siempre conservamos una.');
      return;
    }
    setAiReviewSelectedKeys((current) => (
      current.includes(key)
        ? current.filter((entry) => entry !== key)
        : [...current, key]
    ));
  }

  function closeAiReviewDetail() {
    closeHistoryLayer('hnAiReview', () => {
      setAiReviewDetail(null);
      setAiReviewSelectedKeys([]);
    });
  }

  // Shared first-response-immediate operation used by Duplicados, Similares,
  // Calidad and normal gallery deletion. Nothing here deletes a Drive original:
  // that remains exclusive to the separate confirmed permanent-delete action.
  function denyOfflineWrite(): boolean {
    if (!offlineMode) return false;
    flashGalleryMessage('Sin conexión: puedes ver tus archivos guardados. Para organizarlos o borrarlos, vuelve a conectarte.');
    return true;
  }

  function queueMediaTrash(keys: string[], context: 'ai' | 'gallery' = 'gallery') {
    if (denyOfflineWrite()) return;
    const requested = [...new Set(keys)];
    const originals = mediaItems.filter((item) =>
      requested.includes(item.key) && !mediaTrashPendingRef.current.has(item.key),
    );
    if (!originals.length) return;

    const uniqueKeys = originals.map((item) => item.key);
    const keySet = new Set(uniqueKeys);
    uniqueKeys.forEach((key) => mediaTrashPendingRef.current.add(key));
    mediaTrashJobsRef.current += 1;
    mediaTrashNeedsDuplicateRefreshRef.current ||= context === 'ai';
    // An earlier network read must not undo new optimistic deletions.
    privateDataReadVersionRef.current += 1;
    trashReadVersionRef.current += 1;
    if (mediaTrashReconcileTimerRef.current !== null) {
      window.clearTimeout(mediaTrashReconcileTimerRef.current);
      mediaTrashReconcileTimerRef.current = null;
    }

    // Release UI synchronously, before any fetch or catalog reload.
    setMediaItems((current) => current.filter((item) => !keySet.has(item.key)));
    setSelectedMediaKeys((current) => current.filter((key) => !keySet.has(key)));
    setAiReviewSelectedKeys((current) => current.filter((key) => !keySet.has(key)));
    setDuplicateGroups((current) => current.flatMap((group) => {
      const remaining = group.items.filter((item) => !keySet.has(item.key));
      if (remaining.length === group.items.length) return [group];
      if (remaining.length < 2) return [];
      const total = remaining.reduce((sum, item) => sum + item.size, 0);
      const largest = Math.max(...remaining.map((item) => item.size));
      return [{
        ...group,
        items: remaining,
        count: remaining.length,
        reclaimableBytes: Math.max(0, total - largest),
      }];
    }));
    // Remove affected cards immediately. Do not rerun all similarity pairs
    // while several items are being processed by the background trash queue.
    setAiSimilarGroups((current) => {
      if (!current.some((group) => group.items.some((item) => keySet.has(item.key)))) return current;
      return current.flatMap((group) => {
        const remaining = group.items.filter((item) => !keySet.has(item.key));
        return remaining.length >= 2 ? [{ ...group, items: remaining }] : [];
      });
    });
    flashGalleryMessage(
      uniqueKeys.length === 1
        ? 'Moviendo archivo a Papelera en segundo plano…'
        : `Moviendo ${uniqueKeys.length} archivos a Papelera en segundo plano…`,
    );

    const work = async () => {
      const success: string[] = [];
      const failures: Array<{ key: string; error: string }> = [];
      try {
        for (let offset = 0; offset < uniqueKeys.length; offset += 25) {
          const chunk = uniqueKeys.slice(offset, offset + 25);
          // A lost network response must not hold the serial queue forever.
          // On timeout the result remains unconfirmed and will be reconciled.
          const controller = new AbortController();
          const timeoutId = window.setTimeout(() => controller.abort(), 30_000);
          let response: Response | null = null;
          try {
            response = await fetch('/api/media/delete', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ keys: chunk }),
              signal: controller.signal,
            }).catch(() => null);
          } finally {
            window.clearTimeout(timeoutId);
          }

          if (!response?.ok) {
            chunk.forEach((key) => failures.push({ key, error: 'delete_request_failed' }));
            continue;
          }

          const result = validateMediaMutationBatch(
            await response.json().catch(() => null),
            chunk,
            'trashedKeys',
          );
          success.push(...result.succeeded);
          failures.push(...result.failed);
        }
      } catch (error) {
        // Network or decoding failures must never make a queued job vanish.
        const processed = new Set([...success, ...failures.map((item) => item.key)]);
        uniqueKeys.filter((key) => !processed.has(key)).forEach((key) => {
          failures.push({
            key,
            error: error instanceof Error ? error.message : 'background_trash_failed',
          });
        });
      } finally {
        // Invalidate reads started while Drive was still accepting the delete.
        // A late /api/bootstrap response must never resurrect a completed job.
        privateDataReadVersionRef.current += 1;
        // Only confirmed files enter the visible bin; never invent a success.
        const succeeded = new Set(success);
        if (succeeded.size) {
          // Reject a trash response started before these confirmed mutations.
          trashReadVersionRef.current += 1;
          const now = new Date().toISOString();
          const confirmedRecords = originals
            .filter((item) => succeeded.has(item.key))
            .map((item) => ({ ...item, trashedAt: now, driveTrashed: false }));
          setTrashItems((current) => {
            const existing = new Set(current.map((item) => item.key));
            const added = confirmedRecords.filter((item) => !existing.has(item.key));
            return added.length ? [...added, ...current] : current;
          });
        }
        // Never leave a pending key locked if the request fails or stalls.
        uniqueKeys.forEach((key) => mediaTrashPendingRef.current.delete(key));
        const failedKeys = new Set(failures.map((entry) => entry.key));
        if (failedKeys.size) {
          const failedRecords = originals.filter((item) => failedKeys.has(item.key));
          setMediaItems((current) => {
            const alreadyPresent = new Set(current.map((item) => item.key));
            return [...failedRecords.filter((item) => !alreadyPresent.has(item.key)), ...current];
          });
        }

        flashGalleryMessage(
          failures.length
            ? `${success.length} enviados a Papelera · ${failures.length} requieren revisión.`
            : success.length === 1
              ? 'Archivo movido a Papelera.'
              : `${success.length} archivos movidos a Papelera.`,
        );

        // No full catalog / trash / checksum scan per click: one authoritative
        // reconciliation after ALL queued jobs have settled.
        mediaTrashJobsRef.current = Math.max(0, mediaTrashJobsRef.current - 1);
        if (mediaTrashJobsRef.current === 0) {
          mediaTrashReconcileTimerRef.current = window.setTimeout(() => {
            mediaTrashReconcileTimerRef.current = null;
            if (mediaTrashJobsRef.current !== 0) return;
            privateDataReadVersionRef.current += 1;
            void loadPrivateData();
            void loadTrashItems();
            // Rebuild visual groups just once after the complete series.
            setAiSimilarRefreshTick((current) => current + 1);
            if (mediaTrashNeedsDuplicateRefreshRef.current) {
              mediaTrashNeedsDuplicateRefreshRef.current = false;
              void loadDuplicateGroups(false);
            }
          }, 650);
        }
      }
    };

    // Serialize server writes while allowing unlimited UI navigation and
    // unrelated analysis. A rejected job never poisons the next one.
    const job = mediaTrashQueueRef.current.then(work, work);
    mediaTrashQueueRef.current = job.catch(() => undefined);
  }

  function trashExactDuplicateCopies(group: DuplicateGroup) {
    if (group.items.length < 2) return;
    const requestedKeepKey = duplicateKeepKeys[group.id] || group.items[0]?.key;
    const surviving = group.items.filter((item) =>
      mediaItems.some((record) => record.key === item.key) &&
      !mediaTrashPendingRef.current.has(item.key),
    );
    if (surviving.length < 2) return;
    const keepKey = surviving.some((item) => item.key === requestedKeepKey)
      ? requestedKeepKey
      : surviving[0].key;
    const keys = surviving.filter((item) => item.key !== keepKey).map((item) => item.key);
    if (keys.length) queueMediaTrash(keys, 'ai');
  }

  const refreshStorageQuotas = useCallback(async (force = false) => {
    if (quotaRefreshInFlightRef.current) return;

    const now = Date.now();
    if (!force && now - quotaLastRefreshRef.current < 30_000) return;

    quotaRefreshInFlightRef.current = true;

    try {
      const response = await fetch('/api/google/accounts/refresh', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      });

      if (!response.ok) return;
      const data = await response.json() as { accounts: GoogleAccount[] };
      setGoogleAccounts(data.accounts);
      quotaLastRefreshRef.current = Date.now();
    } catch {
      // The next foreground/open retries automatically.
    } finally {
      quotaRefreshInFlightRef.current = false;
    }
  }, []);

  const loadPrivateData = useCallback(async () => {
    const readVersion = ++privateDataReadVersionRef.current;
    const isLatestRead = () => readVersion === privateDataReadVersionRef.current;
    const visibleRecords = (records: MediaRecord[]) =>
      records.filter((item) => !mediaTrashPendingRef.current.has(item.key));
    // A confirmed daily quota error means further reads are pointless until
    // the next UTC day. Preserve the verified on-device catalog instead.
    if (Date.now() < cloudQuotaUntilRef.current) {
      const cached = await loadOfflineCatalog<OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>().catch(() => null);
      if (cached && isLatestRead()) {
        setOfflineMode(true);
        setGoogleStatus(cached.google);
        setGoogleAccounts(cached.accounts);
        setFolders(cached.folders);
        setMediaItems(visibleRecords(cached.items));
      }
      return null;
    }
    // Use the saved version only with its corresponding verified local
    // snapshot. A 304 response then needs no account/folder/media scans.
    const localCatalog = liveCatalogRef.current ?? await loadOfflineCatalogVersion<
      OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>
    >().catch(() => null);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 9000);
    recordCloudActivity('bootstrapRequests');
    if (!localCatalog?.etag) recordCloudActivity('bootstrapWithoutEtag');
    const bootstrapResponse = await fetch('/api/bootstrap', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: catalogVersionRequestHeaders(localCatalog?.etag),
      signal: controller.signal,
    }).catch((error: unknown) => {
      const kind = controller.signal.aborted ? 'tiempo de espera agotado (9 s)' :
        error instanceof Error ? error.name : 'error de red';
      if (isLatestRead()) setOfflineConnectionInfo('Catálogo: sin respuesta · ' + kind);
      return null;
    }).finally(() => window.clearTimeout(timeout));
    // Report response outcomes once per request, not SQL cost per response.
    if (!bootstrapResponse) recordCloudActivity('bootstrapFailed');
    else if (bootstrapResponse.status === 304) recordCloudActivity('bootstrapNotModified');
    else if (bootstrapResponse.ok) {
      recordCloudActivity('bootstrapFullResponse');
      // Diagnostics only: compare conditional-request/response ETags locally.
      // Record no tag values, file IDs, URLs, or server mutations.
      const responseEtag = bootstrapResponse.headers.get('etag');
      if (!responseEtag) recordCloudActivity('bootstrapFullMissingResponseEtag');
      else if (localCatalog?.etag === responseEtag) recordCloudActivity('bootstrapFullMatchingEtag');
      else if (localCatalog?.etag) recordCloudActivity('bootstrapFullChangedEtag');
    }
    else recordCloudActivity('bootstrapFailed');
    if (bootstrapResponse?.status === 304 && localCatalog) {
      if (isLatestRead()) {
        setOnlineCatalogVerified(new Map(localCatalog.data.items.map(item => [item.key, item])));
        clearThumbnailManifest();
        setOfflineConnectionInfo('');
        setOfflineMode(false);
        // Already loaded in memory? Avoid resetting list/scroll/selection.
        // These setters only run when recovering a previously offline screen.
        setGoogleStatus(localCatalog.data.google);
        setGoogleAccounts(localCatalog.data.accounts);
        setFolders((current) => current.length ? current : localCatalog.data.folders);
        setMediaItems((current) => current.length ? current : visibleRecords(localCatalog.data.items));
      }
      return localCatalog.data.items;
    }
    if (bootstrapResponse && !bootstrapResponse.ok && isLatestRead()) {
      // Never allow the transient local-first gate to survive an auth error.
      if (bootstrapResponse.status === 401 || bootstrapResponse.status === 403) setOnlineCatalogVerified(null);
      const detail = await bootstrapResponse.clone().json().catch(() => null) as
        { error?: string; stage?: string; reason?: string } | null;
      const stage = detail?.error === 'bootstrap_storage_read_failed' &&
        ['accounts', 'folders', 'media'].includes(detail.stage ?? '')
        ? ' · fallo interno: ' + detail?.stage : '';
      const reason = detail?.reason === 'daily_quota' ? ' · límite diario de Cloudflare'
        : detail?.reason === 'overloaded' ? ' · servidor sobrecargado'
        : detail?.reason === 'storage_full' ? ' · almacenamiento lleno'
        : detail?.reason === 'storage_error' ? ' · error de almacenamiento'
        : '';
      if (isLatestRead()) {
        setOfflineConnectionInfo('Catálogo: HTTP ' + bootstrapResponse.status + stage + reason);
      }
      if (detail?.error === 'bootstrap_storage_read_failed' && detail.reason === 'daily_quota') {
        const now = new Date();
        const reset = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 15);
        cloudQuotaUntilRef.current = reset;
        try { window.localStorage.setItem('hn-cloud-quota-until', String(reset)); } catch { /* optional */ }
        const cached = await loadOfflineCatalog<OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>().catch(() => null);
        if (cached && isLatestRead()) {
          setOfflineMode(true);
          setGoogleStatus(cached.google);
          setGoogleAccounts(cached.accounts);
          setFolders(cached.folders);
          setMediaItems(visibleRecords(cached.items));
        }
        // Do not retry older catalog endpoints: they hit the same exhausted
        // SQLite quota and amplify daily read usage.
        return null;
      }
    }

    if (bootstrapResponse?.ok) {
      const data = await bootstrapResponse.json() as {
        google: GoogleStatus;
        accounts: GoogleAccount[];
        folders: FolderRecord[];
        items: MediaRecord[];
      };

      if (!isLatestRead()) return visibleRecords(data.items);
      cloudQuotaUntilRef.current = 0;
      try { window.localStorage.removeItem('hn-cloud-quota-until'); } catch { /* optional */ }
      setOfflineConnectionInfo('');
      setOfflineMode(false);
      setOnlineCatalogVerified(new Map(data.items.map(item => [item.key, item])));
      clearThumbnailManifest();
      liveCatalogRef.current = {
        data,
        etag: bootstrapResponse.headers.get('etag'),
      };
      setGoogleStatus(data.google);
      setGoogleAccounts(data.accounts);
      setFolders((current) => retainUnchangedCatalogRecords(current, data.folders));
      setMediaItems((current) => retainUnchangedCatalogRecords(current, visibleRecords(data.items)));
      offlineCatalogSaveRef.current = offlineCatalogSaveRef.current
        .catch(() => undefined)
        .then(() => saveOfflineCatalog(
          data, bootstrapResponse.headers.get('etag') ?? undefined,
        ))
        .then(async () => {
          if ((await offlineSettings()).enabled) await pruneOfflineFiles(data.items);
        })
        .catch(() => { /* Optional local storage. */ });
      return data.items;
    }

    // The legacy API routes share the same Durable Object. Retrying them
    // after a server 5xx multiplies storage reads during an outage and cannot
    // repair an exhausted quota. Keep the already-verified local catalog.
    if (bootstrapResponse && bootstrapResponse.status >= 500) {
      const cached = await loadOfflineCatalog<OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>().catch(() => null);
      if (cached && isLatestRead()) {
        setOfflineMode(true);
        setGoogleStatus(cached.google);
        setGoogleAccounts(cached.accounts);
        setFolders(cached.folders);
        setMediaItems(visibleRecords(cached.items));
      }
      return null;
    }

    // When the connection is truly absent, use the last complete verified
    // snapshot instead of making four more doomed requests.
    if (!bootstrapResponse && isLatestRead()) {
      const cached = await loadOfflineCatalog<OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>().catch(()=>null);
      if (cached && isLatestRead()) {
        setOfflineMode(true);
        setGoogleStatus(cached.google);
        setGoogleAccounts(cached.accounts);
        setFolders(cached.folders);
        setMediaItems(visibleRecords(cached.items));
        return;
      }
    }

    // Compatibility fallback if an older Worker is still propagating.
    const [googleResponse, accountsResponse, foldersResponse, mediaResponse] = await Promise.all([
      fetch('/api/oauth/google/status', { credentials: 'same-origin' }).catch(() => new Response(null, {status: 503})),
      fetch('/api/google/accounts', { credentials: 'same-origin' }).catch(() => new Response(null, {status: 503})),
      fetch('/api/folders', { credentials: 'same-origin' }).catch(() => new Response(null, {status: 503})),
      fetch('/api/media', { credentials: 'same-origin' }).catch(() => new Response(null, {status: 503})),
    ]);

    if (!isLatestRead()) return;

    if (googleResponse.ok) {
      const data = await googleResponse.json() as GoogleStatus;
      if (isLatestRead()) setGoogleStatus(data);
    }

    if (accountsResponse.ok) {
      const data = await accountsResponse.json() as { accounts: GoogleAccount[] };
      if (isLatestRead()) setGoogleAccounts(data.accounts);
    }

    if (foldersResponse.ok) {
      const data = await foldersResponse.json() as { folders: FolderRecord[] };
      if (isLatestRead()) setFolders((current) => retainUnchangedCatalogRecords(current, data.folders));
    }

    let validatedMedia: MediaRecord[] | null = null;
    if (mediaResponse.ok) {
      const data = await mediaResponse.json() as { items: MediaRecord[] };
      validatedMedia = data.items;
      if (isLatestRead()) setMediaItems((current) => retainUnchangedCatalogRecords(current, visibleRecords(data.items)));
    }
    if ((!mediaResponse.ok || !foldersResponse.ok) && bootstrapResponse?.status !== 401) {
      const cached = await loadOfflineCatalog<OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>().catch(()=>null);
      if (cached && isLatestRead()) {
        setOfflineMode(true);
        setGoogleStatus(cached.google);
        setGoogleAccounts(cached.accounts);
        setFolders(cached.folders);
        setMediaItems(visibleRecords(cached.items));
      }
    } else if (mediaResponse.ok && foldersResponse.ok && isLatestRead()) {
      setOfflineMode(false);
      return validatedMedia;
    }
    return null;
  }, []);

  useEffect(() => {
    if (!auth?.authenticated || navigationHistoryReadyRef.current) return;

    const initialFolderKey = currentFolderKey;
    if (initialFolderKey && !folders.some((folder) => folder.key === initialFolderKey)) {
      return;
    }

    const chain: string[] = [];
    const visited = new Set<string>();
    let cursor = initialFolderKey;

    while (cursor && !visited.has(cursor)) {
      const folder = folders.find((entry) => entry.key === cursor);
      if (!folder) break;
      visited.add(cursor);
      chain.unshift(folder.key);
      cursor = folder.parentKey;
    }

    window.history.replaceState(
      {
        ...(window.history.state ?? {}),
        hnCloud: true,
        hnFolder: null,
        hnProfile: false,
        hnTrash: false,
        hnDuplicates: false,
        hnTrashViewerKey: null,
        hnTrashSelection: false,
        hnTrashViewMenu: false,
        hnTrashDelete: false,
        hnViewer: false,
        hnAi: false,
        hnSemantic: false,
        hnAiModule: null,
        hnAiReview: false,
        hnCreateFolder: false,
        hnInstallHelp: false,
        hnMediaDetailsKey: null,
        hnFolderActionKey: null,
        hnMoveMedia: false,
        hnDeleteConfirm: false,
        hnSelection: false,
        hnPlus: false,
        hnSearch: false,
        hnGalleryMenu: false,
      },
      '',
      window.location.href,
    );

    chain.forEach((folderKey) => {
      window.history.pushState(
        {
          ...(window.history.state ?? {}),
          hnFolder: folderKey,
        },
        '',
        window.location.href,
      );
    });

    navigationHistoryReadyRef.current = true;
  }, [auth?.authenticated, folders, currentFolderKey]);

  useEffect(() => {
    const handleCloudBack = (event: PopStateEvent) => {
      const state = (event.state ?? {}) as Record<string, unknown>;
      const targetFolderKey = typeof state.hnFolder === 'string' ? state.hnFolder : null;

      // Temporary screens sometimes close directly after moving, organizing or
      // selecting files, leaving a stale pushState entry behind. Android Back
      // must NOT replay invisible actions in the same folder. If no overlay is
      // actually open, skip those entries until a different folder (or the
      // previous real browser page) is reached.
      const hasVisibleHistoryLayer = Boolean(
        viewerIndex !== null ||
        selectedMediaKeys.length ||
        selectedMedia ||
        actionMedia ||
        folderAction ||
        showStorageInfo ||
        showTrash ||
        showDuplicates ||
        trashViewerKey ||
        trashSelectedKeys.length ||
        showTrashViewMenu ||
        trashDeleteKeys?.length ||
        showAiPanel ||
        showSemanticSearch ||
        aiExpandedModule ||
        aiReviewDetail ||
        showCreateFolder ||
        showInstallHelp ||
        showMoveMedia ||
        deleteMediaKeys?.length ||
        showPlusMenu ||
        showGallerySearch ||
        showGalleryMenu
      );
      if (
        navigationHistoryReadyRef.current &&
        state.hnCloud === true &&
        targetFolderKey === currentFolderKey &&
        state.hnAi !== true &&
        !hasVisibleHistoryLayer
      ) {
        window.history.back();
        return;
      }

      setCurrentFolderKey(targetFolderKey);
      setGallerySearch('');
      setShowGallerySearch(state.hnSearch === true);
      setShowGalleryMenu(state.hnGalleryMenu === true);

      const exitingMediaSelection = selectedMediaKeys.length > 0 && state.hnSelection !== true;
      const shouldShowPlusMenu = state.hnPlus === true && !exitingMediaSelection;
      setShowPlusMenu(shouldShowPlusMenu);

      if (exitingMediaSelection && state.hnPlus === true) {
        window.history.replaceState(
          {
            ...state,
            hnPlus: false,
          },
          '',
          window.location.href,
        );
      }

      setShowStorageInfo(state.hnProfile === true);
      setShowTrash(state.hnTrash === true);
      setShowDuplicates(state.hnDuplicates === true);
      setTrashViewerKey(
        typeof state.hnTrashViewerKey === 'string' ? state.hnTrashViewerKey : null,
      );
      if (state.hnTrashSelection !== true) setTrashSelectedKeys([]);
      setShowTrashViewMenu(state.hnTrashViewMenu === true);
      if (state.hnTrashDelete !== true) setTrashDeleteKeys(null);
      setShowAiPanel(state.hnAi === true);
      setShowSemanticSearch(state.hnAi === true && state.hnSemantic === true);
      setAiExpandedModule(
        state.hnAi === true && (
          state.hnAiModule === 'duplicates' ||
          state.hnAiModule === 'similar' ||
          state.hnAiModule === 'quality'
        ) ? state.hnAiModule : null,
      );
      if (state.hnAiReview !== true) {
        setAiReviewDetail(null);
        setAiReviewSelectedKeys([]);
      }
      setShowCreateFolder(state.hnCreateFolder === true);
      setShowInstallHelp(state.hnInstallHelp === true);
      setShowMoveMedia(state.hnMoveMedia === true);

      if (state.hnDeleteConfirm !== true) {
        setDeleteMediaKeys(null);
      }

      if (state.hnSelection !== true) {
        setSelectedMediaKeys([]);
      }

      const mediaDetailsKey =
        typeof state.hnMediaDetailsKey === 'string' ? state.hnMediaDetailsKey : null;
      setSelectedMedia(
        mediaDetailsKey
          ? mediaItems.find((item) => item.key === mediaDetailsKey) ?? null
          : null,
      );

      const folderActionKey =
        typeof state.hnFolderActionKey === 'string' ? state.hnFolderActionKey : null;
      setFolderAction(
        folderActionKey
          ? folders.find((folder) => folder.key === folderActionKey) ?? null
          : null,
      );

      if (!folderActionKey) {
        setFolderActionMode('details');
      }

      setActionMedia(null);
    };

    window.addEventListener('popstate', handleCloudBack);
    return () => window.removeEventListener('popstate', handleCloudBack);
  }, [
    folders, mediaItems, currentFolderKey, viewerIndex,
    selectedMediaKeys.length, selectedMedia?.key, actionMedia?.key,
    folderAction?.key, showStorageInfo, showTrash, showDuplicates,
    trashViewerKey, trashSelectedKeys.length, showTrashViewMenu,
    trashDeleteKeys?.length, showAiPanel, showSemanticSearch, aiExpandedModule,
    aiReviewDetail?.id, showCreateFolder, showInstallHelp,
    showMoveMedia, deleteMediaKeys?.length, showPlusMenu,
    showGallerySearch, showGalleryMenu,
  ]);

  useEffect(() => {
    if (!showStorageInfo || window.history.state?.hnProfile === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnProfile: true },
      '',
      window.location.href,
    );
  }, [showStorageInfo]);

  useEffect(() => {
    if (!showTrash || window.history.state?.hnTrash === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnTrash: true },
      '',
      window.location.href,
    );
  }, [showTrash]);

  useEffect(() => {
    if (!showDuplicates || window.history.state?.hnDuplicates === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnDuplicates: true },
      '',
      window.location.href,
    );
  }, [showDuplicates]);

  useEffect(() => {
    if (!showDuplicates) return;
    void loadDuplicateGroups(true);
  }, [showDuplicates]);

  // No speculative checksum scans at startup or while resuming the app.
  // The Duplicados screen and explicit ANALIZAR buttons still work normally.

  useEffect(() => {
    if (!trashViewerKey || window.history.state?.hnTrashViewerKey === trashViewerKey) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnTrashViewerKey: trashViewerKey },
      '',
      window.location.href,
    );
  }, [trashViewerKey]);

  useEffect(() => {
    if (!trashSelectedKeys.length || window.history.state?.hnTrashSelection === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnTrashSelection: true },
      '',
      window.location.href,
    );
  }, [trashSelectedKeys.length]);

  useEffect(() => {
    if (!showTrashViewMenu || window.history.state?.hnTrashViewMenu === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnTrashViewMenu: true },
      '',
      window.location.href,
    );
  }, [showTrashViewMenu]);

  useEffect(() => {
    if (!trashDeleteKeys?.length || window.history.state?.hnTrashDelete === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnTrashDelete: true },
      '',
      window.location.href,
    );
  }, [trashDeleteKeys?.length]);

  useEffect(() => {
    if (!showAiPanel || window.history.state?.hnAi === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnAi: true },
      '',
      window.location.href,
    );
  }, [showAiPanel]);

  // Android's native Back gesture returns from semantic search to the AI hub.
  // The semantic layer must have its own history entry, just like other panels.
  useEffect(() => {
    if (!showAiPanel || !showSemanticSearch || window.history.state?.hnSemantic === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnAi: true, hnSemantic: true },
      '',
      window.location.href,
    );
  }, [showAiPanel, showSemanticSearch]);

  useEffect(() => {
    if (!showAiPanel || !aiExpandedModule || window.history.state?.hnAiModule === aiExpandedModule) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnAi: true, hnAiModule: aiExpandedModule },
      '',
      window.location.href,
    );
  }, [showAiPanel, aiExpandedModule]);

  useEffect(() => {
    if (!aiReviewDetail || window.history.state?.hnAiReview === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnAiReview: true },
      '',
      window.location.href,
    );
  }, [aiReviewDetail?.id, aiReviewDetail?.kind]);

  useEffect(() => {
    if (!aiReviewSelectedKeys.length) return;
    const validKeys = new Set(mediaItems.map((item) => item.key));
    setAiReviewSelectedKeys((current) => current.filter((key) => validKeys.has(key)));
  }, [mediaItems]);

  // A changed library invalidates the previous per-card "up to date" message.
  // Keep cached fingerprints, but don't claim newly added media were reviewed.
  useEffect(() => {
    setAiModuleMessages((current) => current.similar || current.quality
      ? { similar: '', quality: '' }
      : current);
  }, [mediaItems]);

  useEffect(() => {
    let cancelled = false;
    let debounceTimer: number | null = null;
    if (!mediaItems.length) {
      setAiSimilarGroups((current) => current.length ? [] : current);
      return () => { cancelled = true; };
    }

    // The queue already patched only the affected cards. Avoid spawning
    // multiple expensive similarity workers during rapid-fire deletions.
    if (mediaTrashJobsRef.current > 0) return () => { cancelled = true; };

    debounceTimer = window.setTimeout(() => {
      void buildAiSimilarGroupsInBackground(
        mediaItems,
        aiFingerprintRef.current,
      ).then((groups) => {
        if (!cancelled && mediaTrashJobsRef.current === 0) {
          setAiSimilarGroups(groups);
        }
      });
    }, 420);

    return () => {
      cancelled = true;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    };
  }, [mediaItems, aiSimilarRefreshTick]);

  // Opening Centro IA never starts a costly duplicate checksum scan.

  // Similares y Calidad are now strictly opt-in. Preserve cached results,
  // existing explicit analysis buttons, and the full "Analizar todo" action.
  // Never download thumbnails on a foreground timer or during gallery browsing.

  useEffect(() => {
    if (!showCreateFolder || window.history.state?.hnCreateFolder === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnCreateFolder: true },
      '',
      window.location.href,
    );
  }, [showCreateFolder]);

  useEffect(() => {
    if (!showInstallHelp || window.history.state?.hnInstallHelp === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnInstallHelp: true },
      '',
      window.location.href,
    );
  }, [showInstallHelp]);

  useEffect(() => {
    if (!selectedMedia || window.history.state?.hnMediaDetailsKey === selectedMedia.key) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnMediaDetailsKey: selectedMedia.key },
      '',
      window.location.href,
    );
  }, [selectedMedia?.key]);

  useEffect(() => {
    if (!folderAction || window.history.state?.hnFolderActionKey === folderAction.key) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnFolderActionKey: folderAction.key },
      '',
      window.location.href,
    );
  }, [folderAction?.key]);

  useEffect(() => {
    if (!showMoveMedia || window.history.state?.hnMoveMedia === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnMoveMedia: true },
      '',
      window.location.href,
    );
  }, [showMoveMedia]);

  useEffect(() => {
    if (!deleteMediaKeys?.length || window.history.state?.hnDeleteConfirm === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnDeleteConfirm: true },
      '',
      window.location.href,
    );
  }, [deleteMediaKeys?.length]);

  useEffect(() => {
    if (!selectedMediaKeys.length || window.history.state?.hnSelection === true) return;

    const currentState = (window.history.state ?? {}) as Record<string, unknown>;
    if (currentState.hnPlus === true && !showPlusMenu) {
      window.history.replaceState(
        {
          ...currentState,
          hnPlus: false,
        },
        '',
        window.location.href,
      );
    }

    window.history.pushState(
      {
        ...(window.history.state ?? {}),
        hnSelection: true,
        hnPlus: false,
      },
      '',
      window.location.href,
    );
  }, [selectedMediaKeys.length, showPlusMenu]);

  useEffect(() => {
    if (!showPlusMenu || window.history.state?.hnPlus === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnPlus: true },
      '',
      window.location.href,
    );
  }, [showPlusMenu]);

  useEffect(() => {
    if (!showGallerySearch || window.history.state?.hnSearch === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnSearch: true },
      '',
      window.location.href,
    );
  }, [showGallerySearch]);

  useEffect(() => {
    if (!showGalleryMenu || window.history.state?.hnGalleryMenu === true) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), hnGalleryMenu: true },
      '',
      window.location.href,
    );
  }, [showGalleryMenu]);

  useEffect(() => {
    let lastReported = '';
    const readNativeDiagnostic = () => {
      try {
        if (!window.HavanaNativeDiagnostics?.isAvailable?.()) return;
        const report = window.HavanaNativeDiagnostics.getReport?.().trim();
        if (report && report !== lastReported) recordDiagnosticAction('nativeVideoError');
        lastReported = report || '';
        setNativeVideoDiagnostic(report || null);
      } catch {
        // Diagnostics are best-effort and must never block the app.
      }
    };

    readNativeDiagnostic();
    window.addEventListener('hn-native-diagnostics', readNativeDiagnostic);

    return () => {
      window.removeEventListener('hn-native-diagnostics', readNativeDiagnostic);
    };
  }, []);

  useEffect(() => {
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };

    const handleInstalled = () => {
      setInstallPrompt(null);
      setIsInstalled(true);
      setShowInstallHelp(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);

    void (async () => {
      // Render the already verified phone catalog IMMEDIATELY, whether
      // Android reports Wi-Fi or not. Authentication is then checked silently.
      // Nothing here downloads photos or turns on offline storage for opt-outs.
      const previous = await loadOfflineCatalogVersion<
        OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>
      >().catch(() => null);
      const cached = previous?.data;
      if (cached) {
        liveCatalogRef.current = previous;
        // The verified offline snapshot only exists for explicit opt-in.
        // Load the existing setting before first gallery render, so cached
        // images are considered immediately after online authentication.
        const existingOfflinePrefs = await offlineSettings().catch(() => null);
        if (existingOfflinePrefs) setOfflinePrefs(existingOfflinePrefs);
        // Withhold online thumbnail requests while restoring an existing
        // offline catalog; the server still must confirm session/canonical
        // catalog before a local-first image can be exposed.
        if (navigator.onLine) setAwaitingOnlineSession(true);
        setAuth({ configured: true, authenticated: true });
        setOfflineMode(!navigator.onLine);
        setGoogleStatus(cached.google);
        setGoogleAccounts(cached.accounts);
        setFolders(cached.folders);
        setMediaItems(cached.items);
        if (!navigator.onLine) return;
      }
      try {
        const controller = new AbortController();
        const timeout = window.setTimeout(()=>controller.abort(), 9000);
        let status: AuthStatus;
        try {
          const response = await fetch('/api/auth/status', {
            credentials: 'same-origin', signal: controller.signal,
          });
          if (!response.ok) throw Error('session_check_failed');
          status = await response.json() as AuthStatus;
        } finally { window.clearTimeout(timeout); }

        if (status.authenticated) {
          setAuth(status);
          try { await loadPrivateData(); }
          finally { setAwaitingOnlineSession(false); }
          return;
        }

        if (window.HavanaNativeUploads?.isAvailable?.()) {
          const token = window.localStorage.getItem('hn_trusted_device_token');

          if (token) {
            const trustedResponse = await fetch('/api/auth/device', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ token }),
            });

            if (trustedResponse.ok) {
              const trusted = await trustedResponse.json() as {
                ok: boolean;
                deviceToken?: string;
              };

              if (trusted.deviceToken) {
                window.localStorage.setItem('hn_trusted_device_token', trusted.deviceToken);
              }

              setAuth({ configured: true, authenticated: true });
              try { await loadPrivateData(); }
              finally { setAwaitingOnlineSession(false); }
              return;
            }

            window.localStorage.removeItem('hn_trusted_device_token');
          }
        }

        setOnlineCatalogVerified(null);
        clearThumbnailManifest();
        setAwaitingOnlineSession(false);
        setAuth(status);
      } catch {
        setAwaitingOnlineSession(false);
        // Offline access is explicit opt-in on this device. Never override an
        // authoritative unauthenticated server response with a local snapshot.
        try {
          const cached = await loadOfflineCatalog<OfflineSnapshot<FolderRecord, MediaRecord, GoogleAccount, GoogleStatus>>();
          if (cached) {
            setAuth({configured: true, authenticated: true});
            setOfflineMode(true);
            setGoogleStatus(cached.google);
            setGoogleAccounts(cached.accounts);
            setFolders(cached.folders);
            setMediaItems(cached.items);
            return;
          }
        } catch { /* Offline storage may not be available. */ }
        setAuth({ configured: true, authenticated: false });
      }
    })();

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, [loadPrivateData]);

  useEffect(() => {
    try {
      window.localStorage.removeItem('hn_current_folder');
    } catch {
      // Old persisted folder state is optional and can be ignored.
    }
  }, []);

  useEffect(() => {
    if (
      currentFolderKey &&
      folders.length > 0 &&
      !folders.some((folder) => folder.key === currentFolderKey)
    ) {
      setCurrentFolderKey(null);
    }
  }, [folders, currentFolderKey]);

  useEffect(() => {
    setSelectedMediaKeys([]);
    setShowMoveMedia(false);
    setActionMedia(null);

    if (mediaLongPressTimerRef.current !== null) {
      window.clearTimeout(mediaLongPressTimerRef.current);
      mediaLongPressTimerRef.current = null;
    }
    mediaLongPressStartRef.current = null;
    suppressMediaClickRef.current = null;

    if (folderLongPressTimerRef.current !== null) {
      window.clearTimeout(folderLongPressTimerRef.current);
      folderLongPressTimerRef.current = null;
    }
    folderLongPressStartRef.current = null;
    suppressFolderClickRef.current = null;
    setFolderAction(null);
    setFolderActionMode('details');
  }, [currentFolderKey]);

  useEffect(() => {
    if (!showStorageInfo) return;
    void loadTrashItems();
  }, [showStorageInfo, loadTrashItems]);

  useEffect(() => {
    if (!auth?.authenticated || !googleAccounts.length) return;

    void refreshStorageQuotas();

    const handleQuotaVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshStorageQuotas();
      }
    };

    document.addEventListener('visibilitychange', handleQuotaVisibility);
    return () => document.removeEventListener('visibilitychange', handleQuotaVisibility);
  }, [auth?.authenticated, googleAccounts.length, refreshStorageQuotas]);

  useEffect(() => {
    if (!window.HavanaNativeUploads?.isAvailable?.()) return;

    const readNativeStatus = () => {
      try {
        const raw = window.HavanaNativeUploads?.getStatus?.();
        if (!raw) return;
        const status = JSON.parse(raw) as NativeUploadStatus;
        const previous = nativeUploadProgressRef.current;

        setNativeUploadStatus((old) =>
          old && old.current === status.current
          && old.percent === status.percent
          && old.text === status.text
          && old.workerState === status.workerState
          && old.sentBytes === status.sentBytes
          && old.completed === status.completed
          && old.error === status.error ? old : status);

        // The native worker registers each file as soon as that file finishes.
        // Refresh the gallery when the worker advances to the next file so
        // completed photos/videos appear without leaving the current folder.
        const advancedToNextFile = status.active
          && status.current > 1
          && (previous === null || status.current > previous.current);
        // First poll after reopening can report an OLD completed native batch.
        // Establish that status as a baseline, never count it as a fresh upload
        // or launch a second catalog refresh beside the startup auth refresh.
        const batchJustCompleted = status.completed
          && previous !== null && previous.completed !== true;
        if (batchJustCompleted) {
          recordDiagnosticAction(status.error ? 'uploadNativeError' : 'uploadNativeDone');
          if (status.error) recordDiagnosticIssue('Subida Android', 'Error Android');
        }

        nativeUploadProgressRef.current = {
          current: status.current,
          completed: Boolean(status.completed),
        };

        if (advancedToNextFile || batchJustCompleted) {
          void loadPrivateData();
        }
      } catch {
        // Native status is best-effort; the web app continues to work without it.
      }
    };

    readNativeStatus();
    const timer = window.setInterval(readNativeStatus, 1000);

    const handleNativeStatus = () => {
      readNativeStatus();
    };

    // Android can dispatch duplicate visible events on a single resume.
    // Suppress only a duplicate event within 2 seconds; all explicit,
    // upload-completion, login and remote-operation catalog reads remain intact.
    let lastVisibleCatalogRefreshAt = 0;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        readNativeStatus();
        const now = Date.now();
        if (now - lastVisibleCatalogRefreshAt < 2_000) return;
        lastVisibleCatalogRefreshAt = now;
        void loadPrivateData();
      }
    };

    window.addEventListener('hn-native-upload-status', handleNativeStatus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('hn-native-upload-status', handleNativeStatus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [loadPrivateData]);

  // Only recompute and sort quality flags when their source data changes,
  // never for every button press, panel transition or progress message.
  const aiQualityItems = useMemo(
    () => buildAiQualityItems(mediaItems, aiFingerprints),
    [mediaItems, aiFingerprints],
  );
  // Review hints reuse current local metrics and do not re-sort on ordinary
  // photo swipes, progress updates or other unrelated React renders.
  const aiSimilarReviewHints = useMemo(() => {
    const hints = new Map<string, ReturnType<typeof suggestSimilarReviewPhoto>>();
    for (const group of aiSimilarGroups.slice(0, 30)) {
      hints.set(group.id, suggestSimilarReviewPhoto(group.items, aiFingerprints));
    }
    return hints;
  }, [aiSimilarGroups, aiFingerprints]);

  const connectedBytes = useMemo(
    () => googleAccounts.reduce((total, account) => total + (account.quotaLimit ?? 0), 0),
    [googleAccounts],
  );

  const usedBytes = useMemo(
    () => googleAccounts.reduce((total, account) => total + (account.quotaUsage ?? 0), 0),
    [googleAccounts],
  );

  const availableBytes = Math.max(0, connectedBytes - usedBytes);
  const trashBytes = useMemo(
    () => trashItems.reduce((total, item) => total + item.size, 0),
    [trashItems],
  );
  const trashDeleteBytes = useMemo(() => {
    if (!trashDeleteKeys?.length) return 0;
    const keys = new Set(trashDeleteKeys);
    return trashItems.reduce(
      (total, item) => total + (keys.has(item.key) ? item.size : 0),
      0,
    );
  }, [trashItems, trashDeleteKeys]);
  const trashViewerItem = trashViewerKey
    ? trashItems.find((item) => item.key === trashViewerKey) ?? null
    : null;
  // Existing Smart Offline Sync opt-in controls whether the very same copies
  // can be used for faster thumbnails while online. Videos keep their path.
  const thumbnailLocalMode: LocalThumbnailPermission = !auth?.authenticated
    ? null : offlineMode
      ? (offlinePrefs?.enabled ? 'offline' : null)
      : awaitingOnlineSession ? 'pending'
        : onlineCatalogVerified && offlinePrefs?.enabled ? 'online' : null;

  const currentFolder = useMemo(
    () => folders.find((folder) => folder.key === currentFolderKey) ?? null,
    [folders, currentFolderKey],
  );
  const childFolders = useMemo(
    () => folders
      .filter((folder) => folder.parentKey === currentFolderKey)
      .sort(compareFolderDisplayOrder),
    [folders, currentFolderKey],
  );
  const visibleMedia = useMemo(
    () => mediaItems.filter((item) => (item.folderKey ?? null) === currentFolderKey),
    [mediaItems, currentFolderKey],
  );

  // Calculate at most four cover thumbnails per album, once per catalog change.
  // Parents containing only subalbums borrow photos from descendants. The
  // original direct-photo cover order, counters and folder structure stay intact.
  const albumCoverIndex = useMemo(() => {
    const parentByKey = new Map(folders.map((folder) => [folder.key, folder.parentKey] as const));
    const directCovers = new Map<string, MediaRecord[]>();
    const descendantCovers = new Map<string, MediaRecord[]>();
    const directCounts = new Map<string, number>();
    const childCounts = new Map<string, number>();

    for (const folder of folders) {
      if (!folder.parentKey) continue;
      childCounts.set(folder.parentKey, (childCounts.get(folder.parentKey) ?? 0) + 1);
    }

    const addCover = (covers: Map<string, MediaRecord[]>, key: string, item: MediaRecord) => {
      let top = covers.get(key);
      if (!top) {
        covers.set(key, [item]);
        return;
      }
      const position = top.findIndex((existing) => existing.uploadedAt.localeCompare(item.uploadedAt) < 0);
      if (position < 0) {
        if (top.length < 4) top.push(item);
      } else {
        top.splice(position, 0, item);
        if (top.length > 4) top.pop();
      }
    };

    for (const item of mediaItems) {
      if (!item.folderKey) continue;
      directCounts.set(item.folderKey, (directCounts.get(item.folderKey) ?? 0) + 1);
      // Audio is counted as a file but cannot become an image album cover.
      if (!item.mimeType.startsWith('audio/')) addCover(directCovers, item.folderKey, item);

      // Use the existing in-memory catalog; never fetch images or traverse
      // folders during each render. Guard malformed parent cycles.
      const seen = new Set<string>([item.folderKey]);
      let ancestor = parentByKey.get(item.folderKey);
      while (ancestor && !seen.has(ancestor)) {
        if (!item.mimeType.startsWith('audio/')) addCover(descendantCovers, ancestor, item);
        seen.add(ancestor);
        ancestor = parentByKey.get(ancestor);
      }
    }

    return { directCovers, descendantCovers, directCounts, childCounts };
  }, [folders, mediaItems]);
  const normalizedSearch = gallerySearch.trim().toLocaleLowerCase();
  const baseShownFolders = normalizedSearch
    ? childFolders.filter((folder) => folder.name.toLocaleLowerCase().includes(normalizedSearch))
    : childFolders;
  const shownFolders = !normalizedSearch && folderDragOrder
    ? folderDragOrder
        .map((key) => childFolders.find((folder) => folder.key === key))
        .filter((folder): folder is FolderRecord => Boolean(folder))
    : baseShownFolders;
  const shownMedia = normalizedSearch
    ? visibleMedia.filter((item) => item.name.toLocaleLowerCase().includes(normalizedSearch))
    : visibleMedia;

  // Render only visible media rows in large, folder-free albums. The fallback
  // deliberately keeps the original DOM during any drag operation.
  const galleryGridKey = `${currentFolderKey || 'root'}:${viewDensity}:${normalizedSearch}`;
  const virtualizeGalleryGrid = Boolean(
    currentFolderKey && !shownFolders.length && shownMedia.length >= 180 &&
    !mediaDragVisual && !folderDragVisual
  );
  const approximateColumns = viewDensity === 0 ? 1 : viewDensity === 1 ? 3
    : viewDensity === 2 ? (window.innerWidth > 600 ? 6 : 4)
      : (window.innerWidth > 600 ? 8 : 5);
  const gridLayout = virtualizeGalleryGrid && galleryGridWindow?.key === galleryGridKey
    ? galleryGridWindow : null;
  const gridColumns = gridLayout?.columns || approximateColumns;
  const gridRowCount = Math.ceil(shownMedia.length / gridColumns);
  const gridStartRow = virtualizeGalleryGrid
    ? Math.min(Math.max(0, gridRowCount - 1), gridLayout?.startRow ?? 0)
    : 0;
  const gridEndRow = virtualizeGalleryGrid
    ? Math.min(gridRowCount, Math.max(gridStartRow + 1,
      gridLayout?.endRow ?? Math.min(gridRowCount, Math.ceil(96 / gridColumns))))
    : gridRowCount;
  const gridStride = gridLayout?.stride || (
    viewDensity === 0 ? 80 : Math.max(40, window.innerWidth / gridColumns)
  );
  const gridGap = gridLayout?.gap || 0;
  const galleryRenderMedia = virtualizeGalleryGrid
    ? shownMedia.slice(gridStartRow * gridColumns, Math.min(shownMedia.length, gridEndRow * gridColumns))
    : shownMedia;
  const galleryTopSpacer = gridStartRow ? Math.max(0, gridStartRow * gridStride - gridGap) : 0;
  const galleryBottomSpacer = gridEndRow < gridRowCount
    ? Math.max(0, (gridRowCount - gridEndRow) * gridStride - gridGap) : 0;

  useLayoutEffect(() => {
    if (!virtualizeGalleryGrid) {
      galleryGridMetricsRef.current = null;
      return;
    }
    const grid = galleryGridRef.current;
    if (!grid) return;
    let disposed = false;
    let pendingFrame: number | null = null;

    const measureAndUpdate = (refresh = false) => {
      if (disposed) return;
      let metrics = galleryGridMetricsRef.current;
      if (refresh || !metrics || metrics.key !== galleryGridKey) {
        const style = window.getComputedStyle(grid);
        const columns = Math.max(1, style.gridTemplateColumns.trim().split(/\s+/).length);
        const gap = Number.parseFloat(style.rowGap) || 0;
        const firstTile = grid.querySelector<HTMLElement>('.mediaTile');
        if (!firstTile) return;
        const height = firstTile.getBoundingClientRect().height;
        if (height < 1) return;
        metrics = { key: galleryGridKey, columns, stride: height + gap, gap };
        galleryGridMetricsRef.current = metrics;
      }
      const bounds = grid.getBoundingClientRect();
      const rows = Math.ceil(shownMedia.length / metrics.columns);
      // Group rows into blocks of four: fewer full React re-renders
      // during a fast vertical flick while keeping generous overscan.
      const firstVisibleRow = Math.max(0, Math.floor(-bounds.top / metrics.stride));
      const startRow = Math.max(0, Math.min(rows - 1,
        Math.floor(Math.max(0, firstVisibleRow - 8) / 4) * 4));
      const lastVisibleRow = Math.ceil((window.innerHeight - bounds.top) / metrics.stride);
      const endRow = Math.min(rows, Math.max(startRow + 16,
        Math.ceil((lastVisibleRow + 10) / 4) * 4));
      setGalleryGridWindow((previous) => (
        previous?.key === galleryGridKey &&
        previous.startRow === startRow && previous.endRow === endRow &&
        previous.columns === metrics!.columns &&
        Math.abs(previous.stride - metrics!.stride) < 0.5
          ? previous
          : { startRow, endRow, ...metrics! }
      ));
    };

    const onScroll = () => {
      if (pendingFrame !== null) return;
      pendingFrame = window.requestAnimationFrame(() => {
        pendingFrame = null;
        measureAndUpdate();
      });
    };
    const onResize = () => {
      galleryGridMetricsRef.current = null;
      measureAndUpdate(true);
    };
    measureAndUpdate(true);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      disposed = true;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (pendingFrame !== null) window.cancelAnimationFrame(pendingFrame);
    };
  }, [galleryGridKey, virtualizeGalleryGrid, shownMedia.length]);
  const recentMedia = useMemo(
    () => [...mediaItems].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)).slice(0, 8),
    [mediaItems],
  );
  const viewerMedia = viewerIndex !== null ? (visibleMedia[viewerIndex] ?? null) : null;
  // Counts actual viewer transitions, independent of which tile opened it.
  useEffect(() => {
    if (!viewerMedia) return;
    recordDiagnosticAction(viewerMedia.mimeType.startsWith('video/') ? 'openVideoWeb' : 'openPhoto');
  }, [viewerMedia?.key]);
  const viewerWindowCenter = viewerIndex === null ? 0 : (viewerWindowAnchor ?? viewerIndex);
  const viewerWindowStart = Math.max(0, viewerWindowCenter - 4);
  const viewerWindowEnd = Math.min(visibleMedia.length, viewerWindowCenter + 5);

  useEffect(() => {
    if (viewerIndex === null) {
      setViewerWindowAnchor(null);
      return;
    }
    setViewerControlsVisible(true);
    setViewerPhotoZoom(1);
  }, [viewerIndex]);

  useEffect(() => {
    if (!viewerMedia?.mimeType.startsWith('video/')) return;

    if (!viewerPlaying) {
      setViewerControlsVisible(true);
      return;
    }

    const timer = window.setTimeout(() => {
      setViewerControlsVisible(false);
    }, 1700);

    return () => window.clearTimeout(timer);
  }, [viewerPlaying, viewerMedia?.key]);

  // The virtual viewer already mounts the preceding and next thumbnail.
  // Avoid creating two more detached Image objects on every slide change.

  useEffect(() => {
    if (viewerIndex === null || !viewerNeedsPositionRef.current) return;

    const frame = window.requestAnimationFrame(() => {
      const carousel = viewerCarouselRef.current;
      if (!carousel || !carousel.clientWidth) return;

      viewerSettledIndexRef.current = viewerIndex;
      carousel.scrollTo({
        left: viewerIndex * carousel.clientWidth,
        behavior: 'auto',
      });

      window.requestAnimationFrame(() => {
        viewerNeedsPositionRef.current = false;
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [viewerIndex]);

  useEffect(() => {
    if (!viewerMedia) return;

    if (window.history.state?.hnViewer !== true) {
      window.history.pushState(
        { ...(window.history.state ?? {}), hnViewer: true },
        '',
        window.location.href,
      );
    }

    const handleViewerBack = () => {
      Object.values(viewerVideoRefs.current).forEach((video) => video?.pause());
      setViewerIndex(null);
      setViewerPlaying(false);
      setViewerTime(0);
      setViewerDuration(0);
      setViewerControlsVisible(true);
      setViewerPhotoZoom(1);
      viewerSettledIndexRef.current = null;
      if (viewerScrollTimerRef.current !== null) {
        window.clearTimeout(viewerScrollTimerRef.current);
        viewerScrollTimerRef.current = null;
      }
    };

    window.addEventListener('popstate', handleViewerBack);
    return () => window.removeEventListener('popstate', handleViewerBack);
  }, [viewerMedia?.key]);

  const oauthParams = new URLSearchParams(window.location.search);
  const oauthMessage = oauthParams.get('google');
  const oauthAccountId = oauthParams.get('accountId');

  async function login(event: FormEvent) {
    event.preventDefault();
    setLoginError('');

    const response = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password }),
    });

    const data = await response.json().catch(() => ({})) as {
      error?: string;
      deviceToken?: string;
    };

    if (!response.ok) {
      setLoginError(
        data.error === 'too_many_attempts'
          ? 'Demasiados intentos. Intenta de nuevo en unos minutos.'
          : 'Contraseña incorrecta.',
      );
      return;
    }

    if (window.HavanaNativeUploads?.isAvailable?.() && data.deviceToken) {
      try {
        window.localStorage.setItem('hn_trusted_device_token', data.deviceToken);
      } catch {
        // La sesión normal sigue funcionando aunque el almacenamiento local falle.
      }
    }

    setPassword('');
    setAuth({ configured: true, authenticated: true });
    await loadPrivateData();
  }

  async function installApp() {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') setInstallPrompt(null);
      return;
    }
    setShowInstallHelp(true);
  }

  async function createFolder(event: FormEvent) {
    event.preventDefault();
    if (denyOfflineWrite()) return;
    const name = newFolderName.trim();
    if (!name || creatingFolder) return;

    setCreatingFolder(true);

    try {
      const response = await fetch('/api/folders', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          parentKey: currentFolderKey,
        }),
      });

      if (!response.ok) throw new Error('No se pudo crear la carpeta.');

      const data = await response.json() as { folder: FolderRecord };
      setFolders((current) => [...current, data.folder]);
      setNewFolderName('');
      setShowCreateFolder(false);
      clearCurrentHistoryFlag('hnCreateFolder');
      hidePlusMenuWithoutNavigation();
    } catch {
      setUploadMessage('No se pudo crear la carpeta.');
    } finally {
      setCreatingFolder(false);
    }
  }

  async function uploadFiles(files: File[]) {
    if (denyOfflineWrite()) return;
    if (!files.length || uploading) return;

    if (!googleAccounts.length) {
      setShowStorageInfo(true);
      return;
    }

    recordDiagnosticAction('uploadWebStart');
    setUploading(true);
    hidePlusMenuWithoutNavigation();
    setUploadMessage('');

    const MiB = 1024 * 1024;
    const minChunkSize = 1 * MiB;
    const maxChunkSize = 8 * MiB;
    const progress = new Map<number, number>();
    const totalUploadBytes = files.reduce((sum, file) => sum + file.size, 0);
    let completed = 0;

    const updateOverallProgress = (index: number, uploadedBytes: number, retrying = false) => {
      const safeBytes = Math.max(0, Math.min(files[index]?.size ?? 0, uploadedBytes));
      progress.set(index, safeBytes);

      const sentBytes = files.reduce(
        (sum, _file, fileIndex) => sum + (progress.get(fileIndex) ?? 0),
        0,
      );
      const totalPercent = totalUploadBytes > 0
        ? Math.round((sentBytes / totalUploadBytes) * 100)
        : 0;
      const bytesText = `${formatFileSize(sentBytes)} de ${formatFileSize(totalUploadBytes)}`;

      setUploadMessage(
        retrying
          ? `Reintentando · ${bytesText} · ${totalPercent}%`
          : `Subiendo ${Math.min(files.length, completed + 1)} de ${files.length} · ${bytesText} · ${totalPercent}%`,
      );
    };

    const uploadOne = async (file: File, index: number) => {
      updateOverallProgress(index, 0);

      const sessionResponse = await fetch('/api/google/upload/session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: file.name,
          size: file.size,
          type: resolvedUploadMimeType(file.name, file.type),
          folderKey: currentFolderKey,
          eventName: currentFolder?.name || 'RAÍZ',
        }),
      });

      if (!sessionResponse.ok) {
        if (sessionResponse.status === 413) {
          throw new Error('No hay suficiente espacio libre en las cuentas conectadas.');
        }
        throw new Error('No se pudo preparar la subida.');
      }

      const session = await sessionResponse.json() as {
        uploadKey: string;
        chunkSize: number;
        account: {
          id: string;
          email: string;
          displayName: string;
        };
      };

      let uploaded: {
        id?: string;
        name?: string;
        size?: string;
        mimeType?: string;
      } | null = null;
      let registeredFromUpload: MediaRecord | null = null;

      let offset = 0;
      let chunkSize = Math.min(
        maxChunkSize,
        Math.max(minChunkSize, session.chunkSize || 4 * MiB),
      );

      while (offset < file.size) {
        const end = Math.min(file.size, offset + chunkSize);
        const chunk = file.slice(offset, end);

        let chunkResponse: Response | null = null;
        let lastError: unknown = null;
        const chunkStarted = performance.now();
        let attemptsUsed = 0;

        for (let attempt = 0; attempt < 4; attempt += 1) {
          attemptsUsed = attempt + 1;
          const controller = new AbortController();
          const timeout = window.setTimeout(() => controller.abort(), 60_000);

          try {
            if (attempt > 0) {
              updateOverallProgress(
                index,
                offset,
                true,
              );
            }

            chunkResponse = await fetch('/api/google/upload/chunk', {
              method: 'POST',
              credentials: 'same-origin',
              signal: controller.signal,
              headers: {
                'content-type': 'application/octet-stream',
                'x-upload-key': session.uploadKey,
                'x-upload-start': String(offset),
              },
              body: chunk,
            });

            if (chunkResponse.ok) break;
            lastError = new Error(`HTTP ${chunkResponse.status}`);
          } catch (error) {
            lastError = error instanceof DOMException && error.name === 'AbortError'
              ? new Error('La conexión tardó demasiado.')
              : error;
          } finally {
            window.clearTimeout(timeout);
          }

          await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
        }

        if (!chunkResponse || !chunkResponse.ok) {
          throw lastError instanceof Error
            ? lastError
            : new Error(`No se pudo subir ${file.name}.`);
        }

        const chunkResult = await chunkResponse.json() as {
          complete: boolean;
          nextOffset?: number;
          file?: {
            id?: string;
            name?: string;
            size?: string;
            mimeType?: string;
          };
          item?: MediaRecord;
        };

        if (chunkResult.complete) {
          uploaded = chunkResult.file ?? null;
          registeredFromUpload = chunkResult.item ?? null;
          progress.set(index, file.size);
          break;
        }

        offset = chunkResult.nextOffset ?? end;
        const elapsed = performance.now() - chunkStarted;

        // Ajuste automático: conexión rápida = bloques mayores; lenta/inestable = bloques menores.
        if (attemptsUsed === 1 && elapsed < 1800 && chunkSize < maxChunkSize) {
          chunkSize = Math.min(maxChunkSize, chunkSize * 2);
        } else if ((attemptsUsed > 1 || elapsed > 7000) && chunkSize > minChunkSize) {
          chunkSize = Math.max(minChunkSize, Math.floor(chunkSize / 2));
        }

        updateOverallProgress(
          index,
          Math.min(file.size, offset),
        );
      }

      if (!uploaded?.id) {
        throw new Error('Google Drive no devolvió el identificador del archivo.');
      }

      let registered: { item: MediaRecord } | null = registeredFromUpload
        ? { item: registeredFromUpload }
        : null;

      if (!registered) {
        const registerPayload = {
          remoteId: uploaded.id,
          accountId: session.account.id,
          accountEmail: session.account.email,
          name: uploaded.name || file.name,
          size: Number(uploaded.size ?? file.size),
          mimeType: resolvedUploadMimeType(file.name, uploaded.mimeType || file.type),
          eventName: currentFolder?.name || 'RAÍZ',
          folderKey: currentFolderKey,
        };

        for (let attempt = 0; attempt < 4; attempt += 1) {
          const registerResponse = await fetch('/api/media/register', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(registerPayload),
          }).catch(() => null);

          if (registerResponse?.ok) {
            registered = await registerResponse.json() as { item: MediaRecord };
            break;
          }

          if (attempt < 3) {
            updateOverallProgress(index, file.size, true);
            await new Promise((resolve) => window.setTimeout(resolve, 500 * (attempt + 1)));
          }
        }
      }

      if (!registered) {
        throw new Error(
          `${file.name} ya está guardado; HAVANA NICE CLOUD conservará la sesión para finalizar el registro.`,
        );
      }
      setMediaItems((current) => [
        registered.item,
        ...current.filter((item) => item.key !== registered.item.key),
      ]);

      completed += 1;
      progress.set(index, file.size);
      updateOverallProgress(index, file.size);

      void fetch('/api/google/accounts/refresh', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: session.account.id }),
      }).then(async (response) => {
        if (!response.ok) return;
        const data = await response.json() as { accounts: GoogleAccount[] };
        setGoogleAccounts(data.accounts);
      }).catch(() => undefined);
    };

    try {
      const allImages = files.every((file) => file.type.startsWith('image/'));
      const concurrency = Math.min(files.length, allImages ? 3 : 2);
      let nextIndex = 0;

      const worker = async () => {
        while (nextIndex < files.length) {
          const index = nextIndex;
          nextIndex += 1;
          await uploadOne(files[index], index);
        }
      };

      await Promise.all(
        Array.from({ length: concurrency }, () => worker()),
      );

      setUploadMessage(
        `${files.length} archivo${files.length === 1 ? '' : 's'} subido${files.length === 1 ? '' : 's'}.`,
      );
      recordDiagnosticAction('uploadWebDone');
      void loadPrivateData();
    } catch (error) {
      recordDiagnosticAction('uploadWebError');
      setUploadMessage(error instanceof Error ? error.message : 'La subida falló.');
    } finally {
      setUploading(false);
    }
  }

  const viewModeClass = ['view-list', 'view-large', 'view-medium', 'view-small'][viewDensity];

  function touchDistance(touches: ReactTouchEvent<HTMLDivElement>['touches']) {
    const first = touches.item(0);
    const second = touches.item(1);
    if (!first || !second) return null;
    return Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
  }

  function handleGalleryTouchStart(event: ReactTouchEvent<HTMLDivElement>) {
    if (event.touches.length !== 2) return;
    pinchDistanceRef.current = touchDistance(event.touches);
  }

  function handleGalleryTouchMove(event: ReactTouchEvent<HTMLDivElement>) {
    if (event.touches.length !== 2 || pinchDistanceRef.current === null) return;

    const distance = touchDistance(event.touches);
    if (distance === null || distance <= 0) return;

    event.preventDefault();
    const ratio = distance / pinchDistanceRef.current;

    if (ratio > 1.18) {
      setViewDensity((current) => Math.max(0, current - 1) as 0 | 1 | 2 | 3);
      pinchDistanceRef.current = distance;
    } else if (ratio < 0.84) {
      setViewDensity((current) => Math.min(3, current + 1) as 0 | 1 | 2 | 3);
      pinchDistanceRef.current = distance;
    }
  }

  function handleGalleryTouchEnd(event: ReactTouchEvent<HTMLDivElement>) {
    if (event.touches.length < 2) {
      pinchDistanceRef.current = null;
    }
  }

  function toggleMediaSelection(key: string) {
    setSelectedMediaKeys((current) => (
      current.includes(key)
        ? current.filter((entry) => entry !== key)
        : [...current, key]
    ));
    setActionMedia(null);
  }

  function clearMediaLongPress() {
    if (mediaLongPressTimerRef.current !== null) {
      window.clearTimeout(mediaLongPressTimerRef.current);
      mediaLongPressTimerRef.current = null;
    }
    mediaLongPressStartRef.current = null;
  }

  function resetMediaDrag() {
    clearMediaLongPress();

    const drag = mediaDragRef.current;
    if (drag) {
      try {
        if (drag.element.hasPointerCapture?.(drag.pointerId)) {
          drag.element.releasePointerCapture(drag.pointerId);
        }
      } catch {
        // Pointer capture is best-effort in Android WebView.
      }
    }

    if (mediaDragFrameRef.current !== null) {
      window.cancelAnimationFrame(mediaDragFrameRef.current);
      mediaDragFrameRef.current = null;
    }

    mediaDragPendingPointRef.current = null;
    mediaDragRef.current = null;
    setMediaDragVisual(null);
    document.body.classList.remove('hnMediaDragging');
  }

  function beginMediaLongPress(key: string, event: ReactPointerEvent<HTMLButtonElement>) {
    if (selectedMediaKeys.length > 0 && !selectedMediaKeys.includes(key)) return;

    clearMediaLongPress();
    const element = event.currentTarget;

    mediaLongPressStartRef.current = {
      key,
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
      element,
    };

    mediaLongPressTimerRef.current = window.setTimeout(() => {
      const start = mediaLongPressStartRef.current;
      if (!start || start.key !== key) return;

      const dragKeys = selectedMediaKeys.length > 0
        ? [...selectedMediaKeys]
        : [key];
      const rect = start.element.getBoundingClientRect();

      suppressMediaClickRef.current = key;
      if (!selectedMediaKeys.length) setSelectedMediaKeys([key]);
      setActionMedia(null);

      mediaLongPressTimerRef.current = null;
      mediaLongPressStartRef.current = null;

      mediaDragRef.current = {
        key,
        keys: dragKeys,
        startX: start.x,
        startY: start.y,
        pointerId: start.pointerId,
        element: start.element,
        moved: false,
        targetFolderKey: null,
        targetMediaKey: null,
      };

      setMediaDragVisual({
        keys: dragKeys,
        key,
        x: start.x,
        y: start.y,
        offsetX: start.x - rect.left,
        offsetY: start.y - rect.top,
        width: rect.width,
        height: rect.height,
        targetFolderKey: null,
        targetMediaKey: null,
      });

      document.body.classList.add('hnMediaDragging');

      try {
        start.element.setPointerCapture(start.pointerId);
      } catch {
        // WebView can continue without pointer capture.
      }

      if ('vibrate' in navigator) navigator.vibrate?.(18);
    }, 340);
  }

  function processMediaDragFrame() {
    mediaDragFrameRef.current = null;

    const drag = mediaDragRef.current;
    const point = mediaDragPendingPointRef.current;
    if (!drag || !point) return;

    const ghost = mediaDragGhostRef.current;
    if (ghost) {
      ghost.style.setProperty('--hn-media-drag-x', `${point.x - drag.startX}px`);
      ghost.style.setProperty('--hn-media-drag-y', `${point.y - drag.startY}px`);
    }

    if (point.y < 115) {
      window.scrollBy({ top: -10, behavior: 'auto' });
    } else if (point.y > window.innerHeight - 145) {
      window.scrollBy({ top: 10, behavior: 'auto' });
    }

    const hit = document.elementFromPoint(point.x, point.y);
    const folderTile = hit?.closest?.('[data-folder-key]') as HTMLElement | null;
    const folderKey = folderTile?.dataset.folderKey ?? null;

    if (folderKey) {
      if (drag.targetFolderKey !== folderKey || drag.targetMediaKey !== null) {
        drag.targetFolderKey = folderKey;
        drag.targetMediaKey = null;
        setMediaDragVisual((current) => current ? {
          ...current,
          targetFolderKey: folderKey,
          targetMediaKey: null,
        } : current);
      }
      return;
    }

    const mediaTile = hit?.closest?.('[data-media-key]') as HTMLElement | null;
    const mediaKey = mediaTile?.dataset.mediaKey ?? null;
    const validMediaTarget = mediaKey && !drag.keys.includes(mediaKey)
      ? mediaKey
      : null;

    if (
      drag.targetFolderKey !== null ||
      drag.targetMediaKey !== validMediaTarget
    ) {
      drag.targetFolderKey = null;
      drag.targetMediaKey = validMediaTarget;
      setMediaDragVisual((current) => current ? {
        ...current,
        targetFolderKey: null,
        targetMediaKey: validMediaTarget,
      } : current);
    }
  }

  function trackMediaLongPress(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = mediaDragRef.current;

    if (!drag) {
      const start = mediaLongPressStartRef.current;
      if (!start) return;

      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 20) {
        clearMediaLongPress();
      }
      return;
    }

    if (event.pointerId !== drag.pointerId) return;
    event.preventDefault();

    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 6) {
      drag.moved = true;
    }

    mediaDragPendingPointRef.current = {
      x: event.clientX,
      y: event.clientY,
    };

    if (mediaDragFrameRef.current === null) {
      mediaDragFrameRef.current = window.requestAnimationFrame(processMediaDragFrame);
    }
  }

  async function moveDraggedMedia(keys: string[], folderKey: string) {
    if (!keys.length || movingMedia) return;

    setMovingMedia(true);

    try {
      const response = await fetch('/api/media/move', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ keys, folderKey }),
      });

      const data = await response.json().catch(() => ({})) as {
        items?: MediaRecord[];
        error?: string;
      };

      if (!response.ok || !data.items) {
        throw new Error(data.error || 'No se pudieron mover los archivos.');
      }

      const movedByKey = new Map(data.items.map((item) => [item.key, item]));
      setMediaItems((current) => current.map((item) => movedByKey.get(item.key) ?? item));
      setSelectedMediaKeys([]);
      setShowMoveMedia(false);

      flashGalleryMessage(
        data.items.length === 1
          ? 'Archivo movido.'
          : `${data.items.length} archivos movidos.`,
      );
    } catch (error) {
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudieron mover los archivos.');
    } finally {
      setMovingMedia(false);
    }
  }

  async function groupDraggedMedia(keys: string[], targetKey: string) {
    if (!keys.length || movingMedia) return;

    setMovingMedia(true);

    try {
      const response = await fetch('/api/media/group', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ keys, targetKey }),
      });

      const data = await response.json().catch(() => ({})) as {
        folder?: FolderRecord;
        items?: MediaRecord[];
        error?: string;
      };

      if (!response.ok || !data.folder || !data.items) {
        throw new Error(data.error || 'No se pudo crear la carpeta.');
      }

      const movedByKey = new Map(data.items.map((item) => [item.key, item]));
      setMediaItems((current) => current.map((item) => movedByKey.get(item.key) ?? item));
      setFolders((current) => [...current, data.folder as FolderRecord]);
      setSelectedMediaKeys([]);
      setShowMoveMedia(false);

      setFolderAction(data.folder);
      setFolderActionMode('rename');
      setFolderRename(data.folder.name);
      setShowGalleryMenu(false);
      setShowGallerySearch(false);
      setActionMedia(null);

      flashGalleryMessage('Carpeta creada · ponle un nombre.');
    } catch (error) {
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudo crear la carpeta.');
    } finally {
      setMovingMedia(false);
    }
  }

  function finishMediaPointer(key: string, event: ReactPointerEvent<HTMLButtonElement>) {
    clearMediaLongPress();

    const drag = mediaDragRef.current;
    if (!drag || drag.key !== key) return;

    event.preventDefault();

    const moved = drag.moved;
    const keys = [...drag.keys];
    const targetFolderKey = drag.targetFolderKey;
    const targetMediaKey = drag.targetMediaKey;

    resetMediaDrag();

    if (!moved) return;

    if (targetFolderKey) {
      void moveDraggedMedia(keys, targetFolderKey);
      return;
    }

    if (targetMediaKey) {
      void groupDraggedMedia(keys, targetMediaKey);
    }
  }

  function cancelMediaPointer() {
    if (mediaDragRef.current) {
      suppressMediaClickRef.current = mediaDragRef.current.key;
      resetMediaDrag();
      return;
    }

    clearMediaLongPress();
  }

  function leaveMediaPointer() {
    if (!mediaDragRef.current) clearMediaLongPress();
  }

  function toggleTrashSelection(key: string) {
    setTrashSelectedKeys((current) => (
      current.includes(key)
        ? current.filter((entry) => entry !== key)
        : [...current, key]
    ));
    setShowTrashViewMenu(false);
  }

  function clearTrashLongPress() {
    if (trashLongPressTimerRef.current !== null) {
      window.clearTimeout(trashLongPressTimerRef.current);
      trashLongPressTimerRef.current = null;
    }
    trashLongPressStartRef.current = null;
  }

  function beginTrashLongPress(key: string, event: ReactPointerEvent<HTMLButtonElement>) {
    if (trashSelectedKeys.length > 0) return;

    clearTrashLongPress();
    trashLongPressStartRef.current = {
      key,
      x: event.clientX,
      y: event.clientY,
    };

    trashLongPressTimerRef.current = window.setTimeout(() => {
      suppressTrashClickRef.current = key;
      setTrashSelectedKeys([key]);
      setShowTrashViewMenu(false);
      trashLongPressTimerRef.current = null;
      trashLongPressStartRef.current = null;

      if ('vibrate' in navigator) navigator.vibrate?.(18);
    }, 430);
  }

  function trackTrashLongPress(event: ReactPointerEvent<HTMLButtonElement>) {
    const start = trashLongPressStartRef.current;
    if (!start) return;

    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) {
      clearTrashLongPress();
    }
  }

  function clearFolderLongPress() {
    if (folderLongPressTimerRef.current !== null) {
      window.clearTimeout(folderLongPressTimerRef.current);
      folderLongPressTimerRef.current = null;
    }
    folderLongPressStartRef.current = null;
  }

  function clearFolderGroupHover() {
    if (folderGroupHoverTimerRef.current !== null) {
      window.clearTimeout(folderGroupHoverTimerRef.current);
      folderGroupHoverTimerRef.current = null;
    }
    folderGroupHoverKeyRef.current = null;

    if (folderDragRef.current?.groupTargetKey) {
      folderDragRef.current.groupTargetKey = null;
      setFolderDragVisual((current) => current ? { ...current, groupTargetKey: null } : current);
    }
  }

  // Snapshot existing album cover DOM. Do not mount another set of
  // GalleryThumbnail components or start new local-first reads for the ghost.
  // A cover not yet loaded can be visually incomplete: physical QA is required.
  function cloneFolderDragCover(node: HTMLSpanElement | null) {
    if (!node || node.childNodes.length) return;
    const sourceCover = folderDragRef.current?.element.querySelector('.albumCover');
    if (!sourceCover) return;
    node.append(...Array.from(sourceCover.childNodes, (child) => child.cloneNode(true)));
  }

  function resetFolderDrag(restoreOrder = false) {
    clearFolderLongPress();
    clearFolderGroupHover();

    const drag = folderDragRef.current;
    if (drag) {
      try {
        if (drag.element.hasPointerCapture?.(drag.pointerId)) {
          drag.element.releasePointerCapture(drag.pointerId);
        }
      } catch {
        // Pointer capture is best-effort.
      }
    }

    if (folderDragFrameRef.current !== null) {
      window.cancelAnimationFrame(folderDragFrameRef.current);
      folderDragFrameRef.current = null;
    }
    folderDragPendingPointRef.current = null;
    folderDragRef.current = null;
    folderDragOrderRef.current = null;
    folderDragLastReorderPreviewAtRef.current = null;
    setFolderDragVisual(null);
    setFolderDragOrder(null);
    document.body.classList.remove('hnFolderDragging');

    if (restoreOrder) {
      setFolders((current) => [...current]);
    }
  }

  function openFolderAction(folder: FolderRecord) {
    setFolderAction(folder);
    setFolderActionMode('details');
    setFolderRename(folder.name);
    setShowGalleryMenu(false);
    setShowGallerySearch(false);
    setActionMedia(null);
  }

  function beginFolderLongPress(folder: FolderRecord, event: ReactPointerEvent<HTMLButtonElement>) {
    if (selectedMediaKeys.length > 0) return;

    clearFolderLongPress();
    const element = event.currentTarget;
    folderLongPressStartRef.current = {
      key: folder.key,
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId,
      element,
    };

    folderLongPressTimerRef.current = window.setTimeout(() => {
      const start = folderLongPressStartRef.current;
      if (!start || start.key !== folder.key) return;

      suppressFolderClickRef.current = folder.key;
      folderLongPressTimerRef.current = null;
      folderLongPressStartRef.current = null;

      // Search results keep the familiar long-press action sheet. Reordering only
      // applies when the full sibling set is visible.
      if (normalizedSearch) {
        openFolderAction(folder);
        if ('vibrate' in navigator) navigator.vibrate?.(18);
        return;
      }

      const rect = start.element.getBoundingClientRect();
      const order = childFolders.map((entry) => entry.key);

      folderDragRef.current = {
        key: folder.key,
        folder,
        startX: start.x,
        startY: start.y,
        pointerId: start.pointerId,
        element: start.element,
        moved: false,
        groupTargetKey: null,
      };
      folderDragOrderRef.current = order;
      folderDragLastReorderPreviewAtRef.current = null;
      setFolderDragOrder(order);
      setFolderDragVisual({
        key: folder.key,
        x: start.x,
        y: start.y,
        offsetX: start.x - rect.left,
        offsetY: start.y - rect.top,
        width: rect.width,
        groupTargetKey: null,
      });

      document.body.classList.add('hnFolderDragging');

      try {
        start.element.setPointerCapture(start.pointerId);
      } catch {
        // WebView can continue without pointer capture.
      }

      if ('vibrate' in navigator) navigator.vibrate?.(18);
    }, 340);
  }

  function scheduleFolderGroupTarget(targetKey: string) {
    const drag = folderDragRef.current;
    if (!drag || targetKey === drag.key) return;

    if (folderGroupHoverKeyRef.current === targetKey) return;

    clearFolderGroupHover();
    folderGroupHoverKeyRef.current = targetKey;
    folderGroupHoverTimerRef.current = window.setTimeout(() => {
      const currentDrag = folderDragRef.current;
      if (!currentDrag || folderGroupHoverKeyRef.current !== targetKey) return;

      currentDrag.groupTargetKey = targetKey;
      setFolderDragVisual((current) => (
        current ? { ...current, groupTargetKey: targetKey } : current
      ));
      folderGroupHoverTimerRef.current = null;

      if ('vibrate' in navigator) navigator.vibrate?.(10);
    }, 360);
  }

  function reorderFolderDragAround(targetKey: string, clientX: number, clientY: number, finalize = false) {
    const drag = folderDragRef.current;
    const order = folderDragOrderRef.current;
    if (!drag || !order || targetKey === drag.key) return;

    const targetElement = document.querySelector<HTMLElement>(
      `[data-folder-key="${CSS.escape(targetKey)}"]`,
    );
    if (!targetElement) return;
    const rect = targetElement.getBoundingClientRect();
    const next = nextFolderDragOrder(order, drag.key, targetKey, clientX, clientY, rect);
    if (!next) return;

    const now = performance.now();
    if (!shouldPreviewFolderDrag(folderDragLastReorderPreviewAtRef.current, now, finalize)) return;
    folderDragLastReorderPreviewAtRef.current = now;
    folderDragOrderRef.current = next;
    if (!finalize) setFolderDragOrder(next);
  }

  function processFolderDragFrame() {
    folderDragFrameRef.current = null;
    const drag = folderDragRef.current;
    const point = folderDragPendingPointRef.current;
    if (!drag || !point) return;

    // Hit testing precedes GPU updates, reducing forced layouts on Android.
    const hit = document.elementFromPoint(point.x, point.y);
    const tile = hit?.closest?.('[data-folder-key]') as HTMLElement | null;
    const targetKey = tile?.dataset.folderKey ?? null;
    if (!tile || !targetKey || targetKey === drag.key) {
      clearFolderGroupHover();
    } else {
      const coverRect = tile.querySelector<HTMLElement>('.albumCover')?.getBoundingClientRect();
      const inGroupZone = Boolean(
        coverRect &&
        point.x > coverRect.left + coverRect.width * 0.22 &&
        point.x < coverRect.right - coverRect.width * 0.22 &&
        point.y > coverRect.top + coverRect.height * 0.18 &&
        point.y < coverRect.bottom - coverRect.height * 0.18
      );
      if (inGroupZone) scheduleFolderGroupTarget(targetKey);
      else {
        clearFolderGroupHover();
        reorderFolderDragAround(targetKey, point.x, point.y);
      }
    }

    const ghost = folderDragGhostRef.current;
    if (ghost) {
      const dx = point.x - drag.startX;
      const dy = point.y - drag.startY;
      ghost.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.03)`;
    }
    if (point.y < 115) window.scrollBy({ top: -10, behavior: 'auto' });
    else if (point.y > window.innerHeight - 145) window.scrollBy({ top: 10, behavior: 'auto' });
  }

  function trackFolderLongPress(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = folderDragRef.current;

    if (!drag) {
      const start = folderLongPressStartRef.current;
      if (!start) return;

      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 20) {
        clearFolderLongPress();
      }
      return;
    }

    if (event.pointerId !== drag.pointerId) return;
    event.preventDefault();

    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 6) {
      drag.moved = true;
    }

    folderDragPendingPointRef.current = {
      x: event.clientX,
      y: event.clientY,
    };

    if (folderDragFrameRef.current === null) {
      folderDragFrameRef.current = window.requestAnimationFrame(processFolderDragFrame);
    }
  }

  async function persistFolderOrder(orderedKeys: string[]) {
    if (denyOfflineWrite()) return;
    const originalOrder = childFolders.map((folder) => folder.key);
    if (orderedKeys.join('|') === originalOrder.join('|')) return;

    const orderIndex = new Map(orderedKeys.map((key, index) => [key, index]));
    setFolders((current) => current.map((folder) => (
      folder.parentKey === currentFolderKey && orderIndex.has(folder.key)
        ? { ...folder, sortOrder: orderIndex.get(folder.key) }
        : folder
    )));

    try {
      const response = await fetch('/api/folders/reorder', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          parentKey: currentFolderKey,
          orderedKeys,
        }),
      });

      if (!response.ok) throw new Error('folder_reorder_failed');
      flashGalleryMessage('Orden guardado.');
    } catch {
      flashGalleryMessage('No se pudo guardar el orden.');
      void loadPrivateData();
    }
  }

  async function groupDraggedFolders(sourceKey: string, targetKey: string) {
    if (denyOfflineWrite()) return;
    const targetAlreadyContainsSomething =
      folders.some((folder) => folder.parentKey === targetKey) ||
      mediaItems.some((item) => item.folderKey === targetKey);

    // Existing container = move directly inside it. No wrapper, no rename prompt.
    if (targetAlreadyContainsSomething) {
      const original = folders.find((folder) => folder.key === sourceKey);
      if (!original) {
        flashGalleryMessage('No se pudo mover la carpeta.');
        return;
      }

      const targetChildCount = folders.filter(
        (folder) => folder.key !== sourceKey && folder.parentKey === targetKey,
      ).length;
      const optimistic: FolderRecord = {
        ...original,
        parentKey: targetKey,
        sortOrder: targetChildCount,
        manualParent: true,
      };

      setFolders((current) => current.map((folder) => (
        folder.key === sourceKey ? optimistic : folder
      )));
      setShowGalleryMenu(false);
      setShowGallerySearch(false);
      setActionMedia(null);
      flashGalleryMessage('Moviendo carpeta…');

      try {
        const response = await fetch('/api/folders/update', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            key: sourceKey,
            parentKey: targetKey,
          }),
        });

        const data = await response.json().catch(() => ({})) as {
          folder?: FolderRecord;
          error?: string;
        };

        if (!response.ok || !data.folder) {
          throw new Error(data.error || 'folder_move_failed');
        }

        setFolders((current) => current.map((folder) => (
          folder.key === data.folder?.key ? data.folder : folder
        )));
        flashGalleryMessage('Carpeta movida.');
        void loadPrivateData();
      } catch {
        setFolders((current) => current.map((folder) => (
          folder.key === original.key ? original : folder
        )));
        flashGalleryMessage('No se pudo mover la carpeta.');
        void loadPrivateData();
      }
      return;
    }

    // Two loose folders = create one wrapper once, then ask for its name.
    try {
      const response = await fetch('/api/folders/group', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sourceKey,
          targetKey,
          orderedKeys: folderDragOrderRef.current ?? childFolders.map((folder) => folder.key),
        }),
      });

      const data = await response.json().catch(() => ({})) as {
        folder?: FolderRecord;
        children?: FolderRecord[];
        error?: string;
      };

      if (!response.ok || !data.folder) {
        throw new Error(data.error || 'folder_group_failed');
      }

      if (data.children?.length) {
        const returned = new Map(
          [data.folder, ...data.children].map((folder) => [folder.key, folder]),
        );
        setFolders((current) => {
          const seen = new Set<string>();
          const next = current.map((folder) => {
            const updated = returned.get(folder.key);
            if (!updated) return folder;
            seen.add(folder.key);
            return updated;
          });

          returned.forEach((folder, key) => {
            if (!seen.has(key)) next.push(folder);
          });

          return next;
        });
      } else {
        setFolders((current) => (
          current.some((folder) => folder.key === data.folder?.key)
            ? current
            : [...current, data.folder as FolderRecord]
        ));
      }

      setFolderAction(data.folder);
      setFolderActionMode('rename');
      setFolderRename(data.folder.name);
      setShowGalleryMenu(false);
      setShowGallerySearch(false);
      setActionMedia(null);
      flashGalleryMessage('Carpeta creada · ponle un nombre.');
      void loadPrivateData();
    } catch {
      flashGalleryMessage('No se pudieron agrupar las carpetas.');
      void loadPrivateData();
    }
  }

  function finishFolderPointer(folder: FolderRecord, event: ReactPointerEvent<HTMLButtonElement>) {
    clearFolderLongPress();

    const drag = folderDragRef.current;
    if (!drag || drag.key !== folder.key) return;

    event.preventDefault();
    const groupTargetKey = drag.groupTargetKey;
    const moved = drag.moved;

    // Final drop must be exact even if the most recent preview was throttled.
    if (moved && !groupTargetKey) {
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      const targetKey = (hit?.closest?.('[data-folder-key]') as HTMLElement | null)?.dataset.folderKey;
      if (targetKey && targetKey !== drag.key) {
        reorderFolderDragAround(targetKey, event.clientX, event.clientY, true);
      }
    }
    const orderedKeys = folderDragOrderRef.current;
    resetFolderDrag();

    if (!moved) {
      openFolderAction(folder);
      return;
    }

    if (groupTargetKey) {
      void groupDraggedFolders(folder.key, groupTargetKey);
      return;
    }

    if (orderedKeys) {
      void persistFolderOrder(orderedKeys);
    }
  }

  function cancelFolderPointer() {
    if (folderDragRef.current) {
      suppressFolderClickRef.current = folderDragRef.current.key;
      resetFolderDrag(true);
      return;
    }
    clearFolderLongPress();
  }

  function leaveFolderPointer() {
    if (!folderDragRef.current) clearFolderLongPress();
  }

  function getFolderDescendantKeys(folderKey: string) {
    const descendants = new Set<string>();
    const queue = [folderKey];

    while (queue.length) {
      const parentKey = queue.shift();
      folders.forEach((folder) => {
        if (folder.parentKey === parentKey && !descendants.has(folder.key)) {
          descendants.add(folder.key);
          queue.push(folder.key);
        }
      });
    }

    return descendants;
  }

  function getFolderStats(folderKey: string) {
    const descendants = getFolderDescendantKeys(folderKey);
    const keys = new Set<string>([folderKey, ...descendants]);
    const items = mediaItems.filter((item) => item.folderKey !== null && keys.has(item.folderKey));

    return {
      files: items.length,
      bytes: items.reduce((total, item) => total + item.size, 0),
      subfolders: descendants.size,
    };
  }

  async function updateFolderRecord(
    folder: FolderRecord,
    patch: { name?: string; parentKey?: string | null },
    successMessage: string,
  ) {
    if (folderBusy) return;

    setFolderBusy(true);
    try {
      const response = await fetch('/api/folders/update', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          key: folder.key,
          ...patch,
        }),
      });

      const data = await response.json().catch(() => ({})) as {
        folder?: FolderRecord;
        error?: string;
      };

      if (!response.ok || !data.folder) {
        throw new Error(data.error || 'No se pudo actualizar el álbum.');
      }

      const updated = data.folder;
      setFolders((current) => current.map((entry) => entry.key === updated.key ? updated : entry));
      setFolderAction(updated);
      setFolderRename(updated.name);
      flashGalleryMessage(successMessage);
      return updated;
    } catch (error) {
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudo actualizar el álbum.');
      return null;
    } finally {
      setFolderBusy(false);
    }
  }

  async function renameFolderAction() {
    if (denyOfflineWrite()) return;
    if (!folderAction) return;

    const name = folderRename.trim();
    if (!name) {
      flashGalleryMessage('Escribe un nombre para el álbum.');
      return;
    }

    const original = folderAction;
    const optimistic: FolderRecord = { ...original, name };

    setFolders((current) => current.map((entry) => (
      entry.key === optimistic.key ? optimistic : entry
    )));
    closeFolderActionAfterSuccess();
    flashGalleryMessage('Guardando nombre…');

    try {
      const response = await fetch('/api/folders/update', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          key: original.key,
          name,
        }),
      });

      const data = await response.json().catch(() => ({})) as {
        folder?: FolderRecord;
        error?: string;
      };

      if (!response.ok || !data.folder) {
        throw new Error(data.error || 'No se pudo actualizar el álbum.');
      }

      setFolders((current) => current.map((entry) => (
        entry.key === data.folder?.key ? data.folder : entry
      )));
      flashGalleryMessage('Nombre actualizado.');
    } catch (error) {
      setFolders((current) => current.map((entry) => (
        entry.key === original.key ? original : entry
      )));
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudo actualizar el álbum.');
      void loadPrivateData();
    }
  }

  async function moveFolderAction(parentKey: string | null) {
    if (denyOfflineWrite()) return;
    if (!folderAction) return;

    const original = folderAction;
    const targetSiblingCount = folders.filter(
      (folder) => folder.key !== original.key && folder.parentKey === parentKey,
    ).length;
    const optimistic: FolderRecord = {
      ...original,
      parentKey,
      sortOrder: targetSiblingCount,
      manualParent: true,
    };

    // Reject catalog reads started before this optimistic folder move.
    privateDataReadVersionRef.current += 1;
    // Navigation must never wait for the network mutation.
    setFolders((current) => current.map((entry) => (
      entry.key === optimistic.key ? optimistic : entry
    )));
    closeFolderActionAfterSuccess();
    flashGalleryMessage('Moviendo álbum…');

    try {
      const response = await fetch('/api/folders/update', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          key: original.key,
          parentKey,
        }),
      });

      const data = await response.json().catch(() => ({})) as {
        folder?: FolderRecord;
        error?: string;
      };

      if (!response.ok || !data.folder) {
        throw new Error(data.error || 'No se pudo mover el álbum.');
      }

      setFolders((current) => current.map((entry) => (
        entry.key === data.folder?.key ? data.folder : entry
      )));
      flashGalleryMessage('Álbum movido.');

      // Reconcile sibling sort order later; never block Back or the next gesture.
      void loadPrivateData();
    } catch (error) {
      setFolders((current) => current.map((entry) => (
        entry.key === original.key ? original : entry
      )));
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudo mover el álbum.');
      void loadPrivateData();
    }
  }

  async function deleteFolderAction() {
    if (denyOfflineWrite()) return;
    if (!folderAction) return;

    const originalAction = folderAction;
    const originalFolders = folders;
    const originalMedia = mediaItems;
    const originalCurrentFolderKey = currentFolderKey;

    const descendantKeys = getFolderDescendantKeys(originalAction.key);
    const optimisticDeleteKeys = new Set<string>([
      originalAction.key,
      ...descendantKeys,
    ]);
    const optimisticMediaKeys = new Set(
      mediaItems
        .filter((item) => item.folderKey !== null && optimisticDeleteKeys.has(item.folderKey))
        .map((item) => item.key),
    );

    // UI-first: disappear immediately, free navigation, finish server work behind it.
    setFolders((current) => current.filter((entry) => !optimisticDeleteKeys.has(entry.key)));
    setMediaItems((current) => current.filter((item) => !optimisticMediaKeys.has(item.key)));

    if (currentFolderKey && optimisticDeleteKeys.has(currentFolderKey)) {
      setCurrentFolderKey(originalAction.parentKey);
    }

    closeFolderActionAfterSuccess();
    flashGalleryMessage(
      optimisticMediaKeys.size
        ? 'Borrando carpeta · enviando archivos a Papelera…'
        : 'Borrando carpeta…',
    );

    try {
      const serverTrashedMediaKeys = new Set<string>();
      let serverDeletedFolderKeys = new Set<string>();
      let deletionCompleted = false;

      // A large folder is processed in safe backend batches. Its tree is only
      // deleted after all its media were moved to the HAVANA NICE CLOUD bin.
      for (let pass = 0; pass < 1000; pass += 1) {
        const response = await fetch('/api/folders/delete', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ key: originalAction.key }),
        });

        const data = await response.json().catch(() => ({})) as {
          ok?: boolean;
          partial?: boolean;
          remaining?: number;
          deletedFolderKeys?: string[];
          trashedMediaKeys?: string[];
          error?: string;
        };

        if (
          response.status === 202 &&
          data.partial === true &&
          Array.isArray(data.trashedMediaKeys) &&
          data.trashedMediaKeys.length > 0 &&
          typeof data.remaining === 'number' &&
          data.remaining > 0
        ) {
          data.trashedMediaKeys.forEach((key) => serverTrashedMediaKeys.add(key));
          continue;
        }

        if (
          !response.ok || data.ok !== true ||
          !Array.isArray(data.deletedFolderKeys) ||
          !Array.isArray(data.trashedMediaKeys) ||
          data.remaining !== 0
        ) {
          throw new Error(data.error || 'No se pudo completar el borrado de la carpeta.');
        }

        serverDeletedFolderKeys = new Set(data.deletedFolderKeys);
        data.trashedMediaKeys.forEach((key) => serverTrashedMediaKeys.add(key));
        deletionCompleted = true;
        break;
      }

      if (!deletionCompleted) {
        throw new Error('La carpeta es demasiado grande para completar el borrado de una sola vez.');
      }

      setFolders((current) => current.filter((entry) => !serverDeletedFolderKeys.has(entry.key)));
      setMediaItems((current) => current.filter((item) => !serverTrashedMediaKeys.has(item.key)));

      flashGalleryMessage(
        serverTrashedMediaKeys.size
          ? 'Carpeta borrada · archivos enviados a Papelera.'
          : 'Carpeta borrada.',
      );

      void loadTrashItems();
    } catch (error) {
      setFolders(originalFolders);
      setMediaItems(originalMedia);
      setCurrentFolderKey(originalCurrentFolderKey);
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudo borrar la carpeta.');
      // Earlier batches might already be in Papelera: server is authoritative.
      void loadPrivateData();
      void loadTrashItems();
    }
  }

  function folderDisplayPath(folder: FolderRecord) {
    const names = [folder.name];
    const visited = new Set([folder.key]);
    let parentKey = folder.parentKey;

    while (parentKey) {
      const parent = folders.find((entry) => entry.key === parentKey);
      if (!parent || visited.has(parent.key)) break;
      visited.add(parent.key);
      names.unshift(parent.name);
      parentKey = parent.parentKey;
    }

    return names.join(' / ');
  }

  async function copyNativeVideoDiagnostic() {
    if (!nativeVideoDiagnostic) return;

    let copied = false;

    try {
      copied = window.HavanaNativeDiagnostics?.copyReport?.() === true;
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        await navigator.clipboard.writeText(nativeVideoDiagnostic);
        copied = true;
      } catch {
        copied = false;
      }
    }

    flashGalleryMessage(copied ? 'Diagnóstico copiado.' : 'No se pudo copiar el diagnóstico.');
  }

  function dismissNativeVideoDiagnostic() {
    try {
      window.HavanaNativeDiagnostics?.clearReport?.();
    } catch {
      // Clearing is best-effort.
    }
    setNativeVideoDiagnostic(null);
  }

  function flashGalleryMessage(message: string) {
    setUploadMessage(message);
    window.setTimeout(() => {
      setUploadMessage((current) => current === message ? '' : current);
    }, 1800);
  }

  function downloadMediaRecords(items: MediaRecord[]) {
    if (!items.length) return;

    setActionMedia(null);

    if (window.HavanaNativeDownloads?.isAvailable?.()) {
      try {
        const queued = window.HavanaNativeDownloads.downloadItems(
          JSON.stringify({
            items: items.map((item) => ({
              key: item.key,
              name: item.name,
              mimeType: item.mimeType,
              url: `/api/media/${encodeURIComponent(item.key)}/content?download=1`,
            })),
          }),
        );

        if (queued > 0) {
          flashGalleryMessage(
            queued === 1
              ? 'Descarga iniciada.'
              : `${queued} descargas iniciadas.`,
          );
          setSelectedMediaKeys([]);
          return;
        }
      } catch {
        // Fall through to browser downloads if the native bridge is unavailable.
      }
    }

    items.forEach((item, index) => {
      window.setTimeout(() => {
        const link = document.createElement('a');
        link.href = `/api/media/${encodeURIComponent(item.key)}/content?download=1`;
        link.download = item.name;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
      }, index * 180);
    });

    flashGalleryMessage(
      items.length === 1
        ? 'Descarga iniciada.'
        : `${items.length} descargas iniciadas.`,
    );
    setSelectedMediaKeys([]);
  }

  function downloadSelectedMedia() {
    const selected = mediaItems.filter((item) => selectedMediaKeys.includes(item.key));
    downloadMediaRecords(selected);
  }

  function removesEveryPhotoFromSimilarReview(keys: string[]) {
    if (aiReviewDetail?.kind !== 'similar') return false;
    const wanted = new Set(keys);
    const active = new Set(mediaItems.map((item) => item.key));
    const group = aiReviewDetail.keys.filter((key) => active.has(key));
    // Never submit a whole visually similar group to trash in one operation.
    // The user can decide which photo to keep after comparing full previews.
    return group.length >= 2 && group.every((key) => wanted.has(key));
  }

  function requestDeleteMedia(keys: string[]) {
    const validKeys = [...new Set(keys)]
      .filter((key) =>
        mediaItems.some((item) => item.key === key) &&
        !mediaTrashPendingRef.current.has(key),
      );

    if (!validKeys.length) return;
    if (removesEveryPhotoFromSimilarReview(validKeys)) {
      flashGalleryMessage('Conserva al menos una foto de este grupo antes de mover las demás a Papelera.');
      return;
    }

    // In the exact-duplicate review, never allow even a confirmation prompt
    // that would remove the group's protected copy.
    const protectedKey = protectedAiDuplicateKey();
    if (protectedKey && validKeys.includes(protectedKey)) {
      flashGalleryMessage('La última copia de este grupo debe conservarse.');
      return;
    }

    setActionMedia(null);
    setDeleteMediaKeys(validKeys);
  }

  function cancelDeleteMedia() {
    if (deletingMedia) return;
    closeHistoryLayer('hnDeleteConfirm', () => setDeleteMediaKeys(null));
  }

  async function restoreTrashItems(keys: string[]) {
    if (denyOfflineWrite()) return false;
    if (!keys.length) return false;

    const uniqueKeys = [...new Set(keys)];
    const originals = trashItems.filter((item) => uniqueKeys.includes(item.key));
    if (!originals.length) return false;

    const keySet = new Set(uniqueKeys);
    const restoringViewer = Boolean(trashViewerKey && keySet.has(trashViewerKey));

    // Invalidate any older catalog read before optimistic restoration.
    privateDataReadVersionRef.current += 1;
    // UI-first: leave Papelera selection/view immediately.
    setTrashItems((current) => current.filter((item) => !keySet.has(item.key)));
    setTrashSelectedKeys((current) => current.filter((key) => !keySet.has(key)));
    setMediaItems((current) => {
      const currentKeys = new Set(current.map((item) => item.key));
      return [
        ...originals.filter((item) => !currentKeys.has(item.key)),
        ...current,
      ];
    });

    if (restoringViewer) setTrashViewerKey(null);

    leaveHistoryLayersImmediately(
      restoringViewer
        ? ['hnTrashViewerKey']
        : ['hnTrashSelection'],
    );

    flashGalleryMessage(
      originals.length === 1 ? 'Restaurando archivo…' : `Restaurando ${originals.length} archivos…`,
    );

    setTrashBusy(true);
    const restoredItems: MediaRecord[] = [];
    const failures: Array<{ key: string; error: string }> = [];

    try {
      for (let index = 0; index < uniqueKeys.length; index += 25) {
        const chunk = uniqueKeys.slice(index, index + 25);
        const response = await fetch('/api/trash/restore', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ keys: chunk }),
        }).catch(() => null);

        if (!response?.ok) {
          chunk.forEach((key) => failures.push({ key, error: 'restore_failed' }));
          continue;
        }

        const data = await response.json().catch(() => null) as {
          restored?: MediaRecord[];
          failed?: Array<{ key: string; error: string }>;
        } | null;

        if (
          !data ||
          !Array.isArray(data.restored) ||
          !Array.isArray(data.failed) ||
          data.restored.some((item) => !item || !chunk.includes(item.key)) ||
          data.failed.some((item) => !item || !chunk.includes(item.key))
        ) {
          chunk.forEach((key) => failures.push({ key, error: 'unconfirmed_restore' }));
          continue;
        }

        const confirmed = new Set<string>();
        data.restored.forEach((item) => {
          if (!confirmed.has(item.key)) {
            restoredItems.push(item);
            confirmed.add(item.key);
          }
        });
        data.failed.forEach((item) => {
          if (!confirmed.has(item.key)) {
            failures.push(item);
            confirmed.add(item.key);
          }
        });
        chunk.filter((key) => !confirmed.has(key)).forEach((key) => {
          failures.push({ key, error: 'unconfirmed_restore' });
        });
      }

      const restoredMap = new Map(restoredItems.map((item) => [item.key, item]));
      const failedKeys = new Set(failures.map((entry) => entry.key));

      setMediaItems((current) => current
        .filter((item) => !failedKeys.has(item.key))
        .map((item) => restoredMap.get(item.key) ?? item));

      if (failedKeys.size) {
        const failedOriginals = originals.filter((item) => failedKeys.has(item.key));
        setTrashItems((current) => {
          const currentKeys = new Set(current.map((item) => item.key));
          return [
            ...failedOriginals.filter((item) => !currentKeys.has(item.key)),
            ...current,
          ];
        });
        void loadPrivateData();
      }

      flashGalleryMessage(
        failures.length
          ? `${restoredItems.length} restaurados · ${failures.length} con error.`
          : restoredItems.length === 1
            ? 'Archivo restaurado.'
            : `${restoredItems.length} archivos restaurados.`,
      );

      void loadPrivateData();
      void loadTrashItems();
      return restoredItems.length > 0;
    } finally {
      setTrashBusy(false);
    }
  }

  async function permanentlyDeleteTrashItems(keys: string[]) {
    if (denyOfflineWrite()) return;
    if (!keys.length) return;

    const uniqueKeys = [...new Set(keys)];
    const originals = trashItems.filter((item) => uniqueKeys.includes(item.key));
    const keySet = new Set(uniqueKeys);
    const deletingOpenViewer = Boolean(trashViewerKey && keySet.has(trashViewerKey));

    // UI-first: remove immediately and release Back/navigation.
    setTrashItems((current) => current.filter((item) => !keySet.has(item.key)));
    setTrashSelectedKeys((current) => current.filter((key) => !keySet.has(key)));
    setTrashDeleteKeys(null);
    if (deletingOpenViewer) setTrashViewerKey(null);

    leaveHistoryLayersImmediately(
      deletingOpenViewer
        ? ['hnTrashDelete', 'hnTrashViewerKey']
        : (window.history.state?.hnTrashSelection
            ? ['hnTrashDelete', 'hnTrashSelection']
            : ['hnTrashDelete']),
    );

    flashGalleryMessage(
      uniqueKeys.length === 1 ? 'Eliminando definitivamente…' : `Eliminando ${uniqueKeys.length} archivos…`,
    );

    setTrashBusy(true);
    const deletedKeys: string[] = [];
    const failures: Array<{ key: string; error: string }> = [];

    try {
      for (let index = 0; index < uniqueKeys.length; index += 25) {
        const chunk = uniqueKeys.slice(index, index + 25);
        const response = await fetch('/api/trash/delete', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ keys: chunk }),
        }).catch(() => null);

        if (!response?.ok) {
          chunk.forEach((key) => failures.push({ key, error: 'delete_failed' }));
          continue;
        }

        const result = validateMediaMutationBatch(await response.json().catch(() => null), chunk, 'deletedKeys');
        deletedKeys.push(...result.succeeded);
        failures.push(...result.failed);
      }

      const failedKeys = new Set(failures.map((entry) => entry.key));
      if (failedKeys.size) {
        const failedOriginals = originals.filter((item) => failedKeys.has(item.key));
        setTrashItems((current) => {
          const currentKeys = new Set(current.map((item) => item.key));
          return [
            ...failedOriginals.filter((item) => !currentKeys.has(item.key)),
            ...current,
          ];
        });
      }

      flashGalleryMessage(
        failures.length
          ? `${deletedKeys.length} eliminados · ${failures.length} con error.`
          : deletedKeys.length === 1
            ? 'Archivo eliminado definitivamente.'
            : `${deletedKeys.length} archivos eliminados definitivamente.`,
      );

      // Quota/catalog reconciliation is background-only; never block navigation.
      // Google can report the old quota for a short time after a permanent Drive delete,
      // so refresh now and again after propagation windows.
      void loadPrivateData();
      void loadTrashItems();
      void refreshStorageQuotas(true);
      window.setTimeout(() => void refreshStorageQuotas(true), 5_000);
      window.setTimeout(() => void refreshStorageQuotas(true), 20_000);
      window.setTimeout(() => void refreshStorageQuotas(true), 60_000);
    } finally {
      setTrashBusy(false);
    }
  }

  function confirmDeleteMedia() {
    if (!deleteMediaKeys?.length) return;

    const keys = [...new Set(deleteMediaKeys)];
    if (removesEveryPhotoFromSimilarReview(keys)) {
      setDeleteMediaKeys(null);
      flashGalleryMessage('Borrado cancelado: conserva al menos una foto de este grupo.');
      return;
    }
    const protectedKey = protectedAiDuplicateKey();
    if (protectedKey && keys.includes(protectedKey)) {
      setDeleteMediaKeys(null);
      flashGalleryMessage('Borrado cancelado: conserva al menos una copia exacta.');
      return;
    }

    const keySet = new Set(keys);
    const deletingViewer = Boolean(viewerMedia && keySet.has(viewerMedia.key));

    // Release confirmation/viewer/navigation synchronously; the shared queue
    // owns server writes, rollback and reconciliation after this function exits.
    setDeleteMediaKeys(null);
    setActionMedia(null);
    if (selectedMedia && keySet.has(selectedMedia.key)) {
      setSelectedMedia(null);
    }
    if (deletingViewer) {
      setViewerIndex(null);
      setViewerPlaying(false);
      setViewerTime(0);
      setViewerDuration(0);
    }
    leaveHistoryLayersImmediately(
      deletingViewer
        ? ['hnDeleteConfirm', 'hnViewer']
        : (window.history.state?.hnSelection
            ? ['hnDeleteConfirm', 'hnSelection']
            : ['hnDeleteConfirm']),
    );
    setDeletingMedia(false);

    // The same nonblocking workflow now powers quick duplicate cleanup and
    // BORRAR in exact duplicates, visual similarity, quality and the gallery.
    queueMediaTrash(keys, aiReviewDetail ? 'ai' : 'gallery');
  }

  async function moveSelectedMedia(folderKey: string | null) {
    if (denyOfflineWrite()) return;
    if (!selectedMediaKeys.length) return;

    const keys = [...new Set(selectedMediaKeys)];
    const keySet = new Set(keys);
    const originals = mediaItems.filter((item) => keySet.has(item.key));

    // UI-first: reflect destination and close selection/move sheet immediately.
    setMediaItems((current) => current.map((item) => (
      keySet.has(item.key) ? { ...item, folderKey } : item
    )));
    setSelectedMediaKeys([]);
    setShowMoveMedia(false);
    setMovingMedia(false);

    leaveHistoryLayersImmediately(
      window.history.state?.hnSelection
        ? ['hnMoveMedia', 'hnSelection']
        : ['hnMoveMedia'],
    );

    flashGalleryMessage(
      keys.length === 1 ? 'Moviendo archivo…' : `Moviendo ${keys.length} archivos…`,
    );

    try {
      const response = await fetch('/api/media/move', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          keys,
          folderKey,
        }),
      });

      const data = await response.json().catch(() => ({})) as {
        items?: MediaRecord[];
        error?: string;
      };

      if (!response.ok || !data.items) {
        throw new Error(data.error || 'No se pudieron mover los archivos.');
      }

      const movedByKey = new Map(data.items.map((item) => [item.key, item]));
      setMediaItems((current) => current.map((item) => movedByKey.get(item.key) ?? item));
      flashGalleryMessage(
        `${data.items.length} archivo${data.items.length === 1 ? '' : 's'} movido${data.items.length === 1 ? '' : 's'}.`,
      );
    } catch (error) {
      const originalByKey = new Map(originals.map((item) => [item.key, item]));
      setMediaItems((current) => current.map((item) => originalByKey.get(item.key) ?? item));
      flashGalleryMessage(error instanceof Error ? error.message : 'No se pudieron mover los archivos.');
      void loadPrivateData();
    }
  }

  function openFolderWithHistory(folderKey: string | null) {
    if (folderKey) recordDiagnosticAction('openFolder');
    setGallerySearch('');
    setShowGallerySearch(false);
    setShowGalleryMenu(false);

    if (navigationHistoryReadyRef.current) {
      window.history.pushState(
        {
          ...(window.history.state ?? {}),
          hnFolder: folderKey,
          hnProfile: false,
          hnTrash: false,
          hnDuplicates: false,
          hnTrashViewerKey: null,
          hnTrashSelection: false,
          hnTrashViewMenu: false,
          hnTrashDelete: false,
          hnViewer: false,
          hnAi: false,
        hnSemantic: false,
        hnAiModule: null,
        hnAiReview: false,
          hnCreateFolder: false,
          hnInstallHelp: false,
          hnMediaDetailsKey: null,
          hnFolderActionKey: null,
          hnMoveMedia: false,
          hnDeleteConfirm: false,
          hnSelection: false,
          hnPlus: false,
          hnSearch: false,
          hnGalleryMenu: false,
        },
        '',
        window.location.href,
      );
    }

    setCurrentFolderKey(folderKey);
  }

  function backFromFolder(fallbackParentKey: string | null) {
    if (
      navigationHistoryReadyRef.current &&
      window.history.state?.hnFolder === currentFolderKey &&
      window.history.length > 1
    ) {
      window.history.back();
      return;
    }

    setCurrentFolderKey(fallbackParentKey);
  }

  function closeHistoryLayer(
    marker: string,
    fallback: () => void,
  ) {
    const state = (window.history.state ?? {}) as Record<string, unknown>;
    if (state[marker]) {
      window.history.back();
      return;
    }
    fallback();
  }

  function hidePlusMenuWithoutNavigation() {
    setShowPlusMenu(false);

    const state = (window.history.state ?? {}) as Record<string, unknown>;
    if (state.hnPlus === true) {
      window.history.replaceState(
        {
          ...state,
          hnPlus: false,
        },
        '',
        window.location.href,
      );
    }
  }

  function clearCurrentHistoryFlag(marker: string) {
    const state = (window.history.state ?? {}) as Record<string, unknown>;
    if (state[marker] !== true && state[marker] == null) return;

    window.history.replaceState(
      {
        ...state,
        [marker]: marker.endsWith('Key') ? null : false,
      },
      '',
      window.location.href,
    );
  }

  function leaveHistoryLayersImmediately(markers: string[]) {
    const state = (window.history.state ?? {}) as Record<string, unknown>;
    const active = markers.filter((marker) => Boolean(state[marker]));

    if (active.length > 0) {
      window.history.go(-active.length);
      return;
    }

    const next = { ...state };
    markers.forEach((marker) => {
      next[marker] = marker.endsWith('Key') ? null : false;
    });
    window.history.replaceState(next, '', window.location.href);
  }

  function closeFolderActionAfterSuccess() {
    const state = (window.history.state ?? {}) as Record<string, unknown>;

    setFolderAction(null);
    setFolderActionMode('details');

    if (state.hnFolderActionKey) {
      window.history.back();
      return;
    }

    clearCurrentHistoryFlag('hnFolderActionKey');
  }

  function authorizeFullDrive(account: GoogleAccount) {
    if (driveSyncing) return;
    window.location.href = `/api/oauth/google/start?accountId=${encodeURIComponent(account.id)}`;
  }

  async function fetchDriveSyncPage(
    payload: { accountId: string; pageToken: string | null; runId: string; auto?: boolean },
    attempt = 0,
  ): Promise<Response> {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30000);

    try {
      recordCloudActivity('driveSyncPageRequests');
      return await fetch('/api/google/sync', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (error) {
      if (attempt < 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 700));
        return fetchDriveSyncPage(payload, attempt + 1);
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async function syncGoogleDrives(accountIds?: string[], automatic = false) {
    if (offlineMode || (automatic && (semanticIndexingRef.current || aiPanelOpenRef.current || offlineSyncActiveRef.current))) return;
    if (driveSyncInFlightRef.current || driveSyncing) return;

    const requested = accountIds?.length
      ? googleAccounts.filter((account) => accountIds.includes(account.id))
      : googleAccounts;
    const eligible = requested.filter((account) =>
      account.fullDriveAccess && (!automatic || Boolean(account.lastSyncAt)),
    );
    const limited = requested.filter((account) => !account.fullDriveAccess);

    if (!eligible.length && automatic) return;
    if (!eligible.length) {
      setDriveSyncText('Autoriza acceso completo en al menos una cuenta.');
      flashGalleryMessage('Primero autoriza una cuenta de Google Drive.');
      return;
    }

    // Drive may change the catalog across pages. Discard older pending reads.
    privateDataReadVersionRef.current += 1;
    recordDiagnosticAction('driveSyncStart');
    driveSyncInFlightRef.current = true;
    driveSyncAutomaticRef.current = automatic;
    foregroundSyncLastAttemptRef.current = Date.now();
    setDriveSyncing(true);
    if (!automatic) setDriveSyncText('Preparando sincronización…');

    let newMedia = 0;
    let updatedMedia = 0;
    let foldersFound = 0;
    let removedMedia = 0;

    try {
      for (let accountIndex = 0; accountIndex < eligible.length; accountIndex += 1) {
        if (automatic && (document.visibilityState !== 'visible' || aiPanelOpenRef.current || semanticIndexingRef.current)) {
          throw new Error('AUTO_PAUSED');
        }
        const account = eligible[accountIndex];
        const runId = crypto.randomUUID();
        let pageToken: string | null = null;
        let pageNumber = 0;

        do {
          if (automatic && (document.visibilityState !== 'visible' || aiPanelOpenRef.current || semanticIndexingRef.current)) {
            throw new Error('AUTO_PAUSED');
          }
          pageNumber += 1;
          if (!automatic) {
            setDriveSyncText(
              `Cuenta ${accountIndex + 1}/${eligible.length} · ${account.email} · bloque ${pageNumber}`,
            );
          }

          const response = await fetchDriveSyncPage({
            accountId: account.id,
            pageToken,
            runId,
            auto: automatic,
          });

          const data = await response.json().catch(() => ({})) as {
            error?: string;
            stage?: string;
            httpStatus?: number;
            detail?: string;
            done?: boolean;
            nextPageToken?: string | null;
            counts?: {
              folders?: number;
              media?: number;
              updated?: number;
            };
            cleanup?: {
              removedMedia?: number;
              removedFolders?: number;
            } | null;
          };

          if (!response.ok) {
            if (data.error === 'drive_full_access_required') {
              throw new Error(`AUTH:${account.id}`);
            }

            const stage = data.stage || 'desconocido';
            const status = data.httpStatus ? ` · HTTP ${data.httpStatus}` : '';
            throw new Error(`SYNC:${stage}${status}`);
          }

          foldersFound += data.counts?.folders ?? 0;
          newMedia += data.counts?.media ?? 0;
          updatedMedia += data.counts?.updated ?? 0;
          removedMedia += data.cleanup?.removedMedia ?? 0;

          // Any successful page may mutate the remote catalog revision.
          privateDataReadVersionRef.current += 1;
          // Refresh after the first block so a newly authorized account and its
          // initial folders appear immediately instead of waiting for the full Drive scan.
          if ((!automatic && pageNumber === 1) || data.done) {
            await loadPrivateData();
          }

          pageToken = data.done ? null : (data.nextPageToken ?? null);
        } while (pageToken);
      }

      await loadPrivateData();
      // A successful full scan is a reliable checkpoint across app restarts.
      // Manual sync also counts: no redundant automatic full scan immediately afterwards.
      try { window.localStorage.setItem('hn-cloud-drive-last-full-sync-v1', String(Date.now())); }
      catch { /* Optional device hint; never block synchronization. */ }

      const summary = newMedia > 0
        ? `Listo · ${newMedia} nuevos · ${updatedMedia} actualizados`
        : `Listo · ${updatedMedia} actualizados`;

      if (!automatic) {
        setDriveSyncText(
          limited.length
            ? `${summary} · ${limited.length} cuenta${limited.length === 1 ? '' : 's'} por autorizar`
            : summary,
        );
        flashGalleryMessage(
          newMedia > 0
            ? `${newMedia} archivos nuevos encontrados.`
            : 'Google Drive está sincronizado.',
        );
      }

      if (removedMedia > 0 || foldersFound > 0) {
        window.setTimeout(() => {
          void loadPrivateData();
        }, 400);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (automatic) {
        // Foreground synchronization is quiet and best-effort; a paused page
        // or temporary connection failure must never interrupt the gallery.
        if (message !== 'AUTO_PAUSED') console.warn('Background Drive sync deferred', message);
      } else if (message.startsWith('AUTH:')) {
        setDriveSyncText('Una cuenta necesita autorizar acceso completo.');
      } else if (message.startsWith('SYNC:')) {
        const stage = message.slice(5);
        console.error('Google Drive sync failed', error);
        setDriveSyncText(`Error de sincronización · ${stage}`);
        flashGalleryMessage(`Google Drive: error en ${stage}`);
      } else {
        console.error('Google Drive sync failed', error);
        setDriveSyncText('La sincronización se detuvo. Toca Sincronizar Google Drive para reintentar.');
      }
    } finally {
      driveSyncInFlightRef.current = false;
      driveSyncAutomaticRef.current = false;
      setDriveSyncing(false);
    }
  }

  // User gestures pause expensive full scans; manual sync remains immediate.
  // A simple timestamp is sufficient: never record gesture location or content.
  useEffect(() => {
    const noteInteraction = () => { lastUserInteractionRef.current = Date.now(); };
    document.addEventListener('pointerdown', noteInteraction, { passive: true });
    document.addEventListener('keydown', noteInteraction);
    return () => {
      document.removeEventListener('pointerdown', noteInteraction);
      document.removeEventListener('keydown', noteInteraction);
    };
  }, []);

  // Foreground-only: establish a non-destructive Drive import boundary,
  // then reconcile approximately every ten minutes while the app is visible.
  useEffect(() => {
    if (!auth?.authenticated || !googleAccounts.some((account) =>
      account.fullDriveAccess && account.lastSyncAt
    )) return;

    let cancelled = false;
    const prepareBaseline = async () => {
      if (foregroundSyncBaselineReadyRef.current || foregroundSyncBaselineBusyRef.current) return;
      foregroundSyncBaselineBusyRef.current = true;
      try {
        const response = await fetch('/api/google/auto-sync/baseline', {
          method: 'POST',
          credentials: 'same-origin',
        });
        if (!cancelled && response.ok) foregroundSyncBaselineReadyRef.current = true;
      } catch {
        // A later foreground timer will retry; nothing is imported until then.
      } finally {
        foregroundSyncBaselineBusyRef.current = false;
      }
    };

    const runForegroundSync = () => {
      if (!foregroundSyncBaselineReadyRef.current) {
        void prepareBaseline();
        return;
      }
      if (
        document.visibilityState !== 'visible' ||
        offlineSyncActiveRef.current ||
        driveSyncInFlightRef.current ||
        driveSyncing ||
        uploading ||
        nativeUploadStatus?.active ||
        aiScanning ||
        semanticIndexingRef.current ||
        aiPanelOpenRef.current ||
        duplicateBusy
      ) return;

      // A full Drive scan rewrites the catalog. Keep it infrequent across
      // restarts; users can always request an immediate manual synchronization.
      let lastFullSync = 0;
      try { lastFullSync = Number(window.localStorage.getItem('hn-cloud-drive-last-full-sync-v1')) || 0; }
      catch { /* Private browsing may reject localStorage. */ }
      const dueAccountIds = dueAutoDriveAccounts(
        googleAccounts, Date.now(), lastFullSync, lastUserInteractionRef.current,
      );
      if (!dueAccountIds.length) return;
      if (Date.now() - foregroundSyncLastAttemptRef.current < 10 * 60_000) return;
      // Only old accounts need a scan; another phone's recent successful
      // Drive reconciliation is already visible in server lastSyncAt.
      void syncGoogleDrives(dueAccountIds, true);
    };

    void prepareBaseline();
    const initial = window.setTimeout(runForegroundSync, 45_000);
    const interval = window.setInterval(runForegroundSync, 2 * 60_000);
    document.addEventListener('visibilitychange', runForegroundSync);
    window.addEventListener('online', runForegroundSync);

    return () => {
      cancelled = true;
      window.clearTimeout(initial);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', runForegroundSync);
      window.removeEventListener('online', runForegroundSync);
    };
  }, [
    auth?.authenticated,
    googleAccounts,
    driveSyncing,
    uploading,
    nativeUploadStatus?.active,
    aiScanning,
    duplicateBusy,
  ]);

  useEffect(() => {
    if (
      !auth?.authenticated ||
      oauthAutoSyncStartedRef.current ||
      driveSyncing ||
      !googleAccounts.length
    ) {
      return;
    }

    const oauthTarget = oauthAccountId
      ? googleAccounts.find((account) => account.id === oauthAccountId)
      : null;

    if (oauthMessage === 'connected' && oauthAccountId && !oauthTarget) return;

    const unsyncedAccounts = googleAccounts.filter(
      (account) => account.fullDriveAccess && !account.lastSyncAt,
    );

    const targets = oauthMessage === 'connected'
      ? (oauthTarget
          ? [oauthTarget]
          : googleAccounts.filter((account) => account.fullDriveAccess))
      : unsyncedAccounts;

    if (!targets.length) return;

    oauthAutoSyncStartedRef.current = true;
    setDriveSyncText(
      oauthMessage === 'connected'
        ? 'Cuenta conectada · buscando fotos y videos…'
        : 'Buscando fotos y videos de Google Drive…',
    );

    if (oauthMessage === 'connected') {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('google');
      cleanUrl.searchParams.delete('accountId');
      window.history.replaceState(
        window.history.state,
        '',
        cleanUrl.pathname + cleanUrl.search + cleanUrl.hash,
      );
    }

    void syncGoogleDrives(targets.map((account) => account.id));
  }, [
    oauthMessage,
    oauthAccountId,
    auth?.authenticated,
    googleAccounts,
    driveSyncing,
  ]);

  const refreshOfflineOverview = useCallback(async (items: MediaRecord[]) => {
    try {
      const settings = await offlineSettings();
      setOfflinePrefs(settings);
      const state = await offlineProgress(items);
      setOfflineStats(state);
    } catch {
      setOfflineNote('El almacenamiento offline no está disponible en este dispositivo.');
    }
  }, []);

  async function synchronizeOfflinePhotos(automatic = false) {
    if ((automatic && (
          semanticIndexingRef.current || aiPanelOpenRef.current ||
          driveSyncInFlightRef.current || driveSyncing || aiScanning || duplicateBusy
        )) || !auth?.authenticated ||
        offlineSyncActiveRef.current || uploading || nativeUploadStatus?.active) return;
    // Automatic downloads still require confirmed Wi-Fi. Manual downloads may
    // recover from stale Android connectivity indicators after checking the server.
    if (automatic && (offlineMode || !canAutoSyncOnWifi())) return;
    recordDiagnosticAction('offlineSyncStart');
    offlineSyncActiveRef.current = true;
    const controller = new AbortController();
    offlineAbortRef.current = controller;
    let catalogForSync = mediaItems;
    setOfflineNote('');
    setOfflineSyncDetail({done:0,total:0,kind:'Verificando acceso a HAVANA CLOUD',errorCount:0,
      photoCount:offlineStats?.photoCount ?? mediaItems.filter(x=>x.mimeType.startsWith('image/')).length,
      thumbnailsReady:offlineStats?.thumbnailsReady ?? 0,
      previewsReady:offlineStats?.previewsReady ?? 0,
      storedBytes:offlineStats?.storedBytes ?? 0});
    try {
      // Never synchronize or prune using a stale offline catalog. The API
      // response proves access to this private gallery on this device.
      const liveItems = await loadPrivateData();
      if (controller.signal.aborted) return;
      if (!liveItems) {
        throw Error('No se pudo comprobar la conexión con HAVANA CLOUD. Tus fotos guardadas siguen disponibles.');
      }
      catalogForSync = liveItems;
      // An automatic Drive scan may begin during the awaited authenticated
      // catalog read. Never start bulk local preparation against that moving
      // catalog. The next idle foreground attempt will try again.
      if (automatic && driveSyncInFlightRef.current) return;
      if (automatic) {
        // The authoritative online catalog has just been checked. Before
        // repeating thousands of per-photo tasks, cheaply verify receipts,
        // exact versions and Cache Storage existence using the existing
        // offlineProgress reader. NO network/media downloads occur here.
        // Missing, evicted, stale or unreadable local state falls through
        // to the unchanged recovery/synchronization engine.
        const currentLocal = await offlineProgress(liveItems).catch(() => null);
        if (controller.signal.aborted) return;
        if (currentLocal && canSkipPreparedAutoPhotoSync(currentLocal)) {
          recordDiagnosticAction('offlineAutoSyncSkippedReady');
          return;
        }
      }
      const result = await runOfflinePhotoSync(liveItems, setOfflineSyncDetail, controller.signal);
      if (!controller.signal.aborted) {
        // Partial transfers may leave older useful copies behind; do not
        // prune them until a successful complete download.
        if (result.completed && result.errors === 0) await pruneOfflineFiles(liveItems);
        setOfflineNote(result.outOfSpace
          ? 'Se alcanzó el límite offline configurado o el espacio disponible del teléfono. Amplía el límite o libera copias.'
          : result.completed
            ? result.errors
              ? `Sincronización finalizada: ${result.errors} archivos no disponibles.`
              : 'Biblioteca local actualizada.'
            : 'Sincronización parcial. Puedes continuar más tarde.');
      } else {
        setOfflineNote('Sincronización pausada. Se conservan las fotos preparadas.');
      }
    } catch (error) {
      setOfflineNote(error instanceof Error ? error.message : 'No se pudo sincronizar.');
    } finally {
      offlineAbortRef.current = null;
      offlineSyncActiveRef.current = false;
      await refreshOfflineOverview(catalogForSync);
      setOfflineSyncDetail(null);
    }
  }

  function queueOfflinePhotoSync(automatic = false) {
    const work = synchronizeOfflinePhotos(automatic);
    offlineSyncTaskRef.current = work;
    void work.finally(() => {
      if (offlineSyncTaskRef.current === work) offlineSyncTaskRef.current = null;
    }).catch(()=>undefined);
  }

  async function setOfflineEnabled(enabled: boolean) {
    if (!enabled) {
      if (!window.confirm('¿Desactivar la biblioteca offline y borrar sus copias locales? Las fotos de Google Drive no se modificarán.')) return;
      offlineAbortRef.current?.abort();
      try {
        await offlineSyncTaskRef.current?.catch(()=>undefined);
        await offlineCatalogSaveRef.current.catch(()=>undefined);
        await clearAllOfflineData();
        setOfflinePrefs(await offlineSettings());
        setOfflineStats(null);
        setOfflineNote('Copias locales borradas; Google Drive no se modificó.');
      } catch {
        setOfflineNote('No se pudieron borrar todas las copias locales.');
      }
      return;
    }
    try {
      await changeOfflineSettings({enabled: true});
      // Best effort only: some Android WebViews deny persistent storage.
      // The UI never promises retention if the platform refuses it.
      void navigator.storage?.persist?.().catch(() => false);
      await loadPrivateData();
      await refreshOfflineOverview(mediaItems);
      setOfflineNote('Biblioteca offline activada. Pulsa Sincronizar para preparar tus fotos.');
    } catch {
      setOfflineNote('No fue posible habilitar el almacenamiento offline.');
    }
  }

  useEffect(() => {
    if (!auth?.authenticated) return;
    void refreshOfflineOverview(mediaItems);
  }, [auth?.authenticated, showStorageInfo, refreshOfflineOverview]);

  useEffect(() => {
    if (!auth?.authenticated || offlineMode || !offlinePrefs?.enabled || !offlinePrefs.autoWifi) return;
    const attempt = () => {
      // A busy phone is NOT a completed attempt. Defer silently, do not
      // consume the 15-minute cooldown; keep all manual actions unchanged.
      const now = Date.now();
      if (!canStartAutomaticOfflineSync({
        authenticated: auth?.authenticated === true,
        offlineMode,
        enabled: offlinePrefs?.enabled === true,
        autoWifi: offlinePrefs?.autoWifi === true,
        confirmedWifi: canAutoSyncOnWifi(),
        visible: document.visibilityState === 'visible',
        offlineSyncBusy: offlineSyncActiveRef.current,
        driveSyncBusy: driveSyncInFlightRef.current || driveSyncing,
        uploadBusy: uploading || Boolean(nativeUploadStatus?.active),
        analysisBusy: semanticIndexingRef.current || aiPanelOpenRef.current ||
          aiScanning || duplicateBusy,
        now,
        lastAttemptAt: offlineAutoLastRef.current,
      })) return;
      offlineAutoLastRef.current = now;
      queueOfflinePhotoSync(true);
    };
    const start = window.setTimeout(attempt, 20_000);
    const repeat = window.setInterval(attempt, 15 * 60_000);
    window.addEventListener('online', attempt);
    document.addEventListener('visibilitychange', attempt);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(repeat);
      window.removeEventListener('online', attempt);
      document.removeEventListener('visibilitychange', attempt);
    };
  }, [auth?.authenticated, offlineMode, offlinePrefs?.enabled, offlinePrefs?.autoWifi, mediaItems.length, uploading, nativeUploadStatus?.active, driveSyncing, aiScanning, duplicateBusy]);

  useEffect(() => {
    if (!auth?.authenticated || !offlineMode) return;
    let reconnectInProgress = false;
    let lastAttemptAt = 0;
    const reconnect = () => {
      if (reconnectInProgress || document.visibilityState === 'hidden') return;
      if (Date.now() < cloudQuotaUntilRef.current) return;
      // Avoid repeatedly scanning thousands of Durable Object records on
      // simultaneous foreground, focus and online events from Android.
      if (Date.now() - lastAttemptAt < 90_000) return;
      lastAttemptAt = Date.now();
      reconnectInProgress = true;
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 9_000);
      void fetch('/api/auth/status', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
      }).then(async response => {
        if (!response.ok) {
          setOfflineConnectionInfo('Sesión: HTTP ' + response.status);
          return;
        }
        const status = await response.json() as AuthStatus;
        setOfflineConnectionInfo(status.authenticated
          ? 'Sesión confirmada · consultando catálogo…'
          : 'Sesión no autenticada · recuperación de acceso necesaria');
        if (!status.authenticated) {
          setOnlineCatalogVerified(null);
          clearThumbnailManifest();
          setAuth(status);
          setOfflineMode(false);
          return;
        }
        await loadPrivateData();
      }).catch((error: unknown) => {
        const kind = controller.signal.aborted ? 'tiempo de espera agotado (9 s)' :
          error instanceof Error ? error.name : 'error de red';
        setOfflineConnectionInfo('Sesión: sin respuesta · ' + kind);
      }).finally(() => {
        window.clearTimeout(timeout);
        reconnectInProgress = false;
      });
    };
    // Android WebView sometimes resumes without emitting a new 'online' event.
    // Retry when the app returns to the foreground and periodically while
    // using the saved offline library. These reads never alter saved photos.
    const onVisible = () => {
      if (document.visibilityState === 'visible') reconnect();
    };
    const first = window.setTimeout(reconnect, 600);
    // 15 minutes is enough for recovery while foreground/online events give
    // faster wakeups; a 45-second full catalog scan can exhaust free read quota.
    const interval = window.setInterval(reconnect, 15 * 60_000);
    window.addEventListener('online', reconnect);
    window.addEventListener('focus', reconnect);
    window.addEventListener('pageshow', reconnect);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('focus', reconnect);
      window.removeEventListener('pageshow', reconnect);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [auth?.authenticated, offlineMode, loadPrivateData]);

  async function logout() {
    if (offlineMode) {
      setOfflineNote('Para cerrar sesión con seguridad, necesitas recuperar conexión.');
      return;
    }
    offlineAbortRef.current?.abort();
    privateDataReadVersionRef.current += 1;
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST', credentials: 'same-origin',
      });
      if (!response.ok) throw Error('logout_failed');
    } catch {
      setOfflineNote('No se pudo cerrar sesión; comprueba tu conexión.');
      return;
    }

    try {
      window.localStorage.removeItem('hn_trusted_device_token');
    } catch {
      // Ignore local storage failures.
    }
    // Wait for in-flight photo/catalog writes before removing private copies.
    await offlineSyncTaskRef.current?.catch(()=>undefined);
    await offlineCatalogSaveRef.current.catch(()=>undefined);
    // No private offline images or catalog remain after explicit logout.
    await clearAllOfflineData().catch(() => {
      setOfflineNote('No se pudieron borrar las copias offline locales. Revisa el almacenamiento del dispositivo.');
    });
    // Semantic embeddings are private to this WebView account; erase them on logout.
    setShowSemanticSearch(false);
    await clearSemanticSearchIndex().catch(() => {
      setOfflineNote('No se pudo limpiar el índice visual local.');
    });
    setOfflinePrefs(null);
    setOfflineStats(null);
    setOfflineMode(false);
    setOnlineCatalogVerified(null);
    clearThumbnailManifest();

    setAuth((current) => current ? { ...current, authenticated: false } : current);
    setGoogleAccounts([]);
    setGoogleStatus(null);
    setFolders([]);
    setMediaItems([]);
    setCurrentFolderKey(null);
  }

  if (publicPage) return <PublicInfoPage page={publicPage} />;

  if (!auth) {
    return <main className="gate"><small>HAVANA NICE</small><h1>CLOUD</h1><p>Cargando nube privada…</p></main>;
  }

  if (!auth.configured) {
    return (
      <main className="gate">
        <small>HAVANA NICE</small>
        <h1>CLOUD</h1>
        <p>El acceso privado todavía no está configurado.</p>
      </main>
    );
  }

  if (!auth.authenticated) {
    return (
      <main className="gate">
        <small>HAVANA NICE</small>
        <h1>CLOUD</h1>
        <p>Acceso privado al almacenamiento.</p>
        <form onSubmit={login}>
          <label htmlFor="access-password">CONTRASEÑA</label>
          <input
            id="access-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          {loginError && <div className="loginError">{loginError}</div>}
          <button type="submit">ENTRAR</button>
        </form>
      </main>
    );
  }

  return (
    <main className={`shell cloudBrowser minimalCloud ${currentFolder ? 'galleryInsideAlbum' : 'galleryAlbumsRoot'} ${selectedMediaKeys.length ? 'selectionMode' : ''}`}>
      {nativeVideoDiagnostic && (
        <div className="videoDiagnosticBackdrop" role="dialog" aria-modal="true" aria-label="Diagnóstico del reproductor">
          <div className="videoDiagnosticSheet">
            <div className="videoDiagnosticHandle" aria-hidden="true" />
            <div className="videoDiagnosticHeader">
              <div>
                <strong>Diagnóstico del reproductor</strong>
                <small>Android detectó información útil del último cierre.</small>
              </div>
            </div>
            <pre>{nativeVideoDiagnostic}</pre>
            <div className="videoDiagnosticActions">
              <button onClick={() => void copyNativeVideoDiagnostic()}>COPIAR</button>
              <button onClick={dismissNativeVideoDiagnostic}>OCULTAR</button>
            </div>
          </div>
        </div>
      )}

      {nativeUploadStatus?.active && (
        <div className="nativeUploadBar" role="status" aria-live="polite">
          <div>
            <b>SUBIENDO EN SEGUNDO PLANO</b>
            <span>
              {nativeUploadStatus.text}
              {nativeUploadStatus.totalBytes
                ? ` · ${formatFileSize(nativeUploadStatus.sentBytes ?? 0)} de ${formatFileSize(nativeUploadStatus.totalBytes)}`
                : ''}
            </span>
          </div>
          <strong>{nativeUploadStatus.percent}%</strong>
          {nativeUploadStatus.workerState && nativeUploadStatus.workerState !== 'RUNNING' && (
            <small style={{ display: 'block', width: '100%', marginTop: 4 }}>
              La cola permanece guardada. Android intentará recuperarla sin volver a subir archivos ya confirmados.
            </small>
          )}
        </div>
      )}

      {nativeUploadStatus?.error && !nativeUploadStatus.active && (
        <div className="status error">{nativeUploadStatus.error}</div>
      )}
      {offlineMode && (
        <div className="status success">
          Biblioteca local · mostrando fotos guardadas mientras se recupera el acceso a HAVANA CLOUD
          {offlineConnectionInfo && (
            <small style={{display:'block', marginTop:6}} role="status">Conexión privada: {offlineConnectionInfo}</small>
          )}
        </div>
      )}

      {oauthMessage === 'connected' && (
        <div className="status success">Google Drive conectado · preparando tus fotos y videos…</div>
      )}
      {driveSyncing && !driveSyncAutomaticRef.current && (
        <div className="status success">Sincronizando Google Drive · {driveSyncText || 'buscando fotos y videos…'}</div>
      )}
      {oauthMessage === 'error' && (
        <div className="status error">La conexión con Google Drive falló. Intenta de nuevo.</div>
      )}

      <header className="galleryHeader">
        {selectedMediaKeys.length > 0 && (
          <div className="gallerySelectionHeader">
            <button
              className="gallerySelectionClose"
              onClick={() => {
                setSelectedMediaKeys([]);
                setShowMoveMedia(false);
              }}
              aria-label="Cancelar selección"
            >
              ×
            </button>
            <strong>{selectedMediaKeys.length}</strong>
            <div className="gallerySelectionActions">
              <button
                className="galleryDownloadAction"
                onClick={downloadSelectedMedia}
                aria-label="Descargar archivos seleccionados"
              >
                DESCARGAR
              </button>
              <button
                className="galleryMoveAction"
                onClick={() => setShowMoveMedia(true)}
                aria-label="Mover archivos seleccionados"
              >
                MOVER
              </button>
              <button
                className="galleryDeleteAction"
                onClick={() => requestDeleteMedia(selectedMediaKeys)}
                aria-label="Borrar archivos seleccionados"
              >
                BORRAR
              </button>
            </div>
          </div>
        )}

        <div className={`galleryTitleRow ${selectedMediaKeys.length ? 'selectionHidden' : ''}`}>
          {currentFolder ? (
            <>
              <button
                className="galleryBack"
                onClick={() => {
                  setGallerySearch('');
                  setShowGallerySearch(false);
                  setShowGalleryMenu(false);
                  backFromFolder(currentFolder.parentKey);
                }}
                aria-label="Volver a la carpeta anterior"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15 4.5 7.5 12 15 19.5" />
                </svg>
              </button>
              <h1 key={currentFolder.key}>{currentFolder.name}</h1>
            </>
          ) : (
            <h1>Álbumes</h1>
          )}

          <div className="galleryHeaderActions">
            <button
              onClick={() => {
                setShowGalleryMenu(false);
                if (showGallerySearch) {
                  closeHistoryLayer('hnSearch', () => setShowGallerySearch(false));
                } else {
                  setShowGallerySearch(true);
                }
              }}
              aria-label="Buscar"
              title="Buscar"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="6.5" />
                <path d="M16 16l4.5 4.5" />
              </svg>
            </button>
            <button
              className="galleryMore"
              onClick={() => {
                setShowGallerySearch(false);
                if (showGalleryMenu) {
                  closeHistoryLayer('hnGalleryMenu', () => setShowGalleryMenu(false));
                } else {
                  setShowGalleryMenu(true);
                }
              }}
              aria-label="Opciones de vista"
              title="Opciones de vista"
            >
              ⋮
            </button>
          </div>
        </div>

        {!selectedMediaKeys.length && showGallerySearch && (
          <div className="gallerySearchBar">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4.5 4.5" />
            </svg>
            <input
              autoFocus
              value={gallerySearch}
              onChange={(event) => setGallerySearch(event.target.value)}
              placeholder={currentFolder ? 'Buscar en ' + currentFolder.name : 'Buscar álbum o archivo'}
              aria-label="Buscar álbum o archivo"
            />
            {gallerySearch && (
              <button onClick={() => setGallerySearch('')} aria-label="Borrar búsqueda">×</button>
            )}
          </div>
        )}

        {!selectedMediaKeys.length && showGalleryMenu && (
          <>
            <button
              type="button"
              className="contextMenuDismissLayer"
              aria-label="Cerrar opciones de vista"
              onClick={() => closeHistoryLayer('hnGalleryMenu', () => setShowGalleryMenu(false))}
            />
            <div className="galleryViewMenu" role="menu" aria-label="Vista">
              <button className={viewDensity === 0 ? 'active' : ''} onClick={() => { setViewDensity(0); closeHistoryLayer('hnGalleryMenu', () => setShowGalleryMenu(false)); }}>
                <span>Lista</span><i aria-hidden="true">{viewDensity === 0 ? '✓' : ''}</i>
              </button>
              <button className={viewDensity === 1 ? 'active' : ''} onClick={() => { setViewDensity(1); closeHistoryLayer('hnGalleryMenu', () => setShowGalleryMenu(false)); }}>
                <span>Grande</span><i aria-hidden="true">{viewDensity === 1 ? '✓' : ''}</i>
              </button>
              <button className={viewDensity === 2 ? 'active' : ''} onClick={() => { setViewDensity(2); closeHistoryLayer('hnGalleryMenu', () => setShowGalleryMenu(false)); }}>
                <span>Mediana</span><i aria-hidden="true">{viewDensity === 2 ? '✓' : ''}</i>
              </button>
              <button className={viewDensity === 3 ? 'active' : ''} onClick={() => { setViewDensity(3); closeHistoryLayer('hnGalleryMenu', () => setShowGalleryMenu(false)); }}>
                <span>Pequeña</span><i aria-hidden="true">{viewDensity === 3 ? '✓' : ''}</i>
              </button>
            </div>
          </>
        )}
      </header>

      {mediaDragVisual && (() => {
        const dragItem = mediaItems.find((item) => item.key === mediaDragVisual.key);
        if (!dragItem) return null;

        return (
          <div
            ref={mediaDragGhostRef}
            className="mediaDragGhost"
            style={{
              left: mediaDragVisual.x - mediaDragVisual.offsetX,
              top: mediaDragVisual.y - mediaDragVisual.offsetY,
              width: mediaDragVisual.width,
              height: mediaDragVisual.height,
              '--hn-media-drag-x': '0px',
              '--hn-media-drag-y': '0px',
            } as CSSProperties}
            aria-hidden="true"
          >
            <GalleryThumbnail localMode={thumbnailLocalMode} authenticatedItem={onlineCatalogVerified?.get(dragItem.key)} item={dragItem} />
            {dragItem.mimeType.startsWith('video/') && (
              <span className="videoThumbPlay" aria-hidden="true">▶</span>
            )}
            {mediaDragVisual.keys.length > 1 && (
              <span className="mediaDragCount">{mediaDragVisual.keys.length}</span>
            )}
          </div>
        );
      })()}

      {folderDragVisual && (() => {
        const dragFolder = folders.find((folder) => folder.key === folderDragVisual.key);
        if (!dragFolder) return null;

        const dragMedia = albumCoverIndex.directCovers.get(dragFolder.key)
          ?? albumCoverIndex.descendantCovers.get(dragFolder.key) ?? [];
        const dragNested = albumCoverIndex.childCounts.get(dragFolder.key) ?? 0;

        return (
          <div
            ref={folderDragGhostRef}
            className="folderDragGhost"
            style={{
              left: folderDragVisual.x - folderDragVisual.offsetX,
              top: folderDragVisual.y - folderDragVisual.offsetY,
              width: folderDragVisual.width,
            } as CSSProperties}
            aria-hidden="true"
          >
            <span
              ref={cloneFolderDragCover}
              className={'folderPreview albumCover albumCover-' + Math.max(1, dragMedia.length)}
            />
            <span className="tileMeta albumMeta listInfoPanel">
              <b>{dragFolder.name}</b>
              <small>{String(dragMedia.length + dragNested)}</small>
            </span>
          </div>
        );
      })()}

      <section
        ref={galleryGridRef}
        className={`contentCollection ${viewModeClass} ${currentFolder ? 'insideAlbumCollection' : 'albumsCollection'} ${shownFolders.length ? 'hasAlbums' : 'mediaOnly'}`}
        onTouchStart={handleGalleryTouchStart}
        onTouchMove={handleGalleryTouchMove}
        onTouchEnd={handleGalleryTouchEnd}
        onTouchCancel={handleGalleryTouchEnd}
      >
        {shownFolders.map((folder) => {
          const previewMedia = albumCoverIndex.directCovers.get(folder.key)
            ?? albumCoverIndex.descendantCovers.get(folder.key) ?? [];
          const albumMediaCount = albumCoverIndex.directCounts.get(folder.key) ?? 0;
          const nestedFolders = albumCoverIndex.childCounts.get(folder.key) ?? 0;

          return (
            <button
              key={folder.key}
              data-folder-key={folder.key}
              className={`contentTile folderTile samsungAlbumTile ${folderDragVisual?.key === folder.key ? 'folderDraggingSource' : ''} ${folderDragVisual?.groupTargetKey === folder.key ? 'folderGroupTarget' : ''} ${mediaDragVisual?.targetFolderKey === folder.key ? 'mediaDropFolderTarget' : ''}`}
              onPointerDown={(event) => beginFolderLongPress(folder, event)}
              onPointerMove={trackFolderLongPress}
              onPointerUp={(event) => finishFolderPointer(folder, event)}
              onPointerCancel={cancelFolderPointer}
              onPointerLeave={leaveFolderPointer}
              onContextMenu={(event) => {
                event.preventDefault();
                if (!folderDragRef.current) openFolderAction(folder);
              }}
              onClick={() => {
                if (suppressFolderClickRef.current === folder.key) {
                  suppressFolderClickRef.current = null;
                  return;
                }

                openFolderWithHistory(folder.key);
              }}
              aria-label={'Abrir álbum ' + folder.name}
            >
              <span
                className={'folderPreview albumCover albumCover-' + Math.max(1, previewMedia.length)}
                aria-hidden="true"
              >
                {previewMedia.length ? (
                  previewMedia.map((preview) => (
                    <GalleryThumbnail localMode={thumbnailLocalMode} authenticatedItem={onlineCatalogVerified?.get(preview.key)} key={preview.key} item={preview} />
                  ))
                ) : (
                  <span className="emptyAlbumGlyph">
                    <span className="folderShape" />
                  </span>
                )}
              </span>
              <span className="tileMeta albumMeta">
                <b>{folder.name}</b>
                <small>{String(albumMediaCount + nestedFolders)}</small>
                <span className="listMetaLine" aria-hidden="true">
                  <span>ÁLBUM</span>
                  <span>·</span>
                  <span>{albumMediaCount} archivo{albumMediaCount === 1 ? '' : 's'}</span>
                  {nestedFolders > 0 && (
                    <>
                      <span>·</span>
                      <span>{nestedFolders} subálbum{nestedFolders === 1 ? '' : 'es'}</span>
                    </>
                  )}
                </span>
              </span>
            </button>
          );
        })}

        {virtualizeGalleryGrid && galleryTopSpacer > 0 && (
          <div className="galleryVirtualSpacer" style={{ height: galleryTopSpacer }} aria-hidden="true" />
        )}
        {galleryRenderMedia.map((item) => {
          const isVideo = item.mimeType.startsWith('video/');

          return (
            <article
              data-media-key={item.key}
              className={`contentTile mediaTile ${selectedMediaKeys.includes(item.key) ? 'selected' : ''} ${mediaDragVisual?.keys.includes(item.key) ? 'mediaDraggingSource' : ''} ${mediaDragVisual?.targetMediaKey === item.key ? 'mediaDropMediaTarget' : ''}`}
              key={item.key}
            >
              <button
                className="mediaPreview mediaOpenButton"
                onPointerDown={(event) => beginMediaLongPress(item.key, event)}
                onPointerMove={trackMediaLongPress}
                onPointerUp={(event) => finishMediaPointer(item.key, event)}
                onPointerCancel={cancelMediaPointer}
                onPointerLeave={leaveMediaPointer}
                onContextMenu={(event) => {
                  event.preventDefault();
                  if (!selectedMediaKeys.includes(item.key)) {
                    toggleMediaSelection(item.key);
                  }
                }}
                onClick={() => {
                  if (suppressMediaClickRef.current === item.key) {
                    suppressMediaClickRef.current = null;
                    return;
                  }

                  if (selectedMediaKeys.length > 0) {
                    toggleMediaSelection(item.key);
                    return;
                  }

                  setActionMedia(null);

                  if (isVideo && window.HavanaNativeMedia?.isAvailable?.() &&
                      !shouldProbeWithExistingWebViewer(item, true)) {
                    const videos = visibleMedia.filter((entry) => entry.mimeType.startsWith('video/'));
                    const nativeIndex = videos.findIndex((entry) => entry.key === item.key);

                    // WebView can keep an incomplete Media3 cache entry after
                    // a video was attempted with no internet. Record that
                    // particular key and bypass ONLY its original URL cache
                    // entry on subsequent online opens. All other videos,
                    // photo caches and Google Drive originals are unchanged.
                    const noConnection = offlineMode || navigator.onLine === false;
                    const recoveryStorage = (() => {
                      try { return window.localStorage; } catch { return null; }
                    })();
                    if (noConnection) {
                      noteNativeVideoOpenedOffline(item.key, recoveryStorage);
                    }
                    const offlineOpenedKeys = readPreviouslyOpenedOfflineVideos(recoveryStorage);
                    recordDiagnosticAction('openVideoNative');
                    window.HavanaNativeMedia.openVideos(
                      JSON.stringify({
                        index: Math.max(0, nativeIndex),
                        items: videos.map((video) => ({
                          key: video.key,
                          name: video.name,
                          url: nativeVideoContentUrl(video, noConnection, offlineOpenedKeys),
                          posterUrl: `/api/media/${encodeURIComponent(video.key)}/thumbnail`,
                        })),
                      }),
                    );
                    return;
                  }

                  const index = visibleMedia.findIndex((entry) => entry.key === item.key);
                  if (index < 0) return;
                  if (isIncidentVideo(item) && window.HavanaNativeMedia?.isAvailable?.()) {
                    setVideoWebProbeResult({key: item.key, message: 'Prueba web: toca ▶ para comprobar si este visor reproduce el video.'});
                    recordDiagnosticAction('openVideoWeb');
                  }
                  viewerNeedsPositionRef.current = true;
                  viewerSettledIndexRef.current = index;
                  setViewerWindowAnchor(index);
                  setViewerIndex(index);
                  setViewerPlaying(false);
                  setViewerTime(0);
                  setViewerDuration(videoDurations[item.key] ?? 0);
                  setViewerControlsVisible(true);
                  setViewerPhotoZoom(1);
                }}
                aria-label={item.mimeType.startsWith('audio/') ? `Abrir audio ${item.name}` : isVideo ? `Abrir video ${item.name}` : `Abrir foto ${item.name}`}
              >
                <GalleryThumbnail localMode={thumbnailLocalMode} authenticatedItem={onlineCatalogVerified?.get(item.key)} item={item} />

                {isVideo && (
                  <span className="videoThumbPlay" aria-hidden="true">▶</span>
                )}

                {isVideo && formatDuration(videoDurations[item.key]) && (
                  <span className="videoDuration">
                    {formatDuration(videoDurations[item.key])}
                  </span>
                )}

                {selectedMediaKeys.includes(item.key) && (
                  <span className="gallerySelectionMark" aria-hidden="true">✓</span>
                )}
              </button>

              <div className="tileMeta mediaInfo listInfoPanel">
                <b>{item.name}</b>
                <small>{formatFileSize(item.size)}</small>
                <span className="listMetaLine" aria-hidden="true">
                  <span>{item.mimeType.startsWith('audio/') ? 'AUDIO' : isVideo ? 'VIDEO' : 'FOTO'}</span>
                  <span>·</span>
                  <span>{formatFileSize(item.size)}</span>
                  <span>·</span>
                  <span>
                    {new Date(item.uploadedAt).toLocaleDateString('es-MX', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </span>
              </div>
            </article>
          );
        })}
        {virtualizeGalleryGrid && galleryBottomSpacer > 0 && (
          <div className="galleryVirtualSpacer" style={{ height: galleryBottomSpacer }} aria-hidden="true" />
        )}

        {!shownFolders.length && !shownMedia.length && (
          <div className="emptyCloud unifiedEmpty">
            <h2>
              {normalizedSearch
                ? 'Sin resultados'
                : currentFolder
                  ? 'Álbum vacío'
                  : 'Tu nube está vacía'}
            </h2>
            <p>
              {normalizedSearch
                ? 'Prueba con otro nombre.'
                : 'Toca + para crear una carpeta o subir fotos y videos.'}
            </p>
          </div>
        )}
      </section>

      {deleteMediaKeys && deleteMediaKeys.length > 0 && (
        <div
          className="deleteMediaBackdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar borrado"
          onClick={cancelDeleteMedia}
        >
          <div className="deleteMediaSheet" onClick={(event) => event.stopPropagation()}>
            <div className="deleteMediaHandle" aria-hidden="true" />
            <div className="deleteMediaIcon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M8 9v8M12 9v8M16 9v8" />
                <path d="M5 6h14M9 6l1-2h4l1 2M7 6l1 14h8l1-14" />
              </svg>
            </div>
            <h2>
              {deleteMediaKeys.length === 1
                ? '¿Mover este archivo a Papelera?'
                : `¿Mover ${deleteMediaKeys.length} archivos a Papelera?`}
            </h2>
            <p>
              Dejarán de aparecer en la galería y pasarán a la Papelera. Puedes restaurarlos después.
            </p>
            <div className="deleteMediaActions">
              <button
                onClick={cancelDeleteMedia}
                disabled={deletingMedia}
              >
                CANCELAR
              </button>
              <button
                className="danger"
                onClick={() => void confirmDeleteMedia()}
                disabled={deletingMedia}
              >
                {deletingMedia ? 'MOVIENDO…' : 'MOVER A PAPELERA'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showMoveMedia && selectedMediaKeys.length > 0 && (
        <div
          className="moveSheetBackdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Mover a álbum"
          onClick={() => !movingMedia && closeHistoryLayer('hnMoveMedia', () => setShowMoveMedia(false))}
        >
          <div className="moveSheet" onClick={(event) => event.stopPropagation()}>
            <div className="moveSheetHandle" aria-hidden="true" />
            <div className="moveSheetHeader">
              <div>
                <strong>Mover a álbum</strong>
                <small>
                  {selectedMediaKeys.length} seleccionado{selectedMediaKeys.length === 1 ? '' : 's'}
                </small>
              </div>
              <button
                onClick={() => closeHistoryLayer('hnMoveMedia', () => setShowMoveMedia(false))}
                disabled={movingMedia}
                aria-label="Cerrar"
              >
                ×
              </button>
            </div>

            <div className="moveTargets">
              <button
                className={currentFolderKey === null ? 'current' : ''}
                onClick={() => void moveSelectedMedia(null)}
                disabled={movingMedia || currentFolderKey === null}
              >
                <span className="moveFolderIcon" aria-hidden="true" />
                <span>
                  <b>Álbumes</b>
                  <small>Raíz</small>
                </span>
              </button>

              {folders.map((folder) => (
                <button
                  key={folder.key}
                  className={currentFolderKey === folder.key ? 'current' : ''}
                  onClick={() => void moveSelectedMedia(folder.key)}
                  disabled={movingMedia || currentFolderKey === folder.key}
                >
                  <span className="moveFolderIcon" aria-hidden="true" />
                  <span>
                    <b>{folder.name}</b>
                    <small>{folderDisplayPath(folder)}</small>
                  </span>
                </button>
              ))}
            </div>

            {movingMedia && <div className="moveProgress">MOVIENDO…</div>}
          </div>
        </div>
      )}

      {folderAction && (() => {
        const stats = getFolderStats(folderAction.key);
        const blockedTargets = getFolderDescendantKeys(folderAction.key);
        blockedTargets.add(folderAction.key);

        return (
          <div
            className="folderActionBackdrop"
            role="dialog"
            aria-modal="true"
            aria-label={'Opciones de ' + folderAction.name}
            onClick={() => !folderBusy && closeHistoryLayer('hnFolderActionKey', () => setFolderAction(null))}
          >
            <div className="folderActionSheet" onClick={(event) => event.stopPropagation()}>
              <div className="folderActionHandle" aria-hidden="true" />

              <div className="folderActionTop">
                <span className="folderActionIcon" aria-hidden="true" />
                <div>
                  <strong>{folderAction.name}</strong>
                  <small>{folderDisplayPath(folderAction)}</small>
                </div>
                <button
                  className="folderActionClose"
                  onClick={() => closeHistoryLayer('hnFolderActionKey', () => setFolderAction(null))}
                  disabled={folderBusy}
                  aria-label="Cerrar"
                >
                  ×
                </button>
              </div>

              {folderActionMode === 'details' && (
                <>
                  <div className="folderStats">
                    <div>
                      <span>ESPACIO USADO</span>
                      <b>{formatFileSize(stats.bytes)}</b>
                    </div>
                    <div>
                      <span>ARCHIVOS</span>
                      <b>{stats.files}</b>
                    </div>
                    <div>
                      <span>SUBÁLBUMES</span>
                      <b>{stats.subfolders}</b>
                    </div>
                  </div>

                  <div className="folderDetailLine">
                    <span>Creado</span>
                    <b>{new Date(folderAction.createdAt).toLocaleDateString('es-MX')}</b>
                  </div>

                  <div className="folderActionButtons">
                    <button
                      onClick={() => {
                        setFolderRename(folderAction.name);
                        setFolderActionMode('rename');
                      }}
                    >
                      RENOMBRAR
                    </button>
                    <button onClick={() => setFolderActionMode('move')}>
                      MOVER
                    </button>
                    <button
                      className="folderDeleteAction"
                      onClick={() => setFolderActionMode('delete')}
                    >
                      BORRAR
                    </button>
                  </div>
                </>
              )}

              {folderActionMode === 'rename' && (
                <div className="folderRenamePanel">
                  <label htmlFor="folder-rename-input">NOMBRE DEL ÁLBUM</label>
                  <input
                    id="folder-rename-input"
                    autoFocus
                    value={folderRename}
                    maxLength={120}
                    onChange={(event) => setFolderRename(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void renameFolderAction();
                    }}
                  />
                  <div>
                    <button
                      onClick={() => {
                        setFolderRename(folderAction.name);
                        setFolderActionMode('details');
                      }}
                      disabled={folderBusy}
                    >
                      CANCELAR
                    </button>
                    <button
                      className="primary"
                      onClick={() => void renameFolderAction()}
                      disabled={folderBusy || !folderRename.trim()}
                    >
                      {folderBusy ? 'GUARDANDO…' : 'GUARDAR'}
                    </button>
                  </div>
                </div>
              )}

              {folderActionMode === 'move' && (
                <div className="folderMovePanel">
                  <div className="folderMoveTitle">
                    <button
                      onClick={() => setFolderActionMode('details')}
                      disabled={folderBusy}
                      aria-label="Volver"
                    >
                      ‹
                    </button>
                    <div>
                      <strong>Mover álbum</strong>
                      <small>Elige una nueva ubicación</small>
                    </div>
                  </div>

                  <div className="folderMoveTargets">
                    <button
                      className={folderAction.parentKey === null ? 'current' : ''}
                      disabled={folderBusy || folderAction.parentKey === null}
                      onClick={() => void moveFolderAction(null)}
                    >
                      <span className="moveFolderIcon" aria-hidden="true" />
                      <span>
                        <b>Álbumes</b>
                        <small>Raíz</small>
                      </span>
                    </button>

                    {folders
                      .filter((target) => !blockedTargets.has(target.key))
                      .map((target) => (
                        <button
                          key={target.key}
                          className={folderAction.parentKey === target.key ? 'current' : ''}
                          disabled={folderBusy || folderAction.parentKey === target.key}
                          onClick={() => void moveFolderAction(target.key)}
                        >
                          <span className="moveFolderIcon" aria-hidden="true" />
                          <span>
                            <b>{target.name}</b>
                            <small>{folderDisplayPath(target)}</small>
                          </span>
                        </button>
                      ))}
                  </div>

                  {folderBusy && <div className="folderActionProgress">MOVIENDO…</div>}
                </div>
              )}

              {folderActionMode === 'delete' && (
                <div className="folderDeletePanel">
                  <strong>¿Borrar “{folderAction.name}”?</strong>
                  <p>
                    {stats.files > 0 || stats.subfolders > 0
                      ? `También se quitarán ${stats.subfolders} subálbum${stats.subfolders === 1 ? '' : 'es'} y ${stats.files} archivo${stats.files === 1 ? '' : 's'} de esta carpeta. Los archivos irán a Papelera.`
                      : 'La carpeta está vacía y se eliminará de HAVANA NICE CLOUD.'}
                  </p>
                  <div>
                    <button
                      onClick={() => setFolderActionMode('details')}
                      disabled={folderBusy}
                    >
                      CANCELAR
                    </button>
                    <button
                      className="danger"
                      onClick={() => void deleteFolderAction()}
                      disabled={folderBusy}
                    >
                      {folderBusy ? 'BORRANDO…' : 'BORRAR'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {uploadMessage && (
        <div className={`floatingStatus ${uploadMessage.includes('subido') ? 'success' : ''}`}>
          {uploadMessage}
        </div>
      )}

      <input
        ref={uploadInputRef}
        className="hiddenUploadInput"
        type="file"
        accept="image/*,video/*,audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,.aif,.aiff"
        multiple
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.currentTarget.value = '';
          void uploadFiles(files);
        }}
      />

      {showPlusMenu && (
        <>
          <button
            type="button"
            className="fabMenuDismissLayer"
            aria-label="Cerrar menú de añadir"
            onClick={() => closeHistoryLayer('hnPlus', () => setShowPlusMenu(false))}
          />
          <div className="fabMenu" role="menu" aria-label="Añadir">
            <button
              onClick={() => {
                hidePlusMenuWithoutNavigation();
                setShowCreateFolder(true);
              }}
            >
              CREAR CARPETA
            </button>
            <button
              onClick={() => {
                hidePlusMenuWithoutNavigation();

                if (window.HavanaNativeUploads?.isAvailable?.()) {
                  recordDiagnosticAction('uploadNativeSelected');
                  window.HavanaNativeUploads.pickFiles(
                    currentFolderKey ?? '',
                    currentFolder?.name ?? 'RAÍZ',
                  );
                  return;
                }

                uploadInputRef.current?.click();
              }}
              disabled={uploading}
            >
              {uploading ? 'SUBIENDO…' : 'SUBIR FOTO / VIDEO / AUDIO'}
            </button>
          </div>
        </>
      )}

      <nav className="bottomDock" aria-label="Navegación principal">
        <button
          className="dockItem"
          onClick={() => {
            hidePlusMenuWithoutNavigation();
            if (showStorageInfo) {
              closeHistoryLayer('hnProfile', () => setShowStorageInfo(false));
            } else {
              setShowStorageInfo(true);
            }
          }}
          aria-label="Perfil y almacenamiento"
        >
          <span className="dockIcon" aria-hidden="true">○</span>
          <small>PERFIL</small>
        </button>

        <button
          className={`dockAdd ${showPlusMenu ? 'open' : ''}`}
          onClick={() => {
            if (showPlusMenu) {
              closeHistoryLayer('hnPlus', () => setShowPlusMenu(false));
            } else {
              setShowPlusMenu(true);
            }
          }}
          aria-label="Crear carpeta o subir foto, video o audio"
        >
          +
        </button>

        <button
          className="dockItem"
          onClick={() => {
            hidePlusMenuWithoutNavigation();
            if (showAiPanel) {
              closeHistoryLayer('hnAi', () => setShowAiPanel(false));
            } else {
              setShowAiPanel(true);
            }
          }}
          aria-label="IA"
        >
          <span className="dockIcon dockAi" aria-hidden="true">✦</span>
          <small>IA</small>
        </button>
      </nav>

      {showCreateFolder && (
        <div
          className="backdrop createFolderBackdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Crear carpeta"
          onPointerDown={(event) => {
            if (event.target !== event.currentTarget) return;
            setNewFolderName('');
            closeHistoryLayer('hnCreateFolder', () => setShowCreateFolder(false));
          }}
        >
          <form
            className="modal folderModal samsungFolderModal"
            onSubmit={createFolder}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <small>NUEVA CARPETA</small>
            <h2>Crear carpeta</h2>
            <input
              autoFocus
              type="text"
              placeholder="Nombre de la carpeta"
              value={newFolderName}
              onChange={(event) => setNewFolderName(event.target.value)}
              required
            />
            <button type="submit" disabled={creatingFolder || !newFolderName.trim()}>
              {creatingFolder ? 'CREANDO…' : 'CREAR'}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setNewFolderName('');
                closeHistoryLayer('hnCreateFolder', () => setShowCreateFolder(false));
              }}
            >
              CANCELAR
            </button>
          </form>
        </div>
      )}

      {showInstallHelp && (
        <div className="backdrop" role="dialog" aria-modal="true" aria-label="Instalar aplicación">
          <div className="modal">
            <small>INSTALAR</small>
            <h2>Instalar HAVANA NICE CLOUD</h2>
            <p>
              Si no se abrió la ventana de instalación, abre esta página directamente en Chrome,
              toca el menú de tres puntos y elige “Añadir a pantalla de inicio” o “Instalar aplicación”.
            </p>
            <button className="secondary" onClick={() => closeHistoryLayer('hnInstallHelp', () => setShowInstallHelp(false))}>
              CERRAR
            </button>
          </div>
        </div>
      )}

      {viewerMedia && viewerIndex !== null && (
        <div
          className="mediaViewerScreen"
          role="dialog"
          aria-modal="true"
          aria-label="Visor de fotos, videos y audios"
        >
          <div className={`viewerTopBar viewerChrome ${viewerControlsVisible ? 'is-visible' : 'is-hidden'}`}>
            <button
              className="viewerClose"
              aria-label="Volver"
              onClick={() => {
                Object.values(viewerVideoRefs.current).forEach((video) => video?.pause());
                if (window.history.state?.hnViewer === true) {
                  window.history.back();
                } else {
                  setViewerIndex(null);
                }
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 4.5 7.5 12 15 19.5" />
              </svg>
            </button>
            <div className="viewerTopMeta">
              <strong>{viewerMedia.name}</strong>
              <small>{viewerIndex + 1} / {visibleMedia.length}</small>
            </div>
          </div>

          <div
            ref={viewerCarouselRef}
            className={`mediaCarousel ${viewerPhotoZoom > 1 ? 'photoZoomed' : ''}`}
            onScroll={(event) => {
              const carousel = event.currentTarget;
              if (!carousel.clientWidth || viewerNeedsPositionRef.current) return;

              // Recenter render window during a rapid multi-slide swipe, not
              // only after the settled index changes. This prevents blank gaps.
              const scrollIndex = Math.max(0, Math.min(
                visibleMedia.length - 1,
                Math.round(carousel.scrollLeft / carousel.clientWidth),
              ));
              if (Math.abs(scrollIndex - viewerWindowCenter) >= 2) {
                setViewerWindowAnchor(scrollIndex);
              }

              if (viewerScrollTimerRef.current !== null) {
                window.clearTimeout(viewerScrollTimerRef.current);
              }

              viewerScrollTimerRef.current = window.setTimeout(() => {
                const nextIndex = Math.max(
                  0,
                  Math.min(
                    visibleMedia.length - 1,
                    Math.round(carousel.scrollLeft / carousel.clientWidth),
                  ),
                );

                if (nextIndex === viewerSettledIndexRef.current) return;

                const nextItem = visibleMedia[nextIndex];
                viewerSettledIndexRef.current = nextIndex;

                Object.entries(viewerVideoRefs.current).forEach(([key, video]) => {
                  if (key !== nextItem?.key) {
                    video?.pause();
                    if (video) video.currentTime = 0;
                  }
                });

                recordDiagnosticAction('viewerSwipe');
                setViewerIndex(nextIndex);
                setViewerPlaying(false);
                setViewerTime(0);
                setViewerDuration(
                  nextItem ? (videoDurations[nextItem.key] ?? 0) : 0,
                );
                setViewerControlsVisible(true);
                setViewerPhotoZoom(1);
              }, 90);
            }}
          >
            {viewerWindowStart > 0 && (
              <div
                className="mediaViewerSpacer"
                style={{ flexBasis: `${viewerWindowStart * 100}%` }}
                aria-hidden="true"
              />
            )}
            {visibleMedia.slice(viewerWindowStart, viewerWindowEnd).map((item, offset) => {
              const index = viewerWindowStart + offset;
              const isVideo = item.mimeType.startsWith('video/');
              const isActive = index === viewerIndex;
              // Render lightweight neighboring images around the visible swipe
              // position too, even before the settled index updates.
              const isNear = Math.abs(index - viewerIndex) <= 1 ||
                Math.abs(index - viewerWindowCenter) <= 1;

              return (
                <section
                  className="mediaViewerSlide"
                  key={item.key}
                  aria-label={item.name}
                >
                  {item.mimeType.startsWith('audio/') ? (
                    isActive ? (
                      <div className="hnAudioViewer" onClick={(event) => event.stopPropagation()}>
                        <AudioFileArtwork />
                        <strong>{item.name}</strong>
                        <small>{formatFileSize(item.size)} · AUDIO</small>
                        <audio key={item.key} src={`/api/media/${encodeURIComponent(item.key)}/content`}
                          controls preload="metadata" aria-label={`Reproducir ${item.name}`}>
                          Tu dispositivo no admite este formato de audio. Descarga el original.
                        </audio>
                        <p>Si este formato no se reproduce, puedes descargar el original.</p>
                      </div>
                    ) : null
                  ) : isVideo ? (
                    isNear ? (
                    <div
                      className="viewerMediaSurface"
                      role="button"
                      tabIndex={0}
                      aria-label={
                        isActive && viewerPlaying
                          ? 'Pausar video'
                          : 'Reproducir video'
                      }
                      onClick={() => {
                        if (!isActive) return;
                        const video = viewerVideoRefs.current[item.key];
                        if (!video) return;

                        setViewerControlsVisible(true);

                        if (video.paused) {
                          void video.play().catch(() => undefined);
                        } else {
                          video.pause();
                        }
                      }}
                    >
                      {isActive ? (
                      <video
                        ref={(node) => {
                          if (node) viewerVideoRefs.current[item.key] = node;
                          else delete viewerVideoRefs.current[item.key];
                        }}
                        className="viewerVideo"
                        src={`/api/media/${encodeURIComponent(item.key)}/content`}
                        poster={`/api/media/${encodeURIComponent(item.key)}/thumbnail`}
                        preload="auto"
                        playsInline
                        disablePictureInPicture
                        onLoadedMetadata={(event) => {
                          const duration = event.currentTarget.duration;
                          if (Number.isFinite(duration) && duration > 0) {
                            setVideoDurations((current) => {
                              if (current[item.key] === duration) return current;
                              const next = { ...current, [item.key]: duration };
                              // Only recent viewed videos need duration labels.
                              // Avoid retaining an unbounded metadata map.
                              const keys = Object.keys(next);
                              if (keys.length > 256) delete next[keys[0]];
                              return next;
                            });
                            if (isActive) setViewerDuration(duration);
                          }
                        }}
                        onError={(event) => {
                          recordDiagnosticAction('webVideoError');
                          recordDiagnosticIssue('Video web', 'Error multimedia');
                          if (isIncidentVideo(item) && window.HavanaNativeMedia?.isAvailable?.()) {
                            const video = event.currentTarget;
                            setVideoWebProbeResult({key:item.key,
                              message: describeWebVideoError(video.error?.code, video.networkState, video.readyState)});
                          }
                        }}
                        onCanPlay={(event) => {
                          if (isActive && viewerTime > 0 && Math.abs(event.currentTarget.currentTime - viewerTime) > 0.5) {
                            event.currentTarget.currentTime = viewerTime;
                          }
                        }}
                        onTimeUpdate={(event) => {
                          if (isActive) setViewerTime(event.currentTarget.currentTime);
                        }}
                        onPlay={() => {
                          if (isActive) setViewerPlaying(true);
                        }}
                        onPlaying={() => {
                          if (isActive && isIncidentVideo(item) && window.HavanaNativeMedia?.isAvailable?.()) {
                            setVideoWebProbeResult({key:item.key,
                              message:'Prueba web: reproduciendo correctamente con el visor existente.'});
                          }
                        }}
                        onPause={() => {
                          if (isActive) {
                            setViewerPlaying(false);
                            setViewerControlsVisible(true);
                          }
                        }}
                        onEnded={() => {
                          if (isActive) setViewerPlaying(false);
                        }}
                      />
                      ) : (
                        <img
                          className="viewerVideo viewerVideoPoster"
                          src={`/api/media/${encodeURIComponent(item.key)}/thumbnail`}
                          alt=""
                          aria-hidden="true"
                          decoding="async"
                          draggable={false}
                        />
                      )}

                      {isActive && isIncidentVideo(item) && window.HavanaNativeMedia?.isAvailable?.() && (
                        <small role="status" aria-live="polite" style={{position:'absolute',top:14,left:12,right:12,zIndex:5,padding:'8px 10px',borderRadius:8,background:'rgba(0,0,0,.78)',color:'#fff',fontSize:12,lineHeight:1.35}}>
                          {videoWebProbeResult?.key === item.key ? videoWebProbeResult.message : 'Prueba de reproducción web (solo este video).'}
                        </small>
                      )}
                      {isActive && !viewerPlaying && (
                        <span className="viewerPlay" aria-hidden="true">▶</span>
                      )}
                    </div>
                    ) : null
                  ) : (
                    isNear ? (
                      <ViewerPhotoSurface
                        item={item}
                        isActive={isActive}
                        prepareLocal={Math.abs(index - viewerIndex) <= 1}
                        offlineMode={offlineMode}
                        localMode={thumbnailLocalMode}
                        authenticatedItem={onlineCatalogVerified?.get(item.key)}
                        onZoomChange={setViewerPhotoZoom}
                        setControlsVisible={setViewerControlsVisible}
                      />
                    ) : null
                  )}
                </section>
              );
            })}
            {viewerWindowEnd < visibleMedia.length && (
              <div
                className="mediaViewerSpacer"
                style={{ flexBasis: `${(visibleMedia.length - viewerWindowEnd) * 100}%` }}
                aria-hidden="true"
              />
            )}
          </div>

          {viewerMedia.mimeType.startsWith('video/') && (
            <div
              className={`viewerTimeline viewerChrome ${viewerControlsVisible ? 'is-visible' : 'is-hidden'}`}
              onClick={(event) => event.stopPropagation()}
            >
              <span>{formatDuration(viewerTime) || '0:00'}</span>
              <input
                type="range"
                min="0"
                max={viewerDuration || 0}
                step="0.1"
                value={Math.min(viewerTime, viewerDuration || 0)}
                aria-label="Posición del video"
                onChange={(event) => {
                  const value = Number(event.target.value);
                  setViewerTime(value);
                  const video = viewerVideoRefs.current[viewerMedia.key];
                  if (video) video.currentTime = value;
                }}
              />
              <span>{formatDuration(viewerDuration) || '0:00'}</span>
            </div>
          )}

          <div className={`viewerBottomBar viewerChrome ${viewerControlsVisible ? 'is-visible' : 'is-hidden'}`}>
            <button
              onClick={() => {
                setSelectedMedia(viewerMedia);
              }}
              aria-label="Ver detalles"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="8.25" />
                <path d="M12 10.7v5.1M12 7.8h.01" />
              </svg>
              <span>Detalles</span>
            </button>
            <button
              onClick={() => downloadMediaRecords([viewerMedia])}
              aria-label="Descargar"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 4v10" />
                <path d="m8.2 10.4 3.8 3.8 3.8-3.8" />
                <path d="M5 18.5h14" />
              </svg>
              <span>Descargar</span>
            </button>
            <button
              className="danger"
              onClick={() => requestDeleteMedia([viewerMedia.key])}
              aria-label="Borrar"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7.5 8.5v9.2c0 .8.6 1.3 1.4 1.3h6.2c.8 0 1.4-.5 1.4-1.3V8.5" />
                <path d="M6 6.5h12M9.5 6.5V4.8h5v1.7" />
              </svg>
              <span>Borrar</span>
            </button>
          </div>
        </div>
      )}

      {selectedMedia && (
        <div
          className="backdrop mediaDetailsBackdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Detalles del archivo"
          onClick={() => closeHistoryLayer('hnMediaDetailsKey', () => setSelectedMedia(null))}
        >
          <div className="modal mediaDetailsSheet" onClick={(event) => event.stopPropagation()}>
            <small>DETALLES</small>
            <h2>{selectedMedia.name}</h2>

            <div className="mediaDetailPreview">
              {selectedMedia.mimeType.startsWith('audio/') ? (
                <div className="hnAudioDetail">
                  <AudioFileArtwork />
                  <audio src={`/api/media/${encodeURIComponent(selectedMedia.key)}/content`}
                    controls preload="metadata" aria-label={`Reproducir ${selectedMedia.name}`} />
                </div>
              ) : selectedMedia.mimeType.startsWith('video/') ? (
                <video
                  src={`/api/media/${encodeURIComponent(selectedMedia.key)}/content`}
                  poster={`/api/media/${encodeURIComponent(selectedMedia.key)}/thumbnail`}
                  preload="metadata"
                  muted
                  playsInline
                  controls
                />
              ) : (
                <img
                  src={`/api/media/${encodeURIComponent(selectedMedia.key)}/thumbnail`}
                  alt={selectedMedia.name}
                />
              )}
            </div>

            <dl className="mediaDetailsList">
              <div>
                <dt>UBICACIÓN</dt>
                <dd>
                  Google Drive · {
                    googleAccounts.find((account) => account.id === selectedMedia.accountId)?.displayName
                    || selectedMedia.accountEmail
                  }
                </dd>
              </div>
              <div>
                <dt>CUENTA</dt>
                <dd>{selectedMedia.accountEmail}</dd>
              </div>
              <div>
                <dt>TAMAÑO</dt>
                <dd>{formatFileSize(selectedMedia.size)}</dd>
              </div>
              <div>
                <dt>CARPETA</dt>
                <dd>{folders.find((folder) => folder.key === selectedMedia.folderKey)?.name || 'RAÍZ'}</dd>
              </div>
              <div>
                <dt>SUBIDO</dt>
                <dd>{new Date(selectedMedia.uploadedAt).toLocaleString('es-MX')}</dd>
              </div>
            </dl>

            <button className="profileTextAction detailsClose" onClick={() => closeHistoryLayer('hnMediaDetailsKey', () => setSelectedMedia(null))}>
              CERRAR
            </button>
          </div>
        </div>
      )}

      {showAiPanel && (() => {
        const analyzedCount = mediaItems.filter((item) => {
          const fingerprint = aiFingerprints[item.key];
          return fingerprint &&
            fingerprint.size === item.size &&
            fingerprint.mimeType === item.mimeType &&
            fingerprint.analysisVersion === 2;
        }).length;
        const analysisPercent = mediaItems.length
          ? Math.round((analyzedCount / mediaItems.length) * 100)
          : 0;
        const exactReclaimable = duplicateScan?.reclaimableBytes ??
          duplicateGroups.reduce((sum, group) => sum + group.reclaimableBytes, 0);
        const qualityItems = aiQualityItems;

        return (
          <section className="aiCenterScreen" role="dialog" aria-modal="true" aria-label="IA de HAVANA NICE CLOUD">
            <div className="aiCenterContent">
              <header className="aiCenterHeader">
                <button
                  className="galleryBack"
                  onClick={() => closeHistoryLayer('hnAi', () => setShowAiPanel(false))}
                  aria-label="Volver"
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M15 4.5 7.5 12 15 19.5" />
                  </svg>
                </button>
                <div>
                  <h1>IA</h1>
                  <small>HAVANA NICE CLOUD</small>
                </div>
                <span className="aiZeroCost">0 PESOS</span>
              </header>

              <section className="aiOverviewCard">
                <div className="aiOverviewTop">
                  <div>
                    <small>BIBLIOTECA INTELIGENTE</small>
                    <strong>{analyzedCount} <i>de {mediaItems.length}</i></strong>
                    <p>archivos estudiados visualmente</p>
                  </div>
                  <span>{analysisPercent}%</span>
                </div>
                <div className="aiProgressTrack">
                  <span style={{ width: `${analysisPercent}%` }} />
                </div>
                <div className="aiPrivacyLine">
                  <span>✦</span>
                  <p>Análisis local en este dispositivo. Los originales permanecen en Google Drive.</p>
                </div>
                <button
                  className="aiAnalyzeNow"
                  onClick={() => void runAiFullAnalysis()}
                  disabled={aiScanning || duplicateBusy || uploading || Boolean(nativeUploadStatus?.active)}
                >
                  {aiRunMode === 'all'
                    ? 'ANALIZANDO TODO…'
                    : 'ANALIZAR TODO DE INICIO A FIN'}
                </button>
              </section>

              <section className="aiModuleSection">
                <h2>Herramientas IA</h2>
                <div className="aiModuleGrid">
                  <div
                    className={`aiModuleCard active clickable ${aiExpandedModule === 'duplicates' ? 'expanded' : ''}`}
                    role={aiExpandedModule === 'duplicates' ? 'region' : 'button'}
                    aria-label={aiExpandedModule === 'duplicates' ? 'Duplicados exactos' : undefined}
                    tabIndex={aiExpandedModule === 'duplicates' ? -1 : 0}
                    onClick={() => {
                      if (aiExpandedModule !== 'duplicates') setAiExpandedModule('duplicates');
                    }}
                    onKeyDown={(event) => {
                      if (aiExpandedModule === 'duplicates' || event.target !== event.currentTarget) return;
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      setAiExpandedModule('duplicates');
                    }}
                  >
                    {aiExpandedModule === 'duplicates' && (
                      <header className="aiModuleDetailHeader">
                        <button
                          type="button"
                          className="galleryBack"
                          aria-label="Volver al Centro IA"
                          onClick={(event) => {
                            event.stopPropagation();
                            closeHistoryLayer('hnAiModule', () => setAiExpandedModule(null));
                          }}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M15 4.5 7.5 12 15 19.5" />
                          </svg>
                        </button>
                        <div>
                          <small>COPIAS EXACTAS</small>
                          <h1>Duplicados</h1>
                        </div>
                        <span>IA</span>
                      </header>
                    )}

                    <div className="aiModuleSummary">
                      <span className="aiModuleIcon">≡</span>
                      <small>EXACTOS</small>
                      <b>Duplicados</b>
                      <strong>{duplicateGroups.length}</strong>
                      <p>
                        {duplicateBusy
                          ? duplicateScan
                            ? `${duplicateScan.checked} de ${duplicateScan.total} revisados`
                            : 'Analizando…'
                          : duplicateGroups.length
                            ? `${formatReclaimableSpace(exactReclaimable)} recuperables`
                            : duplicateScan ? 'Sin duplicados exactos' : 'Pulsa ANALIZAR DUPLICADOS para revisar'}
                      </p>
                      <div className="aiModuleActions">
                        <button
                          className="aiModuleAnalyze"
                          onClick={(event) => {
                            event.stopPropagation();
                            void loadDuplicateGroups(true);
                          }}
                          disabled={duplicateBusy || aiRunMode === 'all' || uploading || Boolean(nativeUploadStatus?.active)}
                        >
                          {duplicateBusy ? 'ANALIZANDO DUPLICADOS…' : 'ANALIZAR DUPLICADOS'}
                        </button>
                      </div>
                    </div>

                    {aiExpandedModule === 'duplicates' && (
                      <div className="aiModulePanel" onClick={(event) => event.stopPropagation()}>
                        <div className="aiInlineSectionTitle">
                          <div>
                            <small>DUPLICADOS EXACTOS</small>
                            <b>{duplicateGroups.length} grupo{duplicateGroups.length === 1 ? '' : 's'}</b>
                          </div>
                          <span>{formatReclaimableSpace(exactReclaimable)}</span>
                        </div>

                        {duplicateGroups.length ? (
                          <div className="aiInlineDuplicateList">
                            {duplicateGroups.map((group, groupIndex) => {
                              const keepKey = duplicateKeepKeys[group.id] || group.items[0]?.key;
                              const copiesToTrash = group.items.filter((item) => item.key !== keepKey);
                              const reclaimable = copiesToTrash.reduce((sum, item) => sum + item.size, 0);
                              const cleaning = duplicateCleaningGroupId === group.id;

                              return (
                                <article
                                  className="aiInlineDuplicateGroup aiReviewOpen"
                                  key={group.id}
                                  onClick={() => {
                                    const keys = group.items.map((item) => item.key);
                                    openAiReviewDetail({
                                      kind: 'duplicate',
                                      id: group.id,
                                      title: `${group.count} copias exactas`,
                                      keys,
                                    });
                                  }}
                                >
                                  <div className="aiInlineGroupTop">
                                    <div>
                                      <small>GRUPO {groupIndex + 1}</small>
                                      <b>{group.count} copias exactas</b>
                                    </div>
                                    <span>{formatReclaimableSpace(reclaimable)}</span>
                                  </div>

                                  <div className="aiInlineDuplicateCopies">
                                    {group.items.map((item) => {
                                      const keeping = item.key === keepKey;
                                      return (
                                        <button
                                          key={item.key}
                                          className={`aiInlineDuplicateRow ${keeping ? 'keeping' : ''}`}
                                          onClick={(event) => {
                                            event.stopPropagation();
                                            setDuplicateKeepKeys((current) => ({
                                            ...current,
                                            [group.id]: item.key,
                                          }));
                                          }}
                                          disabled={cleaning}
                                        >
                                          <span className="aiInlineDuplicateThumb">
{item.mimeType.startsWith('audio/') ? <AudioFileArtwork /> : (
                                            <img
                                              src={`/api/media/${encodeURIComponent(item.key)}/thumbnail`}
                                              alt=""
                                              loading="lazy"
                                              decoding="async"
                                            />
                                            )}
                                            {item.mimeType.startsWith('video/') && <i>▶</i>}
                                          </span>
                                          <span className="aiInlineDuplicateMeta">
                                            <b>{item.name}</b>
                                            <small>{formatFileSize(item.size)} · {item.accountEmail}</small>
                                          </span>
                                          <span className={`duplicateKeepBadge ${keeping ? 'active' : ''}`}>
                                            {keeping ? 'CONSERVAR' : 'COPIA'}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>

                                  <button
                                    className="aiInlineTrashCopies"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      void trashExactDuplicateCopies(group);
                                    }}
                                    disabled={cleaning || !copiesToTrash.length}
                                  >
                                    {cleaning
                                      ? 'MOVIENDO…'
                                      : `ENVIAR ${copiesToTrash.length} COPIA${copiesToTrash.length === 1 ? '' : 'S'} A PAPELERA`}
                                  </button>
                                </article>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="aiInlineEmpty">
                            <span>✓</span>
                            <div>
                              <b>{duplicateBusy ? 'Analizando…' : 'Todo limpio'}</b>
                              <small>No hay duplicados exactos entre los archivos analizados.</small>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div
                    className={`aiModuleCard active clickable ${aiExpandedModule === 'similar' ? 'expanded' : ''}`}
                    role={aiExpandedModule === 'similar' ? 'region' : 'button'}
                    aria-label={aiExpandedModule === 'similar' ? 'Similares' : undefined}
                    tabIndex={aiExpandedModule === 'similar' ? -1 : 0}
                    onClick={() => {
                      if (aiExpandedModule !== 'similar') setAiExpandedModule('similar');
                    }}
                    onKeyDown={(event) => {
                      if (aiExpandedModule === 'similar' || event.target !== event.currentTarget) return;
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      setAiExpandedModule('similar');
                    }}
                  >
                    {aiExpandedModule === 'similar' && (
                      <header className="aiModuleDetailHeader">
                        <button
                          type="button"
                          className="galleryBack"
                          aria-label="Volver al Centro IA"
                          onClick={(event) => {
                            event.stopPropagation();
                            closeHistoryLayer('hnAiModule', () => setAiExpandedModule(null));
                          }}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M15 4.5 7.5 12 15 19.5" />
                          </svg>
                        </button>
                        <div>
                          <small>COINCIDENCIAS VISUALES</small>
                          <h1>Similares</h1>
                        </div>
                        <span>IA</span>
                      </header>
                    )}

                    <div className="aiModuleSummary">
                      <span className="aiModuleIcon">◫</span>
                      <small>VISUAL</small>
                      <b>Similares</b>
                      <strong>{aiSimilarGroups.length}</strong>
                      <p>
                        {aiModuleRunning.similar
                          ? aiModuleMessages.similar || 'Analizando similares…'
                          : aiRunMode === 'all' && aiScanning
                            ? aiScanMessage || 'Analizando…'
                          : aiModuleMessages.similar || (aiSimilarGroups.length
                            ? 'Grupos para revisar'
                            : analyzedCount
                              ? 'Sin coincidencias cercanas'
                              : 'Esperando análisis')}
                      </p>
                      <div className="aiModuleActions">
                        <button
                          className="aiModuleAnalyze"
                          onClick={(event) => {
                            event.stopPropagation();
                            void runAiVisualScan(null, 'similar');
                          }}
                          disabled={aiModuleRunning.similar || aiRunMode === 'all' || uploading || Boolean(nativeUploadStatus?.active)}
                        >
                          {aiModuleRunning.similar ? 'ANALIZANDO SIMILARES…' : 'ANALIZAR SIMILARES'}
                        </button>
                      </div>
                    </div>

                    {aiExpandedModule === 'similar' && (
                      <div className="aiModulePanel" onClick={(event) => event.stopPropagation()}>
                        <div className="aiInlineSectionTitle">
                          <div>
                            <small>ANÁLISIS VISUAL</small>
                            <b>Posibles similares</b>
                          </div>
                          <span>{aiSimilarGroups.length}</span>
                        </div>

                        {aiSimilarGroups.length ? (
                          <div className="aiSimilarList">
                            {aiSimilarGroups.slice(0, 30).map((group, groupIndex) => {
                              const suggestion = aiSimilarReviewHints.get(group.id) ?? null;
                              return (
                              <article
                                className="aiSimilarCard aiReviewOpen"
                                key={group.id}
                                onClick={() => openAiReviewDetail({
                                  kind: 'similar',
                                  id: group.id,
                                  title: `${group.items.length} archivos parecidos`,
                                  keys: group.items.map((item) => item.key),
                                  similarity: group.similarity,
                                })}
                              >
                                <div className="aiSimilarCardTop">
                                  <div>
                                    <small>GRUPO {groupIndex + 1}</small>
                                    <b>{group.items.length} archivos parecidos</b>
                                  </div>
                                  <span>{group.similarity}% visual</span>
                                </div>
                                {suggestion && (
                                  <div className="aiSimilarSuggestion">
                                    <small>✦ REVISAR PRIMERO · {suggestion.reason}</small>
                                    <b>{suggestion.name}</b>
                                  </div>
                                )}
                                <div className="aiSimilarThumbs">
                                  {group.items.slice(0, 4).map((item) => (
                                    <button
                                      key={item.key}
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        openAiReviewDetail({
                                          kind: 'similar',
                                          id: group.id,
                                          title: `${group.items.length} archivos parecidos`,
                                          keys: group.items.map((entry) => entry.key),
                                          similarity: group.similarity,
                                        });
                                      }}
                                      aria-label={`Abrir ${item.name}`}
                                    >
                                      <img
                                        src={`/api/media/${encodeURIComponent(item.key)}/thumbnail`}
                                        alt=""
                                        loading="lazy"
                                        decoding="async"
                                      />
                                      {item.mimeType.startsWith('video/') && <i>▶</i>}
                                    </button>
                                  ))}
                                </div>
                                <div className="aiSimilarNames">
                                  {group.items.slice(0, 3).map((item) => (
                                    <span key={item.key}>
                                      <b>{item.name}</b>
                                      <small>{formatFileSize(item.size)}</small>
                                    </span>
                                  ))}
                                  {group.items.length > 3 && (
                                    <small>+{group.items.length - 3} más</small>
                                  )}
                                </div>
                              </article>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="aiInlineEmpty">
                            <span>✦</span>
                            <div>
                              <b>{aiScanning ? 'Analizando…' : 'Sin grupos similares'}</b>
                              <small>La IA seguirá revisando la biblioteca en segundo plano.</small>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div
                    className={`aiModuleCard active clickable ${aiExpandedModule === 'quality' ? 'expanded' : ''}`}
                    role={aiExpandedModule === 'quality' ? 'region' : 'button'}
                    aria-label={aiExpandedModule === 'quality' ? 'Calidad' : undefined}
                    tabIndex={aiExpandedModule === 'quality' ? -1 : 0}
                    onClick={() => {
                      if (aiExpandedModule !== 'quality') setAiExpandedModule('quality');
                    }}
                    onKeyDown={(event) => {
                      if (aiExpandedModule === 'quality' || event.target !== event.currentTarget) return;
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      setAiExpandedModule('quality');
                    }}
                  >
                    {aiExpandedModule === 'quality' && (
                      <header className="aiModuleDetailHeader">
                        <button
                          type="button"
                          className="galleryBack"
                          aria-label="Volver al Centro IA"
                          onClick={(event) => {
                            event.stopPropagation();
                            closeHistoryLayer('hnAiModule', () => setAiExpandedModule(null));
                          }}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M15 4.5 7.5 12 15 19.5" />
                          </svg>
                        </button>
                        <div>
                          <small>FOTOS PARA REVISAR</small>
                          <h1>Calidad</h1>
                        </div>
                        <span>IA</span>
                      </header>
                    )}

                    <div className="aiModuleSummary">
                      <span className="aiModuleIcon">◎</span>
                      <small>CALIDAD</small>
                      <b>Revisar</b>
                      <strong>{qualityItems.length}</strong>
                      <p>
                        {aiModuleRunning.quality
                          ? aiModuleMessages.quality || 'Analizando calidad…'
                          : aiRunMode === 'all' && aiScanning
                            ? aiScanMessage || 'Analizando…'
                          : aiModuleMessages.quality || (qualityItems.length
                            ? 'Fotos con señales para revisar'
                            : analyzedCount
                              ? 'Sin alertas importantes'
                              : 'Esperando análisis')}
                      </p>
                      <div className="aiModuleActions">
                        <button
                          className="aiModuleAnalyze"
                          onClick={(event) => {
                            event.stopPropagation();
                            void runAiVisualScan(null, 'quality');
                          }}
                          disabled={aiModuleRunning.quality || aiRunMode === 'all' || uploading || Boolean(nativeUploadStatus?.active)}
                        >
                          {aiModuleRunning.quality ? 'ANALIZANDO CALIDAD…' : 'ANALIZAR CALIDAD'}
                        </button>
                      </div>
                    </div>

                    {aiExpandedModule === 'quality' && (
                      <div className="aiModulePanel" onClick={(event) => event.stopPropagation()}>
                        <div className="aiInlineSectionTitle">
                          <div>
                            <small>CALIDAD · SOLO REVISIÓN</small>
                            <b>Fotos para revisar</b>
                          </div>
                          <span>{qualityItems.length}</span>
                        </div>

                        {qualityItems.length ? (
                          <div className="aiQualityList">
                            {qualityItems.slice(0, 40).map(({ item, reasons }) => (
                              <button
                                className="aiQualityRow"
                                key={item.key}
                                onClick={() => openAiReviewDetail({
                                  kind: 'quality',
                                  id: item.key,
                                  title: 'Revisión de calidad',
                                  keys: [item.key],
                                  reasonsByKey: { [item.key]: reasons },
                                })}
                              >
                                <span className="aiQualityThumb">
                                  <img
                                    src={`/api/media/${encodeURIComponent(item.key)}/thumbnail`}
                                    alt=""
                                    loading="lazy"
                                    decoding="async"
                                  />
                                </span>
                                <span className="aiQualityMeta">
                                  <b>{item.name}</b>
                                  <small>{formatFileSize(item.size)}</small>
                                  <span className="aiQualityReasons">
                                    {reasons.map((reason) => <i key={reason}>{reason}</i>)}
                                  </span>
                                </span>
                                <span className="galaxySettingsChevron">›</span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="aiInlineEmpty">
                            <span>✓</span>
                            <div>
                              <b>{aiScanning ? 'Analizando calidad…' : 'Sin alertas importantes'}</b>
                              <small>La IA solo marca casos para revisar; nunca elimina por calidad.</small>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="aiModuleCard aiSemanticEntry"
                    onClick={() => { setSemanticSessionMounted(true); setShowSemanticSearch(true); }}
                    aria-label="Abrir búsqueda visual con IA"
                  >
                    <span className="aiModuleIcon">⌕</span>
                    <small>BÚSQUEDA VISUAL</small>
                    <b>Buscar con IA</b>
                    <p>Usa una imagen de referencia o describe lo que buscas.</p>
                  </button>

                  <div className="aiModuleCard future">
                    <span className="aiModuleIcon">◇</span>
                    <small>PRÓXIMA FASE</small>
                    <b>Organizar</b>
                    <p>Sugerir álbumes y grupos sin mover nada automáticamente.</p>
                  </div>
                </div>
              </section>
            </div>
          </section>
        );
      })()}

      {semanticSessionMounted && (
        <SemanticSearch
          visible={showAiPanel && showSemanticSearch}
          onIndexingChange={(active) => { semanticIndexingRef.current = active; }}
          items={mediaItems}
          folders={folders}
          onClose={() => closeHistoryLayer('hnSemantic', () => setShowSemanticSearch(false))}
          onOpenFolder={(folderKey) => {
            // Leave the current search entry in history. The next native
            // Android Back restores it, without losing the reference,
            // description, feedback or ranked results.
            setShowSemanticSearch(false);
            setShowAiPanel(false);
            setAiExpandedModule(null);
            openFolderWithHistory(folderKey);
          }}
        />
      )}

      {aiReviewDetail && (() => {
        const detailItems = aiReviewDetail.keys
          .map((key) => mediaItems.find((item) => item.key === key))
          .filter((item): item is MediaRecord => Boolean(item));
        const reviewSuggestion = aiReviewDetail.kind === 'similar'
          ? (aiSimilarReviewHints.has(aiReviewDetail.id)
              ? aiSimilarReviewHints.get(aiReviewDetail.id) ?? null
              : suggestSimilarReviewPhoto(detailItems, aiFingerprints))
          : null;
        const maxBytes = detailItems.reduce((largest, item) => Math.max(largest, item.size), 0);
        const protectedKey = protectedAiDuplicateKey();
        const selectableItems = detailItems.filter((item) => item.key !== protectedKey);
        const selectedSet = new Set(aiReviewSelectedKeys);
        const selectedBytes = detailItems
          .filter((item) => selectedSet.has(item.key))
          .reduce((sum, item) => sum + item.size, 0);
        const allSelected = selectableItems.length > 0 &&
          selectableItems.every((item) => selectedSet.has(item.key));
        const similarGroupFullySelected = aiReviewDetail.kind === 'similar' &&
          detailItems.length >= 2 && detailItems.every((item) => selectedSet.has(item.key));

        return (
          <section className="aiReviewScreen" aria-label="Análisis detallado">
            <div className="aiReviewContent">
              <header className="aiReviewHeader">
                <button className="galleryBack" onClick={closeAiReviewDetail} aria-label="Volver">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M15 4.5 7.5 12 15 19.5" />
                  </svg>
                </button>
                <div>
                  <small>
                    {aiReviewDetail.kind === 'duplicate'
                      ? 'DUPLICADO EXACTO'
                      : aiReviewDetail.kind === 'similar'
                        ? 'SIMILITUD VISUAL'
                        : 'CALIDAD'}
                  </small>
                  <h1>{aiReviewDetail.title}</h1>
                </div>
                <button
                  className="aiReviewSelectAll"
                  onClick={() => setAiReviewSelectedKeys(
                    allSelected ? [] : selectableItems.map((item) => item.key),
                  )}
                  disabled={!selectableItems.length}
                >
                  {allSelected ? 'NINGUNO' : 'TODO'}
                </button>
              </header>

              <section className="aiReviewSummary">
                <span>
                  <b>{detailItems.length}</b>
                  <small>Archivos</small>
                </span>
                <span>
                  <b>{formatReclaimableSpace(detailItems.reduce((sum, item) => sum + item.size, 0))}</b>
                  <small>Peso total</small>
                </span>
                <span>
                  <b>{formatReclaimableSpace(maxBytes)}</b>
                  <small>Más pesado</small>
                </span>
                {typeof aiReviewDetail.similarity === 'number' && (
                  <span>
                    <b>{aiReviewDetail.similarity}%</b>
                    <small>Similitud</small>
                  </span>
                )}
              </section>

              {aiReviewDetail.kind === 'similar' && (
                <p className="aiReviewSimilarityNote">
                  {reviewSuggestion
                    ? `✦ Revisa primero "${reviewSuggestion.name}": ${reviewSuggestion.reason.toLowerCase()}.`
                    : 'Compara las fotos antes de elegir qué conservar.'}
                  {' '}Es una sugerencia técnica, no una evaluación artística.
                  Conserva al menos una foto del grupo.
                </p>
              )}

              {protectedKey && (
                <p className="aiReviewKeepNotice">
                  <span aria-hidden="true">✓</span>
                  Una copia de este grupo permanece protegida. Puedes seleccionar las demás.
                </p>
              )}

              <div className="aiReviewFiles">
                {detailItems.map((item) => {
                  const isProtected = protectedKey === item.key;
                  const selected = selectedSet.has(item.key) && !isProtected;
                  const drive = buildDriveLocation(item);
                  const hnPath = buildFolderPath(item.folderKey);
                  const qualityReasons = aiReviewDetail.reasonsByKey?.[item.key] ?? [];
                  const isHeaviest = item.size === maxBytes && detailItems.length > 1;

                  return (
                    <article className={`aiReviewFileCard ${selected ? 'selected' : ''}`} key={item.key}>
                      <button
                        className="aiReviewFileSelect"
                        onClick={() => toggleAiReviewSelection(item.key)}
                        disabled={isProtected}
                        aria-label={isProtected
                          ? 'Copia protegida: se conservará'
                          : selected ? 'Quitar selección' : 'Seleccionar archivo'}
                      >
                        <span className="aiReviewPreview">
{item.mimeType.startsWith('audio/') ? <AudioFileArtwork /> : (
                          <img
                            src={`/api/media/${encodeURIComponent(item.key)}/thumbnail`}
                            alt=""
                            loading="lazy"
                            decoding="async"
                          />
                          )}
                          {item.mimeType.startsWith('video/') && <i>▶</i>}
                          <em>{selected || isProtected ? '✓' : ''}</em>
                        </span>

                        <span className="aiReviewPrimary">
                          <b>{item.name}</b>
                          <small>
                            {item.mimeType.startsWith('audio/') ? 'AUDIO' : item.mimeType.startsWith('video/') ? 'VIDEO' : 'FOTO'} · {formatFileSize(item.size)}
                          </small>
                          <span>
                            {isProtected && <i className="aiProtectedBadge">CONSERVAR · COPIA PROTEGIDA</i>}
                            {reviewSuggestion?.key === item.key && (
                              <i className="aiSuggestedBadge">✦ REVISAR PRIMERO</i>
                            )}
                            {isHeaviest && <i className="aiHeaviestBadge">MÁS PESADO</i>}
                            {qualityReasons.map((reason) => (
                              <i className="aiQualityBadge" key={reason}>{reason}</i>
                            ))}
                          </span>
                        </span>
                      </button>

                      <div className="aiReviewData">
                        <div>
                          <small>HAVANA NICE CLOUD</small>
                          <b>{hnPath}</b>
                        </div>
                        <div>
                          <small>GOOGLE DRIVE · CUENTA</small>
                          <b>{drive.accountEmail}</b>
                        </div>
                        <div>
                          <small>GOOGLE DRIVE · CARPETA</small>
                          <b>{drive.folderPath}</b>
                        </div>
                        <div>
                          <small>DRIVE ID</small>
                          <code>{drive.remoteId}</code>
                        </div>
                        <div>
                          <small>FECHA</small>
                          <b>
                            {new Date(item.uploadedAt).toLocaleString('es-MX', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </b>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div className={`aiReviewBottomBar ${aiReviewSelectedKeys.length ? 'visible' : ''}`}>
                <div>
                  <b>{aiReviewSelectedKeys.length} seleccionado{aiReviewSelectedKeys.length === 1 ? '' : 's'}</b>
                  <small>
                    {similarGroupFullySelected
                      ? 'Desmarca una foto para conservarla.'
                      : formatReclaimableSpace(selectedBytes)}
                  </small>
                </div>
                <button
                  onClick={() => requestDeleteMedia(aiReviewSelectedKeys)}
                  disabled={!aiReviewSelectedKeys.length || similarGroupFullySelected}
                >
                  {similarGroupFullySelected ? 'CONSERVA UNA' : 'BORRAR'}
                </button>
              </div>
            </div>
          </section>
        );
      })()}

      {showStorageInfo && (
        <section className="profileScreen galaxyProfileScreen" aria-label="Perfil y almacenamiento">
          <div className="profileContent galaxyProfileContent">
            {showDuplicates ? (
              <section className="duplicateCenter" aria-label="Duplicados">
                <header className="duplicateCenterHeader">
                  <button
                    className="galleryBack"
                    onClick={() => closeHistoryLayer('hnDuplicates', () => setShowDuplicates(false))}
                    aria-label="Volver a Perfil"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M15 4.5 7.5 12 15 19.5" />
                    </svg>
                  </button>
                  <div>
                    <h1>Duplicados</h1>
                    <small>ANÁLISIS INTELIGENTE · EXACTOS</small>
                  </div>
                  <button
                    className="duplicateRefresh"
                    onClick={() => void loadDuplicateGroups(true)}
                    disabled={duplicateBusy}
                  >
                    {duplicateBusy ? '…' : 'ACTUALIZAR'}
                  </button>
                </header>

                <section className="duplicateSummaryCard">
                  <small>ESPACIO RECUPERABLE</small>
                  <strong>{formatReclaimableSpace(duplicateScan?.reclaimableBytes ?? duplicateGroups.reduce((sum, group) => sum + group.reclaimableBytes, 0))}</strong>
                  <p>
                    {duplicateScan
                      ? `${duplicateScan.checked} de ${duplicateScan.total} archivos analizados${duplicateScan.remaining ? ` · ${duplicateScan.remaining} pendientes` : ''}`
                      : 'HAVANA NICE CLOUD analiza los archivos en segundo plano.'}
                  </p>
                  <div className="duplicateEngineStatus">
                    <span className="readyDot" />
                    <span>Comparación exacta por huella digital de Google Drive</span>
                  </div>
                </section>

                {duplicateGroups.length ? (
                  <div className="duplicateGroupList">
                    {duplicateGroups.map((group, groupIndex) => {
                      const keepKey = duplicateKeepKeys[group.id] || group.items[0]?.key;
                      const copiesToTrash = group.items.filter((item) => item.key !== keepKey);
                      const reclaimable = copiesToTrash.reduce((sum, item) => sum + item.size, 0);
                      const cleaning = duplicateCleaningGroupId === group.id;

                      return (
                        <article className="duplicateGroupCard" key={group.id}>
                          <div className="duplicateGroupTop">
                            <div>
                              <small>GRUPO {groupIndex + 1}</small>
                              <b>{group.count} copias exactas</b>
                            </div>
                            <span>{formatReclaimableSpace(reclaimable)}</span>
                          </div>

                          <div className="duplicateCopies">
                            {group.items.map((item) => {
                              const keeping = item.key === keepKey;
                              const folderName = item.folderKey
                                ? folders.find((folder) => folder.key === item.folderKey)?.name || 'Álbum'
                                : 'RAÍZ';

                              return (
                                <button
                                  className={`duplicateCopyRow ${keeping ? 'keeping' : ''}`}
                                  key={item.key}
                                  onClick={() => setDuplicateKeepKeys((current) => ({
                                    ...current,
                                    [group.id]: item.key,
                                  }))}
                                  disabled={cleaning}
                                >
                                  <span className="duplicateThumb">
{item.mimeType.startsWith('audio/') ? <AudioFileArtwork /> : (
                                    <img
                                      src={`/api/media/${encodeURIComponent(item.key)}/thumbnail`}
                                      alt=""
                                      loading="lazy"
                                      decoding="async"
                                    />
                                    )}
                                    {item.mimeType.startsWith('video/') && <i>▶</i>}
                                  </span>
                                  <span className="duplicateCopyMeta">
                                    <b>{item.name}</b>
                                    <small>{formatFileSize(item.size)} · {folderName}</small>
                                    <small>{item.accountEmail}</small>
                                  </span>
                                  <span className={`duplicateKeepBadge ${keeping ? 'active' : ''}`}>
                                    {keeping ? 'CONSERVAR' : 'COPIA'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <button
                            className="duplicateTrashCopies"
                            onClick={() => void trashExactDuplicateCopies(group)}
                            disabled={cleaning || !copiesToTrash.length}
                          >
                            {cleaning
                              ? 'MOVIENDO A PAPELERA…'
                              : `ENVIAR ${copiesToTrash.length} COPIA${copiesToTrash.length === 1 ? '' : 'S'} A PAPELERA`}
                          </button>
                          <small className="duplicateSafetyNote">
                            Nada se elimina definitivamente. Puedes restaurarlo desde Papelera.
                          </small>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <section className="duplicateEmpty">
                    <span>✓</span>
                    <h2>{duplicateBusy ? 'Analizando…' : 'Todo limpio'}</h2>
                    <p>
                      {duplicateBusy
                        ? 'Revisando huellas digitales sin detener la galería.'
                        : 'No encontramos copias exactas entre los archivos analizados.'}
                    </p>
                  </section>
                )}
              </section>
            ) : !showTrash ? (
              <>
                <header className="galaxyProfileHeader">
                  <button className="galaxyProfileBack" onClick={() => closeHistoryLayer('hnProfile', () => setShowStorageInfo(false))} aria-label="Volver">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4.5 7.5 12 15 19.5" /></svg>
                  </button>
                  <h1>Perfil</h1>
                </header>

                <section className="galaxyStorageCard">
                  <div className="galaxyStorageTop">
                    <div>
                      <span>HAVANA NICE CLOUD</span>
                      <strong>{formatStorage(usedBytes)}</strong>
                      <small>de {formatStorage(connectedBytes)} usados</small>
                    </div>
                    <div className="galaxyStoragePercent">{connectedBytes > 0 ? Math.round((usedBytes / connectedBytes) * 100) : 0}%</div>
                  </div>
                  <div className="galaxyStorageTrack"><span style={{ width: `${connectedBytes > 0 ? Math.min(100, (usedBytes / connectedBytes) * 100) : 0}%` }} /></div>
                  <div className="galaxyStorageSummary">
                    <span><b>{formatStorage(connectedBytes)}</b><small>Total</small></span>
                    <span><b>{formatStorage(usedBytes)}</b><small>Usado</small></span>
                    <span><b>{formatStorage(availableBytes)}</b><small>Disponible</small></span>
                  </div>
                </section>

                <section className="galaxyProfileSection hnOfflineSection" aria-label="Biblioteca sin conexión">
                  <h2>Biblioteca sin conexión</h2>
                  <div className="hnOfflineCard">
                    <div className="hnOfflineHeading">
                      <div>
                        <strong>Smart Offline Sync</strong>
                        <small>Prepara miniaturas y fotos optimizadas para verlas sin internet.</small>
                      </div>
                      <span className="hnOfflinePill">{offlinePrefs?.enabled ? 'ACTIVO' : 'DESACTIVADO'}</span>
                    </div>
                    {offlinePrefs?.enabled ? (
                      <>
                        <div className="hnOfflineNumbers">
                          <div><b>{offlineSyncDetail?.thumbnailsReady ?? offlineStats?.thumbnailsReady ?? 0}<span> / {offlineStats?.photoCount ?? mediaItems.filter(item => item.mimeType.startsWith('image/')).length}</span></b><small>Miniaturas listas</small></div>
                          <div><b>{offlineSyncDetail?.previewsReady ?? offlineStats?.previewsReady ?? 0}<span> / {offlineStats?.photoCount ?? mediaItems.filter(item => item.mimeType.startsWith('image/')).length}</span></b><small>Fotografías para ver offline</small></div>
                        </div>
                        <div
                          className="hnOfflineTrack"
                          role="progressbar"
                          aria-label="Fotografías preparadas para uso sin conexión"
                          aria-valuenow={offlineSyncDetail?.previewsReady ?? offlineStats?.previewsReady ?? 0}
                          aria-valuemin={0}
                          aria-valuemax={Math.max(1, offlineSyncDetail?.photoCount ?? offlineStats?.photoCount ?? 1)}
                        >
                          <span style={{width: `${(offlineSyncDetail?.photoCount ?? offlineStats?.photoCount) ? Math.min(100, (offlineSyncDetail?.previewsReady ?? offlineStats?.previewsReady ?? 0) / (offlineSyncDetail?.photoCount ?? offlineStats?.photoCount ?? 1) * 100) : 0}%`}}/>
                        </div>
                        <div className="hnOfflineMeta">
                          <span>{formatFileSize(offlineSyncDetail?.storedBytes ?? offlineStats?.storedBytes ?? 0)} usados en este teléfono</span>
                          <span>{offlinePrefs.lastSyncedAt ? `Última: ${new Date(offlinePrefs.lastSyncedAt).toLocaleDateString('es-MX')}` : 'Primera sincronización pendiente'}</span>
                        </div>
                        <label className="hnOfflineField">
                          <span>Espacio máximo de copias offline</span>
                          <select
                            value={offlinePrefs.maxBytes}
                            disabled={Boolean(offlineSyncDetail)}
                            onChange={event => {
                              const maxBytes = Number(event.currentTarget.value);
                              void changeOfflineSettings({maxBytes}).then(() => refreshOfflineOverview(mediaItems)).catch(() => {
                                setOfflineNote('No se pudo actualizar el límite.');
                              });
                            }}
                          >
                            <option value={512 * 1024 ** 2}>512 MB</option>
                            <option value={2 * 1024 ** 3}>2 GB</option>
                            <option value={5 * 1024 ** 3}>5 GB</option>
                            <option value={10 * 1024 ** 3}>10 GB</option>
                          </select>
                        </label>
                        <label className="hnOfflineToggle">
                          <input
                            type="checkbox"
                            checked={offlinePrefs.autoWifi}
                            onChange={event => {
                              const autoWifi = event.currentTarget.checked;
                              void changeOfflineSettings({autoWifi}).then(() => setOfflinePrefs(current => current ? {...current, autoWifi} : current));
                            }}
                          />
                          <span>Sincronizar automáticamente cuando se detecte Wi-Fi y la aplicación esté abierta</span>
                        </label>
                        {offlineSyncDetail && (
                          <div className="hnOfflineRunning" role="status">
                            {offlineSyncDetail.kind} · {offlineSyncDetail.done} / {offlineSyncDetail.total}
                            {offlineSyncDetail.errorCount > 0 ? ` · ${offlineSyncDetail.errorCount} fallos` : ''}
                          </div>
                        )}
                        <div className="hnOfflineActions">
                          <button
                            type="button"
                            disabled={Boolean(offlineSyncDetail)}
                            onClick={() => queueOfflinePhotoSync()}
                          >
                            {offlineSyncDetail ? 'SINCRONIZANDO…' : 'SINCRONIZAR AHORA'}
                          </button>
                          {offlineSyncDetail && (
                            <button type="button" className="secondary" onClick={() => offlineAbortRef.current?.abort()}>PAUSAR</button>
                          )}
                          <button type="button" className="secondary" disabled={Boolean(offlineSyncDetail)} onClick={() => {
                            if (!window.confirm('¿Liberar copias offline del teléfono? Los originales en Google Drive no se modificarán.')) return;
                            void clearOfflinePhotoCopies().then(()=>refreshOfflineOverview(mediaItems)).catch(()=>setOfflineNote('No se pudieron limpiar las copias locales.'));
                          }}>LIBERAR COPIAS</button>
                        </div>
                      </>
                    ) : (
                      <p className="hnOfflineIntro">Sincroniza una vez con buena conexión. Nube guardará copias ligeras en el almacenamiento privado del teléfono para verlas cuando pierdas señal.</p>
                    )}
                    <div className="hnOfflineActions">
                      <button type="button" className="secondary" disabled={Boolean(offlineSyncDetail) || !offlinePrefs} onClick={() => void setOfflineEnabled(!offlinePrefs?.enabled)}>
                        {offlinePrefs?.enabled ? 'DESACTIVAR Y BORRAR COPIAS' : 'ACTIVAR BIBLIOTECA OFFLINE'}
                      </button>
                    </div>
                    {offlineNote && <p className="hnOfflineNote" role="status">{offlineNote}</p>}
                    <small className="hnOfflineDisclaimer">Solo se guardan copias optimizadas. Los originales y videos completos siguen en Google Drive. Si falta espacio o Android borra datos de la app, los archivos no preparados requerirán internet. El acceso offline en este dispositivo debe protegerse con bloqueo de pantalla.</small>
                  </div>
                </section>

                <HavanaNiceAppProfile />

                <CloudflareUsage />

                <section className="galaxyProfileSection">
                  <h2>Administración</h2>
                  <div className="galaxySettingsCard">
                    <button
                      className="galaxySettingsRow"
                      onClick={() => {
                        setShowTrash(false);
                        setShowDuplicates(true);
                      }}
                    >
                      <span className="galaxySettingsIcon duplicates">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <rect x="7" y="7" width="11" height="11" rx="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V5a3 3 0 0 1 3-3h8a2 2 0 0 1 2 2v1" />
                        </svg>
                      </span>
                      <span className="galaxySettingsText">
                        <b>Duplicados</b>
                        <small>
                          {duplicateBusy && !duplicateScan
                            ? 'Analizando en segundo plano…'
                            : duplicateGroups.length
                              ? `${duplicateGroups.length} grupo${duplicateGroups.length === 1 ? '' : 's'} · liberar ${formatReclaimableSpace(duplicateScan?.reclaimableBytes ?? duplicateGroups.reduce((sum, group) => sum + group.reclaimableBytes, 0))}`
                              : duplicateScan?.remaining
                                ? `Analizando · ${duplicateScan.remaining} pendientes`
                                : 'Sin duplicados exactos'}
                        </small>
                      </span>
                      <span className="galaxySettingsChevron">›</span>
                    </button>
                    <button className="galaxySettingsRow" onClick={() => { setShowDuplicates(false); setShowTrash(true); }}>
                      <span className="galaxySettingsIcon trash">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 9v8M12 9v8M16 9v8" /><path d="M5 6h14M9 6l1-2h4l1 2M7 6l1 14h8l1-14" /></svg>
                      </span>
                      <span className="galaxySettingsText">
                        <b>Papelera</b>
                        <small>{trashItems.length ? `${trashItems.length} archivo${trashItems.length === 1 ? '' : 's'} · ${formatFileSize(trashItems.reduce((sum, item) => sum + item.size, 0))}` : 'Sin archivos'}</small>
                      </span>
                      <span className="galaxySettingsChevron">›</span>
                    </button>
                    <button
                      className="galaxySettingsRow galaxySyncRow"
                      onClick={() => void syncGoogleDrives()}
                      disabled={driveSyncing || !googleAccounts.length}
                    >
                      <span className="galaxySettingsIcon sync">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M20 7v5h-5" />
                          <path d="M4 17v-5h5" />
                          <path d="M6.2 8.3A7 7 0 0 1 18.5 7L20 12" />
                          <path d="M17.8 15.7A7 7 0 0 1 5.5 17L4 12" />
                        </svg>
                      </span>
                      <span className="galaxySettingsText">
                        <b>{driveSyncing ? 'Sincronizando Google Drive…' : 'Sincronizar Google Drive'}</b>
                        <small>
                          {driveSyncText || (
                            googleAccounts.some((account) => !account.fullDriveAccess)
                              ? `${googleAccounts.filter((account) => account.fullDriveAccess).length} listas · ${googleAccounts.filter((account) => !account.fullDriveAccess).length} por autorizar`
                              : 'Buscar fotos y videos existentes en todas las cuentas'
                          )}
                        </small>
                      </span>
                      <span className="galaxySettingsChevron">{driveSyncing ? '…' : '›'}</span>
                    </button>

                                        <div className="galaxySettingsRow static">
                      <span className="galaxySettingsIcon cloud">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .7-7.94A6 6 0 0 0 6.2 8.9 4.5 4.5 0 0 0 7 18Z" /></svg>
                      </span>
                      <span className="galaxySettingsText"><b>Cuentas conectadas</b><small>{googleAccounts.length} Google Drive</small></span>
                    </div>
                  </div>
                </section>

                <section className="galaxyProfileSection">
                  <h2>Almacenamiento por cuenta</h2>
                  <div className="galaxyRenewSummary" role="status">
                    <strong>
                      {googleAccounts.filter((account) => account.fullDriveAccess && account.lastOAuthAuthorizationAt).length}
                      {' de '}
                      {googleAccounts.filter((account) => account.fullDriveAccess).length}
                      {' autorizaciones registradas'}
                    </strong>
                    <small>Solo se puede confirmar automáticamente una autorización realizada desde esta actualización. Las anteriores pueden estar funcionando aunque no tengan fecha registrada.</small>
                  </div>
                  <div className="galaxyAccountsCard">
                    {googleAccounts.map((account) => {
                      const total = account.quotaLimit ?? 0;
                      const used = account.quotaUsage ?? 0;
                      const free = Math.max(0, total - used);
                      const percent = total > 0 ? Math.min(100, (used / total) * 100) : 0;
                      return (
                        <article className="galaxyAccountRow" key={account.id}>
                          <div className="galaxyAccountAvatar">{(account.displayName || account.email).trim().charAt(0).toUpperCase()}</div>
                          <div className="galaxyAccountBody">
                            <div className="galaxyAccountTitle">
                              <div><b>{account.displayName || account.email}</b><small>{account.email}</small></div>
                              <span>{formatStorage(free)} libres</span>
                            </div>
                            <div className="galaxyAccountTrack"><span style={{ width: `${percent}%` }} /></div>
                            <small>{formatStorage(used)} de {formatStorage(total)} usados</small>
                            <div className="galaxyAccountAccess">
                              <span className={account.fullDriveAccess ? 'ready' : 'limited'}>
                                {account.fullDriveAccess ? 'Acceso completo' : 'Acceso limitado'}
                              </span>
                              {account.fullDriveAccess ? (
                                <small>
                                  {account.lastSyncAt
                                    ? `Sincronizado ${new Date(account.lastSyncAt).toLocaleString('es-MX')}`
                                    : 'Lista para sincronizar'}
                                </small>
                              ) : (
                                <button onClick={() => authorizeFullDrive(account)} disabled={driveSyncing}>
                                  AUTORIZAR
                                </button>
                              )}
                            </div>
                            {account.fullDriveAccess && (
                              <>
                                <div className={`galaxyRenewIndicator ${account.lastOAuthAuthorizationAt ? 'confirmed' : 'unconfirmed'}`}>
                                  <b>{account.lastOAuthAuthorizationAt ? '✓ AUTORIZACIÓN RENOVADA' : 'RENOVACIÓN SIN REGISTRO'}</b>
                                  <small>
                                    {account.lastOAuthAuthorizationAt
                                      ? `Confirmada por Google el ${new Date(account.lastOAuthAuthorizationAt).toLocaleString('es-MX')}`
                                      : 'Esta cuenta puede estar renovada; aún no hay fecha guardada.'}
                                  </small>
                                </div>
                                <button
                                  type="button"
                                  className={`galaxyAccountRenewAccess ${account.lastOAuthAuthorizationAt ? 'isRenewed' : ''}`}
                                  aria-label={`Renovar autorización de Google Drive para ${account.email}`}
                                  onClick={() => authorizeFullDrive(account)}
                                  disabled={driveSyncing}
                                >
                                  {account.lastOAuthAuthorizationAt ? 'RENOVAR NUEVAMENTE' : 'RENOVAR ACCESO DE GOOGLE'}
                                </button>
                              </>
                            )}
                          </div>
                        </article>
                      );
                    })}
                    <button
                      type="button"
                      className={`galaxyAddDrive ${showAddDriveSetup ? 'opened' : ''}`}
                      disabled={!googleStatus?.configured}
                      aria-expanded={showAddDriveSetup}
                      aria-controls="hn-drive-setup"
                      onClick={() => {
                        if (showAddDriveSetup) {
                          setShowAddDriveSetup(false);
                          setDriveLinkConfirmed(false);
                          window.sessionStorage.removeItem('hn_drive_setup_open');
                          window.sessionStorage.removeItem('hn_drive_link_in_progress');
                        } else {
                          setShowAddDriveSetup(true);
                          setDriveLinkConfirmed(false);
                          window.sessionStorage.setItem('hn_drive_setup_open', '1');
                          window.sessionStorage.removeItem('hn_drive_link_in_progress');
                        }
                      }}
                    >
                      <span>＋</span>
                      <span>Añadir cuenta</span>
                      <span className="hnDriveSetupChevron" aria-hidden="true">{showAddDriveSetup ? '⌃' : '⌄'}</span>
                    </button>

                    {showAddDriveSetup && (
                      <section id="hn-drive-setup" className="hnDriveSetup" aria-label="Añadir una cuenta Google Drive">
                        <div className="hnDriveSetupIntro">
                          <b>Conectar una nueva cuenta</b>
                          <small>Pega tu enlace de Google Cloud y después vincula el correo con HAVANA NICE CLOUD.</small>
                        </div>

                        <div className="hnDriveSetupStep">
                          <div className="hnDriveSetupStepHead">
                            <span className="hnDriveSetupNumber" aria-hidden="true">1</span>
                            <div>
                              <b>Enlace de autorización</b>
                              <small>Google Cloud · Pega tu propio enlace</small>
                            </div>
                          </div>
                          <label className="hnDriveSetupUrlLabel" htmlFor="hn-drive-console-url">
                            ENLACE DE GOOGLE CLOUD
                          </label>
                          <input
                            id="hn-drive-console-url"
                            className="hnDriveSetupUrlInput"
                            type="url"
                            inputMode="url"
                            autoComplete="url"
                            autoCapitalize="off"
                            spellCheck={false}
                            placeholder="https://console.cloud.google.com/..."
                            value={driveConsoleLink}
                            onChange={(event) => {
                              const link = event.target.value;
                              setDriveConsoleLink(link);
                              try { window.localStorage.setItem('hn_drive_console_link', link); }
                              catch { /* The link remains editable if storage is unavailable. */ }
                            }}
                          />
                          <small className="hnDriveSetupUrlHelp">
                            {driveConsoleLink.trim() && !validDriveConsoleLink
                              ? 'Pega un enlace HTTPS de console.cloud.google.com.'
                              : 'Se guarda en este dispositivo y podrás cambiarlo cuando quieras.'}
                          </small>
                          <button
                            type="button"
                            className="hnDriveSetupAction"
                            disabled={!validDriveConsoleLink}
                            onClick={() => {
                              window.sessionStorage.setItem('hn_drive_setup_open', '1');
                              window.location.href = driveConsoleLink.trim();
                            }}
                          >
                            <span>Abrir mi enlace</span>
                            <span aria-hidden="true">↗</span>
                          </button>
                        </div>

                        <div className="hnDriveSetupStep">
                          <div className="hnDriveSetupStepHead">
                            <span className="hnDriveSetupNumber" aria-hidden="true">{driveLinkConfirmed ? '✓' : '2'}</span>
                            <div>
                              <b>Vincular Google Drive</b>
                              <small>Autorizar almacenamiento en HAVANA NICE CLOUD</small>
                            </div>
                          </div>
                          <p>Después de autorizar tu correo en Google Cloud, regresa aquí para conectarlo.</p>
                          {driveLinkConfirmed ? (
                            <div className="hnDriveSetupSuccess" role="status">✓ Cuenta vinculada a HAVANA NICE CLOUD</div>
                          ) : (
                            <button
                              type="button"
                              className="hnDriveSetupAction hnDriveSetupConnect"
                              disabled={!googleStatus?.configured}
                              onClick={() => {
                                window.sessionStorage.setItem('hn_drive_setup_open', '1');
                                window.sessionStorage.setItem('hn_drive_link_in_progress', '1');
                                window.location.href = '/api/oauth/google/start';
                              }}
                            >
                              <span>Vincular cuenta</span>
                              <span aria-hidden="true">→</span>
                            </button>
                          )}
                          {oauthMessage === 'error' && window.sessionStorage.getItem('hn_drive_link_in_progress') === '1' && (
                            <small className="hnDriveSetupError">Google no completó la vinculación. Puedes intentarlo de nuevo.</small>
                          )}
                        </div>
                        {driveLinkConfirmed && (
                          <button
                            type="button"
                            className="hnDriveSetupFinish"
                            onClick={() => {
                              setShowAddDriveSetup(false);
                              setDriveLinkConfirmed(false);
                              window.sessionStorage.removeItem('hn_drive_setup_open');
                              window.sessionStorage.removeItem('hn_drive_link_in_progress');
                            }}
                          >
                            LISTO
                          </button>
                        )}
                      </section>
                    )}
                  </div>
                </section>

                <section className="galaxyProfileSection galaxyProfileBottomSection">
                  <div className="galaxySettingsCard">
                    <button className="galaxySettingsRow logout" onClick={() => void logout()}>
                      <span className="galaxySettingsText"><b>Cerrar sesión</b></span>
                    </button>
                  </div>
                </section>
              </>
            ) : (
              <section className="galaxyTrashScreen trashGalleryScreen" aria-label="Papelera">
                <header className="trashGalleryHeader">
                  {trashSelectedKeys.length > 0 ? (
                    <div className="gallerySelectionHeader trashSelectionHeader">
                      <button
                        className="gallerySelectionClose"
                        onClick={() => closeHistoryLayer('hnTrashSelection', () => setTrashSelectedKeys([]))}
                        aria-label="Cancelar selección"
                      >
                        ×
                      </button>
                      <strong>{trashSelectedKeys.length}</strong>
                      <div className="gallerySelectionActions">
                        <button
                          className="trashSelectAllAction"
                          onClick={() => setTrashSelectedKeys(trashItems.map((item) => item.key))}
                          disabled={trashBusy || trashSelectedKeys.length === trashItems.length}
                          aria-label="Seleccionar todos los archivos de la Papelera"
                        >
                          TODO
                        </button>
                        <button
                          className="trashRestoreAction"
                          onClick={() => void restoreTrashItems(trashSelectedKeys)}
                          disabled={trashBusy}
                        >
                          RESTAURAR
                        </button>
                        <button
                          className="galleryDeleteAction"
                          onClick={() => setTrashDeleteKeys(trashSelectedKeys)}
                          disabled={trashBusy}
                        >
                          BORRAR
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="galleryTitleRow trashTitleRow">
                      <button
                        className="galleryBack"
                        onClick={() => closeHistoryLayer('hnTrash', () => setShowTrash(false))}
                        aria-label="Volver a Perfil"
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M15 4.5 7.5 12 15 19.5" />
                        </svg>
                      </button>
                      <div className="trashTitleText">
                        <h1>Papelera</h1>
                        <small>{trashItems.length} archivo{trashItems.length === 1 ? '' : 's'}</small>
                      </div>
                      <div className="galleryHeaderActions">
                        {trashItems.length > 0 && (
                          <button
                            className="trashEmptyHeaderAction"
                            onClick={() => setTrashDeleteKeys(trashItems.map((item) => item.key))}
                            disabled={trashBusy}
                          >
                            VACIAR
                          </button>
                        )}
                        <button
                          onClick={() => {
                            if (showTrashViewMenu) {
                              closeHistoryLayer('hnTrashViewMenu', () => setShowTrashViewMenu(false));
                            } else {
                              setShowTrashViewMenu(true);
                            }
                          }}
                          aria-label="Opciones de vista"
                          title="Opciones de vista"
                        >
                          ⋮
                        </button>
                      </div>
                    </div>
                  )}

                  {!trashSelectedKeys.length && showTrashViewMenu && (
                    <>
                      <button
                        type="button"
                        className="contextMenuDismissLayer"
                        aria-label="Cerrar opciones de vista"
                        onClick={() => closeHistoryLayer('hnTrashViewMenu', () => setShowTrashViewMenu(false))}
                      />
                      <div className="galleryViewMenu trashViewMenu" role="menu" aria-label="Vista de Papelera">
                        <button className={viewDensity === 0 ? 'active' : ''} onClick={() => { setViewDensity(0); closeHistoryLayer('hnTrashViewMenu', () => setShowTrashViewMenu(false)); }}>
                          <span>Lista</span><i aria-hidden="true">{viewDensity === 0 ? '✓' : ''}</i>
                        </button>
                        <button className={viewDensity === 1 ? 'active' : ''} onClick={() => { setViewDensity(1); closeHistoryLayer('hnTrashViewMenu', () => setShowTrashViewMenu(false)); }}>
                          <span>Grande</span><i aria-hidden="true">{viewDensity === 1 ? '✓' : ''}</i>
                        </button>
                        <button className={viewDensity === 2 ? 'active' : ''} onClick={() => { setViewDensity(2); closeHistoryLayer('hnTrashViewMenu', () => setShowTrashViewMenu(false)); }}>
                          <span>Mediana</span><i aria-hidden="true">{viewDensity === 2 ? '✓' : ''}</i>
                        </button>
                        <button className={viewDensity === 3 ? 'active' : ''} onClick={() => { setViewDensity(3); closeHistoryLayer('hnTrashViewMenu', () => setShowTrashViewMenu(false)); }}>
                          <span>Pequeña</span><i aria-hidden="true">{viewDensity === 3 ? '✓' : ''}</i>
                        </button>
                      </div>
                    </>
                  )}
                </header>

                <div className="galaxyTrashInfo trashGalleryInfo">
                  <b>{formatReclaimableSpace(trashBytes)} en Papelera</b>
                  <span>
                    {trashItems.length} archivo{trashItems.length === 1 ? '' : 's'} · el espacio se libera al borrar definitivamente.
                  </span>
                </div>

                {trashItems.length ? (
                  <section
                    className={`contentCollection ${viewModeClass} insideAlbumCollection mediaOnly trashCollection ${trashSelectedKeys.length ? 'selectionMode' : ''}`}
                    onTouchStart={handleGalleryTouchStart}
                    onTouchMove={handleGalleryTouchMove}
                    onTouchEnd={handleGalleryTouchEnd}
                    onTouchCancel={handleGalleryTouchEnd}
                  >
                    {trashItems.map((item) => {
                      const isVideo = item.mimeType.startsWith('video/');
                      const selected = trashSelectedKeys.includes(item.key);

                      return (
                        <article className={`contentTile mediaTile ${selected ? 'selected' : ''}`} key={item.key}>
                          <button
                            className="mediaPreview mediaOpenButton"
                            onPointerDown={(event) => beginTrashLongPress(item.key, event)}
                            onPointerMove={trackTrashLongPress}
                            onPointerUp={clearTrashLongPress}
                            onPointerCancel={clearTrashLongPress}
                            onPointerLeave={clearTrashLongPress}
                            onContextMenu={(event) => {
                              event.preventDefault();
                              if (!selected) toggleTrashSelection(item.key);
                            }}
                            onClick={() => {
                              if (suppressTrashClickRef.current === item.key) {
                                suppressTrashClickRef.current = null;
                                return;
                              }
                              if (trashSelectedKeys.length > 0) {
                                toggleTrashSelection(item.key);
                                return;
                              }
                              setTrashViewerKey(item.key);
                            }}
                            aria-label={item.mimeType.startsWith('audio/') ? `Abrir audio ${item.name}` : isVideo ? `Abrir video ${item.name}` : `Abrir foto ${item.name}`}
                          >
                            <GalleryThumbnail localMode={thumbnailLocalMode} authenticatedItem={onlineCatalogVerified?.get(item.key)} item={item} />
                            {isVideo && <span className="videoThumbPlay" aria-hidden="true">▶</span>}
                            {selected && <span className="gallerySelectionMark" aria-hidden="true">✓</span>}
                          </button>
                          <div className="tileMeta mediaInfo trashMediaInfo">
                            <b>{item.name}</b>
                            <small>{formatFileSize(item.size)}</small>
                          </div>
                        </article>
                      );
                    })}
                  </section>
                ) : (
                  <div className="emptyCloud unifiedEmpty trashEmptyGallery">
                    <h2>La Papelera está vacía</h2>
                    <p>Los archivos que borres desde la galería aparecerán aquí.</p>
                  </div>
                )}
              </section>
            )}
          </div>
        </section>
      )}

      {trashViewerItem && (
        <div className="trashViewer" role="dialog" aria-modal="true" aria-label={trashViewerItem.name}>
          <header className="trashViewerHeader">
            <button
              onClick={() => closeHistoryLayer('hnTrashViewerKey', () => setTrashViewerKey(null))}
              aria-label="Cerrar"
            >
              ×
            </button>
            <div>
              <strong>{trashViewerItem.name}</strong>
              <small>{formatFileSize(trashViewerItem.size)}</small>
            </div>
          </header>

          <div className="trashViewerMedia">
            {trashViewerItem.mimeType.startsWith('audio/') ? (
              <div className="hnAudioDetail">
                <AudioFileArtwork />
                <audio src={`/api/media/${encodeURIComponent(trashViewerItem.key)}/content`}
                  controls preload="metadata" aria-label={`Reproducir ${trashViewerItem.name}`} />
              </div>
            ) : trashViewerItem.mimeType.startsWith('video/') ? (
              <video
                src={`/api/media/${encodeURIComponent(trashViewerItem.key)}/content`}
                controls
                playsInline
                preload="metadata"
              />
            ) : (
              <img
                src={`/api/media/${encodeURIComponent(trashViewerItem.key)}/content`}
                alt={trashViewerItem.name}
              />
            )}
          </div>

          <div className="trashViewerActions">
            <button
              onClick={async () => {
                const restored = await restoreTrashItems([trashViewerItem.key]);
                if (restored) {
                  closeHistoryLayer('hnTrashViewerKey', () => setTrashViewerKey(null));
                }
              }}
              disabled={trashBusy}
            >
              RESTAURAR
            </button>
            <button
              className="danger"
              onClick={() => setTrashDeleteKeys([trashViewerItem.key])}
              disabled={trashBusy}
            >
              BORRAR DEFINITIVAMENTE
            </button>
          </div>
        </div>
      )}

      {trashDeleteKeys && trashDeleteKeys.length > 0 && (
        <div className="trashPermanentBackdrop" role="dialog" aria-modal="true">
          <div className="trashPermanentSheet">
            <div className="deleteMediaHandle" aria-hidden="true" />
            <h2>{trashDeleteKeys.length === 1 ? '¿Eliminar definitivamente?' : `¿Eliminar ${trashDeleteKeys.length} archivos definitivamente?`}</h2>
            <p>Se borrarán de Google Drive y ya no podrán restaurarse.</p>
            <div className="trashReclaimAmount">
              <span>LIBERARÁS</span>
              <strong>{formatReclaimableSpace(trashDeleteBytes)}</strong>
            </div>
            <div className="deleteMediaActions">
              <button onClick={() => !trashBusy && closeHistoryLayer('hnTrashDelete', () => setTrashDeleteKeys(null))} disabled={trashBusy}>CANCELAR</button>
              <button className="danger" onClick={() => void permanentlyDeleteTrashItems(trashDeleteKeys)} disabled={trashBusy}>{trashBusy ? 'BORRANDO…' : 'BORRAR DEFINITIVAMENTE'}</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js');
  });
}
