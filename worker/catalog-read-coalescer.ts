/** Coalesce simultaneous reads of the same revision. Only an explicitly
 * certified result may be retained in memory; ordinary callers retain no
 * completed data. The caller owns final revision and mutation checks. */
export class CatalogReadCoalescer<T> {
  private pending: { revision: string; promise: Promise<T> } | null = null;

  private certified: { revision: string; value: T; until: number } | null = null;

  peekCertified(revision: string, now=Date.now()): T | undefined {
    const entry=this.certified;
    if(!entry)return undefined;
    if(entry.revision!==revision||entry.until<=now){this.certified=null;return undefined;}
    return entry.value;
  }

  rememberCertified(revision:string,value:T,now=Date.now()):void {
    if(this.peekCertified(revision,now)!==undefined)return;
    // One bounded snapshot, no SQL writes, no R2, never cache a failure.
    if(value==null||JSON.stringify(value).length>4*1024*1024)return;
    this.certified={revision,value,until:now+5*60_000};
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
