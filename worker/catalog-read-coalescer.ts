/** Share simultaneous reads of the same revision. The owner may explicitly
 * retain a bounded attested result; no persistent storage or cached errors.
 * The caller still owns the final authoritative revision check.
 */
export class CatalogReadCoalescer<T> {
  private pending: { revision: string; promise: Promise<T> } | null = null;
  // Explicitly certified snapshots only; the default run() contract remains
  // in-flight coalescing. One bounded entry, never an error or pending result.
  private verified: { revision: string; value: T; at: number } | null = null;

  private readonly maxSerializedUnits: number;
  constructor(maxSerializedUnits = 2_000_000) { this.maxSerializedUnits = maxSerializedUnits; }

  getVerified(revision: string, now = Date.now()): T | null {
    const hit = this.verified;
    if (!hit || hit.revision !== revision || now < hit.at || now - hit.at >= 30_000) {
      this.verified = null;
      return null;
    }
    return hit.value;
  }

  rememberVerified(revision: string, value: T, now = Date.now()): void {
    if (this.getVerified(revision, now) !== null || value == null) return;
    try {
      // Bound memory before retaining another reference. Oversized catalogs
      // keep the existing coalescing behavior, not a partial snapshot.
      if (JSON.stringify(value).length > this.maxSerializedUnits) return;
      this.verified = { revision, value, at: now };
    } catch { /* serialization failure does not affect the original response */ }
  }

  run(revision: string, read: () => Promise<T>): Promise<T> {
    if (this.pending?.revision === revision) return this.pending.promise;
    const promise = Promise.resolve().then(read).finally(() => {
      if (this.pending?.promise === promise) this.pending = null;
    });
    this.pending = { revision, promise };
    return promise;
  }
}
