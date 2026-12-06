import { recordCloudActivityBatch, type CloudOperation } from './cloud-activity';
import { parityResource } from './gallery-parity-metrics';
export { recordParity, readParityMetrics } from './gallery-parity-metrics';

/**
 * Observes completed media resource loads in this window only.
 * Browser/WebView cache hits also create resource timing entries; these are
 * NOT Cloudflare invocations or SQL rows. No URLs or filenames are saved.
 *
 * PerformanceObserver has separate timelines per Worker, so semantic-index
 * fetches remain counted by the existing worker's telemetry, not here.
 */
export function observeGalleryMediaResources(): () => void {
  if (typeof PerformanceObserver === 'undefined') return () => undefined;
  let disposed = false;
  let timer: number | null = null;
  const pending: Partial<Record<CloudOperation, number>> = {};

  const flush = () => {
    if (timer !== null) { window.clearTimeout(timer); timer = null; }
    if (!Object.keys(pending).length) return;
    recordCloudActivityBatch(pending);
    for (const key of Object.keys(pending) as CloudOperation[]) delete pending[key];
  };
  const capture = (entry: PerformanceEntry) => {
    if (disposed) return;
    const resource = entry as PerformanceResourceTiming;
    parityResource(resource,window.location.origin);
    if (resource.initiatorType !== 'img' && resource.initiatorType !== 'video') return;
    let pathname = '';
    try {
      const url = new URL(resource.name);
      if (url.origin !== window.location.origin) return;
      pathname = url.pathname;
    } catch { return; }
    const match = /^\/api\/media\/[^/]+\/(thumbnail|preview|content)$/.exec(pathname);
    if (!match) return;
    const type: CloudOperation = match[1] === 'thumbnail'
      ? 'galleryThumbnailResources'
      : match[1] === 'preview'
        ? 'galleryPreviewResources'
        : 'galleryOriginalResources';
    pending[type] = (pending[type] ?? 0) + 1;
    // Batch updates to keep scrolling smooth on mobile.
    if (timer === null) timer = window.setTimeout(flush, 3_000);
  };
  let observer: PerformanceObserver;
  try {
    observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) capture(entry);
    });
    observer.observe({ type: 'resource', buffered: false });
  } catch {
    // Some Android WebViews don't expose Resource Timing observers.
    return () => undefined;
  }

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') flush();
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    disposed = true;
    observer.disconnect();
    window.removeEventListener('pagehide', flush);
    document.removeEventListener('visibilitychange', onVisibility);
    flush();
  };
}
