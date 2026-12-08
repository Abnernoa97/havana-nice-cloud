/** Share only simultaneous reads of the same revision. No completed snapshot
 * is retained, no persistent storage, and errors never become cached results.
 * The caller still owns the final authoritative revision check.
 */
export class CatalogReadCoalescer<T> {
  private pending: { revision: string; promise: Promise<T> } | null = null;

  run(revision: string, read: () => Promise<T>): Promise<T> {
    if (this.pending?.revision === revision) return this.pending.promise;
    const promise = Promise.resolve().then(read).finally(() => {
      if (this.pending?.promise === promise) this.pending = null;
    });
    this.pending = { revision, promise };
    return promise;
  }
}
