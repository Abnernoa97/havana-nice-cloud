import type { MediaRecord } from '../../src/services/media-types';

/** Private persistent read-through port. The existing catalog owner remains
 * responsible for invalidating BEFORE any SQL mutation. A conditional write
 * cannot replace a newer revision or a mutation fence. No browser input. */
export type DrimeReadIndexObject={etag:string;size:number;json:()=>Promise<unknown>};
export interface DrimeReadIndexBucket {
 get(key:string):Promise<DrimeReadIndexObject|null>;
 put(key:string,value:string,options:{onlyIf:{etagMatches:string}|{etagDoesNotMatch:string}}):Promise<unknown|null>;
}
const INDEX_PREFIX='drime-read-v1/';
const INDEX_MAX_BYTES=64*1024;
const INITIAL_SNAPSHOT_KEY='drime-read-v1-initial-snapshot';
const INITIAL_SNAPSHOT_MAX=8*1024*1024;
const INITIAL_SNAPSHOT_RECORDS=20000;
function readIndexKey(key:string){return INDEX_PREFIX+encodeURIComponent(key);}
function indexVisible(record:MediaRecord,key:string):boolean{
 return record.key===key&&key.startsWith('drime:')&&record.storageProvider==='drime'&&
  record.accountId==='drime:primary'&&!record.trashedAt&&!record.driveTrashed&&
  /^[1-9][0-9]*$/.test(record.remoteId)&&/^[A-Za-z0-9_-]{1,512}$/.test(record.remoteHash||'')&&
  Number.isSafeInteger(record.size)&&record.size>0;
}
type IndexState={v:1;key:string;state:'live';record:MediaRecord}|{v:1;key:string;state:'blocked';nonce:string};
/** One key per file; no bucket list, scan, SQL query or client-supplied record.
 * A blocked/unknown/corrupt key is NOT permission to use an older descriptor. */
export class DrimePersistentReadIndex {
 private snapshot:Map<string,MediaRecord>|undefined;
 private snapshotRead:Promise<Map<string,MediaRecord>|null>|undefined;
 private snapshotSeed:Promise<boolean>|undefined;
 constructor(private readonly bucket:DrimeReadIndexBucket){}
 async observe(key:string):Promise<{etag:string|null;record:MediaRecord|null;blocked:boolean}>{
  if(!key.startsWith('drime:'))return {etag:null,record:null,blocked:true};
  const o=await this.bucket.get(readIndexKey(key));
  if(!o)return {etag:null,record:null,blocked:false};
  if(o.size<=0||o.size>INDEX_MAX_BYTES)return {etag:o.etag,record:null,blocked:true};
  try{
   const x=await o.json() as IndexState;
   if(x?.v===1&&x.key===key&&x.state==='live'&&x.record&&indexVisible(x.record,key))
    return {etag:o.etag,record:x.record,blocked:false};
  }catch{/* corrupted or incompatible object fails closed */}
  return {etag:o.etag,record:null,blocked:true};
 }
 /** The initial immutable base is read only when the per-file override is absent.
  * A blocked or corrupt override always wins, including after a restart. */
 private async initialSnapshot():Promise<Map<string,MediaRecord>|null>{
  if(this.snapshot)return this.snapshot;
  if(this.snapshotRead)return this.snapshotRead;
  const task=(async()=>{
   const o=await this.bucket.get(INITIAL_SNAPSHOT_KEY);
   if(!o||o.size<=0||o.size>INITIAL_SNAPSHOT_MAX)return null;
   const x=await o.json() as {v:number;records:MediaRecord[]};
   if(x?.v!==1||!Array.isArray(x.records)||x.records.length>INITIAL_SNAPSHOT_RECORDS)return null;
   const rows=new Map<string,MediaRecord>();
   for(const r of x.records){
    if(!r||typeof r.key!=='string'||!indexVisible(r,r.key)||rows.has(r.key))return null;
    rows.set(r.key,r);
   }
   this.snapshot=rows;return rows;
  })();
  this.snapshotRead=task;
  try{return await task;}finally{if(this.snapshotRead===task)this.snapshotRead=undefined;}
 }
 async lookup(key:string):Promise<Awaited<ReturnType<DrimePersistentReadIndex['observe']>>>{
  const entry=await this.observe(key);
  if(entry.etag!==null||entry.blocked)return entry;
  const base=await this.initialSnapshot();
  // Never treat a missing base entry as an authoritative absence.
  return {...entry,record:base?.get(key)??null};
 }
 /** Seed once from an existing server-certified snapshot. No second SQL scan,
  * no per-record R2 writes. Subsequent mutations use conditional overrides. */
 async seedInitial(records:readonly MediaRecord[],stable:()=>boolean):Promise<boolean>{
  if(this.snapshot)return true;
  if(this.snapshotSeed)return this.snapshotSeed;
  const task=(async()=>{
   if(!stable())return false;
   const existing=await this.initialSnapshot();
   if(existing)return true;
   if(!stable())return false;
   const rows=records.filter(r=>r&&typeof r.key==='string'&&indexVisible(r,r.key));
   if(rows.length>INITIAL_SNAPSHOT_RECORDS||new Set(rows.map(r=>r.key)).size!==rows.length)return false;
   const value=JSON.stringify({v:1,records:rows});
   if(new TextEncoder().encode(value).length>INITIAL_SNAPSHOT_MAX||!stable())return false;
   const saved=await this.bucket.put(INITIAL_SNAPSHOT_KEY,value,{onlyIf:{etagDoesNotMatch:'*'}});
   if(saved===null)return false;
   this.snapshot=new Map(rows.map(r=>[r.key,structuredClone(r)]));
   return true;
  })();
  this.snapshotSeed=task;
  try{return await task;}finally{if(this.snapshotSeed===task)this.snapshotSeed=undefined;}
 }
 /** Capture the current etag before authoritative read; commit only if it
  * still matches. A fence created during the read prevents stale publication. */
 async publish(key:string,record:MediaRecord,observedEtag:string|null):Promise<boolean>{
  if(!indexVisible(record,key))return false;
  const value=JSON.stringify({v:1,key,state:'live',record} satisfies IndexState);
  if(new TextEncoder().encode(value).length>INDEX_MAX_BYTES)return false;
  const result=await this.bucket.put(readIndexKey(key),value,{onlyIf:observedEtag?{etagMatches:observedEtag}:{etagDoesNotMatch:'*'}});
  return result!==null;
 }
 /** Must succeed before changing a catalog row; do not delete the marker,
  * since absence would allow an older in-flight read to recreate the key. */
 async fence(key:string,observedEtag:string|null):Promise<boolean>{
  if(!key.startsWith('drime:'))return false;
  const value=JSON.stringify({v:1,key,state:'blocked',nonce:crypto.randomUUID()} satisfies IndexState);
  const result=await this.bucket.put(readIndexKey(key),value,{onlyIf:observedEtag?{etagMatches:observedEtag}:{etagDoesNotMatch:'*'}});
  return result!==null;
 }
 /** Persist a unique fence before a SQL mutation. Never continue on ambiguous R2 failure. */
 async block(key:string):Promise<void>{
  for(let attempt=0;attempt<3;attempt++){
   const current=await this.observe(key);
   if(await this.fence(key,current.etag))return;
  }
  throw Error('drime_read_index_fence_unavailable');
 }
}

