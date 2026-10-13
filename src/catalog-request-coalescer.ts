/**
 * LOCAL FIRST 06.3 — isolated catalog GET request coalescer.
 *
 * Deliberately NOT wired into the gallery yet. A mutation must call invalidate()
 * before a new request can share any prior read. The caller remains responsible
 * for authenticated session status and for ignoring stale results.
 *
 * No persistent storage, Cache API, service worker or Cloudflare changes.
 */
export class CatalogRequestCoalescer {
  private generation = 0;
  private pending = new Map<string, Promise<Response>>();

  invalidate(): void {
    this.generation += 1;
    this.pending.clear();
  }

  async request(
    url: string,
    etag: string | null,
    fetcher: () => Promise<Response>,
  ): Promise<Response> {
    // Same revision is necessary, not sufficient: invalidation changes epoch.
    const key = this.generation + ':' + url + ':' + (etag ?? '');
    let running = this.pending.get(key);
    if (!running) {
      running = Promise.resolve().then(fetcher);
      this.pending.set(key, running);
      // Keep failures retryable, and don't delete a newer entry.
      void running.finally(() => {
        if (this.pending.get(key) === running) this.pending.delete(key);
      }).catch(() => undefined);
    }
    // Every caller gets its own body stream; no one consumes the shared base.
    const response = await running;
    // An invalidation (logout, trash, restore, folder/Drive mutation) while
    // waiting makes this result unsafe even if the network request succeeded.
    // Never hand stale private catalog data back to a late caller.
    if (this.generation !== Number(key.slice(0, key.indexOf(':')))) {
      throw new Error('catalog_request_invalidated');
    }
    return response.clone();
  }
}
