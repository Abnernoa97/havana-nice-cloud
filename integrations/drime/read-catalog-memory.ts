import type { MediaRecord } from '../../src/services/media-types';

/** Server-owned, volatile descriptors. Never hydrate from client input.
 * Unknown/expired/invalidated records fail closed, including on quota failure.
 * Fresh entries can serve directly until the existing mutation/generation
 * barrier or expiry invalidates them. A cold miss still uses the durable catalog. */
export class DrimeReadCatalogMemory {
 private rows=new Map<string,{record:MediaRecord|null;until:number}>();
 private pending=new Map<string,{invalidated:boolean;readers:number;task:Promise<MediaRecord|null>}>();
 private activeLoads=0;
 private epoch=0;
 private globalEpoch=0;
 private mutations=0;
 private readonly scopedMutations=new Map<string,number>();
 private generation=-1;
 private quotaUntil=0;
 constructor(private readonly max=4096,private readonly ttl=2*60*60_000){}
 get stamp(){return this.epoch;}
 begin(key?:string){
  this.epoch++;
  if(key){
   this.invalidateKey(key);this.scopedMutations.set(key,(this.scopedMutations.get(key)??0)+1);
  }else{this.mutations++;this.invalidateAll();}
  let ended=false;
  return ()=>{
   if(ended)return;ended=true;this.epoch++;
   if(key){
    const remaining=(this.scopedMutations.get(key)??1)-1;
    if(remaining)this.scopedMutations.set(key,remaining);else this.scopedMutations.delete(key);
    this.invalidateKey(key);
   }else{this.mutations--;this.invalidateAll();}
  };
 }
 // The snapshot stamp still observes every mutation. Point reads only
 // observe global barriers and their own invalidated flight, not other keys.
 private invalidateKey(key:string){
  this.rows.delete(key);
  const flight=this.pending.get(key);if(flight)flight.invalidated=true;
 }
 private invalidateAll(){
  this.globalEpoch++;this.rows.clear();
  for(const flight of this.pending.values())flight.invalidated=true;
 }
 private sync(generation:number){
  if(this.generation!==generation){this.generation=generation;this.invalidateAll();}
 }
 private visible(record:MediaRecord,key:string){
  return record.key===key&&key.startsWith('drime:')&&record.storageProvider==='drime'&&
   record.accountId==='drime:primary'&&!record.trashedAt&&!record.driveTrashed&&
   /^[1-9][0-9]*$/.test(record.remoteId)&&/^[A-Za-z0-9_-]{1,512}$/.test(record.remoteHash||'')&&
   Number.isSafeInteger(record.size)&&record.size>0;
 }
 private remember(record:MediaRecord|null,now:number,key=record?.key||''){
  if(!key.startsWith('drime:')||(record&&!this.visible(record,key)))return;
  this.rows.delete(key);
  // A definitive absence is short-lived; never remember quota or transport failures.
  this.rows.set(key,{record:structuredClone(record),until:now+(record?this.ttl:5000)});
  while(this.rows.size>this.max){const key=this.rows.keys().next().value;if(key===undefined)break;this.rows.delete(key);}
 }
 seed(records:readonly MediaRecord[],generation:number,stamp:number,stable:()=>boolean,now=Date.now()){
  if(this.mutations||this.scopedMutations.size||stamp!==this.epoch||!stable())return;
  this.sync(generation);
  this.rows.clear();
  for(const record of records)this.remember(record,now);
  this.quotaUntil=0;
 }
 /** Use only an already authenticated server-owned record. Never load SQLite. */
 peek(key:string,generation:number,stable:()=>boolean,now=Date.now()):MediaRecord|null{
  this.sync(generation);
  if(this.mutations||this.scopedMutations.has(key)||!stable())return null;
  return this.cached(key,now).record;
 }
 private cached(key:string,now:number):{record:MediaRecord|null;unavailable:boolean;missing?:true}{
  const entry=this.rows.get(key);
  if(!entry)return {record:null,unavailable:true};
  if(now>=entry.until){this.rows.delete(key);return {record:null,unavailable:true};}
  this.rows.delete(key);this.rows.set(key,entry);
  return entry.record===null?{record:null,unavailable:false,missing:true}:{record:structuredClone(entry.record),unavailable:false};
 }
 async read(key:string,generation:number,stable:()=>boolean,load:()=>Promise<MediaRecord|null>,
   quotaFailure:(error:unknown)=>boolean,now=Date.now()):Promise<{record:MediaRecord|null;unavailable:boolean;scope?:'item';quota?:true;missing?:true}>{
  this.sync(generation);
  const stamp=this.globalEpoch;
  let flight:{invalidated:boolean;readers:number;task:Promise<MediaRecord|null>}|undefined;
  const current=()=>!this.mutations&&!this.scopedMutations.has(key)&&stamp===this.globalEpoch&&generation===this.generation&&!flight?.invalidated&&stable();
  const unavailable={record:null,unavailable:true};
  if(!current())return this.scopedMutations.has(key)&&!this.mutations?{...unavailable,scope:'item'}:unavailable;
  const fallback=()=>{
   if(!current())return unavailable;
   return this.cached(key,now);
  };
  // Authenticated, server-owned cache hit: no SQLite lookup and no TTL extension.
  const cached=fallback();
  if(!cached.unavailable)return cached;
  if(now<this.quotaUntil)return {...unavailable,quota:true};
  try{
   // Concurrent thumbnail/preview/display misses share the same durable read.
   // A mutation or generation change never joins an older in-flight read.
   const prior=this.pending.get(key);
   const shared=prior&&!prior.invalidated;
   if(!shared&&this.activeLoads>=64)return {...unavailable,scope:'item'};
   const entry=shared?prior:{invalidated:false,readers:0,task:load()};
   flight=entry;
   entry.readers++;
   const owner=!shared;
   if(owner){this.activeLoads++;this.pending.set(key,entry);}
   let record:MediaRecord|null;
   try{record=await entry.task;}finally{
    if(owner)this.activeLoads--;
   }
   if(!current())return stamp===this.globalEpoch&&generation===this.generation&&stable()&&(entry.invalidated||this.scopedMutations.has(key))?{...unavailable,scope:'item'}:unavailable;
   this.rows.delete(key);
   if(!record||!this.visible(record,key)){
    if(!record){this.remember(null,now,key);return {record:null,unavailable:false,missing:true};}
    // Existing but ineligible records retain the legacy content path.
    return {record:null,unavailable:false};
   }
   this.remember(record,now);
   return {record:structuredClone(record),unavailable:false};
  }catch(error){
   if(!quotaFailure(error)||!current())return unavailable;
   const day=new Date(now);
   this.quotaUntil=Math.min(now+60000,Date.UTC(day.getUTCFullYear(),day.getUTCMonth(),day.getUTCDate()+1));
   const recovered=fallback();
   return recovered.unavailable?{...unavailable,quota:true}:recovered;
  }finally{
   // Keep the flight discoverable until every coalesced consumer finishes.
   // A mutation between promise continuations must invalidate late consumers.
   if(flight&&--flight.readers===0&&this.pending.get(key)===flight)this.pending.delete(key);
  }
 }
}

/** One response contract for the three authenticated derivative routes. */
export function drimeCatalogUnavailableResponse(result:{unavailable:boolean}|{unavailable:boolean;scope?:'item'}):Response {
 const headers=new Headers({'cache-control':'private, no-store','x-hn-drime-recovery-miss':'1'});
 if('scope' in result&&result.scope==='item')headers.set('x-hn-drime-catalog-scope','item');
 return new Response(null,{status:503,headers});
}
