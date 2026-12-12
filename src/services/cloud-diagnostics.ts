/**
 * Unified diagnostics for HAVANA CLOUD 3.
 *
 * Local-only, best-effort, one UTC day. Never stores filenames, media keys,
 * request URLs, payloads, cookie/token values, stack traces or account IDs.
 * The browser cannot report Cloudflare's billed SQL rows PER route.
 */
export type DiagnosticAction =
  | 'appLaunch' | 'foreground' | 'openFolder' | 'openPhoto'
  | 'openVideoWeb' | 'openVideoNative' | 'viewerSwipe'
  | 'uploadWebStart' | 'uploadWebDone' | 'uploadWebError'
  | 'uploadNativeSelected' | 'uploadNativeDone' | 'uploadNativeError'
  | 'offlineSyncStart' | 'offlineAutoSyncSkippedReady' | 'driveSyncStart' | 'aiSimilarStart'
  | 'aiQualityStart' | 'aiAllStart' | 'semanticStart'
  | 'semanticPause' | 'semanticComplete' | 'semanticError'
  | 'nativeVideoError'
  | 'webVideoError' | 'thumbnailError'
  | 'photoOriginalFallback' | 'videoThumbnailRetry';
export type DiagnosticRequest =
  | 'bootstrap' | 'imageThumbnail' | 'imagePreview' | 'mediaContent'
  | 'offlineImage' | 'mediaMutation' | 'mediaList'
  | 'driveSync' | 'driveQuota' | 'uploadSession' | 'uploadConfirm'
  | 'uploadOther' | 'directGoogleUpload'
  | 'duplicateScan' | 'accountAuth' | 'albumOperation' | 'trashOperation'
  | 'analytics' | 'otherApi';
export const DIAGNOSTICS_STORAGE = 'hn-cloud-ops-summary-v1';
export type RequestStats = {
  requests: number;
  successes: number;
  http304: number;
  http4xx: number;
  http5xx: number;
  networkErrors: number;
  totalMs: number;
  maxMs: number;
};
export type DiagnosticIssue = {
  at: string;
  source: string;
  status: string;
};
export type DiagnosticsSnapshot = {
  date: string;
  updatedAt: string;
  actions: Partial<Record<DiagnosticAction, number>>;
  requests: Partial<Record<DiagnosticRequest, RequestStats>>;
  recentIssues: DiagnosticIssue[];
};
const actions: DiagnosticAction[] = ["appLaunch","foreground","openFolder","openPhoto","openVideoWeb","openVideoNative","viewerSwipe","uploadWebStart","uploadWebDone","uploadWebError","uploadNativeSelected","uploadNativeDone","uploadNativeError","offlineSyncStart","offlineAutoSyncSkippedReady","driveSyncStart","aiSimilarStart","aiQualityStart","aiAllStart","semanticStart","semanticPause","semanticComplete","semanticError","nativeVideoError","webVideoError","thumbnailError","photoOriginalFallback","videoThumbnailRetry"];
const requests: DiagnosticRequest[] = ["bootstrap","imageThumbnail","imagePreview","mediaContent","offlineImage","mediaMutation","mediaList","driveSync","driveQuota","uploadSession","uploadConfirm","uploadOther","directGoogleUpload","duplicateScan","accountAuth","albumOperation","trashOperation","analytics","otherApi"];
const emptyStats = (): RequestStats => ({
  requests: 0, successes: 0, http304: 0, http4xx: 0, http5xx: 0,
  networkErrors: 0, totalMs: 0, maxMs: 0,
});
const blank = (date: string): DiagnosticsSnapshot => ({
  date, updatedAt: new Date().toISOString(), actions: {}, requests: {}, recentIssues: [],
});
const today = () => new Date().toISOString().slice(0, 10);
let staged: DiagnosticsSnapshot | null = null;
let saveTimer: number | null = null;
let launched = false;