/** Server-owned, volatile descriptors. Never hydrate from client input.
 * Unknown/expired/invalidated records fail closed, including on quota failure.
 * Fresh entries can serve directly until the existing mutation/generation
 * barrier or expiry invalidates them. A cold miss still uses the durable catalog. */
export class DrimeReadCatalogMemory {
 private rows=new Map<string,{record:MediaRecord|null;until:number;indexed:boolean}>();
 private pending=new Map<string,{stamp:number;generation:number;task:Promise<{record:MediaRecord|null;indexed:boolean}>}>();
 private epoch=0;
 private mutations=0;
 private readonly scopedMutations=new Map<string,number>();
 private generation=-1;
 private quotaUntil=0;
 constructor(private readonly max=4096,private readonly ttl=2*60*60_000){}
 get stamp(){return this.epoch;}
 begin(key?:string){
  this.epoch++;
  if(key){
   this.rows.delete(key);this.scopedMutations.set(key,(this.scopedMutations.get(key)??0)+1);
  }else{this.mutations++;this.rows.clear();}
  let ended=false;
  return ()=>{
   if(ended)return;ended=true;this.epoch++;
   if(key){
    const remaining=(this.scopedMutations.get(key)??1)-1;
    if(remaining)this.scopedMutations.set(key,remaining);else this.scopedMutations.delete(key);
    this.rows.delete(key);
   }else{this.mutations--;this.rows.clear();}
  };
 }
 private sync(generation:number){
  if(this.generation!==generation){this.generation=generation;this.rows.clear();}
 }
 private visible(record:MediaRecord,key:string){
  return indexVisible(record,key);
 }
 private remember(record:MediaRecord|null,now:number,key=record?.key||'',indexed=false){
  if(!key.startsWith('drime:')||(record&&!this.visible(record,key)))return;
  this.rows.delete(key);
  // A definitive absence is short-lived; never remember quota or transport failures.
  this.rows.set(key,{record:structuredClone(record),until:now+(record?this.ttl:5000),indexed});
  while(this.rows.size>this.max){const key=this.rows.keys().next().value;if(key===undefined)break;this.rows.delete(key);}
 }
 seed(records:readonly MediaRecord[],generation:number,stamp:number,stable:()=>boolean,now=Date.now()){
  this.sync(generation);
  if(this.mutations||this.scopedMutations.size||stamp!==this.epoch||!stable())return;
  this.rows.clear();
  for(const record of records)this.remember(record,now);
  this.quotaUntil=0;
 }
 async read(key:string,generation:number,stable:()=>boolean,load:()=>Promise<MediaRecord|null>,
   quotaFailure:(error:unknown)=>boolean,now=Date.now(),index?:DrimePersistentReadIndex):Promise<{record:MediaRecord|null;unavailable:boolean;scope?:'item'}>{
  this.sync(generation);
  const stamp=this.epoch;
  const current=()=>!this.mutations&&!this.scopedMutations.has(key)&&stamp===this.epoch&&generation===this.generation&&stable();
  const unavailable={record:null,unavailable:true};
  // R2 misses are item-scoped: a SQL outage for one unindexed item must
  // not stop other images already present in the persistent index.
  const unavailableRead:typeof unavailable&{scope?:'item'}=index?{...unavailable,scope:'item'}:unavailable;
  if(!current())return this.scopedMutations.has(key)&&!this.mutations?{...unavailable,scope:'item'}:unavailable;
  const fallback=()=>{
   if(!current())return unavailable;
   const entry=this.rows.get(key);
   if(!entry)return unavailable;
   if(now>=entry.until){this.rows.delete(key);return unavailable;}
   this.rows.delete(key);this.rows.set(key,entry);
   return {record:structuredClone(entry.record),unavailable:false};
  };
  // Authenticated, server-owned cache hit: no SQLite lookup and no TTL extension.
  const cached=fallback();
  if(!cached.unavailable&&(!index||this.rows.get(key)?.indexed||!cached.record))return cached;
  if(!index&&now<this.quotaUntil)return unavailable;
  try{
   // Concurrent thumbnail/preview/display misses share the same durable read.
   // A mutation or generation change never joins an older in-flight read.
   const prior=this.pending.get(key);
   const shared=prior&&prior.stamp===stamp&&prior.generation===generation;
   if(!shared&&this.pending.size>=64)return {...unavailable,scope:'item'};
   const readThrough=async()=>{
    if(!index)return {record:await load(),indexed:false};
    let observed:Awaited<ReturnType<DrimePersistentReadIndex['observe']>>|undefined;
    try{observed=await index.lookup(key);}catch{/* SQL remains authoritative if R2 is unavailable. */}
    if(!current())throw Error('drime_catalog_changed');
    if(observed?.record&&cached.unavailable)return {record:observed.record,indexed:true};
    if(observed?.record&&cached.record&&JSON.stringify(observed.record)===JSON.stringify(cached.record))return {record:observed.record,indexed:true};
    // A certified warm descriptor is already server-owned. It can seed R2
    // without repeating SQL, even when the daily SQL quota is exhausted.
    if(cached.unavailable&&now<this.quotaUntil)throw Error('drime_catalog_quota_paused');
    const record=cached.unavailable?await load():cached.record;
    if(!current())throw Error('drime_catalog_changed');
    let indexed=false;
    if(record&&observed){try{indexed=await index.publish(key,record,observed.etag);}catch{/* read succeeds; never claim persistence */}}
    return {record,indexed};
   };
   const entry=shared?prior:{stamp,generation,task:readThrough()};
   const owner=!shared;
   if(owner)this.pending.set(key,entry);
   let result:{record:MediaRecord|null;indexed:boolean};
   try{result=await entry.task;}finally{
    if(owner&&this.pending.get(key)===entry)this.pending.delete(key);
   }
   if(!current())return unavailable;
   const {record,indexed}=result;
   this.rows.delete(key);
   if(!record||!this.visible(record,key)){
    if(!record)this.remember(null,now,key);
    return {record:null,unavailable:false};
   }
   this.remember(record,now,key,indexed);
   return {record:structuredClone(record),unavailable:false};
  }catch(error){
   if(!current())return unavailable;
   if(!quotaFailure(error))return unavailableRead;
   const day=new Date(now);
   this.quotaUntil=Math.min(now+60000,Date.UTC(day.getUTCFullYear(),day.getUTCMonth(),day.getUTCDate()+1));
   const recovered=fallback();
   return recovered.unavailable?unavailableRead:recovered;
  }
 }
}

/** One response contract for the three authenticated derivative routes. */
export function drimeCatalogUnavailableResponse(result:{unavailable:boolean}|{unavailable:boolean;scope?:'item'}):Response {
 const headers=new Headers({'cache-control':'private, no-store','x-hn-drime-recovery-miss':'1'});
 if('scope' in result&&result.scope==='item')headers.set('x-hn-drime-catalog-scope','item');
 return new Response(null,{status:503,headers});
}
