/** Volatile, bounded journal of committed catalog changes. Nothing is written
 * to SQLite beyond the existing records and revision. Unknown revisions,
 * eviction, expiry, oversize changes or out-of-order commits force a full read.
 * This is a change-key plan, not a verified catalog snapshot.
 */
interface CatalogChangeKeys {
  media: readonly string[];
  accounts: readonly string[];
}
interface CatalogTransition extends CatalogChangeKeys {
  from: string;
  to: string;
  at: number;
}
const MAX_TRANSITIONS = 128;
const MAX_KEYS = 128;
const MAX_KEY_UNITS = 65_536;
const MAX_AGE_MS = 5 * 60_000;

export class CatalogRevisionJournal {
  private edges: CatalogTransition[] = [];
  private barriers = 0;
  private epoch = 0;
  private drimeEpoch = 0;
  private drimeBarriers = 0;
  private snapshotProofs = new Map<string, { revision: string; generation: number; at: number }>();

  get generation(): number { return this.epoch; }
  isQuiescent(generation: number): boolean {
    return this.barriers === 0 && this.epoch === generation;
  }

  /** A proven Google-only page still interrupts whole-catalog continuity,
   * but cannot invalidate Drime point descriptors. All unknown writers use
   * the default global barrier, including overlapping/nested writes. */
  get drimeGeneration(): number { return this.drimeEpoch; }
  isDrimeQuiescent(generation: number): boolean {
    return this.drimeBarriers === 0 && this.drimeEpoch === generation;
  }

  /** Non-atomic legacy writes can precede their revision bump. Do not
   * permit a delta across the entire mutation, even if the write throws. */
  beginUntrackedMutation(scope: 'all' | 'google-only' = 'all'): () => void {
    const affectsDrime = scope !== 'google-only';
    if (affectsDrime) { this.drimeBarriers++; this.drimeEpoch++; }
    this.barriers++;
    this.epoch++;
    this.edges = [];
    this.snapshotProofs.clear();
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      this.barriers--;
      if (affectsDrime) { this.drimeBarriers--; this.drimeEpoch++; }
      this.epoch++;
      this.edges = [];
    };
  }

  /** The first from-revision after a gap may predate an untracked write.
   * Only a revision minted by a recorded commit is a usable delta base. */
  collectCertified(from: string, to: string, now = Date.now()) {
    if (this.barriers !== 0 ||
        !this.edges.some(edge => edge.to === from && now >= edge.at && now - edge.at < MAX_AGE_MS)) return null;
    return this.collect(from, to, now);
  }

  /** Issued only after the store verifies a complete snapshot or a continuous
   * delta. An ETag alone never proves the caller has such a base. The proof
   * is not authorization and must not be logged or persisted. */
  certifySnapshot(revision: string, generation: number, now = Date.now()): string | null {
    if (!revision || revision.length > 128 || !this.isQuiescent(generation)) return null;
    for (const [proof, entry] of this.snapshotProofs) {
      if (entry.generation !== generation || now < entry.at || now - entry.at >= MAX_AGE_MS)
        this.snapshotProofs.delete(proof);
    }
    while (this.snapshotProofs.size >= MAX_TRANSITIONS) {
      const oldest = this.snapshotProofs.keys().next().value;
      if (oldest === undefined) break;
      this.snapshotProofs.delete(oldest);
    }
    const proof = crypto.randomUUID();
    this.snapshotProofs.set(proof, { revision, generation, at: now });
    return proof;
  }

  /** Renew only a still-live proof of the exact unchanged revision. A 304
   * must never turn an expired/guessed certificate into a fresh one. */
  renewSnapshot(revision: string, proof: string, now = Date.now()): boolean {
    const entry = this.snapshotProofs.get(proof);
    if (!entry || entry.revision !== revision || !this.isQuiescent(entry.generation) ||
        now < entry.at || now - entry.at >= MAX_AGE_MS) return false;
    this.snapshotProofs.delete(proof);
    this.snapshotProofs.set(proof, { ...entry, at: now });
    return true;
  }

  collectFromSnapshot(from: string, to: string, proof: string, now = Date.now()) {
    if (typeof proof !== 'string' || proof.length !== 36) return null;
    const entry = this.snapshotProofs.get(proof);
    if (!entry || entry.revision !== from || !this.isQuiescent(entry.generation) ||
        now < entry.at || now - entry.at >= MAX_AGE_MS) return null;
    return this.collect(from, to, now);
  }

  record(from: string, to: string, change: CatalogChangeKeys, now = Date.now()): void {
    if (this.barriers !== 0) return;
    const media = [...new Set(change.media)];
    const accounts = [...new Set(change.accounts)];
    const keys = [...media, ...accounts];
    if (!from || !to || from === to || from.length > 128 || to.length > 128 ||
        !keys.length || keys.length > MAX_KEYS ||
        keys.some(key => !key || key.length > 1024) ||
        keys.reduce((sum,key) => sum + key.length, 0) > MAX_KEY_UNITS) {
      this.edges = [];
      return;
    }
    const last = this.edges[this.edges.length - 1];
    if (last && (last.to !== from || now < last.at)) this.edges = [];
    this.edges.push({ from, to, at: now, media, accounts });
    this.edges = this.edges.filter(edge => now - edge.at < MAX_AGE_MS).slice(-MAX_TRANSITIONS);
  }

  collect(from: string, to: string, now = Date.now()): { media: string[]; accounts: string[] } | null {
    if (!from || !to || from === to) return null;
    const start = this.edges.findIndex(edge => edge.from === from);
    if (start < 0) return null;
    let cursor = from;
    const media = new Set<string>(), accounts = new Set<string>();
    for (const edge of this.edges.slice(start)) {
      if (edge.from !== cursor || now < edge.at || now - edge.at >= MAX_AGE_MS) return null;
      for (const key of edge.media) media.add(key);
      for (const key of edge.accounts) accounts.add(key);
      const keys = [...media, ...accounts];
      if (keys.length > MAX_KEYS || keys.reduce((sum,key) => sum + key.length, 0) > MAX_KEY_UNITS) return null;
      cursor = edge.to;
      if (cursor === to) return { media: [...media], accounts: [...accounts] };
    }
    return null;
  }
}
