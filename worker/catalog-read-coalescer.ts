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
  private readonly retainExactRevision: boolean;
  constructor(maxSerializedUnits = 2_000_000, retainExactRevision = false) {
    this.maxSerializedUnits = maxSerializedUnits;
    this.retainExactRevision = retainExactRevision;
  }

  getVerified(revision: string, now = Date.now()): T | null {
    const hit = this.verified;
    if (!hit || hit.revision !== revision || now < hit.at || (!this.retainExactRevision && now - hit.at >= 30_000)) {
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

/** One bounded, volatile trash projection. Its revision/generation must be
 * verified by the caller after every read. Reuse across revisions ONLY for
 * a continuous committed change chain whose keys are all known live rows.
 * Any touched trash row, missing/ambiguous identity or history gap requires
 * the original authoritative scan. No persistence, writes or stale fallback. */
export class TrashSnapshotCache<T extends { key: string; trashedAt?: string | null }> {
  private entry: { generation: number; revision: string; items: T[]; at: number } | null = null;

  async reuse(generation: number, revision: string,
    changes: (from: string) => string[] | null,
    readChanged: (keys: string[]) => Promise<(T | undefined)[]>,
    now = Date.now()): Promise<T[] | null> {
    const entry = this.entry;
    if (!entry || entry.generation !== generation || now < entry.at) return null;
    // An exact revision is authoritative regardless of age; changed revisions
    // retain the existing short window and require a certified change chain.
    if (entry.revision === revision) return entry.items;
    if (now - entry.at >= 30_000) return null;
    const keys = changes(entry.revision);
    if (!keys || keys.length > 128) return null;
    const trashedKeys = new Set(entry.items.map(item => item.key));
    if (keys.some(key => trashedKeys.has(key))) return null;
    if (!keys.length) return entry.items;
    const rows = await readChanged(keys);
    if (rows.length !== keys.length ||
        rows.some((row, i) => !row || row.key !== keys[i] || row.trashedAt)) return null;
    return entry.items;
  }

  remember(generation: number, revision: string, items: T[], now = Date.now()): void {
    try {
      if (this.entry?.items !== items && JSON.stringify(items).length > 2_000_000) {
        this.entry = null;
        return;
      }
      this.entry = { generation, revision, items, at: now };
    } catch { this.entry = null; }
  }
}
