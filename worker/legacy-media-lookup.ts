/** Bounded per-object negative lookup cache. Never serves media metadata.
 * Complete authoritative scan required. Unindexed writes invalidate proof.
 */
interface RemoteIdentity { accountId: string; remoteId: string; key?: string }
const MAX_IDENTITIES = 50_000;
const MAX_KEY_UNITS = 2_000_000;
const TTL_MS = 120_000;
function identityKey(accountId: string, remoteId: string): string {
  return JSON.stringify([accountId, remoteId]);
}
export class LegacyMediaAbsenceCache {
  private keys: Set<string> | null = null;
  private firstKeys = new Map<string,string>();
  private expiresAt = 0;
  private keyUnits = 0;
  private epoch = 0;
  private mutations = 0;
  get generation(): number { return this.epoch; }
  isQuiescentGeneration(generation: number): boolean {
    return this.mutations === 0 && generation === this.epoch;
  }
  private invalidate(): void {
    this.keys = null;
    this.firstKeys.clear();
    this.expiresAt = 0;
    this.keyUnits = 0;
    this.epoch++;
  }
  beginUnindexedWrite(): () => void {
    this.mutations++;
    this.invalidate();
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      this.mutations--;
      this.invalidate();
    };
  }
  noteIndexedWrite(accountId: string, remoteId: string): void {
    this.epoch++;
    if (!this.keys || accountId.startsWith('drime:')) return;
    const key = identityKey(accountId, remoteId);
    this.firstKeys.delete(key);
    if (!this.keys.has(key)) {
      if (this.keys.size >= MAX_IDENTITIES || this.keyUnits + key.length > MAX_KEY_UNITS) {
        this.invalidate();
        return;
      }
      this.keys.add(key);
      this.keyUnits += key.length;
    }
  }
  rememberCompleteScan(generation: number, records: Iterable<RemoteIdentity>, now = Date.now()): void {
    if (generation !== this.epoch || this.mutations !== 0) return;
    const keys = new Set<string>();
    const firstKeys = new Map<string,string>();
    let units = 0;
    for (const record of records) {
      if (!record || typeof record.accountId !== 'string' || typeof record.remoteId !== 'string') {
        this.invalidate();
        return;
      }
      if (record.accountId.startsWith('drime:')) continue;
      const key = identityKey(record.accountId, record.remoteId);
      if (!keys.has(key)) {
        if (keys.size >= MAX_IDENTITIES || units + key.length > MAX_KEY_UNITS) {
          this.invalidate();
          return;
        }
        keys.add(key);
        units += key.length;
        if(typeof record.key==='string'&&record.key&&record.key.length<=1024&&units+record.key.length<=MAX_KEY_UNITS){
          firstKeys.set(key,record.key);units+=record.key.length;
        }
      }
    }
    this.keys = keys;
    this.firstKeys = firstKeys;
    this.keyUnits = units;
    this.expiresAt = now + TTL_MS;
  }
  // This is a locator hint only, never cached media or authority to write.
  firstKnownKey(accountId:string,remoteId:string,now=Date.now()):string|undefined{
    return this.mutations===0&&this.keys!==null&&now<this.expiresAt?this.firstKeys.get(identityKey(accountId,remoteId)):undefined;
  }
  definitelyAbsent(accountId: string, remoteId: string, now = Date.now()): boolean {
    return this.mutations === 0 && this.keys !== null && now < this.expiresAt &&
      !this.keys.has(identityKey(accountId, remoteId));
  }
}
