/**
 * Short-lived, per-Drive-run cache. No schema changes or persistent snapshots:
 * after a Durable Object eviction or unexpected edit, the next page safely
 * re-reads the authoritative SQLite catalog instead of guessing.
 *
 * The current Drive synchronizer uses driveSyncRunId on each record to safely
 * reconcile deletions at the end. That write remains REQUIRED on every visited
 * record even when the visible photo metadata has not changed.
 */
export interface DriveRunSnapshot<F, M> {
  foldersByKey: Map<string, F>;
  mediaByRemoteId: Map<string, M>;
}

export class DriveRunSnapshotCache<F, M> {
  private entry: {
    accountId: string;
    runId: string;
    at: number;
    value: DriveRunSnapshot<F, M>;
  } | null = null;
  private generation = 0;
  private pending: {
    accountId: string;
    runId: string;
    promise: Promise<DriveRunSnapshot<F, M>>;
  } | null = null;

  constructor(private readonly maxAgeMs = 20 * 60_000) {}

  clear(): void {
    this.entry = null;
    this.pending = null;
    this.generation += 1;
  }

  /** A committed media-only change cannot invalidate another account's maps. */
  clearForAccount(accountId: string): void {
    if (this.entry?.accountId === accountId || this.pending?.accountId === accountId) this.clear();
  }

  async getOrLoad(
    accountId: string,
    runId: string,
    readCatalog: () => Promise<DriveRunSnapshot<F, M>>,
  ): Promise<DriveRunSnapshot<F, M>> {
    const current = this.entry;
    if (
      current?.accountId === accountId &&
      current.runId === runId &&
      Date.now() - current.at < this.maxAgeMs
    ) {
      return current.value;
    }
    if (this.pending?.accountId === accountId && this.pending.runId === runId) {
      return this.pending.promise;
    }
    this.clear();
    const generation = this.generation;
    const promise = readCatalog().then((value) => {
      // An external gallery edit can invalidate a scan while it is loading.
      if (this.generation === generation) {
        this.entry = { accountId, runId, at: Date.now(), value };
        this.pending = null;
      }
      return value;
    }).catch((error) => {
      if (this.generation === generation) this.clear();
      throw error;
    });
    this.pending = { accountId, runId, promise };
    return promise;
  }
}
