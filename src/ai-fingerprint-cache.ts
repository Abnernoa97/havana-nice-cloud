// AI fingerprint persistence. Retains the original localStorage key and write behavior.
export interface AiVisualFingerprint {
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

const AI_VISUAL_CACHE_KEY = 'hn_ai_visual_fingerprints_v1';

export function loadAiVisualCache(): Record<string, AiVisualFingerprint> {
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

export function saveAiVisualCache(cache: Record<string, AiVisualFingerprint>) {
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
