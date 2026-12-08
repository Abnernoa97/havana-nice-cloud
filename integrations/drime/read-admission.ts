import type { MediaRecord } from '../../src/services/media-types';
import { drimeDerivativeDescriptor, drimeDerivativeReply } from './edge-thumbnail';

/** Dedicated account-wide read owner. Memory only; no SQL or persistent copies. */
export class DrimeReadAdmission {
  private tokens = 3;
  private last = 0;
  private blockedUntil = 0;
  private rate = 1.5;
  private successes = 0;
  private lastIncrease = 0;
  admit(kind: 'thumbnail'|'media', now = Date.now()): number {
    if (now < this.blockedUntil) return Math.max(1, Math.ceil((this.blockedUntil-now)/1000));
    if (kind === 'media') return 0;
    if (!this.last) this.last = now;
    this.tokens = Math.min(3, this.tokens + Math.max(0, now-this.last)*this.rate/1000);
    this.last = now;
    if (this.tokens < 1) return Math.max(1, Math.ceil((1-this.tokens)/this.rate));
    this.tokens -= 1;
    return 0;
  }
  success(now = Date.now()): void {
    if(now<this.blockedUntil)return;
    this.successes++;
    if(this.successes>=24 && now-this.lastIncrease>=30000){
      this.rate=Math.min(2,this.rate+0.25);
      this.successes=0;this.lastIncrease=now;
    }
  }
  cooldown(seconds: number, now = Date.now()): void {
    const duration = Math.max(1, Math.min(3600, Number.isFinite(seconds) ? seconds : 60));
    if(now>=this.blockedUntil)this.rate=Math.max(0.75,this.rate/2);
    this.blockedUntil = Math.max(this.blockedUntil, now + duration*1000);
    this.successes=0;this.lastIncrease=this.blockedUntil;this.tokens=1;this.last=this.blockedUntil;
  }
}

/** Only immutable verified private sidecars, never vendor thumbnails or originals.
 * Call only after current HTTP session and exact catalog entry have been checked.
 * Entries are ephemeral; each delivery has its own response body. */
type Entry={bytes:ArrayBuffer;expires:number};
export class DrimeThumbnailMemory {
  private entries=new Map<string,Entry>();
  private pending=new Map<string,Promise<Entry|{status:number;retry:string|null}>>();
  private bytes=0;
  constructor(private readonly maxBytes=16*1024*1024,private readonly maxEntries=256,private readonly ttl=180000){}
  async read(record:MediaRecord,load:()=>Promise<Response>,now=Date.now(),display=false):Promise<Response>{
    const descriptor=drimeDerivativeDescriptor(record,display);if(!descriptor)return load();
    const {identity:key,size}=descriptor;
    const prior=this.entries.get(key);
    if(prior&&prior.expires>now){this.entries.delete(key);this.entries.set(key,prior);return drimeDerivativeReply(prior.bytes.slice(0),'HIT');}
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
        const e={bytes,expires:now+this.ttl};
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