function stored(): DiagnosticsSnapshot {
  const day = today();
  try {
    const json = window.localStorage.getItem(DIAGNOSTICS_STORAGE);
    if (json) {
      const data = JSON.parse(json) as DiagnosticsSnapshot;
      if (data.date === day && data.actions && data.requests && Array.isArray(data.recentIssues))
        return data;
    }
  } catch { /* Android WebView can restrict storage */ }
  return blank(day);
}
function current(): DiagnosticsSnapshot {
  if (!staged || staged.date !== today()) staged = stored();
  return staged;
}
export function readCloudDiagnostics(): DiagnosticsSnapshot {
  const snap = current();
  return {
    date: snap.date, updatedAt: snap.updatedAt,
    actions: { ...snap.actions },
    requests: Object.fromEntries(requests.filter(k => snap.requests[k])
      .map(k => [k, { ...snap.requests[k] }])),
    recentIssues: [...snap.recentIssues],
  };
}
export function saveCloudDiagnosticsNow(): void {
  if (saveTimer !== null) { window.clearTimeout(saveTimer); saveTimer = null; }
  if (!staged) return;
  try { window.localStorage.setItem(DIAGNOSTICS_STORAGE, JSON.stringify(staged)); }
  catch { /* diagnostics must never break gallery */ }
}
function scheduleSave() {
  const snap = current();
  snap.updatedAt = new Date().toISOString();
  if (saveTimer === null) {
    saveTimer = window.setTimeout(() => { saveTimer = null; saveCloudDiagnosticsNow(); }, 4000);
  }
}
export function recordDiagnosticAction(kind: DiagnosticAction): void {
  if (!actions.includes(kind)) return;
  const snap = current();
  snap.actions[kind] = (snap.actions[kind] ?? 0) + 1;
  scheduleSave();
}
export function recordDiagnosticIssue(source: string, status: string): void {
  // Only controlled category and status strings, never actual error messages.
  const snap = current();
  const safeSource = source.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ 0-9_-]/g, '').slice(0, 40);
  const safeStatus = /^(?:HTTP [0-9]{3}|Sin conexión|Error de JavaScript|Promesa rechazada|Falló motor local|Error Android|Error multimedia)$/.test(status)
    ? status : 'Error de JavaScript';
  snap.recentIssues.unshift({ at: new Date().toISOString(), source: safeSource, status: safeStatus });
  snap.recentIssues = snap.recentIssues.slice(0, 25);
  scheduleSave();
}
function classify(path: string, method: string, offline: boolean): DiagnosticRequest {
  if (offline) return 'offlineImage';
  if (path === '/api/bootstrap') return 'bootstrap';
  if (/^\/api\/media\/[^/]+\/thumbnail$/.test(path)) return 'imageThumbnail';
  if (/^\/api\/media\/[^/]+\/preview$/.test(path)) return 'imagePreview';
  if (/^\/api\/media\/[^/]+\/content$/.test(path)) return 'mediaContent';
  if (path === '/api/media/duplicates') return 'duplicateScan';
  if (/^\/api\/media\/(delete|restore|move|update|hash|fingerprint)/.test(path)) return 'mediaMutation';
  if (path === '/api/media') return 'mediaList';
  if (path === '/api/google/accounts/refresh') return 'driveQuota';
  if (/^\/api\/google\/(sync|auto-sync)/.test(path)) return 'driveSync';
  if (/^\/api\/google\/upload\/(session|chunk)/.test(path)) return 'uploadSession';
  if (/^\/api\/google\/upload\/(confirm|complete|register)/.test(path)) return 'uploadConfirm';
  if (/^\/api\/google\/upload/.test(path)) return 'uploadOther';
  if (path === '/api/admin/cloudflare-usage') return 'analytics';
  if (/^\/api\/(auth|oauth)/.test(path)) return 'accountAuth';
  if (/^\/api\/folders/.test(path)) return 'albumOperation';
  if (/^\/api\/(trash|media\/trash)/.test(path)) return 'trashOperation';
  void method;
  return 'otherApi';
}
function safeRequest(input: RequestInfo | URL, init?: RequestInit): DiagnosticRequest | null {
  try {
    const raw = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
    const url = new URL(raw, window.location.href);
    const method = (init?.method ?? (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET')).toUpperCase();
    if (url.origin === window.location.origin && url.pathname.startsWith('/api/')) {
      const headers = new Headers(init?.headers ?? (typeof input !== 'string' && !(input instanceof URL) ? input.headers : undefined));
      return classify(url.pathname, method, headers.get('x-hn-offline-sync') === '1');
    }
    if (url.protocol === 'https:' && (
      url.hostname === 'www.googleapis.com' || url.hostname === 'www.google.com' ||
      url.hostname.endsWith('.googleapis.com')
    ) && method !== 'GET') return 'directGoogleUpload';
  } catch { /* never inspect request body or credentials */ }
  return null;
}
function recordRequest(kind: DiagnosticRequest, status: number | null, ms: number) {
  const snap = current();
  const entry = snap.requests[kind] ?? emptyStats();
  entry.requests++;
  if (status === null) entry.networkErrors++;
  else if (status === 304) { entry.http304++; entry.successes++; }
  else if (status >= 500) entry.http5xx++;
  else if (status >= 400) entry.http4xx++;
  else if (status >= 200 && status < 400) entry.successes++;
  const duration = Math.max(0, Math.min(300000, Math.round(ms)));
  entry.totalMs += duration;
  entry.maxMs = Math.max(entry.maxMs, duration);
  snap.requests[kind] = entry;
  if (status === null || status >= 400)
    recordDiagnosticIssue(kind, status === null ? 'Sin conexión' : 'HTTP ' + status);
  else scheduleSave();
}
export function installCloudDiagnostics(): () => void {
  if (!launched) { launched = true; recordDiagnosticAction('appLaunch'); }
  const originalFetch = window.fetch.bind(window);
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const kind = safeRequest(input, init);
    if (!kind) return originalFetch(input, init);
    const t = Date.now();
    try {
      const response = await originalFetch(input, init);
      recordRequest(kind, response.status, Date.now() - t);
      return response;
    } catch (error) {
      recordRequest(kind, null, Date.now() - t);
      throw error;
    }
  }) as typeof fetch;
  const foreground = () => {
    if (document.visibilityState === 'visible') recordDiagnosticAction('foreground');
    else saveCloudDiagnosticsNow();
  };
  const jsError = () => recordDiagnosticIssue('Aplicación web', 'Error de JavaScript');
  const rejected = () => recordDiagnosticIssue('Aplicación web', 'Promesa rechazada');
  const pagehide = () => saveCloudDiagnosticsNow();
  document.addEventListener('visibilitychange', foreground);
  window.addEventListener('error', jsError);
  window.addEventListener('unhandledrejection', rejected);
  window.addEventListener('pagehide', pagehide);
  return () => {
    window.fetch = originalFetch;
    document.removeEventListener('visibilitychange', foreground);
    window.removeEventListener('error', jsError);
    window.removeEventListener('unhandledrejection', rejected);
    window.removeEventListener('pagehide', pagehide);
    saveCloudDiagnosticsNow();
  };
}
