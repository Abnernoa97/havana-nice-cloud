import type {PrivateIndexBucket} from './persistent-read-index';

// Durable publication fence for a future live catalog. It is deliberately
// not enabled or connected to production writers until all are audited.
// A dirty/locked or unreadable head never authorizes a catalog read.
const HEAD='drime-read/v1/catalog-head';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const REV=/^(?:legacy|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/;
const SHA=/^[a-f0-9]{64}$/;
export type CatalogPointer={revision:string;sha256:string;depth?:number};
export const DRIME_CATALOG_DELTA_MAX_DEPTH=32;
type Pointer=CatalogPointer;
type State={schema:1;epoch:string;state:'dirty'}|{schema:1;epoch:string;state:'writing';previous?:Pointer}|{schema:1;epoch:string;state:'ready';pointer:Pointer};
type Stored={etag:string;value:State};
export const validCatalogPointer=(p:Pointer|undefined):p is Pointer=>Boolean(p&&typeof p.revision==='string'&&REV.test(p.revision)&&typeof p.sha256==='string'&&SHA.test(p.sha256)&&(p.depth===undefined||Number.isSafeInteger(p.depth)&&p.depth>=1&&p.depth<=DRIME_CATALOG_DELTA_MAX_DEPTH));
const validPointer=validCatalogPointer;
const normalized=(p:Pointer):Pointer=>({revision:p.revision,sha256:p.sha256,...(p.depth===undefined?{}:{depth:p.depth})});
export class DrimeCatalogHead {
 constructor(private readonly bucket:PrivateIndexBucket){}
 private async load():Promise<Stored|null>{
  const obj=await this.bucket.get(HEAD);
  if(!obj)return null;
  if(!Number.isSafeInteger(obj.size)||obj.size<1||obj.size>1024||!/^"[^"\r\n]+"$/.test(obj.httpEtag))throw Error('invalid_drime_catalog_head');
  const v=JSON.parse(await obj.text()) as State;
  if(!v||v.schema!==1||!UUID.test(v.epoch)||!(v.state==='dirty'||v.state==='writing'&&(v.previous===undefined||validPointer(v.previous))||v.state==='ready'&&validPointer(v.pointer)))throw Error('invalid_drime_catalog_head');
  return {etag:obj.httpEtag,value:v};
 }
 private async replace(previous:Stored|null,value:State){
  return await this.bucket.put(HEAD,JSON.stringify(value),{onlyIf:new Headers(previous?{'if-match':previous.etag}:{'if-none-match':'*'}),httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}})!==null;
 }
 /** Reserve before any canonical write. No expiry may clear an uncertain
  * owner, even after restart. Until reconciled, only old offline copies
  * may be shown under their existing consent, never as a live catalog. */
 async beginReservation():Promise<{epoch:string;previous:Pointer|null}|null>{
  const prior=await this.load();
  if(prior?.value.state==='writing')return null;
  const epoch=crypto.randomUUID();
  const previous=prior?.value.state==='ready'?normalized(prior.value.pointer):null;
  return await this.replace(prior,{schema:1,state:'writing',epoch,...(previous?{previous}:{})})?{epoch,previous}:null;
 }
 async begin():Promise<string|null>{return (await this.beginReservation())?.epoch??null;}
 /** Only the exclusive canonical owner may call this after all active
  * mutation invocations have exited. Never restore the prior pointer. */
 async recoverInterrupted():Promise<'dirty'|'unchanged'|'conflict'>{
  const prior=await this.load();
  if(prior?.value.state!=='writing')return 'unchanged';
  return await this.replace(prior,{schema:1,state:'dirty',epoch:crypto.randomUUID()})?'dirty':'conflict';
 }
 /** Only after a confirmed mutation outcome. A dirty head remains
  * unreadable until an independently verified revision is rebuilt. */
 async finish(epoch:string):Promise<boolean>{
  const prior=await this.load();
  if(!prior||prior.value.state!=='writing'||prior.value.epoch!==epoch)return false;
  return this.replace(prior,{schema:1,state:'dirty',epoch:crypto.randomUUID()});
 }
 /** Only the current writer can advance a previously certified head.
  * The immutable delta must have been staged and verified by the caller;
  * this CAS does not establish coverage of the canonical mutation itself.
  * Depth exhaustion keeps the write fence until caller finishes dirty. */
 async finishIncremental(epoch:string,previous:Pointer,next:Pointer):Promise<boolean>{
  if(!validPointer(previous)||!validPointer(next)||next.revision===previous.revision||
     next.depth!==(previous.depth??0)+1)return false;
  const prior=await this.load();
  if(!prior||prior.value.state!=='writing'||prior.value.epoch!==epoch||!prior.value.previous||
     JSON.stringify(normalized(prior.value.previous))!==JSON.stringify(normalized(previous)))return false;
  return this.replace(prior,{schema:1,state:'ready',epoch:crypto.randomUUID(),pointer:normalized(next)});
 }
 /** A confirmed no-op may restore the exact prior pointer, but not its epoch. */
 async finishUnchanged(epoch:string,previous:Pointer):Promise<boolean>{
  if(!validPointer(previous))return false;
  const prior=await this.load();
  if(!prior||prior.value.state!=='writing'||prior.value.epoch!==epoch||!prior.value.previous||
     JSON.stringify(normalized(prior.value.previous))!==JSON.stringify(normalized(previous)))return false;
  return this.replace(prior,{schema:1,state:'ready',epoch:crypto.randomUUID(),pointer:normalized(previous)});
 }
 /** Read-only audit fence, also valid for dirty heads; never for writing.
  * A coverage scan cannot authorize a snapshot without a stable fence. */
 async auditEpoch():Promise<string|null>{
  const prior=await this.load();
  return prior&&prior.value.state!=='writing'?prior.value.epoch:null;
 }
 /** A builder captures this epoch BEFORE obtaining its canonical snapshot.
  * Any intervening mutation changes the epoch and makes publication fail. */
 async capture():Promise<string|null>{
  const prior=await this.load();
  if(prior?.value.state==='writing')return null;
  if(prior)return prior.value.epoch;
  const epoch=crypto.randomUUID();
  return await this.replace(null,{schema:1,state:'dirty',epoch})?epoch:null;
 }
 /** Caller MUST have certified completeness, manifest, pages, index and
  * writer coverage. This CAS alone is not a certification mechanism. */
 async publish(expected:string,pointer:Pointer):Promise<boolean>{
  if(!validPointer(pointer)||pointer.depth!==undefined)return false;
  const prior=await this.load();
  if(!prior||prior.value.state==='writing'||prior.value.epoch!==expected)return false;
  return this.replace(prior,{schema:1,state:'ready',epoch:crypto.randomUUID(),pointer:normalized(pointer)});
 }
 async read():Promise<{epoch:string;pointer:Pointer}|null>{
  try{
   const v=(await this.load())?.value;
   if(v?.state==='ready')return {epoch:v.epoch,pointer:v.pointer};
  }catch{/* Fail closed. */}
  return null;
 }
 /** Read the head again after collecting all immutable pages, before
  * returning a combined snapshot; a page from an old revision is not live. */
 async stillCurrent(epoch:string):Promise<boolean>{
  return (await this.read())?.epoch===epoch;
 }
}
