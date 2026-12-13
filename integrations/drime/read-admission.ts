import type { MediaRecord } from '../../src/services/media-types';
import { drimeDerivativeDescriptor, drimeDerivativeReply } from './edge-thumbnail';

/** Dedicated account-wide read owner. Memory only; no SQL or persistent copies. */
export class DrimeReadAdmission {
  private blockedUntil = 0;
  // Trust the actual provider's Retry-After instead of manufacturing a
  // fixed requests-per-second ceiling. Keep account-wide cooldown on 429.
  admit(_kind: 'thumbnail'|'media', now = Date.now()): number {
    return now < this.blockedUntil ? Math.max(1,Math.ceil((this.blockedUntil-now)/1000)) : 0;
  }
  success(_now = Date.now()): void { /* A concurrent success cannot cancel a provider cooldown. */ }
  cooldown(seconds: number, now = Date.now()): void {
    const duration = Math.max(1, Math.min(3600, Number.isFinite(seconds) ? seconds : 60));
    this.blockedUntil = Math.max(this.blockedUntil, now + duration*1000);
  }
}

/** Only immutable verified private sidecars, never vendor thumbnails or originals.
 * Call only after current HTTP session and exact catalog entry have been checked.
 * Entries are ephemeral; each delivery has its own response body. */
// Immutable thumbnail bytes have no age-based eviction; retain the
// existing HD expiry, capacity bounds and exact descriptor admission.
type Entry={bytes:ArrayBuffer;expires?:number};
export class DrimeThumbnailMemory {
  private entries=new Map<string,Entry>();
  private pending=new Map<string,Promise<Entry|{status:number;retry:string|null}>>();
  private bytes=0;
  constructor(private readonly maxBytes=16*1024*1024,private readonly maxEntries=256,private readonly displayTtl=180000){}
  async read(record:MediaRecord,load:()=>Promise<Response>,now=Date.now(),display=false):Promise<Response>{
    const descriptor=drimeDerivativeDescriptor(record,display);if(!descriptor)return load();
    const {identity:key,size}=descriptor;
    const prior=this.entries.get(key);
    if(prior&&(prior.expires===undefined||prior.expires>now)){this.entries.delete(key);this.entries.set(key,prior);return drimeDerivativeReply(prior.bytes.slice(0),'HIT');}
    if(prior){this.entries.delete(key);this.bytes-=prior.bytes.byteLength;}
    let task=this.pending.get(key);const shared=!!task;
    if(!task){
      // Bound concurrent coalescing even if callers bypass normal browser pacing.
      if(this.pending.size>=16)return new Response(null,{status:429,headers:{'retry-after':'1','x-hn-drime-admission':'local','cache-control':'private, no-store'}});
      task=(async()=>{
        const r=await load();
        if(r.status!==200||r.headers.get('content-type')!=='image/jpeg'||Number(r.headers.get('content-length'))!==size){
          if(r.body)await r.body.cancel().catch(()=>{});
          return {status:r.status===200?502:r.status,retry:r.headers.get('retry-after'),local:r.headers.get('x-hn-drime-admission'),upstream:r.headers.get('x-hn-drime-upstream-status')};
        }
        const bytes=await r.arrayBuffer();
        if(bytes.byteLength!==size)return {status:502,retry:null};
        const e:Entry={bytes,...(display?{expires:now+this.displayTtl}:{})};
        this.entries.set(key,e);this.bytes+=bytes.byteLength;
        while(this.bytes>this.maxBytes||this.entries.size>this.maxEntries){
          const oldest=this.entries.keys().next().value;if(oldest===undefined)break;
          const old=this.entries.get(oldest)!;this.entries.delete(oldest);this.bytes-=old.bytes.byteLength;
        }
        return e;
      })();
      this.pending.set(key,task);
    }
    try{
      const value=await task;
      if('bytes' in value)return drimeDerivativeReply(value.bytes.slice(0),shared?'COALESCED':'MISS');
      const headers=new Headers({'cache-control':'private, no-store'});
      if(value.retry)headers.set('retry-after',value.retry);
      if('local' in value&&value.local==='local')headers.set('x-hn-drime-admission','local');
      if('upstream' in value&&typeof value.upstream==='string'&&/^(401|403|404|408|500|502|503|504)$/.test(value.upstream))headers.set('x-hn-drime-upstream-status',value.upstream);
      return new Response(null,{status:value.status,headers});
    }finally{if(this.pending.get(key)===task)this.pending.delete(key);}
  }
}
